const path = require('path');
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch {
  // .env optional
}

const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server: SocketIOServer } = require('socket.io');
const { WebSocketServer } = require('ws');
const { db } = require('./db');
const { createCatalogRouter } = require('./routes/catalogRoutes');
const { createSellerAdminRouter } = require('./routes/sellerAdminRoutes');
const { createSellerHubPhaseARouter } = require('./routes/sellerHubPhaseARoutes');
const { createNotificationRouter } = require('./routes/notificationRoutes');
const { createGeoRouter } = require('./routes/geoRoutes');
const { createImporterRouter } = require('./routes/importerRoutes');
const { initMongoSync, syncAllToMongo, getMongoStatus } = require('./services/mongoSync');
const { setNotificationIO, sendNotification } = require('./services/notificationService');
const { configureLiveSockets } = require('./sockets/liveHandler');
const { GENERATED_DIR } = require('./services/avatarMedia');
const {
  brotliAndGzipMiddleware,
  attachAuthContext,
  securityHeaders,
} = require('./middleware/security');

const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(brotliAndGzipMiddleware);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(attachAuthContext);
app.use('/generated', express.static(GENERATED_DIR));
app.use('/avatars', express.static(path.join(__dirname, 'assets', 'avatars')));

app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'ShopOn Backend', status: 'running' });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, mongo: getMongoStatus() });
});

app.get('/api/db/status', (_req, res) => {
  res.json({ ok: true, mongo: getMongoStatus() });
});

const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*' } });
const wss = new WebSocketServer({ server, path: '/ws' });

const { router: catalogRouter, resolveThreeTierAnswer } = createCatalogRouter(io);
app.use('/api', catalogRouter);
app.use('/api', createSellerAdminRouter(io));
app.use('/api', createSellerHubPhaseARouter(io));
app.use('/api', createNotificationRouter());
app.use('/api', createGeoRouter());
app.use('/api', createImporterRouter(io));
setNotificationIO(io);
configureLiveSockets(io, resolveThreeTierAnswer);

// Map<WebSocket, { streamId?: string }>
const clients = new Map();

function broadcastToStream(streamId, payload) {
  const data = JSON.stringify(payload);
  for (const [ws, meta] of clients.entries()) {
    if (ws.readyState === 1 && (!meta.streamId || meta.streamId === streamId)) {
      ws.send(data);
    }
  }
}

wss.on('connection', (ws) => {
  clients.set(ws, {});
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'subscribe' && msg.streamId) {
        clients.set(ws, { streamId: msg.streamId });
      }
    } catch {
      // Ignore malformed messages
    }
  });
  ws.on('close', () => {
    clients.delete(ws);
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, app: 'ShopOn', timestamp: Date.now() });
});

// Shoppable Short-Video Feed (TikTok Shop style)
app.get('/api/feed', (req, res) => {
  const clips = db.prepare(`
    SELECT v.*,
      u.username AS creator_username,
      u.display_name AS creator_name,
      u.avatar AS creator_avatar,
      u.is_verified AS creator_verified,
      p.title AS product_title,
      p.price AS product_price,
      p.original_price AS product_original_price,
      p.image_url AS product_image,
      p.category AS product_category,
      p.rating AS product_rating,
      p.sold_count AS product_sold
    FROM video_clips v
    JOIN users u ON v.creator_id = u.id
    JOIN products p ON v.product_id = p.id
    ORDER BY v.created_at DESC
  `).all();
  res.json({ clips });
});

app.post('/api/feed/:id/like', (req, res) => {
  const clip = db.prepare('SELECT * FROM video_clips WHERE id = ?').get(req.params.id);
  if (!clip) return res.status(404).json({ error: 'Clip not found' });

  const nextLiked = clip.is_liked ? 0 : 1;
  const nextCount = clip.likes_count + (nextLiked ? 1 : -1);
  db.prepare('UPDATE video_clips SET is_liked = ?, likes_count = ? WHERE id = ?')
    .run(nextLiked, nextCount, clip.id);

  res.json({ id: clip.id, is_liked: nextLiked, likes_count: nextCount });
});

