const express = require('express');
const { db } = require('../db');
const { sendNotification } = require('../services/notificationService');

function createNotificationRouter() {
  const router = express.Router();

  // Register Expo / FCM Push Token for a user
  router.post('/notifications/register-token', (req, res) => {
    const { userId = 'u_me', token, platform = 'android' } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Valid push token is required' });
    }
    db.prepare(`
      INSERT INTO push_tokens (token, user_id, platform, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at
    `).run(token.trim(), String(userId || 'u_me'), String(platform), Date.now());

    res.json({ ok: true, userId, platform });
  });

  // Fetch user's in-app notifications & unread count
  router.get('/notifications', (req, res) => {
    const userId = String(req.query.userId || 'u_me');
    const rows = db
      .prepare(
        'SELECT * FROM notifications WHERE user_id = ? OR user_id = ? ORDER BY created_at DESC LIMIT 60'
      )
      .all(userId, 'u_me');

    const notifications = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      category: r.category,
      title: r.title,
      body: r.body,
      data: r.data_json ? JSON.parse(r.data_json) : {},
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    }));

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
  });

  // Mark one or all notifications as read
  router.post('/notifications/mark-read', (req, res) => {
    const { userId = 'u_me', id } = req.body || {};
    if (id) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? OR user_id = ?').run(
        String(userId),
        'u_me'
      );
    }
    res.json({ ok: true });
  });

  // Get & update Notification Settings preferences
  router.get('/notifications/preferences', (req, res) => {
    const userId = String(req.query.userId || 'u_me');
    const row = db
      .prepare('SELECT prefs_json FROM notification_preferences WHERE user_id = ?')
      .get(userId);
    let prefs = {};
    if (row?.prefs_json) {
      try {
        prefs = JSON.parse(row.prefs_json);
      } catch {}
    }
    res.json({ prefs });
  });

  router.put('/notifications/preferences', (req, res) => {
    const { userId = 'u_me', prefs = {} } = req.body || {};
    db.prepare(`
      INSERT INTO notification_preferences (user_id, prefs_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at
    `).run(String(userId), JSON.stringify(prefs), Date.now());
    res.json({ ok: true, prefs });
  });

  // Trigger a live test notification (in-app + push)
  router.post('/notifications/test', async (req, res) => {
    const {
      userId = 'u_me',
      category = 'auctions',
      title = '🔥 ShopOn Live Alert!',
      body = 'Luna Kicks just dropped Sakura Pink Retro Low — Tap to join live bidding!',
    } = req.body || {};
    const result = await sendNotification({
      userId,
      category,
      title,
      body,
      data: { screen: 'activity' },
      channelId: 'live-alerts',
    });
    res.json({ ok: true, ...result });
  });

  return router;
}

module.exports = { createNotificationRouter };
