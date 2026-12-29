const express = require('express');
const { db } = require('../db');
const { haversineKm, findMatchingZone, updateUserLocation } = require('../services/geoService');

function createGeoRouter() {
  const router = express.Router();

  // Update buyer GPS / City and trigger Geo-Fence zone entry alert
  router.post('/geo/update-location', async (req, res) => {
    const { userId = 'u_me', lat, lng, city = '', state = '', pincode = '' } = req.body || {};
    if (typeof lat !== 'number' || typeof lng !== 'number') {
      return res.status(400).json({ error: 'Numeric lat and lng are required' });
    }
    const result = await updateUserLocation({ userId, lat, lng, city, state, pincode });
    res.json({ ok: true, ...result });
  });

  // Geo-Targeted Nearby Deals, Live Shows & Active Zones
  router.get('/geo/nearby', (req, res) => {
    const lat = Number(req.query.lat ?? 25.5941);
    const lng = Number(req.query.lng ?? 85.1376);
    const city = String(req.query.city || '').trim();
    const radiusKm = Number(req.query.radiusKm || 50);

    const activeZone = findMatchingZone(lat, lng, city);
    const allZones = db.prepare('SELECT * FROM geo_zones WHERE is_active = 1').all().map((z) => ({
      ...z,
      distanceKm: Number(haversineKm(lat, lng, z.center_lat, z.center_lng).toFixed(1)),
    })).sort((a, b) => a.distanceKm - b.distanceKm);

    const rules = db.prepare('SELECT * FROM seller_geo_rules').all();
    const ruleBySeller = new Map(rules.map((r) => [r.seller_id, r]));

    const streams = db.prepare(`
      SELECT l.*, u.display_name AS host_name, u.avatar AS host_avatar
      FROM live_streams l
      JOIN users u ON l.host_id = u.id
      ORDER BY l.viewer_count DESC
    `).all().map((s) => {
      const rule = ruleBySeller.get(s.host_id);
      const distanceKm = rule
        ? Number(haversineKm(lat, lng, rule.center_lat, rule.center_lng).toFixed(1))
        : 12.5;
      const withinFence = rule ? (!rule.is_strict_fence || distanceKm <= rule.radius_km) : true;
      return {
        ...s,
        city: rule?.city || activeZone?.city || 'India',
        distanceKm,
        withinFence,
      };
    }).sort((a, b) => a.distanceKm - b.distanceKm);

    const products = db.prepare(`
      SELECT p.*, u.display_name AS seller_name
      FROM products p
      JOIN users u ON p.seller_id = u.id
      ORDER BY p.sold_count DESC
      LIMIT 20
    `).all().map((p) => {
      const rule = ruleBySeller.get(p.seller_id);
      const distanceKm = rule
        ? Number(haversineKm(lat, lng, rule.center_lat, rule.center_lng).toFixed(1))
        : 14.0;
      const withinFence = rule ? (!rule.is_strict_fence || distanceKm <= rule.radius_km) : true;
      return {
        ...p,
        city: rule?.city || activeZone?.city || 'India',
        distanceKm,
        withinFence,
      };
    }).filter((p) => radiusKm >= 999 || p.distanceKm <= radiusKm || p.withinFence)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    res.json({
      activeZone,
      zones: allZones,
      nearbyStreams: streams,
      nearbyProducts: products,
    });
  });

  // List or Create custom Seller/Admin Geo-Fence Zones
  router.get('/geo/zones', (_req, res) => {
    const zones = db.prepare('SELECT * FROM geo_zones ORDER BY created_at DESC').all();
    res.json({ zones });
  });

  router.post('/geo/zones', (req, res) => {
    const {
      name,
      city,
      state = '',
      centerLat,
      centerLng,
      radiusKm = 25,
      promoCode = 'PINK10',
      promoMessage = 'Local Geo-Fenced Deal Unlocked!',
    } = req.body || {};
    if (!name || !city || typeof centerLat !== 'number' || typeof centerLng !== 'number') {
      return res.status(400).json({ error: 'name, city, centerLat, centerLng required' });
    }
    const id = `gz_${Date.now().toString().slice(-6)}`;
    db.prepare(`
      INSERT INTO geo_zones (id, name, city, state, center_lat, center_lng, radius_km, promo_code, promo_message, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, name, city, state, centerLat, centerLng, Number(radiusKm), promoCode, promoMessage, Date.now());
    const zone = db.prepare('SELECT * FROM geo_zones WHERE id = ?').get(id);
    res.status(201).json({ zone });
  });

  // Seller Geo-Fence rule (restrict or target buyers within radius_km)
  router.post('/geo/seller-fence', (req, res) => {
    const { sellerId = 'u_me', city, centerLat, centerLng, radiusKm = 30, isStrictFence = false } = req.body || {};
    if (!city || typeof centerLat !== 'number' || typeof centerLng !== 'number') {
      return res.status(400).json({ error: 'city, centerLat, centerLng required' });
    }
    const id = `sgr_${sellerId}`;
    db.prepare(`
      INSERT INTO seller_geo_rules (id, seller_id, city, center_lat, center_lng, radius_km, is_strict_fence, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        city = excluded.city,
        center_lat = excluded.center_lat,
        center_lng = excluded.center_lng,
        radius_km = excluded.radius_km,
        is_strict_fence = excluded.is_strict_fence
    `).run(id, sellerId, city, centerLat, centerLng, Number(radiusKm), isStrictFence ? 1 : 0, Date.now());
    res.json({ ok: true, id, sellerId, city, radiusKm, isStrictFence: Boolean(isStrictFence) });
  });

  return router;
}

module.exports = { createGeoRouter };