// Live Streams & Upcoming Shows (Whatnot style)
app.get('/api/streams', (req, res) => {
  const category = req.query.category;
  let query = `
    SELECT s.*,
      u.username AS host_username,
      u.display_name AS host_name,
      u.avatar AS host_avatar,
      u.rating AS host_rating,
      u.is_verified AS host_verified,
      p.title AS product_title,
      p.price AS product_buy_now_price,
      p.image_url AS product_image,
      EXISTS(SELECT 1 FROM saved_shows ss WHERE ss.stream_id = s.id) AS is_saved
    FROM live_streams s
    JOIN users u ON s.host_id = u.id
    LEFT JOIN products p ON s.current_product_id = p.id
  `;
  const params = [];
  if (category && category !== 'All') {
    query += ' WHERE s.category = ?';
    params.push(category);
  }
  query += " ORDER BY CASE WHEN s.status = 'live' THEN 0 ELSE 1 END, s.viewer_count DESC";

  const streams = db.prepare(query).all(...params);
  res.json({ streams });
});

app.get('/api/streams/:id', (req, res) => {
  const stream = db.prepare(`
    SELECT s.*,
      u.username AS host_username,
      u.display_name AS host_name,
      u.avatar AS host_avatar,
      u.rating AS host_rating,
      u.is_verified AS host_verified,
      p.title AS product_title,
      p.description AS product_description,
      p.price AS product_buy_now_price,
      p.image_url AS product_image,
      EXISTS(SELECT 1 FROM saved_shows ss WHERE ss.stream_id = s.id) AS is_saved
    FROM live_streams s
    JOIN users u ON s.host_id = u.id
    LEFT JOIN products p ON s.current_product_id = p.id
    WHERE s.id = ?
  `).get(req.params.id);

  if (!stream) return res.status(404).json({ error: 'Stream not found' });

  // Refresh expired auction timer automatically for continuous demo play
  if (stream.status === 'live' && (!stream.auction_ends_at || stream.auction_ends_at < Date.now())) {
    const newEnd = Date.now() + 90 * 1000;
    db.prepare('UPDATE live_streams SET auction_ends_at = ? WHERE id = ?').run(newEnd, stream.id);
    stream.auction_ends_at = newEnd;
  }

  const chat = db.prepare('SELECT * FROM stream_chat WHERE stream_id = ? ORDER BY id DESC LIMIT 40').all(stream.id).reverse();
  const bids = db.prepare('SELECT * FROM stream_bids WHERE stream_id = ? ORDER BY id DESC LIMIT 10').all(stream.id);

  res.json({ stream, chat, bids });
});

app.post('/api/streams/:id/bid', (req, res) => {
  const { amount, bidderName = 'Maya Lin (@pinkbuyer)' } = req.body;
  const stream = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(req.params.id);
  if (!stream) return res.status(404).json({ error: 'Stream not found' });

  const minAllowed = stream.current_bid + stream.min_increment;
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount < minAllowed) {
    return res.status(400).json({ error: `Bid must be at least $${minAllowed}` });
  }

  const now = Date.now();
  let endsAt = stream.auction_ends_at || now + 60000;
  let extended = false;
  // Whatnot-style anti-snipe: extend +10s if bid arrives in final 10s
  if (endsAt - now < 10000) {
    endsAt = now + 15000;
    extended = true;
  }

  db.prepare('UPDATE live_streams SET current_bid = ?, highest_bidder = ?, auction_ends_at = ? WHERE id = ?')
    .run(numericAmount, bidderName, endsAt, stream.id);

  db.prepare('INSERT INTO stream_bids (stream_id, bidder_name, amount, created_at) VALUES (?, ?, ?, ?)')
    .run(stream.id, bidderName, numericAmount, now);

  const sysMsg = `${bidderName} bid $${numericAmount}!${extended ? ' (+15s anti-snipe)' : ''}`;
  const chatRes = db.prepare('INSERT INTO stream_chat (stream_id, sender_name, message, is_system, created_at) VALUES (?, ?, ?, 1, ?)')
    .run(stream.id, 'Auction', sysMsg, now);

  const payload = {
    type: 'bid_update',
    streamId: stream.id,
    current_bid: numericAmount,
    highest_bidder: bidderName,
    auction_ends_at: endsAt,
    extended,
    systemMessage: {
      id: Number(chatRes.lastInsertRowid),
      stream_id: stream.id,
      sender_name: 'Auction',
      message: sysMsg,
      is_system: 1,
      created_at: now
    }
  };
  broadcastToStream(stream.id, payload);
  res.json(payload);
});

