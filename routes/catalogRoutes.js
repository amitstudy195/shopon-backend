const express = require('express');
const multer = require('multer');
const { db, hydrateMaster, hydrateListing } = require('../catalogStore');
const { sendNotification } = require('../services/notificationService');
const {
  SUPPORTED_LANGUAGES,
  detectLanguageCode,
  getVoiceProfile,
  detectIntent,
  buildLocalizedAnswer,
} = require('../services/languageEngine');
const { generateWebGroundedAnswer } = require('../services/webResearch');
const { generateLipSyncedAvatarVideo } = require('../services/avatarMedia');

const upload = multer({ storage: multer.memoryStorage() });

function createCatalogRouter(io) {
  const router = express.Router();

  // 0. List all supported Indian & International languages
  router.get('/languages', (req, res) => {
    res.json({ languages: SUPPORTED_LANGUAGES });
  });

  // 1. Search Master Catalog
  router.get('/master-products/search', (req, res) => {
    const q = (req.query.q || '').trim().toLowerCase();
    let rows;
    if (!q) {
      rows = db.prepare('SELECT * FROM master_products ORDER BY created_at DESC LIMIT 20').all();
    } else {
      const like = `%${q}%`;
      rows = db
        .prepare(
          'SELECT * FROM master_products WHERE LOWER(title) LIKE ? OR LOWER(sku) LIKE ? OR LOWER(category) LIKE ? ORDER BY created_at DESC'
        )
        .all(like, like, like);
    }
    res.json({ products: rows.map(hydrateMaster) });
  });

  // 2. Create a new MasterProduct
  router.post('/master-products', (req, res) => {
    const {
      sku,
      title,
      category = 'Electronics',
      description = '',
      features = [],
      images = [],
      productClips = {},
      top5FAQs = [],
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Product title is required' });
    }

    const id = `mp_${Date.now()}`;
    const finalSku = (sku || `SKU-${Date.now().toString().slice(-6)}`).toUpperCase();
    const defaultImg =
      images[0] || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=80';

    const clips = {
      overview: productClips.overview || defaultImg,
      camera: productClips.camera || defaultImg,
      battery: productClips.battery || defaultImg,
      build: productClips.build || defaultImg,
      box: productClips.box || defaultImg,
    };

    const faqs =
      top5FAQs.length > 0
        ? top5FAQs
        : [
            {
              id: 'faq_1',
              question: 'Quality kaisi hai?',
              answerScript: `${title} प्रीमियम बिल्ड क्वालिटी और 100% ओरिजिनल वारंटी के साथ आता है।`,
              clipKey: 'build',
            },
            {
              id: 'faq_2',
              question: 'Box me kya milta hai?',
              answerScript: 'बॉक्स में मेन यूनिट, एक्सेसरीज़ और वारंटी कार्ड मिलता है।',
              clipKey: 'box',
            },
          ];

    db.prepare(`
      INSERT INTO master_products (id, sku, title, category, description, features_json, images_json, clips_json, faqs_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      finalSku,
      title.trim(),
      category,
      description,
      JSON.stringify(features),
      JSON.stringify(images.length ? images : [defaultImg]),
      JSON.stringify(clips),
      JSON.stringify(faqs),
      Date.now()
    );

    const created = db.prepare('SELECT * FROM master_products WHERE id = ?').get(id);
    res.status(201).json({ masterProduct: hydrateMaster(created) });
  });

  const STUDIO_AVATARS = [
    { id: 'ananya', name: 'Ananya', role: 'Tech & Fashion Host', gender: 'female' },
    { id: 'rohit', name: 'Rohit', role: 'Electronics Host', gender: 'male' },
    { id: 'kabir', name: 'Kabir', role: 'Sneaker & Streetwear Host', gender: 'male' },
  ];

  function resolveAvatarInfo(listing, baseUrl, requestedAvatarId, requestedGender) {
    const candidate = (requestedAvatarId || listing?.avatarId || '').toLowerCase();
    if (candidate.includes('rohit')) {
      return { avatarUrl: `${baseUrl}/avatars/rohit.jpg`, avatarGender: 'male' };
    }
    if (candidate.includes('kabir')) {
      return { avatarUrl: `${baseUrl}/avatars/kabir.jpg`, avatarGender: 'male' };
    }
    if (candidate.includes('ananya') || !requestedAvatarId) {
      if (candidate && !candidate.includes('ananya') && listing?.sellerAvatar) {
        return {
          avatarUrl: listing.sellerAvatar,
          avatarGender: (requestedGender || listing?.avatarGender || 'female').toLowerCase() === 'male' ? 'male' : 'female',
        };
      }
      return { avatarUrl: `${baseUrl}/avatars/ananya.jpg`, avatarGender: 'female' };
    }
    return {
      avatarUrl: listing?.sellerAvatar || `${baseUrl}/avatars/ananya.jpg`,
      avatarGender: (requestedGender || listing?.avatarGender || 'female').toLowerCase() === 'male' ? 'male' : 'female',
    };
  }

  function matchesExpectedScript(lang, text) {
    if (!text) return false;
    if (/^(hi|bho|mag|raj|mai|sa|sd|doi|mr|kok|ne)$/.test(lang)) return /[\u0900-\u097F]/.test(text);
    if (lang === 'ta') return /[\u0B80-\u0BFF]/.test(text);
    if (lang === 'te') return /[\u0C00-\u0C7F]/.test(text);
    if (lang === 'gu') return /[\u0A80-\u0AFF]/.test(text);
    if (/^(bn|mni)$/.test(lang)) return /[\u0980-\u09FF]/.test(text);
    if (lang === 'kn') return /[\u0C80-\u0CFF]/.test(text);
    if (lang === 'ml') return /[\u0D00-\u0D7F]/.test(text);
    if (/^(ur|ks|ar)$/.test(lang)) return /[\u0600-\u06FF]/.test(text);
    return true;
  }

  router.get('/avatars', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({
      avatars: STUDIO_AVATARS.map((a) => ({
        ...a,
        avatarUrl: `${baseUrl}/avatars/${a.id}.jpg`,
      })),
    });
  });

  // 3. Create SellerListing linked to MasterProduct (+ Socket.io broadcast)
  router.post('/listings', (req, res) => {
    const {
      sellerId = 'u_me',
      sellerName = 'Maya Lin (@pinkbuyer)',
      sellerAvatar = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
      masterProductId,
      price,
      stock = 5,
      hasAIAvatar = true,
      avatarPlan = 'free',
      avatarId = 'seller_avatar_01',
    } = req.body;

    if (!masterProductId || !price) {
      return res.status(400).json({ error: 'masterProductId and price are required' });
    }

    const master = db.prepare('SELECT * FROM master_products WHERE id = ?').get(masterProductId);
    if (!master) {
      return res.status(404).json({ error: 'MasterProduct not found' });
    }

    const id = `lst_${Date.now()}`;
    const faqVideos = {
      faq_1: sellerAvatar,
      faq_2: sellerAvatar,
      faq_3: sellerAvatar,
      faq_4: sellerAvatar,
      faq_5: sellerAvatar,
    };

    db.prepare(`
      INSERT INTO seller_listings (id, seller_id, seller_name, seller_avatar, master_product_id, price, stock, has_ai_avatar, avatar_plan, avatar_id, avatar_faq_videos_json, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      id,
      sellerId,
      sellerName,
      sellerAvatar,
      masterProductId,
      Number(price),
      Number(stock),
      hasAIAvatar ? 1 : 0,
      avatarPlan,
      avatarId,
      JSON.stringify(faqVideos),
      Date.now()
    );

    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(id);
    const hydrated = hydrateListing(row, master);

    if (io) {
      io.emit('new_product_added', hydrated);
    }

    res.status(201).json({ listing: hydrated });
  });

  // 4. Activate Paid AI Avatar Pack
  router.post('/listings/:id/activate-avatar', (req, res) => {
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Listing not found' });

    const avatarId = req.body.avatarId || 'seller_avatar_pro_01';
    const faqVideos = {
      faq_1: row.seller_avatar,
      faq_2: row.seller_avatar,
      faq_3: row.seller_avatar,
      faq_4: row.seller_avatar,
      faq_5: row.seller_avatar,
    };

    db.prepare(`
      UPDATE seller_listings
      SET has_ai_avatar = 1, avatar_plan = 'paid', avatar_id = ?, avatar_faq_videos_json = ?
      WHERE id = ?
    `).run(avatarId, JSON.stringify(faqVideos), row.id);

    const updated = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(row.id);
    const master = db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id);
    res.json({ listing: hydrateListing(updated, master) });
  });

  // 5. Buyer Feed: Fetch active SellerListings populated with MasterProduct
  router.get('/listings', (req, res) => {
    const category = req.query.category;
    const rows = db
      .prepare('SELECT * FROM seller_listings WHERE is_active = 1 ORDER BY created_at DESC')
      .all();

    const listings = rows
      .map((r) => {
        const m = db.prepare('SELECT * FROM master_products WHERE id = ?').get(r.master_product_id);
        return hydrateListing(r, m);
      })
      .filter((item) => {
        if (!item || !item.masterProductId) return false;
        if (category && category !== 'All') {
          return item.masterProductId.category.toLowerCase() === category.toLowerCase();
        }
        return true;
      });

    res.json({ listings });
  });

  // 6. Buyer Product Detail
  router.get('/listings/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Listing not found' });
    const master = db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id);
    res.json({ listing: hydrateListing(row, master) });
  });

  router.post('/ai/ask', async (req, res) => {
    const { listingId, questionText = '', preferredLang = 'auto', avatarId } = req.body;
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const result = await resolveThreeTierAnswer(listingId, questionText, preferredLang, baseUrl, avatarId);
    if (!result) return res.status(404).json({ error: 'Listing not found' });
    res.json(result);
  });

  // 7b. Real Voice Audio Transcription + AI Answer (supports JSON base64 or multipart)
  router.post('/ai/voice-ask', upload.single('audio'), async (req, res) => {
    const { listingId, audioBase64, mimeType: bodyMime } = req.body;
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(listingId);
    if (!row) return res.status(404).json({ error: 'Listing not found' });

    const base64Audio = audioBase64 || (req.file ? req.file.buffer.toString('base64') : '');
    if (!base64Audio) return res.status(400).json({ error: 'No audio data received' });

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return res.json({
        transcript: '',
        needsApiKey: true,
        message: 'Set GEMINI_API_KEY in backend/.env for automatic voice transcription, or use your keyboard mic.',
      });
    }

    try {
      const mimeType = bodyMime || (req.file && req.file.mimetype) || 'audio/mp4';
      console.log(`[voice-ask] audio bytes(base64 len)=${base64Audio.length}, mime=${mimeType}`);

      const callGemini = async (model) => {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: 'Listen to this audio and transcribe the exact spoken question in its original language using its native script (Devanagari for Hindi/Marathi, Tamil script for Tamil, Telugu script for Telugu, etc.). Return ONLY the transcribed words, nothing else.' },
                    { inlineData: { mimeType, data: base64Audio } },
                  ],
                },
              ],
            }),
          }
        );
        return { ok: r.ok, status: r.status, json: await r.json() };
      };

      let gRes = await callGemini('gemini-3.5-flash-lite');
      if (!gRes.ok) {
        console.warn('[voice-ask] gemini-3.5-flash-lite error:', gRes.status, gRes.json?.error?.message);
        gRes = await callGemini('gemini-2.5-flash');
      }

      if (!gRes.ok) {
        const errMsg = gRes.json?.error?.message || `Gemini API error (${gRes.status})`;
        console.error('[voice-ask] Gemini failed:', errMsg);
        return res.json({ transcript: '', message: `Speech API error: ${errMsg}` });
      }

      const transcript = gRes.json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (!transcript) {
        return res.json({ transcript: '', message: 'No speech detected in recording. Please speak closer to the mic.' });
      }

      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const aiRes = await resolveThreeTierAnswer(
        listingId,
        transcript,
        req.body.preferredLang || 'auto',
        baseUrl,
        req.body.avatarId
      );

      res.json({
        transcript,
        ...(aiRes || {}),
      });
    } catch (err) {
      res.status(500).json({ error: 'Voice transcription failed' });
    }
  });

  // 7c. Upgraded 3-Tier Video AI Shopping Q&A (Tier 1 FAQ -> Tier 2 Semantic Cache -> Tier 3 Web+Gemini AI Thinking + Edge-TTS Lip-Sync MP4)
  async function resolveThreeTierAnswer(
    listingId,
    questionText,
    preferredLang = 'auto',
    baseUrl = 'http://localhost:4000',
    requestedAvatarId,
    options = {}
  ) {
    const start = Date.now();
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(listingId);
    if (!row) return null;

    const masterRow = db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id);
    const master = hydrateMaster(masterRow);
    const listing = hydrateListing(row, masterRow);
    const { avatarUrl: avatarPortraitUrl, avatarGender } = resolveAvatarInfo(
      listing,
      baseUrl,
      requestedAvatarId,
      options.avatarGender
    );
    const simulateFailure = Boolean(options.simulateFailure);

    const lang = detectLanguageCode(questionText, preferredLang);
    const voice = getVoiceProfile(lang);
    const lowerQ = (questionText || '').trim().toLowerCase();

    // Tier 1: Static Pre-Rendered FAQ Cache (only when answerScript matches target native script)
    const matchedFaq = master.top5FAQs.find(
      (f) => lowerQ === f.question.toLowerCase()
    );
    if (matchedFaq && matchesExpectedScript(lang, matchedFaq.answerScript)) {
      const media = await generateLipSyncedAvatarVideo({
        text: matchedFaq.answerScript,
        langCode: lang,
        ttsLocale: voice.ttsLocale,
        avatarUrl: avatarPortraitUrl,
        avatarGender,
        baseUrl,
        simulateFailure,
      });
      return {
        source: 'tier1_static_faq',
        matchedFaqId: matchedFaq.id,
        detectedLang: lang,
        ttsLocale: voice.ttsLocale,
        voiceArtist: media.actualVoice || voice.voiceArtist,
        actualVoice: media.actualVoice,
        avatarGender: media.avatarGender || avatarGender,
        langLabel: voice.label,
        answerScript: matchedFaq.answerScript,
        answerText: matchedFaq.answerScript,
        clipKey: matchedFaq.clipKey || 'overview',
        productClipUrl: master.productClips[matchedFaq.clipKey] || master.productClips.overview,
        avatarVideoUrl: media.videoUrl || avatarPortraitUrl,
        audioUrl: media.audioUrl,
        ttsError: media.error || null,
        latencyMs: Math.max(45, Date.now() - start),
      };
    }

    // Tier 2: Auto-Sliced Semantic Cache (only when cached script matches target native script)
    const cached = !simulateFailure
      ? db
          .prepare('SELECT * FROM auto_sliced_clips WHERE master_product_id = ? AND LOWER(question_text) = ? LIMIT 1')
          .get(master.id, `${lang}:${lowerQ}`)
      : null;
    if (cached && matchesExpectedScript(lang, cached.answer_script)) {
      const media = await generateLipSyncedAvatarVideo({
        text: cached.answer_script,
        langCode: lang,
        ttsLocale: voice.ttsLocale,
        avatarUrl: avatarPortraitUrl,
        avatarGender,
        baseUrl,
        simulateFailure,
      });
      const videoUrl = media.videoUrl || avatarPortraitUrl;
      return {
        source: 'tier2_auto_sliced',
        matchedFaqId: 'faq_1',
        detectedLang: lang,
        ttsLocale: voice.ttsLocale,
        voiceArtist: media.actualVoice || voice.voiceArtist,
        actualVoice: media.actualVoice,
        avatarGender: media.avatarGender || avatarGender,
        langLabel: voice.label,
        answerScript: cached.answer_script,
        answerText: cached.answer_script,
        clipKey: cached.clip_key,
        productClipUrl: master.productClips[cached.clip_key] || master.productClips.overview,
        avatarVideoUrl: videoUrl,
        audioUrl: media.audioUrl,
        ttsError: media.error || null,
        latencyMs: Math.max(95, Date.now() - start),
      };
    }

    // Tier 3: Live Web + Gemini AI Thinking + Real Neural Voice-Over & Lip-Sync MP4
    const intent = detectIntent(questionText);
    const webAi = await generateWebGroundedAnswer({
      questionText,
      master,
      listing,
      targetLanguageLabel: voice.label,
    });

    const finalClipKey = webAi.clipKey || intent;
    const candidateScript = webAi.answerScript;
    const answerScript =
      candidateScript && matchesExpectedScript(lang, candidateScript)
        ? candidateScript
        : buildLocalizedAnswer(lang, finalClipKey, master, listing);

    const media = await generateLipSyncedAvatarVideo({
      text: answerScript,
      langCode: lang,
      ttsLocale: voice.ttsLocale,
      avatarUrl: avatarPortraitUrl,
      avatarGender,
      baseUrl,
      simulateFailure,
    });
    const avatarVideoUrl = media.videoUrl || avatarPortraitUrl;

    if (!media.error && !simulateFailure) {
      db.prepare(`
        INSERT INTO auto_sliced_clips (master_product_id, question_text, answer_script, clip_key, video_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(master.id, `${lang}:${lowerQ}`, answerScript, finalClipKey, avatarVideoUrl, Date.now());
    }

    return {
      source: webAi.usedWeb ? 'tier3_web_ai' : 'tier3_dynamic_render',
      matchedFaqId: 'faq_1',
      detectedLang: lang,
      ttsLocale: voice.ttsLocale,
      voiceArtist: media.actualVoice || voice.voiceArtist,
      actualVoice: media.actualVoice,
      avatarGender: media.avatarGender || avatarGender,
      langLabel: voice.label,
      answerScript,
      answerText: answerScript,
      clipKey: finalClipKey,
      productClipUrl: master.productClips[finalClipKey] || master.productClips.overview,
      avatarVideoUrl,
      audioUrl: media.audioUrl,
      ttsError: media.error || null,
      latencyMs: Math.max(180, Date.now() - start),
    };
  }

  router.post('/ai-shopping/ask', async (req, res) => {
    const {
      listingId,
      questionText = '',
      preferredLang = 'auto',
      avatarId,
      avatarGender,
      simulateFailure = false,
    } = req.body;
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const result = await resolveThreeTierAnswer(
      listingId,
      questionText,
      preferredLang,
      baseUrl,
      avatarId,
      { avatarGender, simulateFailure }
    );
    if (!result) return res.status(404).json({ error: 'Listing not found' });
    res.json(result);
  });

  // 9. Bulk AI Review Video Generator
  router.post('/seller/bulk-generate-reviews', (req, res) => {
    const { sellerId = 'u_me', listingIds = [], avatarId = 'av_priya_hinglish', language = 'hinglish' } = req.body;
    const jobId = `bulk_rev_${Date.now().toString().slice(-6)}`;

    listingIds.forEach((id) => {
      const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(id);
      if (!row) return;
      const master = db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id);
      const script = master
        ? `Namaste! Main aapka AI Shop Host hoon. Yeh ${master.title} abhi sirf ₹${row.price} me available hai!`
        : '45-second AI Product Review ready!';
      db.prepare(`
        UPDATE seller_listings
        SET avatar_id = ?, avatar_voice_lang = ?, review_video_url = ?, review_script = ?, has_ai_avatar = 1
        WHERE id = ?
      `).run(avatarId, language, row.seller_avatar, script, id);
    });

    res.json({
      status: 'completed',
      jobId,
      sellerId,
      totalListings: listingIds.length,
      estimatedTimeSec: 0,
    });
  });

  // 10. Start 24/7 AI Live Session & List Active Sessions
  router.post('/live/start-24x7', (req, res) => {
    const { sellerId = 'u_me', listingIds = [] } = req.body;
    const rows = listingIds.length
      ? listingIds.map((id) => db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(id)).filter(Boolean)
      : db.prepare('SELECT * FROM seller_listings WHERE is_active = 1 LIMIT 8').all();

    const playlist = rows.map((l) => {
      const m = db.prepare('SELECT * FROM master_products WHERE id = ?').get(l.master_product_id);
      const clips = m ? JSON.parse(m.clips_json) : {};
      const imgs = m ? JSON.parse(m.images_json) : [];
      return {
        listingId: l.id,
        title: m ? m.title : 'ShopOn Item',
        price: l.price,
        sellerName: l.seller_name,
        reviewVideoUrl: l.review_video_url || l.seller_avatar,
        productClipUrl: clips.overview || imgs[0] || '',
        productImageUrl: imgs[0] || '',
        avatarImageUrl: `${req.protocol}://${req.get('host')}/avatars/rohit.jpg`,
        durationSec: 45,
      };
    });

    const sessionId = `live24_${Date.now().toString().slice(-6)}`;
    const now = Date.now();
    const expiresAt = now + 24 * 3600 * 1000;

    db.prepare(`
      INSERT INTO live_sessions (id, seller_id, status, playlist_json, current_index, current_timestamp_sec, started_at, expires_at, viewer_count)
      VALUES (?, ?, 'live_24x7', ?, 0, 0, ?, ?, 32)
    `).run(sessionId, sellerId, JSON.stringify(playlist), now, expiresAt);

    sendNotification({
      userId: 'broadcast',
      category: 'saved',
      title: '🔴 24/7 AI Live Host is Streaming!',
      body: `Watch ${playlist[0]?.title || 'trending drops'} live & ask questions face-to-face.`,
      data: { sessionId, screen: 'live24x7' },
      channelId: 'live-alerts',
    }).catch(() => {});

    res.status(201).json({
      sessionId,
      status: 'live_24x7',
      playlistLength: playlist.length,
      playlist,
      startedAt: new Date(now).toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
    });
  });

  router.get('/live/sessions', (req, res) => {
    const rows = db.prepare("SELECT * FROM live_sessions WHERE status != 'ended' ORDER BY started_at DESC").all();
    const sessions = rows.map((r) => ({
      sessionId: r.id,
      sellerId: r.seller_id,
      status: r.status,
      playlist: JSON.parse(r.playlist_json),
      currentIndex: r.current_index,
      viewerCount: r.viewer_count,
      startedAt: r.started_at,
      expiresAt: r.expires_at,
    }));
    res.json({ sessions });
  });

  // 8. Listing Checkout Order (decrements SellerListing.stock)
  router.post('/listings/orders', (req, res) => {
    const { listingId, quantity = 1, shippingAddress, paymentMethod = 'UPI', buyerId = 'u_me' } = req.body;
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(listingId);
    if (!row) return res.status(404).json({ error: 'Listing not found' });

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < 1) {
      return res.status(400).json({ error: 'Invalid quantity' });
    }
    if (row.stock < qty) {
      return res.status(400).json({ error: `Only ${row.stock} left in stock` });
    }

    const newStock = row.stock - qty;
    db.prepare('UPDATE seller_listings SET stock = ? WHERE id = ?').run(newStock, row.id);

    const totalAmount = row.price * qty;
    const orderId = `ord_${Date.now().toString().slice(-6)}`;
    const now = Date.now();

    db.prepare(`
      INSERT INTO listing_orders (id, buyer_id, listing_id, seller_id, quantity, total_amount, shipping_address_json, payment_method, payment_status, order_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'placed', ?)
    `).run(orderId, buyerId, row.id, row.seller_id, qty, totalAmount, JSON.stringify(shippingAddress || {}), paymentMethod, now);

    const masterRow = db.prepare('SELECT title, images_json FROM master_products WHERE id = ?').get(row.master_product_id);
    const images = masterRow ? JSON.parse(masterRow.images_json) : [];
    const addrText = shippingAddress
      ? `${shippingAddress.addressLine || ''}, ${shippingAddress.city || ''} ${shippingAddress.pincode || ''}`
      : 'Default Address';

    db.prepare(`
      INSERT INTO orders (id, total_amount, discount_amount, promo_code, status, items_json, shipping_address, created_at)
      VALUES (?, ?, 0, NULL, 'Processing', ?, ?, ?)
    `).run(
      orderId,
      totalAmount,
      JSON.stringify([
        {
          product_id: row.id,
          title: masterRow ? masterRow.title : 'ShopOn Item',
          price: row.price,
          quantity: qty,
          image_url: images[0] || '',
        },
      ]),
      addrText,
      now
    );

    if (io) {
      io.emit('stock_updated', { listingId: row.id, stock: newStock });
    }

    res.status(201).json({
      order: {
        _id: orderId,
        id: orderId,
        listingId: row.id,
        quantity: qty,
        totalAmount,
        paymentMethod,
        orderStatus: 'placed',
      },
      remainingStock: newStock,
    });
  });

  return { router, resolveThreeTierAnswer };
}

module.exports = { createCatalogRouter };
