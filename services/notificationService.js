const crypto = require('crypto');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS push_tokens (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    platform TEXT DEFAULT 'android',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    prefs_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    data_json TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);

let ioRef = null;
function setNotificationIO(io) {
  ioRef = io;
}

function getUserPreferences(userId) {
  if (!userId || userId === 'broadcast') return {};
  const row = db
    .prepare('SELECT prefs_json FROM notification_preferences WHERE user_id = ?')
    .get(userId);
  if (!row) return {};
  try {
    return JSON.parse(row.prefs_json);
  } catch {
    return {};
  }
}

function isChannelAllowed(prefs, category, channel) {
  const catPrefs = prefs?.[category];
  if (!catPrefs || typeof catPrefs[channel] === 'undefined') {
    return true; // Default enabled
  }
  return Boolean(catPrefs[channel]);
}

async function sendExpoPushMessages(messages) {
  if (!messages.length) return { sent: 0 };
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    const data = await res.json().catch(() => ({}));
    return { sent: messages.length, data };
  } catch (err) {
    console.warn('[Push] Expo Push API error:', err.message);
    return { sent: 0, error: err.message };
  }
}

/**
 * Sends both an In-App notification (SQLite + Socket.io) and a Remote Push Notification
 * (via Expo Push Service -> Firebase FCM / APNs) respecting user preferences.
 */
async function sendNotification({
  userId = 'u_me',
  category = 'purchases',
  title,
  body,
  data = {},
  channelId = 'default',
}) {
  const now = Date.now();
  const id = `notif_${now}_${crypto.randomInt(100, 999)}`;
  const targetUser = userId || 'u_me';
  const prefs = getUserPreferences(targetUser);

  const allowInApp = isChannelAllowed(prefs, category, 'inapp');
  const allowPush = isChannelAllowed(prefs, category, 'push');

  if (allowInApp) {
    const storeUser = targetUser === 'broadcast' ? 'u_me' : targetUser;
    db.prepare(`
      INSERT INTO notifications (id, user_id, category, title, body, data_json, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `).run(id, storeUser, category, title, body, JSON.stringify(data || {}), now);

    if (ioRef) {
      ioRef.emit('notification:new', {
        id,
        userId: storeUser,
        category,
        title,
        body,
        data,
        createdAt: now,
      });
    }
  }

  let pushResult = { sent: 0 };
  if (allowPush) {
    const rows =
      targetUser === 'broadcast'
        ? db.prepare('SELECT token FROM push_tokens').all()
        : db
            .prepare('SELECT token FROM push_tokens WHERE user_id = ? OR user_id = ?')
            .all(targetUser, 'u_me');

    const expoMessages = rows
      .map((r) => r.token)
      .filter((t) => typeof t === 'string' && t.startsWith('ExponentPushToken['))
      .map((to) => ({
        to,
        sound: 'default',
        title,
        body,
        data: { ...data, category, notificationId: id },
        channelId,
      }));

    if (expoMessages.length > 0) {
      pushResult = await sendExpoPushMessages(expoMessages);
    }
  }

  return { id, inAppSaved: allowInApp, pushResult };
}

module.exports = {
  setNotificationIO,
  sendNotification,
  getUserPreferences,
};
