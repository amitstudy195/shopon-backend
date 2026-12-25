const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'pinkdrop.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT NOT NULL,
    bio TEXT DEFAULT '',
    followers_count INTEGER DEFAULT 0,
    following_count INTEGER DEFAULT 0,
    rating REAL DEFAULT 5.0,
    wallet_balance REAL DEFAULT 250.0,
    is_verified INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    original_price REAL,
    image_url TEXT NOT NULL,
    rating REAL DEFAULT 4.8,
    sold_count INTEGER DEFAULT 0,
    stock INTEGER DEFAULT 10,
    is_flash_deal INTEGER DEFAULT 0,
    flash_ends_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS video_clips (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    title TEXT NOT NULL,
    caption TEXT NOT NULL,
    video_thumbnail TEXT NOT NULL,
    likes_count INTEGER DEFAULT 0,
    comments_count INTEGER DEFAULT 0,
    shares_count INTEGER DEFAULT 0,
    is_liked INTEGER DEFAULT 0,
    duration_sec INTEGER DEFAULT 15,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS live_streams (
    id TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live',
    viewer_count INTEGER DEFAULT 0,
    scheduled_for INTEGER,
    current_product_id TEXT,
    current_bid REAL DEFAULT 0,
    min_increment REAL DEFAULT 2,
    highest_bidder TEXT,
    auction_ends_at INTEGER,
    is_giveaway_active INTEGER DEFAULT 0,
    giveaway_prize TEXT,
    video_url TEXT
  );

  CREATE TABLE IF NOT EXISTS stream_bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stream_id TEXT NOT NULL,
    bidder_name TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stream_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stream_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    message TEXT NOT NULL,
    is_system INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    selected_variant TEXT DEFAULT 'Standard',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    total_amount REAL NOT NULL,
    discount_amount REAL DEFAULT 0,
    promo_code TEXT,
    status TEXT NOT NULL DEFAULT 'Processing',
    items_json TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_shows (
    stream_id TEXT PRIMARY KEY
  );
`);

function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (row.cnt > 0) return;

  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, display_name, avatar, bio, followers_count, following_count, rating, wallet_balance, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const users = [
    ['u_me', 'pinkbuyer', 'Maya Lin', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80', 'Collector & live-drop enthusiast 💖', 1240, 185, 4.9, 540.00, 1],
    ['u_1', 'kicksbyluna', 'Luna Kicks', 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&q=80', 'Daily deadstock sneaker auctions & mystery boxes', 48200, 120, 4.98, 12400.00, 1],
    ['u_2', 'glowlab', 'GlowLab Beauty', 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=200&q=80', 'Viral K-beauty & pink aesthetic essentials', 91500, 88, 4.95, 8900.00, 1],
    ['u_3', 'retrocards', 'NeoVault Cards', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&q=80', 'Graded slabs, holo pulls & $1 starts!', 33400, 210, 4.92, 6100.00, 1],
    ['u_4', 'velvetvintage', 'Velvet Archive', 'https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=200&q=80', 'Y2K, streetwear & curated designer drops', 27800, 340, 4.89, 4300.00, 0]
  ];
  users.forEach((u) => insertUser.run(...u));

  const insertProduct = db.prepare(`
    INSERT INTO products (id, seller_id, title, description, category, price, original_price, image_url, rating, sold_count, stock, is_flash_deal, flash_ends_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const products = [
    ['p_1', 'u_1', 'Sakura Pink Retro Low', 'Limited edition pastel pink suede & tumbled leather sneaker. Includes extra satin laces.', 'Sneakers', 148.00, 210.00, 'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=600&q=80', 4.9, 412, 14, 1, now + 3600 * 1000 * 5, now - 50000],
    ['p_2', 'u_2', 'Glass Skin Rose Serum', 'Viral peptide & rosewater barrier serum for an instant dewy glow. Full size 50ml.', 'Beauty', 28.00, 42.00, 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=600&q=80', 4.8, 1890, 45, 1, now + 3600 * 1000 * 3, now - 40000],
    ['p_3', 'u_3', 'PSA 10 Holo Collector Slab', 'Authenticated mint condition holographic chase card in UV-protected slab.', 'Collectibles', 89.00, 125.00, 'https://images.unsplash.com/photo-1613771404784-3a5686aa2be3?w=600&q=80', 5.0, 230, 3, 0, null, now - 30000],
    ['p_4', 'u_4', 'Y2K Velour Zip Hoodie - Rose', 'Plush heavyweight cotton velour cropped zip hoodie with rhinestone zipper pull.', 'Fashion', 54.00, 78.00, 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=600&q=80', 4.7, 640, 22, 1, now + 3600 * 1000 * 8, now - 20000],
    ['p_5', 'u_1', 'Mechanical Keycap Set - Blossom', 'PBT dye-sub cherry profile 140-key set in sakura pink and cream.', 'Tech', 44.00, 60.00, 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=600&q=80', 4.9, 518, 19, 0, null, now - 15000],
    ['p_6', 'u_2', 'Velvet Lip Tint Trio', 'Long-wear blurred matte lip tints in Berry, Petal, and Mauve.', 'Beauty', 24.00, 36.00, 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=600&q=80', 4.8, 2410, 60, 1, now + 3600 * 1000 * 2, now - 10000]
  ];
  products.forEach((p) => insertProduct.run(...p));

  const insertClip = db.prepare(`
    INSERT INTO video_clips (id, creator_id, product_id, title, caption, video_thumbnail, likes_count, comments_count, shares_count, is_liked, duration_sec, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const clips = [
    ['v_1', 'u_2', 'p_2', '3-Second Glass Skin Routine', 'This rose peptide serum sold out 3x this week! Tap the pink bag before flash deal ends ✨💖', 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=800&q=80', 14200, 384, 910, 0, 18, now - 30000],
    ['v_2', 'u_1', 'p_1', 'Unboxing Sakura Retro Lows', 'On-foot look + lace swap! Dropping 10 pairs tonight on live auction starting at $1 🔥👟', 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=800&q=80', 9840, 215, 430, 1, 24, now - 20000],
    ['v_3', 'u_4', 'p_4', 'Y2K Pink Velour Fit Check', 'Cozy, cropped, and 30% off in my TikTok-style storefront right now 🌸🛍️', 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80', 6730, 142, 280, 0, 15, now - 10000],
    ['v_4', 'u_3', 'p_3', 'Pulling a PSA 10 Grail Live!', 'Last night we pulled a $400 slab from a $25 mystery pack! Come join tonight’s rip & ship 🎴✨', 'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?w=800&q=80', 5120, 198, 175, 0, 21, now - 5000]
  ];
  clips.forEach((c) => insertClip.run(...c));

  const insertStream = db.prepare(`
    INSERT INTO live_streams (id, host_id, title, category, thumbnail_url, status, viewer_count, scheduled_for, current_product_id, current_bid, min_increment, highest_bidder, auction_ends_at, is_giveaway_active, giveaway_prize)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const streams = [
    ['s_1', 'u_1', '$1 Starts: Pink Sneaker & Streetwear Drop', 'Sneakers', 'https://images.unsplash.com/photo-1552346154-21d32810aba3?w=800&q=80', 'live', 428, null, 'p_1', 64, 5, 'alex_kicks', now + 90 * 1000, 1, 'Free Mystery Sneaker Box'],
    ['s_2', 'u_2', 'K-Beauty Flash Auction + Free Lip Tints', 'Beauty', 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=800&q=80', 'live', 312, null, 'p_2', 18, 2, 'glowqueen', now + 120 * 1000, 1, 'Rose Quartz Gua Sha Set'],
    ['s_3', 'u_3', 'Holo Slabs & Mystery Wheel Spins!', 'Collectibles', 'https://images.unsplash.com/photo-1613771404784-3a5686aa2be3?w=800&q=80', 'live', 195, null, 'p_3', 52, 5, 'cardhunter99', now + 150 * 1000, 0, null],
    ['s_4', 'u_4', 'Y2K Designer & Pink Vintage Vault', 'Fashion', 'https://images.unsplash.com/photo-1483985988655-71728e1935b8?w=800&q=80', 'upcoming', 0, now + 3600 * 1000 * 2, 'p_4', 25, 3, null, null, 1, 'Vintage Pink Shoulder Bag']
  ];
  streams.forEach((s) => insertStream.run(...s));

  const insertChat = db.prepare(`
    INSERT INTO stream_chat (stream_id, sender_name, message, is_system, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const chats = [
    ['s_1', 'System', 'Welcome to Luna Kicks! Anti-snipe +10s is active.', 1, now - 12000],
    ['s_1', 'alex_kicks', 'These Sakura Lows are clean!! 🔥', 0, now - 9000],
    ['s_1', 'mia_style', 'What sizes are left?', 0, now - 5000],
    ['s_2', 'System', 'Giveaway active: Tap Follow to enter!', 1, now - 10000],
    ['s_2', 'glowqueen', 'Ordered 2 serums already 💖', 0, now - 4000],
    ['s_3', 'cardhunter99', 'Spin the wheel!! 🎡', 0, now - 6000]
  ];
  chats.forEach((ch) => insertChat.run(...ch));

  const insertOrder = db.prepare(`
    INSERT INTO orders (id, total_amount, discount_amount, promo_code, status, items_json, shipping_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertOrder.run(
    'ord_1001',
    52.00,
    10.00,
    'PINK10',
    'Shipped',
    JSON.stringify([
      { product_id: 'p_2', title: 'Glass Skin Rose Serum', price: 28.00, quantity: 1, image_url: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=600&q=80' },
      { product_id: 'p_6', title: 'Velvet Lip Tint Trio', price: 24.00, quantity: 1, image_url: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=600&q=80' }
    ]),
    '742 Blossom Ave, Suite 4B, Los Angeles, CA',
    now - 86400 * 1000 * 2
  );
}

seedIfEmpty();

// Ensure video_url column exists on existing pinkdrop.db and populate demo live videos
try {
  db.exec('ALTER TABLE live_streams ADD COLUMN video_url TEXT');
} catch {
  // column already exists
}

const DEMO_VIDEOS = {
  s_1: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  s_2: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
  s_3: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
  s_4: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4',
};
Object.entries(DEMO_VIDEOS).forEach(([id, url]) => {
  db.prepare('UPDATE live_streams SET video_url = ? WHERE id = ? AND (video_url IS NULL OR video_url = \'\')').run(url, id);
});

module.exports = { db };
