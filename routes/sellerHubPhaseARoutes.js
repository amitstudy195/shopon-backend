const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { db } = require('../db');
const MongoUser = require('../models/User');
const {
  hashPassword,
  verifyPassword,
  setSecureSessionCookie,
  requireRole,
} = require('../middleware/security');
const { sendPasswordResetEmail } = require('../services/emailService');

function hashResetCode(code) {
  return crypto.createHash('sha256').update(String(code).trim()).digest('hex');
}

function generateResetCode() {
  return String(Math.floor(100000 + crypto.randomInt(0, 900000)));
}

// Phase A ShopOn Seller Hub + Seller Invite Schema
db.exec(`
  CREATE TABLE IF NOT EXISTS seller_invites (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    created_by TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    category TEXT DEFAULT 'Sneakers',
    expires_at INTEGER NOT NULL,
    max_uses INTEGER NOT NULL DEFAULT 5,
    uses INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'created',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seller_applications_v2 (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    invite_id TEXT,
    shop_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    city TEXT,
    state TEXT,
    categories TEXT,
    sells_what TEXT,
    social_links TEXT,
    payout_upi TEXT,
    return_address TEXT,
    status TEXT NOT NULL DEFAULT 'applied',
    reject_reason TEXT,
    reviewed_by TEXT,
    reviewed_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_otps (
    id TEXT PRIMARY KEY,
    target TEXT NOT NULL,
    channel TEXT NOT NULL,
    purpose TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sellers (
    user_id TEXT PRIMARY KEY,
    shop_name TEXT NOT NULL,
    logo TEXT,
    banner TEXT,
    rating REAL NOT NULL DEFAULT 5.0,
    health_score INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'active',
    commission_pct REAL NOT NULL DEFAULT 8.0,
    vacation_mode INTEGER NOT NULL DEFAULT 0,
    payout_upi TEXT,
    return_address TEXT,
    shipping_mode TEXT NOT NULL DEFAULT 'buyer_pays',
    shipping_flat REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipping_profiles (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    name TEXT NOT NULL,
    weight_g INTEGER NOT NULL DEFAULT 500,
    length_cm INTEGER NOT NULL DEFAULT 20,
    width_cm INTEGER NOT NULL DEFAULT 15,
    height_cm INTEGER NOT NULL DEFAULT 10,
    max_items_per_box INTEGER NOT NULL DEFAULT 5,
    fragile INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shows (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    title TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    thumbnail TEXT,
    video_preview TEXT,
    category TEXT NOT NULL DEFAULT 'Sneakers',
    format TEXT NOT NULL DEFAULT 'Auction',
    shipping_mode TEXT NOT NULL DEFAULT 'buyer_pays',
    shipping_flat REAL NOT NULL DEFAULT 0,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'upcoming',
    promote_type TEXT,
    promote_budget REAL DEFAULT 0,
    viewer_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS show_bookmarks (
    show_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (show_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS show_moderators (
    show_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (show_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS hub_listings (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    show_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    photos_json TEXT DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'Sneakers',
    sales_type TEXT NOT NULL DEFAULT 'buy_now',
    start_bid REAL DEFAULT 0,
    price REAL NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 1,
    shipping_profile_id TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    amount REAL NOT NULL,
    counter_amount REAL,
    counter_message TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hub_orders (
    id TEXT PRIMARY KEY,
    buyer_id TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'marketplace',
    items_json TEXT NOT NULL,
    subtotal REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    commission REAL NOT NULL DEFAULT 0,
    shipping_charged REAL NOT NULL DEFAULT 0,
    payout_amount REAL NOT NULL DEFAULT 0,
    payout_status TEXT NOT NULL DEFAULT 'pending',
    fulfillment_status TEXT NOT NULL DEFAULT 'pending',
    coupon_code TEXT,
    buyer_name TEXT,
    shipping_address TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    order_ids_json TEXT NOT NULL,
    weight_g INTEGER NOT NULL DEFAULT 500,
    dimensions TEXT NOT NULL DEFAULT '20x15x10 cm',
    label_url TEXT,
    tracking_id TEXT,
    status TEXT NOT NULL DEFAULT 'unfulfilled',
    adjustments_used INTEGER NOT NULL DEFAULT 0,
    ship_by INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL DEFAULT 'percent',
    value REAL NOT NULL,
    min_order REAL NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    usage_limit INTEGER NOT NULL DEFAULT 100,
    used_count INTEGER NOT NULL DEFAULT 0,
    show_id TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS referrals (
    id TEXT PRIMARY KEY,
    inviter_id TEXT NOT NULL,
    invitee_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'seller',
    status TEXT NOT NULL DEFAULT 'joined',
    credit_amount REAL NOT NULL DEFAULT 250,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seller_follows (
    seller_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (seller_id, buyer_id)
  );

  CREATE TABLE IF NOT EXISTS seller_ratings (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    buyer_name TEXT NOT NULL DEFAULT 'ShopOn Buyer',
    stars INTEGER NOT NULL,
    comment TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );
`);

function isSuperAdminEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  const envSuper = String(process.env.SUPER_ADMIN_EMAILS || 'amitp5568@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return envSuper.includes(clean);
}

function isAdminEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  if (isSuperAdminEmail(clean)) return true;
  const envAdmins = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return envAdmins.includes(clean);
}

async function syncMongoUserRole(uid, email, displayName, roleCode) {
  try {
    if (mongoose.connection.readyState === 1) {
      await MongoUser.findOneAndUpdate(
        { uid },
        {
          $set: {
            email: String(email || '').toLowerCase(),
            displayName: displayName || '',
            roleCode,
            isVerified: roleCode > 0,
          },
        },
        { upsert: true }
      );
    }
  } catch {
    // Mongo optional when running SQLite-only
  }
}

