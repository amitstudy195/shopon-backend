const express = require('express');
const { db } = require('../db');

// Ensure lightweight Seller Payouts & Admin Moderation tables exist
db.exec(`
  CREATE TABLE IF NOT EXISTS seller_payouts (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_reports (
    id TEXT PRIMARY KEY,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    target_name TEXT NOT NULL,
    reason TEXT NOT NULL,
    reporter TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seller_applications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    category TEXT NOT NULL,
    social_handle TEXT,
    inventory_size TEXT,
    phone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
  );
`);

// Add optional moderation columns safely if not present
const safeAlter = (sql) => {
  try {
    db.exec(sql);
  } catch {
    // column already exists
  }
};
safeAlter(`ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0`);
safeAlter(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
safeAlter(`ALTER TABLE users ADD COLUMN role_code INTEGER NOT NULL DEFAULT 0`);
safeAlter(`ALTER TABLE users ADD COLUMN email TEXT DEFAULT ''`);
safeAlter(`ALTER TABLE users ADD COLUMN password_hash TEXT DEFAULT ''`);
safeAlter(`ALTER TABLE listing_orders ADD COLUMN tracking_code TEXT`);

const reportCount = db.prepare('SELECT COUNT(*) as c FROM admin_reports').get().c;
if (reportCount === 0) {
  const now = Date.now();
  const ins = db.prepare(`
    INSERT INTO admin_reports (id, target_type, target_id, target_name, reason, reporter, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  ins.run('rep_1', 'listing', 'list_1', 'iPhone 16 Pro (256GB)', 'Verify IMEI & seal authenticity before featured pin', '@trust_bot', 'open', now - 3600000);
  ins.run('rep_2', 'stream', 'str_1', 'Midnight Sneaker Grail Auction', 'High bid velocity check — confirm seller stock', '@auto_guard', 'open', now - 1800000);
  ins.run('rep_3', 'user', 'u_me', 'Maya Lin (@pinkbuyer)', 'KYC PAN verification submitted for instant payouts', '@kyc_queue', 'open', now - 900000);
}

function isSuperAdminEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  const envSuper = String(process.env.SUPER_ADMIN_EMAILS || 'amitp5568@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return envSuper.includes(clean);
}

function createSellerAdminRouter(io) {
  const router = express.Router();

  // ---------------- SELLER APPLICATION & WAITLIST ----------------
  router.get('/seller/application-status', (req, res) => {
    const userId = req.query.userId || 'u_me';
    const app = db
      .prepare('SELECT * FROM seller_applications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(userId);
    if (!app) {
      return res.json({ status: 'none', application: null });
    }
    res.json({ status: app.status, application: app });
  });

  router.post('/seller/apply', (req, res) => {
    const {
      userId = 'u_me',
      fullName,
      shopName,
      category = 'Sneakers',
      socialHandle = '',
      inventorySize = '10-50 items',
      phone,
    } = req.body;

    if (!fullName || !shopName || !phone) {
      return res.status(400).json({ error: 'Full name, shop name, and phone are required' });
    }

    const existing = db
      .prepare("SELECT * FROM seller_applications WHERE user_id = ? AND status = 'pending' LIMIT 1")
      .get(userId);
    if (existing) {
      return res.json({ status: 'pending', application: existing });
    }

    const id = `app_${Date.now()}`;
    db.prepare(`
      INSERT INTO seller_applications (
        id, user_id, full_name, shop_name, category, social_handle, inventory_size, phone, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(id, userId, fullName.trim(), shopName.trim(), category, socialHandle.trim(), inventorySize, phone.trim(), Date.now());

    const application = db.prepare('SELECT * FROM seller_applications WHERE id = ?').get(id);
    res.status(201).json({ status: 'pending', application });
  });

  // ---------------- WHATNOT-STYLE SELLER HUB ----------------
  router.get('/seller/hub', (req, res) => {
    const listings = db
      .prepare(`
        SELECT sl.*, mp.title as product_title, mp.category, mp.images_json
        FROM seller_listings sl
        JOIN master_products mp ON mp.id = sl.master_product_id
        ORDER BY sl.created_at DESC
      `)
      .all()
      .map((r) => {
        let thumb = '';
        try {
          thumb = JSON.parse(r.images_json || '[]')[0] || '';
        } catch {}
        return {
          id: r.id,
          title: r.product_title,
          category: r.category,
          price: r.price,
          stock: r.stock,
          hasAIAvatar: Boolean(r.has_ai_avatar),
          avatarId: r.avatar_id,
          isActive: Boolean(r.is_active),
          thumb,
          createdAt: r.created_at,
        };
      });

    const shows = db
      .prepare(`
        SELECT ls.*, u.display_name as seller_name
        FROM live_streams ls
        LEFT JOIN users u ON u.id = ls.host_id
        ORDER BY (ls.status = 'live') DESC, ls.viewer_count DESC
      `)
      .all()
      .map((s) => ({
        ...s,
        thumbnail: s.thumbnail_url,
        is_live: s.status === 'live' ? 1 : 0,
      }));

    const listingOrders = db
      .prepare(`
        SELECT lo.*, sl.master_product_id, mp.title as item_title
        FROM listing_orders lo
        LEFT JOIN seller_listings sl ON sl.id = lo.listing_id
        LEFT JOIN master_products mp ON mp.id = sl.master_product_id
        ORDER BY lo.created_at DESC
      `)
      .all()
      .map((o) => {
        let addr = {};
        try {
          addr = JSON.parse(o.shipping_address_json || '{}');
        } catch {}
        return {
          id: o.id,
          itemTitle: o.item_title || 'ShopOn Item',
          quantity: o.quantity,
          totalAmount: o.total_amount,
          buyerName: addr.name || addr.fullName || 'ShopOn Buyer',
          city: addr.city || 'India',
          paymentStatus: o.payment_status,
          orderStatus: o.order_status,
          trackingCode: o.tracking_code || null,
          createdAt: o.created_at,
        };
      });

    const payouts = db
      .prepare('SELECT * FROM seller_payouts ORDER BY created_at DESC LIMIT 20')
      .all();

    const totalRevenue = listingOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const totalPaidOut = payouts.reduce((s, p) => s + Number(p.amount || 0), 0);
    const availableBalance = Math.max(0, Math.round(totalRevenue * 0.92 - totalPaidOut));
    const pendingOrders = listingOrders.filter(
      (o) => o.orderStatus === 'placed' || o.orderStatus === 'created' || o.orderStatus === 'label_printed'
    ).length;

    const ledger = [
      ...listingOrders.slice(0, 12).map((o) => ({
        id: `led_ord_${o.id}`,
        type: 'sale',
        title: `Sale: ${o.itemTitle}`,
        amount: Math.round(o.totalAmount * 0.92),
        fee: Math.round(o.totalAmount * 0.08),
        status: o.paymentStatus,
        createdAt: o.createdAt,
      })),
      ...payouts.map((p) => ({
        id: p.id,
        type: 'payout',
        title: `Cashout via ${p.method}`,
        amount: -Number(p.amount),
        fee: 0,
        status: p.status,
        createdAt: p.created_at,
      })),
    ].sort((a, b) => b.createdAt - a.createdAt);

    res.json({
      stats: {
        totalRevenue,
        availableBalance,
        pendingPayout: Math.round(totalRevenue * 0.08),
        activeListings: listings.filter((l) => l.isActive).length,
        scheduledShows: shows.length,
        pendingOrders,
        onTimeShipRate: 98.4,
        cancellationFreeRate: 99.1,
        rating: 4.9,
      },
      listings,
      shows,
      orders: listingOrders,
      ledger,
    });
  });

  router.post('/seller/listings/:id/toggle', (req, res) => {
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Listing not found' });
    const nextActive = row.is_active ? 0 : 1;
    db.prepare('UPDATE seller_listings SET is_active = ? WHERE id = ?').run(nextActive, row.id);
    res.json({ id: row.id, isActive: Boolean(nextActive) });
  });

  router.post('/seller/listings/:id/update', (req, res) => {
    const { price, stock } = req.body;
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Listing not found' });
    const nextPrice = price !== undefined ? Number(price) : row.price;
    const nextStock = stock !== undefined ? Number(stock) : row.stock;
    db.prepare('UPDATE seller_listings SET price = ?, stock = ? WHERE id = ?').run(
      nextPrice,
      nextStock,
      row.id
    );
    res.json({ id: row.id, price: nextPrice, stock: nextStock });
  });

  router.post('/seller/orders/:id/status', (req, res) => {
    const { orderStatus } = req.body;
    const row = db.prepare('SELECT * FROM listing_orders WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const tracking =
      row.tracking_code || `SHP${Date.now().toString().slice(-7)}`;
    db.prepare(
      'UPDATE listing_orders SET order_status = ?, tracking_code = ? WHERE id = ?'
    ).run(orderStatus || 'shipped', tracking, row.id);
    res.json({ id: row.id, orderStatus: orderStatus || 'shipped', trackingCode: tracking });
  });

  router.post('/seller/payout', (req, res) => {
    const { amount, method = 'UPI Instant' } = req.body;
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      return res.status(400).json({ error: 'Invalid payout amount' });
    }
    const id = `pay_${Date.now()}`;
    db.prepare(`
      INSERT INTO seller_payouts (id, seller_id, amount, method, status, created_at)
      VALUES (?, 'u_me', ?, ?, 'completed', ?)
    `).run(id, amt, method, Date.now());
    res.status(201).json({ id, amount: amt, method, status: 'completed' });
  });

  router.post('/seller/shows', (req, res) => {
    const { title, category = 'Sneakers', startingBid = 499 } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Show title is required' });
    }
    const id = `str_${Date.now()}`;
    db.prepare(`
      INSERT INTO live_streams (
        id, host_id, title, category, thumbnail_url, status,
        viewer_count, current_bid, min_increment, auction_ends_at
      ) VALUES (?, 'u_me', ?, ?, 'https://images.unsplash.com/photo-1556906781-9a412961c28c?w=800&q=80', 'live', 1, ?, 50, ?)
    `).run(id, title.trim(), category, Number(startingBid) || 499, Date.now() + 3600000);

    const stream = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(id);
    io?.emit('stream:created', stream);
    res.status(201).json({ stream });
  });

  // ---------------- ADMIN CONSOLE ----------------
  router.get('/admin/overview', (_req, res) => {
    const users = db
      .prepare('SELECT id, username, display_name, email, avatar, rating, wallet_balance, is_verified, is_banned, role, role_code FROM users ORDER BY role_code DESC, username ASC')
      .all()
      .map((u) => ({
        ...u,
        is_super_admin: isSuperAdminEmail(u.email),
      }));
    const streams = db
      .prepare(`
        SELECT ls.*, u.display_name as seller_name
        FROM live_streams ls
        LEFT JOIN users u ON u.id = ls.host_id
        ORDER BY (ls.status = 'live') DESC, ls.viewer_count DESC
      `)
      .all()
      .map((s) => ({
        ...s,
        is_live: s.status === 'live' ? 1 : 0,
      }));
    const listings = db
      .prepare(`
        SELECT sl.id, sl.seller_name, sl.price, sl.stock, sl.is_active, sl.has_ai_avatar, mp.title, mp.category
        FROM seller_listings sl
        JOIN master_products mp ON mp.id = sl.master_product_id
        ORDER BY sl.created_at DESC
      `)
      .all();
    const orders = db
      .prepare('SELECT * FROM listing_orders ORDER BY created_at DESC LIMIT 25')
      .all();
    const reports = db
      .prepare('SELECT * FROM admin_reports ORDER BY created_at DESC')
      .all();
    const sellerApplications = db
      .prepare('SELECT * FROM seller_applications ORDER BY created_at DESC')
      .all();

    const gmv = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

    res.json({
      kpis: {
        totalUsers: users.length,
        activeStreams: streams.filter((s) => s.is_live).length,
        totalListings: listings.length,
        totalOrders: orders.length,
        gmv,
        platformCommission: Math.round(gmv * 0.08),
        openReports: reports.filter((r) => r.status === 'open').length,
        pendingApplications: sellerApplications.filter((a) => a.status === 'pending').length,
      },
      users,
      streams,
      listings,
      orders,
      reports,
      sellerApplications,
    });
  });

  router.post('/admin/applications/:id/review', (req, res) => {
    const { decision = 'approved' } = req.body;
    const app = db.prepare('SELECT * FROM seller_applications WHERE id = ?').get(req.params.id);
    if (!app) return res.status(404).json({ error: 'Application not found' });

    const nextStatus = decision === 'rejected' ? 'rejected' : 'approved';
    db.prepare('UPDATE seller_applications SET status = ?, reviewed_at = ? WHERE id = ?').run(
      nextStatus,
      Date.now(),
      app.id
    );

    if (nextStatus === 'approved') {
      db.prepare("UPDATE users SET role = 'seller', is_verified = 1 WHERE id = ?").run(app.user_id);
    }

    const updated = db.prepare('SELECT * FROM seller_applications WHERE id = ?').get(app.id);
    res.json({ application: updated });
  });

  router.post('/admin/users/:id/verify', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    const next = u.is_verified ? 0 : 1;
    db.prepare('UPDATE users SET is_verified = ? WHERE id = ?').run(next, u.id);
    res.json({ id: u.id, is_verified: next });
  });

  router.post('/admin/users/:id/ban', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    if (isSuperAdminEmail(u.email)) {
      return res.status(403).json({ error: 'Super Admin cannot be banned!' });
    }
    const next = u.is_banned ? 0 : 1;
    db.prepare('UPDATE users SET is_banned = ? WHERE id = ?').run(next, u.id);
    res.json({ id: u.id, is_banned: next });
  });

  router.post('/admin/streams/:id/toggle', (req, res) => {
    const s = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(req.params.id);
    if (!s) return res.status(404).json({ error: 'Stream not found' });
    const nextStatus = s.status === 'live' ? 'ended' : 'live';
    db.prepare('UPDATE live_streams SET status = ? WHERE id = ?').run(nextStatus, s.id);
    if (nextStatus === 'ended') {
      io?.emit('stream:ended', { streamId: s.id, status: 'ended', reason: 'Ended by ShopOn Admin' });
    } else {
      const updated = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(s.id);
      io?.emit('stream:created', updated);
    }
    res.json({ id: s.id, is_live: nextStatus === 'live' ? 1 : 0, status: nextStatus });
  });

  router.post('/admin/listings/:id/moderate', (req, res) => {
    const row = db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Listing not found' });
    const next = row.is_active ? 0 : 1;
    db.prepare('UPDATE seller_listings SET is_active = ? WHERE id = ?').run(next, row.id);
    res.json({ id: row.id, is_active: next });
  });

  router.post('/admin/reports/:id/resolve', (req, res) => {
    const { status = 'resolved' } = req.body;
    const rep = db.prepare('SELECT * FROM admin_reports WHERE id = ?').get(req.params.id);
    if (!rep) return res.status(404).json({ error: 'Report not found' });
    db.prepare('UPDATE admin_reports SET status = ? WHERE id = ?').run(status, rep.id);
    res.json({ id: rep.id, status });
  });

  return router;
}

module.exports = { createSellerAdminRouter };
