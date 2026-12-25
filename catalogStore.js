const { db } = require('./db');

// Create Master Catalog, Seller Listings, and Listing Orders tables in SQLite
// (mirrors the Mongoose schemas in backend/models/ for zero-config local execution)
db.exec(`
  CREATE TABLE IF NOT EXISTS master_products (
    id TEXT PRIMARY KEY,
    sku TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT DEFAULT '',
    features_json TEXT NOT NULL,
    images_json TEXT NOT NULL,
    clips_json TEXT NOT NULL,
    faqs_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seller_listings (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    seller_name TEXT NOT NULL,
    seller_avatar TEXT,
    master_product_id TEXT NOT NULL,
    price REAL NOT NULL,
    stock INTEGER NOT NULL DEFAULT 1,
    has_ai_avatar INTEGER DEFAULT 0,
    avatar_plan TEXT DEFAULT 'free',
    avatar_id TEXT DEFAULT 'seller_avatar_01',
    avatar_faq_videos_json TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listing_orders (
    id TEXT PRIMARY KEY,
    buyer_id TEXT NOT NULL,
    listing_id TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    total_amount REAL NOT NULL,
    shipping_address_json TEXT NOT NULL,
    payment_method TEXT DEFAULT 'UPI',
    payment_status TEXT DEFAULT 'paid',
    order_status TEXT DEFAULT 'placed',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auto_sliced_clips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    master_product_id TEXT NOT NULL,
    question_text TEXT NOT NULL,
    answer_script TEXT NOT NULL,
    clip_key TEXT NOT NULL,
    video_url TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS live_sessions (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live_24x7',
    playlist_json TEXT NOT NULL,
    current_index INTEGER DEFAULT 0,
    current_timestamp_sec INTEGER DEFAULT 0,
    started_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    viewer_count INTEGER DEFAULT 24
  );
`);

try {
  db.exec('ALTER TABLE seller_listings ADD COLUMN avatar_voice_lang TEXT DEFAULT "hi-IN"');
} catch {}
try {
  db.exec('ALTER TABLE seller_listings ADD COLUMN review_video_url TEXT');
} catch {}
try {
  db.exec('ALTER TABLE seller_listings ADD COLUMN review_script TEXT');
} catch {}

function seedMasterCatalogIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM master_products').get();
  if (row.cnt > 0) return;

  const now = Date.now();
  const masters = [
    {
      id: 'mp_iphone16',
      sku: 'IPHONE-16-PRO-256',
      title: 'iPhone 16 Pro (256GB)',
      category: 'Electronics',
      description: 'Grade-5 Titanium design with A18 Pro chip, 48MP Fusion camera, and 4K 120fps Dolby Vision.',
      features: ['A18 Pro Chip', '48MP Pro Camera', 'Titanium Body', '120Hz ProMotion'],
      images: [
        'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=700&q=80',
        'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=700&q=80',
      ],
      productClips: {
        overview: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800&q=80',
        camera: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&q=80',
        battery: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=800&q=80',
        build: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=800&q=80',
        box: 'https://images.unsplash.com/photo-1605236453806-6ff36851218e?w=800&q=80',
      },
      top5FAQs: [
        { id: 'faq_1', question: 'Camera kaisa hai?', answerScript: 'Isme 48MP pro Fusion camera hai jo low-light me crisp 4K 120fps photos aur video deta hai.', clipKey: 'camera' },
        { id: 'faq_2', question: 'Battery backup kitna hai?', answerScript: 'Full day 27 hours video playback battery backup milta hai with USB-C fast charging.', clipKey: 'battery' },
        { id: 'faq_3', question: 'Build quality kaisi hai?', answerScript: 'Grade-5 Titanium body hai — super lightweight, scratch resistant aur Ceramic Shield glass ke saath.', clipKey: 'build' },
        { id: 'faq_4', question: 'Box me kya milta hai?', answerScript: 'Box me iPhone 16 Pro, braided USB-C cable aur official Apple documentation milta hai.', clipKey: 'box' },
        { id: 'faq_5', question: 'Warranty & Return policy?', answerScript: '1 Year official Apple warranty aur 7-day ShopOn Buyer Protection return policy milti hai.', clipKey: 'overview' },
      ],
    },
    {
      id: 'mp_sakura_low',
      sku: 'NIKE-SAKURA-LOW-01',
      title: 'Sakura Pink Retro Low',
      category: 'Sneakers',
      description: 'Limited edition pastel pink suede & tumbled leather sneaker with extra satin laces.',
      features: ['Pastel Pink Suede', 'Air Cushion Sole', 'Extra Satin Laces', 'Deadstock Verified'],
      images: [
        'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=700&q=80',
        'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=700&q=80',
      ],
      productClips: {
        overview: 'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=800&q=80',
        camera: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=800&q=80',
        battery: 'https://images.unsplash.com/photo-1560769629-975ec94e6a86?w=800&q=80',
        build: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&q=80',
        box: 'https://images.unsplash.com/photo-1552346154-21d32810aba3?w=800&q=80',
      },
      top5FAQs: [
        { id: 'faq_1', question: 'Original hai kya?', answerScript: '100% authentic deadstock pair hai, ShopOn verification tag aur original box ke saath.', clipKey: 'box' },
        { id: 'faq_2', question: 'Material & Suede quality?', answerScript: 'Premium soft sakura pink suede aur breathable tumbled leather upper hai.', clipKey: 'build' },
        { id: 'faq_3', question: 'Size fit kaisa hai?', answerScript: 'True to size fit hai; wide feet ke liye 0.5 size up le sakte hain.', clipKey: 'overview' },
        { id: 'faq_4', question: 'Extra laces milte hain?', answerScript: 'Haan, box me white cotton aur pink satin dono laces aate hain.', clipKey: 'camera' },
        { id: 'faq_5', question: 'Delivery & Return?', answerScript: 'Free insured shipping 2-4 days me aur 7-day easy exchange.', clipKey: 'overview' },
      ],
    },
    {
      id: 'mp_rose_serum',
      sku: 'GLOWLAB-SERUM-50ML',
      title: 'Glass Skin Rose Peptide Serum',
      category: 'Beauty',
      description: 'Viral Korean barrier-repair serum with Damascus rosewater, niacinamide, and 5 peptides.',
      features: ['5% Niacinamide', 'Damascus Rosewater', 'Fragrance-Free', 'Dermatologist Tested'],
      images: [
        'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=700&q=80',
      ],
      productClips: {
        overview: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&q=80',
        camera: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=800&q=80',
        battery: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=800&q=80',
        build: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=800&q=80',
        box: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&q=80',
      },
      top5FAQs: [
        { id: 'faq_1', question: 'Sensitive skin pe chalega?', answerScript: 'Bilkul! Alcohol-free aur fragrance-free formula hai, sensitive skin ke liye safe hai.', clipKey: 'overview' },
        { id: 'faq_2', question: 'Use kaise karna hai?', answerScript: 'Subah aur raat cleanser ke baad 2-3 drops damp skin par lagayein.', clipKey: 'camera' },
        { id: 'faq_3', question: 'Expiry date kya hai?', answerScript: 'Fresh batch hai with 24 months shelf life from manufacturing.', clipKey: 'box' },
        { id: 'faq_4', question: 'Sticky toh nahi lagta?', answerScript: 'Zero stickiness! Water-light gel texture 5 seconds me absorb ho jata hai.', clipKey: 'build' },
        { id: 'faq_5', question: 'Original Korean import hai?', answerScript: 'Haan, direct Seoul studio se imported sealed bottle hai.', clipKey: 'overview' },
      ],
    },
    {
      id: 'mp_sony_xm5',
      sku: 'SONY-WH1000XM5-PINK',
      title: 'Sony WH-1000XM5 ANC Headphones',
      category: 'Electronics',
      description: 'Industry-leading Active Noise Cancellation with 30-hour battery and crystal clear call mic.',
      features: ['8-Mic ANC', '30Hr Battery', 'Multipoint Bluetooth', 'Ultra-Light 250g'],
      images: [
        'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700&q=80',
      ],
      productClips: {
        overview: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80',
        camera: 'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=800&q=80',
        battery: 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=800&q=80',
        build: 'https://images.unsplash.com/photo-1484704849700-f032a568e944?w=800&q=80',
        box: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80',
      },
      top5FAQs: [
        { id: 'faq_1', question: 'Noise cancellation kaisa hai?', answerScript: '8 microphones ke saath industry-best ANC milta hai, flight aur traffic noise 95% block hota hai.', clipKey: 'camera' },
        { id: 'faq_2', question: 'Battery kitni chalti hai?', answerScript: '30 hours playback with ANC on, aur 3 min charge me 3 hours backup milta hai.', clipKey: 'battery' },
        { id: 'faq_3', question: 'Build & comfort kaisa hai?', answerScript: 'Soft fit vegan leather earpads hain — 6+ hours lagatar pehne par bhi comfort milta hai.', clipKey: 'build' },
        { id: 'faq_4', question: 'Box me carry case milta hai?', answerScript: 'Haan, collapsible hard carry case, AUX cable aur USB-C cable included hai.', clipKey: 'box' },
        { id: 'faq_5', question: 'Warranty milegi?', answerScript: '1 Year Sony India official warranty bill ke saath milti hai.', clipKey: 'overview' },
      ],
    },
    {
      id: 'mp_velour_hoodie',
      sku: 'VELVET-Y2K-HOODIE',
      title: 'Y2K Velour Zip Hoodie - Rose',
      category: 'Fashion',
      description: 'Plush heavyweight cotton velour cropped zip hoodie with rhinestone zipper pull.',
      features: ['Heavyweight Velour', 'Rhinestone Zip', 'Cropped Fit', 'Machine Washable'],
      images: [
        'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=700&q=80',
      ],
      productClips: {
        overview: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=800&q=80',
        camera: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80',
        battery: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=800&q=80',
        build: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80',
        box: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=800&q=80',
      },
      top5FAQs: [
        { id: 'faq_1', question: 'Fabric kaisa hai?', answerScript: '380 GSM ultra-soft cotton blend velour hai, andar se warm aur breathable.', clipKey: 'build' },
        { id: 'faq_2', question: 'Wash karne pe color fade hoga?', answerScript: 'Nahi, pre-shrunk reactive dye hai — cold gentle wash me color bilkul nahi nikalta.', clipKey: 'overview' },
        { id: 'faq_3', question: 'Sizes kaunse available hain?', answerScript: 'XS, S, M, L aur XL sabhi sizes ready stock me hain.', clipKey: 'camera' },
        { id: 'faq_4', question: 'Zipper quality kaisi hai?', answerScript: 'Heavy-duty YKK metal zipper hai with pink rhinestone pull.', clipKey: 'build' },
        { id: 'faq_5', question: 'Exchange possible hai?', answerScript: 'Haan, 7 days free size exchange available hai.', clipKey: 'overview' },
      ],
    },
  ];

  const insertMaster = db.prepare(`
    INSERT INTO master_products (id, sku, title, category, description, features_json, images_json, clips_json, faqs_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  masters.forEach((m, idx) => {
    insertMaster.run(
      m.id,
      m.sku,
      m.title,
      m.category,
      m.description,
      JSON.stringify(m.features),
      JSON.stringify(m.images),
      JSON.stringify(m.productClips),
      JSON.stringify(m.top5FAQs),
      now - idx * 10000
    );
  });

  const listings = [
    {
      id: 'lst_1',
      sellerId: 'u_1',
      sellerName: 'Luna Tech & Drops',
      sellerAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&q=80',
      masterProductId: 'mp_iphone16',
      price: 118999,
      stock: 10,
      hasAIAvatar: 1,
      avatarPlan: 'paid',
      avatarId: 'seller_avatar_luna',
    },
    {
      id: 'lst_2',
      sellerId: 'u_1',
      sellerName: 'Luna Kicks',
      sellerAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&q=80',
      masterProductId: 'mp_sakura_low',
      price: 11999,
      stock: 14,
      hasAIAvatar: 1,
      avatarPlan: 'paid',
      avatarId: 'seller_avatar_luna',
    },
    {
      id: 'lst_3',
      sellerId: 'u_2',
      sellerName: 'GlowLab Beauty',
      sellerAvatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=200&q=80',
      masterProductId: 'mp_rose_serum',
      price: 1899,
      stock: 42,
      hasAIAvatar: 1,
      avatarPlan: 'paid',
      avatarId: 'seller_avatar_glow',
    },
    {
      id: 'lst_4',
      sellerId: 'u_3',
      sellerName: 'NeoVault Audio',
      sellerAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&q=80',
      masterProductId: 'mp_sony_xm5',
      price: 24990,
      stock: 7,
      hasAIAvatar: 1,
      avatarPlan: 'free',
      avatarId: 'seller_avatar_neo',
    },
    {
      id: 'lst_5',
      sellerId: 'u_4',
      sellerName: 'Velvet Archive',
      sellerAvatar: 'https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=200&q=80',
      masterProductId: 'mp_velour_hoodie',
      price: 3499,
      stock: 20,
      hasAIAvatar: 1,
      avatarPlan: 'paid',
      avatarId: 'seller_avatar_velvet',
    },
  ];

  const insertListing = db.prepare(`
    INSERT INTO seller_listings (id, seller_id, seller_name, seller_avatar, master_product_id, price, stock, has_ai_avatar, avatar_plan, avatar_id, avatar_faq_videos_json, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  listings.forEach((l, idx) => {
    const faqVideos = {
      faq_1: l.sellerAvatar,
      faq_2: l.sellerAvatar,
      faq_3: l.sellerAvatar,
      faq_4: l.sellerAvatar,
      faq_5: l.sellerAvatar,
    };
    insertListing.run(
      l.id,
      l.sellerId,
      l.sellerName,
      l.sellerAvatar,
      l.masterProductId,
      l.price,
      l.stock,
      l.hasAIAvatar,
      l.avatarPlan,
      l.avatarId,
      JSON.stringify(faqVideos),
      now - idx * 8000
    );
  });
}

seedMasterCatalogIfEmpty();

function hydrateMaster(row) {
  if (!row) return null;
  return {
    _id: row.id,
    id: row.id,
    sku: row.sku,
    title: row.title,
    category: row.category,
    description: row.description,
    features: JSON.parse(row.features_json),
    images: JSON.parse(row.images_json),
    productClips: JSON.parse(row.clips_json),
    top5FAQs: JSON.parse(row.faqs_json),
    createdAt: row.created_at,
  };
}

function hydrateListing(row, masterRow) {
  if (!row) return null;
  return {
    _id: row.id,
    id: row.id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    sellerAvatar: row.seller_avatar,
    masterProductId: hydrateMaster(masterRow),
    price: row.price,
    stock: row.stock,
    hasAIAvatar: Boolean(row.has_ai_avatar),
    avatarPlan: row.avatar_plan,
    avatarId: row.avatar_id,
    avatarVoiceLang: row.avatar_voice_lang || 'hi-IN',
    reviewVideoUrl: row.review_video_url || row.seller_avatar,
    reviewScript: row.review_script || '',
    avatarFAQVideos: JSON.parse(row.avatar_faq_videos_json),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

// Ensure at least one 24/7 AI Live Session exists for instant demo
try {
  const lsCount = db.prepare('SELECT COUNT(*) AS cnt FROM live_sessions').get().cnt;
  if (lsCount === 0) {
    const listings = db.prepare('SELECT * FROM seller_listings WHERE is_active = 1 LIMIT 5').all();
    const playlist = listings.map((l) => {
      const m = db.prepare('SELECT * FROM master_products WHERE id = ?').get(l.master_product_id);
      const clips = m ? JSON.parse(m.clips_json) : {};
      const imgs = m ? JSON.parse(m.images_json) : [];
      return {
        listingId: l.id,
        title: m ? m.title : 'ShopOn Featured Item',
        price: l.price,
        sellerName: l.seller_name,
        reviewVideoUrl: l.review_video_url || l.seller_avatar,
        productClipUrl: clips.overview || imgs[0] || '',
        durationSec: 45,
      };
    });
    const now = Date.now();
    db.prepare(`
      INSERT INTO live_sessions (id, seller_id, status, playlist_json, current_index, current_timestamp_sec, started_at, expires_at, viewer_count)
      VALUES ('live_24x7_demo', 'u_1', 'live_24x7', ?, 0, 0, ?, ?, 142)
    `).run(JSON.stringify(playlist), now, now + 24 * 3600 * 1000);
  }
} catch {}

module.exports = { db, hydrateMaster, hydrateListing };