app.post('/api/streams/:id/chat', (req, res) => {
  const { message, senderName = 'pinkbuyer' } = req.body;
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message required' });

  const now = Date.now();
  const info = db.prepare('INSERT INTO stream_chat (stream_id, sender_name, message, is_system, created_at) VALUES (?, ?, ?, 0, ?)')
    .run(req.params.id, senderName, message.trim(), now);

  const chatMsg = {
    id: Number(info.lastInsertRowid),
    stream_id: req.params.id,
    sender_name: senderName,
    message: message.trim(),
    is_system: 0,
    created_at: now
  };
  broadcastToStream(req.params.id, { type: 'chat_message', streamId: req.params.id, chatMessage: chatMsg });
  res.json({ chatMessage: chatMsg });
});

app.post('/api/streams/:id/save', (req, res) => {
  const existing = db.prepare('SELECT 1 FROM saved_shows WHERE stream_id = ?').get(req.params.id);
  if (existing) {
    db.prepare('DELETE FROM saved_shows WHERE stream_id = ?').run(req.params.id);
    return res.json({ is_saved: 0 });
  }
  db.prepare('INSERT INTO saved_shows (stream_id) VALUES (?)').run(req.params.id);
  res.json({ is_saved: 1 });
});

// Create a new live show (Creator Studio)
app.post('/api/streams', (req, res) => {
  const { title, category = 'Fashion', startingBid = 5, productId = 'p_4' } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Title is required' });

  const id = `s_${Date.now()}`;
  const now = Date.now();
  db.prepare(`
    INSERT INTO live_streams (id, host_id, title, category, thumbnail_url, status, viewer_count, current_product_id, current_bid, min_increment, highest_bidder, auction_ends_at, is_giveaway_active, giveaway_prize)
    VALUES (?, 'u_me', ?, ?, 'https://images.unsplash.com/photo-1483985988655-71728e1935b8?w=800&q=80', 'live', 18, ?, ?, 2, NULL, ?, 1, 'ShopOn Mystery Gift')
  `).run(id, title.trim(), category, productId, Number(startingBid) || 5, now + 120 * 1000);

  db.prepare('INSERT INTO stream_chat (stream_id, sender_name, message, is_system, created_at) VALUES (?, ?, ?, 1, ?)')
    .run(id, 'System', 'Your live show is now ON AIR! 💖', now);

  const created = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(id);
  res.status(201).json({ stream: created });
});