function getSellerStatus(userId) {
  const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(userId);
  if (seller) {
    return { state: seller.status, seller };
  }
  const app = db
    .prepare('SELECT * FROM seller_applications_v2 WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(userId);
  if (app) {
    return { state: app.status, application: app, seller: null };
  }
  return { state: 'none', seller: null, application: null };
}

function requireActiveSeller(req, res, next) {
  const userId = req.body?.sellerId || req.query?.sellerId || req.headers['x-user-id'] || 'u_me';
  const info = getSellerStatus(userId);
  if (!info.seller || info.seller.status !== 'active') {
    const reason =
      info.seller?.status === 'suspended'
        ? 'Your seller account is suspended by Admin.'
        : info.state === 'applied'
        ? 'Your seller application is under Admin review.'
        : info.state === 'rejected'
        ? `Your seller application was rejected: ${info.application?.reject_reason || 'Please re-apply'}`
        : 'Only approved active sellers can perform this action. Please apply via Seller Invite.';
    return res.status(403).json({ error: reason, sellerState: info.state });
  }
  req.seller = info.seller;
  req.sellerId = userId;
  next();
}

function createOrBundleShipment(sellerId, buyerId, orderId, weightG = 500) {
  const existing = db
    .prepare(
      "SELECT * FROM shipments WHERE seller_id = ? AND buyer_id = ? AND status = 'unfulfilled' ORDER BY created_at DESC LIMIT 1"
    )
    .get(sellerId, buyerId);

  if (existing) {
    let ids = [];
    try {
      ids = JSON.parse(existing.order_ids_json || '[]');
    } catch {}
    if (!ids.includes(orderId)) ids.push(orderId);
    const newWeight = Number(existing.weight_g || 500) + Number(weightG || 500);
    db.prepare('UPDATE shipments SET order_ids_json = ?, weight_g = ? WHERE id = ?').run(
      JSON.stringify(ids),
      newWeight,
      existing.id
    );
    return existing.id;
  }

  const shipId = `shp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const twoBizDays = Date.now() + 2 * 24 * 3600 * 1000;
  db.prepare(`
    INSERT INTO shipments (id, seller_id, buyer_id, order_ids_json, weight_g, dimensions, status, ship_by, created_at)
    VALUES (?, ?, ?, ?, ?, '22x16x10 cm', 'unfulfilled', ?, ?)
  `).run(shipId, sellerId, buyerId, JSON.stringify([orderId]), weightG, twoBizDays, Date.now());
  return shipId;
}

function completeReferralIfFirstSale(sellerId) {
  const ref = db
    .prepare("SELECT * FROM referrals WHERE invitee_id = ? AND type = 'seller' AND status != 'completed' LIMIT 1")
    .get(sellerId);
  if (!ref) return;
  db.prepare("UPDATE referrals SET status = 'completed' WHERE id = ?").run(ref.id);
  db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
    ref.credit_amount,
    ref.inviter_id
  );
  db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
    ref.credit_amount,
    ref.invitee_id
  );
}

function createSellerHubPhaseARouter(io) {
  const router = express.Router();

  // ---------------- 0. AUTH USER SYNC & ROLE CODE (0=User, 1=Admin, 2=Seller) ----------------
  router.post('/auth/sync-user', async (req, res) => {
    const { uid, email = '', displayName = '' } = req.body;
    if (!uid) return res.status(400).json({ error: 'uid required' });
    const cleanEmail = String(email || '').trim().toLowerCase();
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    const adminByEnv = isAdminEmail(cleanEmail);

    if (!existing) {
      const roleCode = adminByEnv ? 1 : 0;
      const roleName = roleCode === 1 ? 'admin' : 'user';
      const baseUsername = (cleanEmail.split('@')[0] || uid).replace(/[^a-zA-Z0-9_]/g, '') || uid;
      const dup = db.prepare('SELECT 1 FROM users WHERE username = ?').get(baseUsername);
      const username = dup ? `${baseUsername}_${uid.slice(-5)}` : baseUsername;
      db.prepare(`
        INSERT INTO users (id, username, display_name, email, avatar, bio, followers_count, following_count, rating, wallet_balance, is_verified, role, role_code)
        VALUES (?, ?, ?, ?, '', '', 0, 0, 5.0, 0, ?, ?, ?)
      `).run(uid, username, displayName || username, cleanEmail, roleCode > 0 ? 1 : 0, roleName, roleCode);
      await syncMongoUserRole(uid, cleanEmail, displayName, roleCode);
      const token = setSecureSessionCookie(res, { uid, email: cleanEmail, roleCode });
      return res.json({ uid, roleCode, roleName, token });
    }

    let nextRoleCode = Number(existing.role_code || 0);
    if (adminByEnv && nextRoleCode !== 1) nextRoleCode = 1;
    const nextRoleName = nextRoleCode === 1 ? 'admin' : nextRoleCode === 2 ? 'seller' : 'user';
    db.prepare('UPDATE users SET email = ?, display_name = COALESCE(NULLIF(?, \'\'), display_name), role_code = ?, role = ? WHERE id = ?').run(
      cleanEmail || existing.email,
      displayName,
      nextRoleCode,
      nextRoleName,
      uid
    );
    await syncMongoUserRole(uid, cleanEmail || existing.email, displayName || existing.display_name, nextRoleCode);
    const token = setSecureSessionCookie(res, { uid, email: cleanEmail || existing.email, roleCode: nextRoleCode });
    res.json({ uid, roleCode: nextRoleCode, roleName: nextRoleName, token });
  });

  // Argon2id Register & Login with httpOnly Secure Cookie
  router.post('/auth/register', async (req, res) => {
    const { email, password, displayName = '' } = req.body;
    if (!email || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Valid email and password (min 6 chars) required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    const uid = `u_${Date.now()}`;
    const roleCode = isAdminEmail(cleanEmail) ? 1 : 0;
    const roleName = roleCode === 1 ? 'admin' : 'user';
    const baseU = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || uid;
    const dup = db.prepare('SELECT 1 FROM users WHERE username = ?').get(baseU);
    const username = dup ? `${baseU}_${uid.slice(-4)}` : baseU;
    const passwordHash = await hashPassword(password);

    db.prepare(`
      INSERT INTO users (id, username, display_name, email, password_hash, avatar, bio, followers_count, following_count, rating, wallet_balance, is_verified, role, role_code)
      VALUES (?, ?, ?, ?, ?, '', '', 0, 0, 5.0, 0, ?, ?, ?)
    `).run(uid, username, displayName || username, cleanEmail, passwordHash, roleCode > 0 ? 1 : 0, roleName, roleCode);

    const token = setSecureSessionCookie(res, { uid, email: cleanEmail, roleCode });
    res.status(201).json({
      uid,
      email: cleanEmail,
      displayName: displayName || username,
      username,
      roleCode,
      roleName,
      token,
    });
  });

  router.post('/auth/login', async (req, res) => {
    const { email, password } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'No account found with this email. Please Sign Up first.' });
    }
    if (!user.password_hash || !(await verifyPassword(user.password_hash, password))) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }
    if (user.is_banned) {
      return res.status(403).json({ error: 'Account is suspended' });
    }
    const roleCode = Number(user.role_code || 0);
    const roleName = roleCode === 1 ? 'admin' : roleCode === 2 ? 'seller' : 'user';
    const token = setSecureSessionCookie(res, { uid: user.id, email: cleanEmail, roleCode });
    res.json({
      uid: user.id,
      email: cleanEmail,
      displayName: user.display_name || user.username,
      username: user.username,
      phone: user.phone || '',
      roleCode,
      roleName,
      token,
    });
  });

  router.post('/auth/forgot-password', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Please enter your email address.' });
    }
    const user = db.prepare('SELECT id, email, display_name, username FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'No account found with this email. Please Sign Up first.' });
    }

    const otp = generateResetCode();
    const now = Date.now();
    const expiresAt = now + 10 * 60 * 1000;
    db.prepare(`
      INSERT INTO auth_otps (id, target, channel, purpose, otp_hash, expires_at, attempts, used, created_at)
      VALUES (?, ?, 'email_reset', 'reset_password', ?, ?, 0, 0, ?)
    `).run(`otp_${now}_${crypto.randomInt(100, 999)}`, cleanEmail, hashResetCode(otp), expiresAt, now);

    try {
      await sendPasswordResetEmail(cleanEmail, otp, user.display_name || user.username);
      return res.json({
        ok: true,
        message: `Password reset code sent to ${cleanEmail}. Check your inbox or spam folder.`,
      });
    } catch (err) {
      db.prepare('UPDATE auth_otps SET used = 1 WHERE target = ? AND otp_hash = ?').run(
        cleanEmail,
        hashResetCode(otp)
      );
      return res.status(err.statusCode || 500).json({
        error: err.message || 'Failed to send reset email.',
      });
    }
  });

  router.post('/auth/reset-password', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!cleanEmail || !otp || newPassword.length < 6) {
      return res.status(400).json({ error: 'Email, 6-digit code, and new password (min 6 chars) are required.' });
    }

    const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'No account found with this email.' });
    }

    const record = db.prepare(`
      SELECT * FROM auth_otps
      WHERE target = ? AND channel = 'email_reset' AND purpose = 'reset_password' AND used = 0
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail);

    if (!record || Date.now() > record.expires_at) {
      return res.status(400).json({ error: 'Reset code expired or not requested. Please request a new code.' });
    }
    if (record.attempts >= 5) {
      return res.status(429).json({ error: 'Too many invalid attempts. Request a new code.' });
    }
    if (record.otp_hash !== hashResetCode(otp)) {
      db.prepare('UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?').run(record.id);
      return res.status(400).json({ error: 'Invalid reset code. Please check and try again.' });
    }

    const passwordHash = await hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, user.id);
    db.prepare('UPDATE auth_otps SET used = 1 WHERE id = ?').run(record.id);

    res.json({ ok: true, message: 'Password updated successfully. You can now Log In.' });
  });

  router.get('/auth/me', requireRole('user', 'seller', 'admin', 'super_admin'), (req, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------- 1. INVITE & ONBOARDING ----------------
  router.get('/seller/onboarding-state', (req, res) => {
    const userId = req.query.userId || 'u_me';
    const email = req.query.email || '';
    const dbUser = db.prepare('SELECT role_code, role, email FROM users WHERE id = ?').get(userId);
    const roleCode = dbUser ? Number(dbUser.role_code || 0) : 0;
    const isSuperAdmin = isSuperAdminEmail(email) || isSuperAdminEmail(dbUser?.email);
    const isAdmin = isSuperAdmin || roleCode === 1 || isAdminEmail(email) || isAdminEmail(dbUser?.email);
    if (isAdmin) {
      return res.json({
        state: 'admin',
        roleCode: 1,
        isAdmin: true,
        isSuperAdmin,
        seller: null,
        application: null,
        checklist: null,
      });
    }
    const info = getSellerStatus(userId);
    if (roleCode === 2 && (!info.seller || info.seller.status !== 'active')) {
      db.prepare(`
        INSERT INTO sellers (user_id, shop_name, status, created_at)
        VALUES (?, ?, 'active', ?)
        ON CONFLICT(user_id) DO UPDATE SET status = 'active'
      `).run(userId, 'ShopOn Seller', Date.now());
    }
    const refreshed = getSellerStatus(userId);
    let checklist = null;
    if (refreshed.seller && refreshed.seller.status === 'active') {
      const profiles = db.prepare('SELECT COUNT(*) as c FROM shipping_profiles WHERE seller_id = ?').get(userId).c;
      const listings = db.prepare('SELECT COUNT(*) as c FROM hub_listings WHERE seller_id = ?').get(userId).c;
      const shows = db.prepare('SELECT COUNT(*) as c FROM shows WHERE seller_id = ?').get(userId).c;
      checklist = {
        profileComplete: Boolean(refreshed.seller.return_address && refreshed.seller.payout_upi),
        hasShippingProfile: profiles > 0,
        hasListing: listings > 0,
        hasShow: shows > 0,
      };
    }
    res.json({ ...refreshed, roleCode, isAdmin: false, checklist });
  });

  router.post('/admin/invites', (req, res) => {
    const {
      createdBy = 'admin',
      phone = '',
      email = '',
      category = 'Sneakers',
      expiryDays = 14,
      maxUses = 5,
    } = req.body;
    const id = `inv_${Date.now()}`;
    const code = `SHOPON-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = Date.now() + Number(expiryDays || 14) * 24 * 3600 * 1000;
    db.prepare(`
      INSERT INTO seller_invites (id, code, created_by, phone, email, category, expires_at, max_uses, uses, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'sent', ?)
    `).run(id, code, createdBy, phone, email, category, expiresAt, Number(maxUses) || 5, Date.now());
    const invite = db.prepare('SELECT * FROM seller_invites WHERE id = ?').get(id);
    res.status(201).json({
      invite,
      shareUrl: `https://shopon.app/invite/${code}`,
    });
  });

  router.get('/admin/invites', (_req, res) => {
    const invites = db.prepare('SELECT * FROM seller_invites ORDER BY created_at DESC').all();
    res.json({ invites });
  });

  router.post('/admin/invites/:id/revoke', (req, res) => {
    db.prepare("UPDATE seller_invites SET status = 'revoked' WHERE id = ?").run(req.params.id);
    res.json({ ok: true });
  });

  router.get('/seller/invites/:code', (req, res) => {
    const inv = db.prepare('SELECT * FROM seller_invites WHERE UPPER(code) = UPPER(?)').get(req.params.code);
    if (!inv) return res.status(404).json({ error: 'Invite not found' });
    if (inv.status === 'revoked' || inv.expires_at < Date.now() || inv.uses >= inv.max_uses) {
      return res.status(400).json({ error: 'Invite is expired, revoked, or maxed out' });
    }
    if (inv.status === 'created' || inv.status === 'sent') {
      db.prepare("UPDATE seller_invites SET status = 'opened' WHERE id = ?").run(inv.id);
    }
    res.json({ invite: { ...inv, status: 'opened' }, commissionRange: '4% - 8%' });
  });

  router.post('/seller/apply-v2', (req, res) => {
    const {
      userId = 'u_me',
      inviteCode = '',
      shopName,
      ownerName,
      phone,
      email = '',
      city = '',
      state = '',
      categories = 'Sneakers',
      sellsWhat = '',
      socialLinks = '',
      payoutUpi = '',
      returnAddress = '',
    } = req.body;

    if (!shopName || !ownerName || !phone) {
      return res.status(400).json({ error: 'Shop name, owner name, and phone are required' });
    }

    let inviteId = null;
    if (inviteCode.trim()) {
      const inv = db.prepare('SELECT * FROM seller_invites WHERE UPPER(code) = UPPER(?)').get(inviteCode.trim());
      if (!inv || inv.status === 'revoked' || inv.expires_at < Date.now() || inv.uses >= inv.max_uses) {
        return res.status(400).json({ error: 'Invalid or expired invite code' });
      }
      inviteId = inv.id;
      db.prepare("UPDATE seller_invites SET uses = uses + 1, status = 'applied' WHERE id = ?").run(inv.id);
      if (inv.created_by && inv.created_by !== userId) {
        const refId = `ref_${Date.now()}`;
        db.prepare(`
          INSERT INTO referrals (id, inviter_id, invitee_id, type, status, credit_amount, created_at)
          VALUES (?, ?, ?, 'seller', 'pending', 250, ?)
        `).run(refId, inv.created_by, userId, Date.now());
      }
    }

    const id = `appv2_${Date.now()}`;
    db.prepare(`
      INSERT INTO seller_applications_v2 (
        id, user_id, invite_id, shop_name, owner_name, phone, email, city, state,
        categories, sells_what, social_links, payout_upi, return_address, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'applied', ?)
    `).run(
      id,
      userId,
      inviteId,
      shopName.trim(),
      ownerName.trim(),
      phone.trim(),
      email,
      city,
      state,
      categories,
      sellsWhat,
      socialLinks,
      payoutUpi,
      returnAddress,
      Date.now()
    );

    const application = db.prepare('SELECT * FROM seller_applications_v2 WHERE id = ?').get(id);
    res.status(201).json({ state: 'applied', application });
  });

  // Admin: list & review v2 applications + suspend/reactivate sellers
  router.get('/admin/seller-queue', (_req, res) => {
    const applications = db
      .prepare('SELECT * FROM seller_applications_v2 ORDER BY created_at DESC')
      .all();
    const sellers = db.prepare('SELECT * FROM sellers ORDER BY created_at DESC').all();
    const invites = db.prepare('SELECT * FROM seller_invites ORDER BY created_at DESC').all();
    res.json({ applications, sellers, invites });
  });

  router.post('/admin/applications-v2/:id/review', (req, res) => {
    const { decision = 'approved', rejectReason = '', reviewedBy = 'admin' } = req.body;
    const app = db.prepare('SELECT * FROM seller_applications_v2 WHERE id = ?').get(req.params.id);
    if (!app) return res.status(404).json({ error: 'Application not found' });

    const next = decision === 'rejected' ? 'rejected' : 'approved';
    db.prepare(
      'UPDATE seller_applications_v2 SET status = ?, reject_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?'
    ).run(next, rejectReason, reviewedBy, Date.now(), app.id);

    if (app.invite_id) {
      db.prepare('UPDATE seller_invites SET status = ? WHERE id = ?').run(next, app.invite_id);
    }

    if (next === 'approved') {
      db.prepare(`
        INSERT INTO sellers (user_id, shop_name, payout_upi, return_address, status, created_at)
        VALUES (?, ?, ?, ?, 'active', ?)
        ON CONFLICT(user_id) DO UPDATE SET
          shop_name = excluded.shop_name,
          payout_upi = excluded.payout_upi,
          return_address = excluded.return_address,
          status = 'active'
      `).run(app.user_id, app.shop_name, app.payout_upi || '', app.return_address || '', Date.now());
      db.prepare("UPDATE users SET role = 'seller', role_code = 2, is_verified = 1 WHERE id = ?").run(app.user_id);
      syncMongoUserRole(app.user_id, app.email || '', app.owner_name || app.shop_name, 2);
    }

    res.json({
      application: db.prepare('SELECT * FROM seller_applications_v2 WHERE id = ?').get(app.id),
      seller: db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(app.user_id) || null,
    });
  });

  router.post('/admin/users/:id/role', async (req, res) => {
    const code = Number(req.body?.roleCode);
    const actorEmail = String(req.body?.actorEmail || '').trim().toLowerCase();
    const actorId = String(req.body?.actorId || '').trim();
    if (![0, 1, 2].includes(code)) {
      return res.status(400).json({ error: 'roleCode must be 0 (User), 1 (Admin), or 2 (Seller)' });
    }
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });

    // Super Admin cannot be demoted, changed, or removed by anyone
    if (isSuperAdminEmail(u.email)) {
      return res.status(403).json({
        error: 'Super Admin account is protected and cannot be demoted or removed.',
      });
    }

    // Check if actor is Super Admin when managing Admin role (code=1 or target is currently Admin)
    const actorDb = actorId ? db.prepare('SELECT email FROM users WHERE id = ?').get(actorId) : null;
    const actorIsSuper = isSuperAdminEmail(actorEmail) || isSuperAdminEmail(actorDb?.email);
    if ((code === 1 || Number(u.role_code) === 1) && !actorIsSuper) {
      return res.status(403).json({
        error: 'Only Super Admin can promote or demote Admin accounts.',
      });
    }

    const roleName = code === 1 ? 'admin' : code === 2 ? 'seller' : 'user';
    db.prepare('UPDATE users SET role_code = ?, role = ?, is_verified = ? WHERE id = ?').run(
      code,
      roleName,
      code > 0 ? 1 : 0,
      u.id
    );

    if (code === 2) {
      db.prepare(`
        INSERT INTO sellers (user_id, shop_name, status, created_at)
        VALUES (?, ?, 'active', ?)
        ON CONFLICT(user_id) DO UPDATE SET status = 'active'
      `).run(u.id, u.display_name || u.username || 'ShopOn Seller', Date.now());
    } else {
      db.prepare("UPDATE sellers SET status = 'inactive' WHERE user_id = ?").run(u.id);
    }

    await syncMongoUserRole(u.id, u.email || '', u.display_name || u.username, code);
    res.json({ id: u.id, roleCode: code, roleName });
  });

  router.post('/admin/sellers/:userId/status', (req, res) => {
    const { status = 'suspended' } = req.body;
    const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.params.userId);
    if (!seller) return res.status(404).json({ error: 'Seller not found' });
    const next = status === 'active' ? 'active' : 'suspended';
    db.prepare('UPDATE sellers SET status = ? WHERE user_id = ?').run(next, seller.user_id);
    res.json({ userId: seller.user_id, status: next });
  });

  // ---------------- 2. SELLER HUB HOME + ANALYTICS + SETTINGS ----------------
  router.get('/seller/v2/hub', (req, res) => {
    const sellerId = req.query.sellerId || 'u_me';
    const info = getSellerStatus(sellerId);
    if (!info.seller) {
      return res.json({ unlocked: false, state: info.state, application: info.application });
    }

    const profiles = db
      .prepare('SELECT * FROM shipping_profiles WHERE seller_id = ? ORDER BY created_at DESC')
      .all(sellerId);
    const shows = db
      .prepare('SELECT * FROM shows WHERE seller_id = ? ORDER BY starts_at ASC')
      .all(sellerId);
    const listings = db
      .prepare('SELECT * FROM hub_listings WHERE seller_id = ? ORDER BY created_at DESC')
      .all(sellerId)
      .map((l) => {
        let photos = [];
        try {
          photos = JSON.parse(l.photos_json || '[]');
        } catch {}
        return { ...l, photos };
      });
    const offers = db
      .prepare(`
        SELECT o.*, hl.title as listing_title, hl.price as listing_price
        FROM offers o
        JOIN hub_listings hl ON hl.id = o.listing_id
        WHERE hl.seller_id = ?
        ORDER BY o.created_at DESC
      `)
      .all(sellerId);
    const orders = db
      .prepare('SELECT * FROM hub_orders WHERE seller_id = ? ORDER BY created_at DESC')
      .all(sellerId);
    const shipments = db
      .prepare('SELECT * FROM shipments WHERE seller_id = ? ORDER BY created_at DESC')
      .all(sellerId)
      .map((s) => {
        let orderIds = [];
        try {
          orderIds = JSON.parse(s.order_ids_json || '[]');
        } catch {}
        return { ...s, orderIds };
      });
    const coupons = db
      .prepare('SELECT * FROM coupons WHERE seller_id = ? ORDER BY created_at DESC')
      .all(sellerId);
    const referrals = db
      .prepare('SELECT * FROM referrals WHERE inviter_id = ? ORDER BY created_at DESC')
      .all(sellerId);

    const grossSales = orders.reduce((s, o) => s + Number(o.total || 0), 0);
    const netPayout = orders.reduce((s, o) => s + Number(o.payout_amount || 0), 0);
    const liveSales = orders
      .filter((o) => o.source === 'live')
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const marketplaceSales = orders
      .filter((o) => o.source === 'marketplace')
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const avgOrderValue = orders.length ? Math.round(grossSales / orders.length) : 0;

    res.json({
      unlocked: info.seller.status === 'active',
      state: info.seller.status,
      seller: info.seller,
      attention: {
        pendingShipments: shipments.filter((s) => s.status === 'unfulfilled').length,
        pendingOffers: offers.filter((o) => o.status === 'pending').length,
        upcomingShows: shows.filter((s) => s.status === 'upcoming').length,
      },
      analytics: {
        grossSales,
        netPayout,
        totalOrders: orders.length,
        liveSales,
        marketplaceSales,
        avgOrderValue,
        totalShows: shows.length,
        activeListings: listings.filter((l) => l.status === 'active').length,
      },
      profiles,
      shows,
      listings,
      offers,
      orders,
      shipments,
      coupons,
      referrals,
    });
  });

  router.post('/seller/v2/settings', requireActiveSeller, (req, res) => {
    const { shopName, payoutUpi, returnAddress, shippingMode, shippingFlat, vacationMode } = req.body;
    db.prepare(`
      UPDATE sellers SET
        shop_name = COALESCE(?, shop_name),
        payout_upi = COALESCE(?, payout_upi),
        return_address = COALESCE(?, return_address),
        shipping_mode = COALESCE(?, shipping_mode),
        shipping_flat = COALESCE(?, shipping_flat),
        vacation_mode = COALESCE(?, vacation_mode)
      WHERE user_id = ?
    `).run(
      shopName ?? null,
      payoutUpi ?? null,
      returnAddress ?? null,
      shippingMode ?? null,
      shippingFlat !== undefined ? Number(shippingFlat) : null,
      vacationMode !== undefined ? (vacationMode ? 1 : 0) : null,
      req.sellerId
    );
    res.json({ seller: db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.sellerId) });
  });

  // ---------------- 3. SHIPPING PROFILES ----------------
  router.post('/seller/shipping-profiles', requireActiveSeller, (req, res) => {
    const { name, weightG = 500, lengthCm = 20, widthCm = 15, heightCm = 10, maxItemsPerBox = 5, fragile = false } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Profile name required' });
    const id = `sp_${Date.now()}`;
    db.prepare(`
      INSERT INTO shipping_profiles (id, seller_id, name, weight_g, length_cm, width_cm, height_cm, max_items_per_box, fragile, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.sellerId, name.trim(), Number(weightG), Number(lengthCm), Number(widthCm), Number(heightCm), Number(maxItemsPerBox), fragile ? 1 : 0, Date.now());
    res.status(201).json({ profile: db.prepare('SELECT * FROM shipping_profiles WHERE id = ?').get(id) });
  });

  // ---------------- 4. SCHEDULE SHOWS + BOOKMARK + SHARE ----------------
  router.post('/seller/shows-v2', requireActiveSeller, (req, res) => {
    const {
      title,
      startsAt,
      thumbnail = 'https://images.unsplash.com/photo-1556906781-9a412961c28c?w=600&q=80',
      category = 'Sneakers',
      format = 'Auction',
      shippingMode = 'buyer_pays',
      shippingFlat = 0,
      notes = '',
      moderators = [],
    } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ error: 'Show title required' });
    const id = `show_${Date.now()}`;
    const startMs = startsAt ? Number(startsAt) : Date.now() + 7 * 24 * 3600 * 1000;
    db.prepare(`
      INSERT INTO shows (id, seller_id, title, starts_at, thumbnail, category, format, shipping_mode, shipping_flat, notes, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', ?)
    `).run(id, req.sellerId, title.trim(), startMs, thumbnail, category, format, shippingMode, Number(shippingFlat) || 0, notes, Date.now());

    if (Array.isArray(moderators)) {
      const insMod = db.prepare('INSERT OR IGNORE INTO show_moderators (show_id, user_id) VALUES (?, ?)');
      moderators.forEach((m) => m && insMod.run(id, String(m)));
    }
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(id);
    // Also publish to live_streams when starting now so all buyers see it immediately
    const liveStreamId = `ls_${id}`;
    const sellerRow = db.prepare('SELECT shop_name FROM sellers WHERE user_id = ?').get(req.sellerId);
    db.prepare(`
      INSERT OR REPLACE INTO live_streams (
        id, host_id, title, category, thumbnail_url, status,
        viewer_count, current_bid, min_increment, auction_ends_at
      ) VALUES (?, ?, ?, ?, ?, 'live', 1, 499, 50, ?)
    `).run(liveStreamId, req.sellerId, `${title.trim()} (${sellerRow?.shop_name || 'Live'})`, category, thumbnail, Date.now() + 3600000);
    const liveStream = db.prepare('SELECT * FROM live_streams WHERE id = ?').get(liveStreamId);
    io?.emit('show:scheduled', show);
    io?.emit('stream:created', liveStream);
    res.status(201).json({ show, liveStream, shareUrl: `https://shopon.app/show/${id}` });
  });

  router.get('/shows/upcoming', (req, res) => {
    const userId = req.query.userId || 'u_me';
    const shows = db
      .prepare(`
        SELECT sh.*, s.shop_name,
          (SELECT COUNT(*) FROM show_bookmarks sb WHERE sb.show_id = sh.id) as bookmark_count,
          EXISTS(SELECT 1 FROM show_bookmarks sb WHERE sb.show_id = sh.id AND sb.user_id = ?) as is_bookmarked
        FROM shows sh
        LEFT JOIN sellers s ON s.user_id = sh.seller_id
        WHERE sh.status IN ('upcoming', 'live')
        ORDER BY sh.starts_at ASC
      `)
      .all(userId);
    res.json({ shows });
  });

  router.get('/shows/:id', (req, res) => {
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });
    const listings = db.prepare('SELECT * FROM hub_listings WHERE show_id = ?').all(show.id);
    res.json({ show, listings, shareUrl: `https://shopon.app/show/${show.id}` });
  });

  router.post('/shows/:id/bookmark', (req, res) => {
    const userId = req.body?.userId || 'u_me';
    const exists = db
      .prepare('SELECT 1 FROM show_bookmarks WHERE show_id = ? AND user_id = ?')
      .get(req.params.id, userId);
    if (exists) {
      db.prepare('DELETE FROM show_bookmarks WHERE show_id = ? AND user_id = ?').run(req.params.id, userId);
      return res.json({ bookmarked: false });
    }
    db.prepare('INSERT INTO show_bookmarks (show_id, user_id, created_at) VALUES (?, ?, ?)').run(
      req.params.id,
      userId,
      Date.now()
    );
    res.json({ bookmarked: true });
  });

  // ---------------- 5. HUB LISTINGS (AUCTION / BUY NOW / GIVEAWAY) ----------------
  router.post('/seller/listings-v2', requireActiveSeller, (req, res) => {
    const {
      showId = null,
      title,
      description = '',
      photos = ['https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?w=600&q=80'],
      category = 'Sneakers',
      salesType = 'buy_now',
      startBid = 0,
      price = 999,
      stock = 1,
      shippingProfileId = null,
    } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ error: 'Listing title required' });
    const id = `hl_${Date.now()}`;
    db.prepare(`
      INSERT INTO hub_listings (id, seller_id, show_id, title, description, photos_json, category, sales_type, start_bid, price, stock, shipping_profile_id, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `).run(
      id,
      req.sellerId,
      showId,
      title.trim(),
      description,
      JSON.stringify(photos),
      category,
      salesType,
      Number(startBid) || 0,
      Number(price) || 0,
      Number(stock) || 1,
      shippingProfileId,
      Date.now()
    );
    res.status(201).json({ listing: db.prepare('SELECT * FROM hub_listings WHERE id = ?').get(id) });
  });

  router.get('/marketplace/listings', (_req, res) => {
    const listings = db
      .prepare("SELECT * FROM hub_listings WHERE status = 'active' ORDER BY created_at DESC")
      .all()
      .map((l) => ({ ...l, photos: JSON.parse(l.photos_json || '[]') }));
    res.json({ listings });
  });

  // ---------------- 6. OFFERS (BUYER OFFER -> SELLER COUNTER -> BUYER ACCEPT -> ORDER) ----------------
  router.post('/offers', (req, res) => {
    const { listingId, buyerId = 'u_buyer_1', amount } = req.body;
    const listing = db.prepare('SELECT * FROM hub_listings WHERE id = ?').get(listingId);
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    const id = `off_${Date.now()}`;
    db.prepare(`
      INSERT INTO offers (id, listing_id, buyer_id, amount, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, listingId, buyerId, Number(amount), Date.now() + 24 * 3600 * 1000, Date.now());
    res.status(201).json({ offer: db.prepare('SELECT * FROM offers WHERE id = ?').get(id) });
  });

  router.post('/offers/:id/respond', (req, res) => {
    const { action = 'accept', counterAmount, counterMessage = '' } = req.body;
    const off = db.prepare('SELECT * FROM offers WHERE id = ?').get(req.params.id);
    if (!off) return res.status(404).json({ error: 'Offer not found' });

    if (action === 'decline') {
      db.prepare("UPDATE offers SET status = 'declined' WHERE id = ?").run(off.id);
      return res.json({ offer: db.prepare('SELECT * FROM offers WHERE id = ?').get(off.id) });
    }
    if (action === 'counter') {
      db.prepare("UPDATE offers SET status = 'countered', counter_amount = ?, counter_message = ? WHERE id = ?").run(
        Number(counterAmount),
        counterMessage,
        off.id
      );
      return res.json({ offer: db.prepare('SELECT * FROM offers WHERE id = ?').get(off.id) });
    }

    // Accept (by seller or buyer accepting counter) -> create order + shipment
    const listing = db.prepare('SELECT * FROM hub_listings WHERE id = ?').get(off.listing_id);
    const finalPrice = Number(off.counter_amount || off.amount);
    const commission = Math.round(finalPrice * 0.08);
    const payout = finalPrice - commission;
    const orderId = `hord_${Date.now()}`;

    db.prepare("UPDATE offers SET status = 'accepted' WHERE id = ?").run(off.id);
    db.prepare(`
      INSERT INTO hub_orders (id, buyer_id, seller_id, source, items_json, subtotal, discount, total, commission, shipping_charged, payout_amount, payout_status, fulfillment_status, buyer_name, shipping_address, created_at)
      VALUES (?, ?, ?, 'marketplace', ?, ?, 0, ?, ?, 60, ?, 'pending', 'pending', 'ShopOn Buyer', 'Bengaluru, KA', ?)
    `).run(
      orderId,
      off.buyer_id,
      listing.seller_id,
      JSON.stringify([{ listingId: listing.id, title: listing.title, qty: 1, price: finalPrice }]),
      finalPrice,
      finalPrice,
      commission,
      payout,
      Date.now()
    );
    const shipmentId = createOrBundleShipment(listing.seller_id, off.buyer_id, orderId, 500);
    completeReferralIfFirstSale(listing.seller_id);
    res.json({
      offer: db.prepare('SELECT * FROM offers WHERE id = ?').get(off.id),
      order: db.prepare('SELECT * FROM hub_orders WHERE id = ?').get(orderId),
      shipmentId,
    });
  });

  // ---------------- 7. COUPONS & CHECKOUT ----------------
  router.post('/seller/coupons', requireActiveSeller, (req, res) => {
    const { code, type = 'percent', value, minOrder = 0, expiryDays = 7, usageLimit = 50, showId = null } = req.body;
    if (!code || !value) return res.status(400).json({ error: 'Code and value required' });
    const id = `cpn_${Date.now()}`;
    const cleanCode = code.trim().toUpperCase();
    db.prepare(`
      INSERT INTO coupons (id, seller_id, code, type, value, min_order, expires_at, usage_limit, used_count, show_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      id,
      req.sellerId,
      cleanCode,
      type,
      Number(value),
      Number(minOrder) || 0,
      Date.now() + Number(expiryDays || 7) * 24 * 3600 * 1000,
      Number(usageLimit) || 50,
      showId,
      Date.now()
    );
    res.status(201).json({ coupon: db.prepare('SELECT * FROM coupons WHERE id = ?').get(id) });
  });

  router.post('/checkout/hub-order', (req, res) => {
    const {
      buyerId = 'u_buyer_1',
      listingId,
      quantity = 1,
      couponCode = '',
      buyerName = 'ShopOn Buyer',
      shippingAddress = 'Mumbai, MH',
      source = 'marketplace',
    } = req.body;
    const listing = db.prepare('SELECT * FROM hub_listings WHERE id = ?').get(listingId);
    if (!listing) return res.status(404).json({ error: 'Listing not found' });

    const subtotal = Number(listing.price) * Number(quantity);
    let discount = 0;
    let appliedCoupon = null;

    if (couponCode.trim()) {
      const cpn = db
        .prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND seller_id = ?')
        .get(couponCode.trim(), listing.seller_id);
      if (!cpn) return res.status(400).json({ error: 'Invalid coupon code' });
      if (cpn.expires_at < Date.now()) return res.status(400).json({ error: 'Coupon expired' });
      if (cpn.used_count >= cpn.usage_limit) return res.status(400).json({ error: 'Coupon usage limit reached' });
      if (subtotal < cpn.min_order) {
        return res.status(400).json({ error: `Minimum order ₹${cpn.min_order} required` });
      }
      discount =
        cpn.type === 'percent'
          ? Math.round((subtotal * cpn.value) / 100)
          : Math.min(subtotal, Number(cpn.value));
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(cpn.id);
      appliedCoupon = cpn.code;
    }

    const total = Math.max(0, subtotal - discount);
    const commission = Math.round(total * 0.08);
    const payout = total - commission;
    const orderId = `hord_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

    db.prepare(`
      INSERT INTO hub_orders (id, buyer_id, seller_id, source, items_json, subtotal, discount, total, commission, shipping_charged, payout_amount, payout_status, fulfillment_status, coupon_code, buyer_name, shipping_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 60, ?, 'pending', 'pending', ?, ?, ?, ?)
    `).run(
      orderId,
      buyerId,
      listing.seller_id,
      source,
      JSON.stringify([{ listingId: listing.id, title: listing.title, qty: quantity, price: listing.price }]),
      subtotal,
      discount,
      total,
      commission,
      payout,
      appliedCoupon,
      buyerName,
      shippingAddress,
      Date.now()
    );

    const profile = listing.shipping_profile_id
      ? db.prepare('SELECT weight_g FROM shipping_profiles WHERE id = ?').get(listing.shipping_profile_id)
      : null;
    const shipmentId = createOrBundleShipment(
      listing.seller_id,
      buyerId,
      orderId,
      (profile?.weight_g || 500) * Number(quantity)
    );
    completeReferralIfFirstSale(listing.seller_id);

    res.status(201).json({
      order: db.prepare('SELECT * FROM hub_orders WHERE id = ?').get(orderId),
      shipmentId,
    });
  });

  // ---------------- 8. SHIPMENTS: EDIT WEIGHT, LABEL, SHIP, BUNDLE/UNBUNDLE ----------------
  router.post('/seller/shipments/:id/edit', (req, res) => {
    const { weightG, dimensions } = req.body;
    const shp = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    if (!shp) return res.status(404).json({ error: 'Shipment not found' });
    db.prepare(
      'UPDATE shipments SET weight_g = COALESCE(?, weight_g), dimensions = COALESCE(?, dimensions), adjustments_used = adjustments_used + 1 WHERE id = ?'
    ).run(weightG ? Number(weightG) : null, dimensions || null, shp.id);
    res.json({ shipment: db.prepare('SELECT * FROM shipments WHERE id = ?').get(shp.id) });
  });

  router.post('/seller/shipments/:id/label', (req, res) => {
    const shp = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    if (!shp) return res.status(404).json({ error: 'Shipment not found' });
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const labelUrl = `${baseUrl}/api/seller/shipments/${shp.id}/label-print`;
    db.prepare("UPDATE shipments SET label_url = ?, status = 'label_generated' WHERE id = ?").run(
      labelUrl,
      shp.id
    );
    res.json({ labelUrl, shipment: db.prepare('SELECT * FROM shipments WHERE id = ?').get(shp.id) });
  });

  router.get('/seller/shipments/:id/label-print', (req, res) => {
    const shp = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    if (!shp) return res.status(404).send('Label not found');
    const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(shp.seller_id);
    res.setHeader('Content-Type', 'text/html');
    res.send(`<html><body style="font-family:sans-serif;padding:24px;border:2px dashed #111;max-width:420px;">
      <h2>SHOPON 4x6 SHIPPING LABEL</h2>
      <p><b>Shipment ID:</b> ${shp.id}</p>
      <p><b>From:</b> ${seller?.shop_name || 'ShopOn Seller'} (${seller?.return_address || 'India'})</p>
      <p><b>To Buyer:</b> ${shp.buyer_id}</p>
      <p><b>Orders:</b> ${shp.order_ids_json}</p>
      <p><b>Weight:</b> ${shp.weight_g}g | <b>Size:</b> ${shp.dimensions}</p>
      <p><b>Tracking:</b> ${shp.tracking_id || 'PENDING DISPATCH'}</p>
    </body></html>`);
  });

  router.post('/seller/shipments/:id/ship', (req, res) => {
    const { trackingId } = req.body;
    const shp = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    if (!shp) return res.status(404).json({ error: 'Shipment not found' });
    const trk = (trackingId || `SHP${Date.now().toString().slice(-7)}`).trim();
    db.prepare("UPDATE shipments SET tracking_id = ?, status = 'shipped' WHERE id = ?").run(trk, shp.id);
    const ids = JSON.parse(shp.order_ids_json || '[]');
    const updOrd = db.prepare("UPDATE hub_orders SET fulfillment_status = 'shipped' WHERE id = ?");
    ids.forEach((oid) => updOrd.run(oid));
    res.json({ shipment: db.prepare('SELECT * FROM shipments WHERE id = ?').get(shp.id) });
  });

  router.post('/seller/shipments/:id/unbundle', (req, res) => {
    const shp = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    if (!shp) return res.status(404).json({ error: 'Shipment not found' });
    const ids = JSON.parse(shp.order_ids_json || '[]');
    if (ids.length < 2) {
      return res.status(400).json({ error: 'Need at least 2 bundled orders to unbundle' });
    }
    const splitOrderId = ids.pop();
    const perWeight = Math.max(250, Math.round(shp.weight_g / (ids.length + 1)));
    db.prepare('UPDATE shipments SET order_ids_json = ?, weight_g = ? WHERE id = ?').run(
      JSON.stringify(ids),
      perWeight * ids.length,
      shp.id
    );
    const newId = `shp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    db.prepare(`
      INSERT INTO shipments (id, seller_id, buyer_id, order_ids_json, weight_g, dimensions, status, ship_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'unfulfilled', ?, ?)
    `).run(newId, shp.seller_id, shp.buyer_id, JSON.stringify([splitOrderId]), perWeight, shp.dimensions, shp.ship_by, Date.now());
    res.json({
      warning: 'Seller covers extra shipping cost for unbundled parcels.',
      shipments: [
        db.prepare('SELECT * FROM shipments WHERE id = ?').get(shp.id),
        db.prepare('SELECT * FROM shipments WHERE id = ?').get(newId),
      ],
    });
  });

  router.post('/seller/shipments/bundle', (req, res) => {
    const { shipmentIds = [] } = req.body;
    if (!Array.isArray(shipmentIds) || shipmentIds.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 shipments to bundle' });
    }
    const rows = shipmentIds
      .map((id) => db.prepare('SELECT * FROM shipments WHERE id = ?').get(id))
      .filter(Boolean);
    if (rows.length < 2) return res.status(404).json({ error: 'Shipments not found' });

    const primary = rows[0];
    let mergedOrderIds = [];
    let totalWeight = 0;
    rows.forEach((r) => {
      mergedOrderIds.push(...JSON.parse(r.order_ids_json || '[]'));
      totalWeight += Number(r.weight_g || 500);
    });
    db.prepare('UPDATE shipments SET order_ids_json = ?, weight_g = ? WHERE id = ?').run(
      JSON.stringify(mergedOrderIds),
      totalWeight,
      primary.id
    );
    rows.slice(1).forEach((r) => db.prepare('DELETE FROM shipments WHERE id = ?').run(r.id));
    res.json({ bundledShipment: db.prepare('SELECT * FROM shipments WHERE id = ?').get(primary.id) });
  });

  router.get('/buyer/orders', (req, res) => {
    const buyerId = req.query.buyerId || 'u_buyer_1';
    const orders = db
      .prepare('SELECT * FROM hub_orders WHERE buyer_id = ? ORDER BY created_at DESC')
      .all(buyerId)
      .map((o) => {
        const shp = db
          .prepare('SELECT id, tracking_id, status, label_url FROM shipments WHERE buyer_id = ? AND order_ids_json LIKE ? LIMIT 1')
          .get(buyerId, `%${o.id}%`);
        return { ...o, shipment: shp || null };
      });
    res.json({ orders });
  });

  // ---------------- 9. SELLER PUBLIC PROFILE, FOLLOWERS, RATINGS & TENURE ----------------
  function formatMemberTenure(createdAtMs) {
    const diffMs = Math.max(0, Date.now() - Number(createdAtMs || Date.now()));
    const days = Math.floor(diffMs / (24 * 3600 * 1000));
    if (days < 30) return days <= 1 ? 'Joined Today' : `${days} days`;
    const months = Math.floor(days / 30);
    if (months < 12) return months === 1 ? '1 month' : `${months} months`;
    const years = Math.floor(months / 12);
    return years === 1 ? '1 year' : `${years} years`;
  }

  router.get('/sellers/:sellerId/profile', (req, res) => {
    const sellerId = req.params.sellerId;
    const viewerId = req.query.viewerId || 'u_me';
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(sellerId);
    const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(sellerId);

    if (!user && !seller) {
      return res.status(404).json({ error: 'Seller not found' });
    }

    const followers = db
      .prepare(`
        SELECT sf.buyer_id, sf.created_at, COALESCE(u.display_name, u.username, sf.buyer_id) as name, u.avatar
        FROM seller_follows sf
        LEFT JOIN users u ON u.id = sf.buyer_id
        WHERE sf.seller_id = ?
        ORDER BY sf.created_at DESC
      `)
      .all(sellerId);

    const isFollowing = Boolean(
      db.prepare('SELECT 1 FROM seller_follows WHERE seller_id = ? AND buyer_id = ?').get(sellerId, viewerId)
    );

    const ratings = db
      .prepare('SELECT * FROM seller_ratings WHERE seller_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(sellerId);

    const avgRow = db
      .prepare('SELECT AVG(stars) as avg_stars, COUNT(*) as total FROM seller_ratings WHERE seller_id = ?')
      .get(sellerId);

    const ratingAvg = avgRow?.total > 0 ? Number(avgRow.avg_stars.toFixed(1)) : Number(seller?.rating || user?.rating || 4.9);
    const joinedAt = seller?.created_at || (Date.now() - 95 * 24 * 3600 * 1000);
    const listings = db
      .prepare("SELECT * FROM hub_listings WHERE seller_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 12")
      .all();
    const shows = db
      .prepare("SELECT * FROM live_streams WHERE host_id = ? ORDER BY (status = 'live') DESC LIMIT 8")
      .all();

    res.json({
      profile: {
        sellerId,
        shopName: seller?.shop_name || user?.display_name || 'ShopOn Seller',
        username: user?.username || sellerId,
        avatar: user?.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80',
        bio: user?.bio || 'Verified live seller on ShopOn.',
        isVerified: Boolean(user?.is_verified ?? 1),
        rating: ratingAvg,
        ratingCount: Number(avgRow?.total || 0),
        followersCount: followers.length + Number(user?.followers_count || 0),
        followingCount: Number(user?.following_count || 12),
        tenureLabel: formatMemberTenure(joinedAt),
        joinedAt,
        isFollowing,
      },
      followers,
      ratings,
      listings,
      shows,
    });
  });

  router.get('/sellers/following', (req, res) => {
    const buyerId = String(req.query.buyerId || req.authUser?.uid || 'u_me');
    const rows = db
      .prepare('SELECT seller_id FROM seller_follows WHERE buyer_id = ? OR buyer_id = ?')
      .all(buyerId, 'u_me');
    const sellerIds = Array.from(new Set(rows.map((r) => r.seller_id)));
    res.json({ sellerIds });
  });

  router.post('/sellers/:sellerId/follow', (req, res) => {
    const sellerId = req.params.sellerId;
    const buyerId = req.body?.buyerId || req.authUser?.uid || 'u_me';
    const existing = db
      .prepare('SELECT 1 FROM seller_follows WHERE seller_id = ? AND buyer_id = ?')
      .get(sellerId, buyerId);
    if (existing) {
      db.prepare('DELETE FROM seller_follows WHERE seller_id = ? AND buyer_id = ?').run(sellerId, buyerId);
      const count = db.prepare('SELECT COUNT(*) as c FROM seller_follows WHERE seller_id = ?').get(sellerId).c;
      return res.json({ following: false, followDelta: count });
    }
    db.prepare('INSERT INTO seller_follows (seller_id, buyer_id, created_at) VALUES (?, ?, ?)').run(
      sellerId,
      buyerId,
      Date.now()
    );
    const count = db.prepare('SELECT COUNT(*) as c FROM seller_follows WHERE seller_id = ?').get(sellerId).c;
    res.json({ following: true, followDelta: count });
  });

  router.post('/sellers/:sellerId/rate', (req, res) => {
    const sellerId = req.params.sellerId;
    const buyerId = req.body?.buyerId || req.authUser?.uid || 'u_me';
    const buyerName = req.body?.buyerName || 'ShopOn Buyer';
    const stars = Math.max(1, Math.min(5, Math.round(Number(req.body?.stars || 5))));
    const comment = String(req.body?.comment || '').trim();
    const id = `rat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

    db.prepare(`
      INSERT INTO seller_ratings (id, seller_id, buyer_id, buyer_name, stars, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, sellerId, buyerId, buyerName, stars, comment, Date.now());

    const avgRow = db
      .prepare('SELECT AVG(stars) as avg_stars, COUNT(*) as total FROM seller_ratings WHERE seller_id = ?')
      .get(sellerId);
    const newAvg = Number((avgRow?.avg_stars || stars).toFixed(1));

    db.prepare('UPDATE users SET rating = ? WHERE id = ?').run(newAvg, sellerId);
    db.prepare('UPDATE sellers SET rating = ? WHERE user_id = ?').run(newAvg, sellerId);

    res.status(201).json({
      rating: newAvg,
      ratingCount: Number(avgRow?.total || 1),
      review: db.prepare('SELECT * FROM seller_ratings WHERE id = ?').get(id),
    });
  });

  return router;
}

module.exports = { createSellerHubPhaseARouter };
