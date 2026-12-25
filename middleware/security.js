const crypto = require('crypto');
const zlib = require('zlib');
const compression = require('compression');
const { db } = require('../db');

let argon2 = null;
try {
  argon2 = require('argon2');
} catch {
  argon2 = null;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(process.env.GEMINI_API_KEY || 'shopon-dev-secret-2026').digest('hex');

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

// Argon2id password hashing (RFC 9106)
async function hashPassword(password) {
  if (argon2) {
    return argon2.hash(String(password), {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const buf = crypto.scryptSync(String(password), salt, 64);
  return `scrypt$${salt}$${buf.toString('hex')}`;
}

async function verifyPassword(hash, password) {
  if (!hash) return false;
  if (argon2 && hash.startsWith('$argon2')) {
    return argon2.verify(hash, String(password));
  }
  if (hash.startsWith('scrypt$')) {
    const [, salt, keyHex] = hash.split('$');
    const derived = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(Buffer.from(keyHex, 'hex'), derived);
  }
  return false;
}

function signSessionToken(payload) {
  const data = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 7 * 24 * 3600 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  });
  return out;
}

function setSecureSessionCookie(res, payload) {
  const token = signSessionToken(payload);
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  res.cookie('shopon_session', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000,
  });
  return token;
}

// Brotli + Gzip compression middleware
const gzipMiddleware = compression();
function brotliAndGzipMiddleware(req, res, next) {
  const enc = String(req.headers['accept-encoding'] || '');
  if (!enc.includes('br') || req.path.startsWith('/generated') || req.path.startsWith('/avatars')) {
    return gzipMiddleware(req, res, next);
  }
  const origJson = res.json.bind(res);
  res.json = (body) => {
    const jsonBuf = Buffer.from(JSON.stringify(body), 'utf8');
    if (jsonBuf.length < 512) {
      return origJson(body);
    }
    zlib.brotliCompress(
      jsonBuf,
      { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
      (err, compressed) => {
        if (err) return origJson(body);
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', compressed.length);
        res.setHeader('Vary', 'Accept-Encoding');
        res.end(compressed);
      }
    );
  };
  next();
}

// RBAC Middleware: attaches req.authUser from secure cookie / Bearer token
function attachAuthContext(req, _res, next) {
  const cookies = parseCookies(req);
  const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const token = bearer || cookies.shopon_session || '';
  const decoded = verifySessionToken(token);

  if (decoded?.uid) {
    const u = db.prepare('SELECT id, email, role_code, role, is_banned FROM users WHERE id = ?').get(decoded.uid);
    if (u) {
      const rc = Number(u.role_code || 0);
      const isSuper = isSuperAdminEmail(u.email);
      req.authUser = {
        uid: u.id,
        email: u.email,
        roleCode: isSuper ? 1 : rc,
        roleName: isSuper ? 'super_admin' : rc === 1 ? 'admin' : rc === 2 ? 'seller' : 'user',
        isAdmin: isSuper || rc === 1 || isAdminEmail(u.email),
        isSuperAdmin: isSuper,
        isBanned: Boolean(u.is_banned),
      };
    }
  }
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required (RBAC)' });
    }
    if (req.authUser.isBanned) {
      return res.status(403).json({ error: 'Account is suspended/banned' });
    }
    if (req.authUser.isSuperAdmin) return next();
    if (!allowedRoles.includes(req.authUser.roleName)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}`,
      });
    }
    next();
  };
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  setSecureSessionCookie,
  brotliAndGzipMiddleware,
  attachAuthContext,
  requireRole,
  securityHeaders,
  isSuperAdminEmail,
  isAdminEmail,
};
