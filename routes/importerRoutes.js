const express = require('express');
const multer = require('multer');
const { db } = require('../catalogStore');
const { db: coreDb } = require('../db');
const {
  extractZipImages,
  parseSpreadsheetBuffer,
  scrapeWebsiteProducts,
  aiEnhanceProducts,
  generateAiProductImage,
} = require('../services/catalogImporter');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function createImporterRouter(io) {
  const router = express.Router();

  // 1. Scrape Website / Shopify / WooCommerce / CSV Asset Link
  router.post('/importer/scrape-url', async (req, res) => {
    try {
      const { url } = req.body || {};
      const result = await scrapeWebsiteProducts(url);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Could not scrape URL' });
    }
  });

  // 2. Upload Excel/CSV + Optional Image ZIP
  router.post(
    '/importer/upload-files',
    upload.fields([
      { name: 'sheet', maxCount: 1 },
      { name: 'imagesZip', maxCount: 1 },
    ]),
    (req, res) => {
      try {
        const sheetFile = req.files?.sheet?.[0];
        const zipFile = req.files?.imagesZip?.[0];
        if (!sheetFile) {
          return res.status(400).json({ error: 'Please upload a .csv or .xlsx file.' });
        }
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const zipMap = zipFile ? extractZipImages(zipFile.buffer, baseUrl) : new Map();
        const products = parseSpreadsheetBuffer(sheetFile.buffer, zipMap);
        res.json({
          ok: true,
          sourceType: 'file_upload',
          totalRows: products.length,
          matchedZipImages: zipMap.size,
          products,
        });
      } catch (err) {
        res.status(400).json({ error: err.message || 'Failed to parse uploaded file.' });
      }
    }
  );

  // 3. AI Generative Enhance (fills missing title, desc, features + AI image)
  router.post('/importer/ai-enhance', async (req, res) => {
    try {
      const { products = [] } = req.body || {};
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const enhanced = await aiEnhanceProducts(products, baseUrl);
      res.json({ ok: true, products: enhanced });
    } catch (err) {
      res.status(500).json({ error: err.message || 'AI enhancement failed.' });
    }
  });

  // 3b. Generate AI Product Image for a single draft item
  router.post('/importer/ai-generate-image', async (req, res) => {
    try {
      const { title = 'ShopOn Product', category = 'General' } = req.body || {};
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const imageUrl = await generateAiProductImage(title, category, baseUrl);
      res.json({ ok: true, imageUrl });
    } catch (err) {
      res.status(500).json({ error: err.message || 'AI image generation failed.' });
    }
  });

  // 4. Batch Publish edited products to ShopOn (MasterProduct + SellerListing + Products)
  router.post('/importer/publish', (req, res) => {
    const {
      sellerId = 'u_me',
      sellerName = 'ShopOn Seller',
      products = [],
    } = req.body || {};

    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: 'No products provided to publish.' });
    }

    const now = Date.now();
    const listingIds = [];
    const insMaster = db.prepare(`
      INSERT OR REPLACE INTO master_products (id, sku, title, category, description, features_json, images_json, clips_json, top5_faqs_json, auto_sliced_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insListing = db.prepare(`
      INSERT INTO seller_listings (id, seller_id, seller_name, seller_avatar, master_product_id, price, stock, has_ai_avatar, avatar_plan, avatar_id, avatar_voice_lang, review_video_url, review_script, avatar_faq_videos_json, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'paid', 'av_ananya', 'hi-IN', '', '', '{}', 1, ?)
    `);
    const insCoreProd = coreDb.prepare(`
      INSERT OR REPLACE INTO products (id, seller_id, title, description, category, price, original_price, image_url, rating, sold_count, stock, is_flash_deal, flash_ends_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 4.9, 0, ?, 0, NULL, ?)
    `);

    const defaultFaqs = JSON.stringify([
      { id: 'faq_1', question: 'How is the product quality?', answerScript: 'Premium ShopOn verified quality with 100% buyer protection.', clipKey: 'overview' },
      { id: 'faq_2', question: 'Is fast delivery available?', answerScript: 'Yes, fast pan-India shipping is available.', clipKey: 'overview' },
    ]);

    coreDb.exec('BEGIN');
    try {
      products.forEach((p, idx) => {
        const masterId = `mp_imp_${now}_${idx}`;
        const listingId = `lst_imp_${now}_${idx}`;
        const imgs = Array.isArray(p.images) && p.images.length
          ? p.images
          : ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=80'];
        const feats = Array.isArray(p.features) && p.features.length
          ? p.features
          : ['Top Quality', 'Fast Delivery'];

        insMaster.run(
          masterId,
          p.sku || `SKU-${now}-${idx}`,
          p.title || 'ShopOn Product',
          p.category || 'General',
          p.description || p.title || '',
          JSON.stringify(feats),
          JSON.stringify(imgs),
          JSON.stringify({ overview: imgs[0] }),
          defaultFaqs,
          '[]',
          now
        );

        insListing.run(
          listingId,
          sellerId,
          sellerName,
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
          masterId,
          Number(p.price || 999),
          Number(p.stock || 10),
          now
        );

        insCoreProd.run(
          listingId,
          sellerId,
          p.title || 'ShopOn Product',
          p.description || p.title || '',
          p.category || 'General',
          Number(p.price || 999),
          Math.round(Number(p.price || 999) * 1.2),
          imgs[0],
          Number(p.stock || 10),
          now
        );

        listingIds.push(listingId);
      });
      coreDb.exec('COMMIT');
    } catch (err) {
      coreDb.exec('ROLLBACK');
      return res.status(500).json({ error: err.message || 'Batch publish failed.' });
    }

    if (io) {
      io.emit('new_product_added', { count: listingIds.length, sellerId });
    }

    res.status(201).json({
      ok: true,
      publishedCount: listingIds.length,
      listingIds,
    });
  });

  // 5. Sample CSV Template
  router.get('/importer/sample-csv', (_req, res) => {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="shopon_bulk_template.csv"');
    res.send(
      [
        'sku,title,category,price,stock,description,image_urls',
        'SHOE-001,Sakura Pink Retro Runner,Sneakers,4999,25,Soft pastel suede sneaker with air cushion sole.,https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=700&q=80',
        'WATCH-002,Minimal Rose Gold Watch,Fashion,2999,15,Water-resistant stainless steel strap watch.,https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=80',
      ].join('\n')
    );
  });

  return router;
}

module.exports = { createImporterRouter };
