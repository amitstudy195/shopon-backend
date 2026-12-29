const { db } = require('../db');
const { sendNotification } = require('./notificationService');

db.exec(`
  CREATE TABLE IF NOT EXISTS geo_zones (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    center_lat REAL NOT NULL,
    center_lng REAL NOT NULL,
    radius_km REAL NOT NULL DEFAULT 25,
    promo_code TEXT DEFAULT 'PINK10',
    promo_message TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_locations (
    user_id TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    state TEXT DEFAULT '',
    pincode TEXT DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    active_zone_id TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seller_geo_rules (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    city TEXT NOT NULL,
    center_lat REAL NOT NULL,
    center_lng REAL NOT NULL,
    radius_km REAL NOT NULL DEFAULT 30,
    is_strict_fence INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);

function seedGeoIfEmpty() {
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM geo_zones').get().c;
  if (cnt > 0) return;
  const now = Date.now();
  const zones = [
    ['gz_patna', 'Patna Express Drop Zone', 'Patna', 'Bihar', 25.5941, 85.1376, 30, 'PINK10', 'Same-day local drops in Patna! Use PINK10 for extra discount.'],
    ['gz_mumbai', 'Mumbai Pink Runway Zone', 'Mumbai', 'Maharashtra', 19.0760, 72.8777, 35, 'PINK10', 'Mumbai Live Fashion & Sneaker drops active nearby!'],
    ['gz_delhi', 'Delhi NCR Express Zone', 'Delhi', 'Delhi', 28.6139, 77.2090, 40, 'DROP20', 'Delhi NCR 24-hour hyperlocal delivery unlocked! Use DROP20.'],
    ['gz_blr', 'Bengaluru Tech & Collectibles Zone', 'Bengaluru', 'Karnataka', 12.9716, 77.5946, 35, 'PINK10', 'Bengaluru local tech & sneaker auctions live near you!'],
    ['gz_hyd', 'Hyderabad Pearl Zone', 'Hyderabad', 'Telangana', 17.3850, 78.4867, 30, 'PINK10', 'Hyderabad hyperlocal sellers are live now!'],
    ['gz_kol', 'Kolkata Heritage Drop Zone', 'Kolkata', 'West Bengal', 22.5726, 88.3639, 30, 'PINK10', 'Kolkata exclusive live auctions happening nearby!'],
    ['gz_jai', 'Jaipur Pink City Zone', 'Jaipur', 'Rajasthan', 26.9124, 75.7873, 30, 'PINK10', 'Jaipur ethnic & sneaker drops live near you!'],
    ['gz_che', 'Chennai Marina Drop Zone', 'Chennai', 'Tamil Nadu', 13.0827, 80.2707, 30, 'PINK10', 'Chennai local sellers streaming live right now!'],
  ];
  const insZone = db.prepare(`
    INSERT INTO geo_zones (id, name, city, state, center_lat, center_lng, radius_km, promo_code, promo_message, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  zones.forEach((z) => insZone.run(...z, now));

  const sellerRules = [
    ['sgr_1', 'u_luna', 'Mumbai', 19.0760, 72.8777, 50, 0],
    ['sgr_2', 'u_glow', 'Delhi', 28.6139, 77.2090, 50, 0],
    ['sgr_3', 'u_retro', 'Bengaluru', 12.9716, 77.5946, 50, 0],
    ['sgr_4', 'u_me', 'Patna', 25.5941, 85.1376, 40, 0],
  ];
  const insRule = db.prepare(`
    INSERT INTO seller_geo_rules (id, seller_id, city, center_lat, center_lng, radius_km, is_strict_fence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  sellerRules.forEach((r) => insRule.run(...r, now));
}

seedGeoIfEmpty();

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findMatchingZone(lat, lng, city = '') {
  const zones = db.prepare('SELECT * FROM geo_zones WHERE is_active = 1').all();
  let best = null;
  let bestDist = Infinity;

  for (const z of zones) {
    const dist = haversineKm(lat, lng, z.center_lat, z.center_lng);
    const cityMatch =
      city && z.city.toLowerCase() === String(city).trim().toLowerCase();
    if ((dist <= z.radius_km || cityMatch) && dist < bestDist) {
      best = { ...z, distanceKm: Number(dist.toFixed(1)) };
      bestDist = dist;
    }
  }
  return best;
}

async function updateUserLocation({ userId = 'u_me', lat, lng, city = '', state = '', pincode = '' }) {
  const prev = db.prepare('SELECT * FROM user_locations WHERE user_id = ?').get(userId);
  const matchedZone = findMatchingZone(Number(lat), Number(lng), city);
  const resolvedCity = city || matchedZone?.city || 'India';
  const resolvedState = state || matchedZone?.state || '';
  const now = Date.now();

  db.prepare(`
    INSERT INTO user_locations (user_id, city, state, pincode, lat, lng, active_zone_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      city = excluded.city,
      state = excluded.state,
      pincode = excluded.pincode,
      lat = excluded.lat,
      lng = excluded.lng,
      active_zone_id = excluded.active_zone_id,
      updated_at = excluded.updated_at
  `).run(
    String(userId),
    resolvedCity,
    resolvedState,
    String(pincode || ''),
    Number(lat),
    Number(lng),
    matchedZone ? matchedZone.id : null,
    now
  );

  let enteredZone = null;
  if (matchedZone && prev?.active_zone_id !== matchedZone.id) {
    enteredZone = matchedZone;
    await sendNotification({
      userId,
      category: 'gen_promo',
      title: `📍 Entered ${matchedZone.name}`,
      body: matchedZone.promo_message,
      data: { zoneId: matchedZone.id, promoCode: matchedZone.promo_code, screen: 'activity' },
      channelId: 'live-alerts',
    }).catch(() => {});
  }

  return {
    location: { userId, city: resolvedCity, state: resolvedState, pincode, lat: Number(lat), lng: Number(lng) },
    activeZone: matchedZone,
    enteredZone,
  };
}

module.exports = {
  haversineKm,
  findMatchingZone,
  updateUserLocation,
};