// Products & Marketplace (TikTok Shop + Whatnot Buy-It-Now)
app.get('/api/products', (req, res) => {
  const { category, q, flash } = req.query;
  let query = `
    SELECT p.*, u.username AS seller_username, u.display_name AS seller_name, u.avatar AS seller_avatar
    FROM products p
    JOIN users u ON p.seller_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (category && category !== 'All') {
    query += ' AND p.category = ?';
    params.push(category);
  }
  if (q && q.trim()) {
    query += ' AND (LOWER(p.title) LIKE ? OR LOWER(p.description) LIKE ?)';
    const like = `%${q.trim().toLowerCase()}%`;
    params.push(like, like);
  }
  if (flash === '1') {
    query += ' AND p.is_flash_deal = 1';
  }
  query += ' ORDER BY p.created_at DESC';

  const products = db.prepare(query).all(...params);
  res.json({ products });
});

app.post('/api/products', (req, res) => {
  const { title, description = 'Listed via ShopOn Studio', category = 'Fashion', price, original_price } = req.body;
  if (!title || !price) return res.status(400).json({ error: 'Title and price are required' });

  const id = `p_${Date.now()}`;
  const now = Date.now();
  db.prepare(`
    INSERT INTO products (id, seller_id, title, description, category, price, original_price, image_url, rating, sold_count, stock, is_flash_deal, created_at)
    VALUES (?, 'u_me', ?, ?, ?, ?, ?, 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=600&q=80', 5.0, 0, 10, 0, ?)
  `).run(id, title.trim(), description.trim(), category, Number(price), original_price ? Number(original_price) : null, now);

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.status(201).json({ product });
});

// Cart & Checkout
app.get('/api/cart', (req, res) => {
  const items = db.prepare(`
    SELECT c.*, p.title, p.price, p.original_price, p.image_url, p.category, u.display_name AS seller_name
    FROM cart_items c
    JOIN products p ON c.product_id = p.id
    JOIN users u ON p.seller_id = u.id
    ORDER BY c.created_at DESC
  `).all();
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  res.json({ items, subtotal });
});

app.post('/api/cart', (req, res) => {
  const { productId, quantity = 1, variant = 'Standard' } = req.body;
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const existing = db.prepare('SELECT * FROM cart_items WHERE product_id = ? AND selected_variant = ?').get(productId, variant);
  if (existing) {
    db.prepare('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?').run(Number(quantity), existing.id);
  } else {
    db.prepare('INSERT INTO cart_items (id, product_id, quantity, selected_variant, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(`ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, productId, Number(quantity), variant, Date.now());
  }

  const countRow = db.prepare('SELECT COALESCE(SUM(quantity), 0) AS count FROM cart_items').get();
  res.json({ ok: true, cartCount: countRow.count });
});

app.patch('/api/cart/:id', (req, res) => {
  const { quantity } = req.body;
  if (quantity <= 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(req.params.id);
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(Number(quantity), req.params.id);
  }
  res.json({ ok: true });
});

app.delete('/api/cart/:id', (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/orders', (req, res) => {
  const { promoCode = '', shippingAddress = '742 Blossom Ave, Los Angeles, CA' } = req.body;
  const items = db.prepare(`
    SELECT c.*, p.title, p.price, p.image_url
    FROM cart_items c
    JOIN products p ON c.product_id = p.id
  `).all();

  if (items.length === 0) return res.status(400).json({ error: 'Your cart is empty' });

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const code = promoCode.trim().toUpperCase();
  let discount = 0;
  if (code === 'PINK10') discount = Math.min(10, subtotal * 0.25);
  else if (code === 'DROP20') discount = subtotal * 0.20;

  const total = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const id = `ord_${Date.now().toString().slice(-6)}`;

  db.prepare(`
    INSERT INTO orders (id, total_amount, discount_amount, promo_code, status, items_json, shipping_address, created_at)
    VALUES (?, ?, ?, ?, 'Processing', ?, ?, ?)
  `).run(id, total, Number(discount.toFixed(2)), code || null, JSON.stringify(items), shippingAddress, Date.now());

  db.prepare('DELETE FROM cart_items').run();

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  sendNotification({
    userId: req.body?.buyerId || 'u_me',
    category: 'purchases',
    title: '🛍️ Order Confirmed!',
    body: `Order #${id} placed for ₹${total.toFixed(0)}. Tap to track your order.`,
    data: { orderId: id, screen: 'activity' },
    channelId: 'orders',
  }).catch(() => {});
  res.status(201).json({ order });
});

app.get('/api/orders', (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map((o) => ({
    ...o,
    items: JSON.parse(o.items_json)
  }));
  res.json({ orders });
});

app.get('/api/profile', (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = 'u_me'").get();
  const ordersCount = db.prepare('SELECT COUNT(*) AS cnt FROM orders').get().cnt;
  const savedCount = db.prepare('SELECT COUNT(*) AS cnt FROM saved_shows').get().cnt;
  const myListings = db.prepare("SELECT * FROM products WHERE seller_id = 'u_me' ORDER BY created_at DESC").all();
  res.json({ user, ordersCount, savedCount, myListings });
});

const PORT = process.env.PORT || 4000;
initMongoSync()
  .catch(() => {})
  .finally(() => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`ShopOn backend running at http://localhost:${PORT}`);
    });
  });

process.on('SIGTERM', async () => {
  await syncAllToMongo().catch(() => {});
  process.exit(0);
});
