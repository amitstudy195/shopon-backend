const mongoose = require('mongoose');
const { db } = require('../db');

const SYNC_TABLES = [
  { table: 'users', pk: 'id' },
  { table: 'products', pk: 'id' },
  { table: 'master_products', pk: 'id' },
  { table: 'seller_listings', pk: 'id' },
  { table: 'orders', pk: 'id' },
  { table: 'seller_follows', pk: ['seller_id', 'buyer_id'] },
  { table: 'seller_applications_v2', pk: 'id' },
  { table: 'sellers', pk: 'user_id' },
  { table: 'geo_zones', pk: 'id' },
  { table: 'user_locations', pk: 'user_id' },
  { table: 'notifications', pk: 'id' },
  { table: 'notification_preferences', pk: 'user_id' },
  { table: 'push_tokens', pk: 'token' },
  { table: 'live_streams', pk: 'id' },
  { table: 'saved_shows', pk: 'stream_id' },
  { table: 'cart_items', pk: 'id' },
];

let mongoReady = false;
let lastSyncAt = 0;

function makeDocKey(row, pk) {
  if (Array.isArray(pk)) {
    return pk.map((k) => String(row[k] ?? '')).join('::');
  }
  return String(row[pk] ?? '');
}

function getSqliteColumns(table) {
  try {
    return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  } catch {
    return [];
  }
}

async function hydrateSqliteFromMongo() {
  if (!mongoReady || !mongoose.connection?.db) return 0;
  const mdb = mongoose.connection.db;
  let restoredTotal = 0;

  for (const { table } of SYNC_TABLES) {
    const cols = getSqliteColumns(table);
    if (cols.length === 0) continue;

    try {
      const docs = await mdb.collection(table).find({}).toArray();
      if (!docs || docs.length === 0) continue;

      const placeholders = cols.map(() => '?').join(', ');
      const stmt = db.prepare(
        `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`
      );

      db.exec('BEGIN');
      try {
        for (const doc of docs) {
          const vals = cols.map((c) => (doc[c] === undefined ? null : doc[c]));
          stmt.run(...vals);
          restoredTotal += 1;
        }
        db.exec('COMMIT');
      } catch (innerErr) {
        db.exec('ROLLBACK');
        console.warn(`[MongoSync] Hydrate rollback for ${table}:`, innerErr.message);
      }
    } catch (err) {
      console.warn(`[MongoSync] Hydrate skipped for ${table}:`, err.message);
    }
  }

  return restoredTotal;
}

async function syncAllToMongo() {
  if (!mongoReady || !mongoose.connection?.db) return { ok: false, reason: 'not_connected' };
  const mdb = mongoose.connection.db;
  let syncedRows = 0;

  for (const { table, pk } of SYNC_TABLES) {
    const cols = getSqliteColumns(table);
    if (cols.length === 0) continue;

    try {
      const rows = db.prepare(`SELECT * FROM ${table}`).all();
      if (!rows || rows.length === 0) continue;

      const ops = rows.map((row) => {
        const docKey = makeDocKey(row, pk);
        return {
          replaceOne: {
            filter: { _syncKey: docKey },
            replacement: { ...row, _syncKey: docKey, _syncedAt: Date.now() },
            upsert: true,
          },
        };
      });

      if (ops.length > 0) {
        await mdb.collection(table).bulkWrite(ops, { ordered: false });
        syncedRows += ops.length;
      }
    } catch (err) {
      console.warn(`[MongoSync] Push failed for ${table}:`, err.message);
    }
  }

  lastSyncAt = Date.now();
  return { ok: true, syncedRows, lastSyncAt };
}

async function initMongoSync() {
  const uri = (process.env.MONGO_URI || '').trim();
  if (!uri) {
    console.log('[MongoSync] MONGO_URI not set; running with local SQLite only.');
    return { connected: false };
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
    });
    mongoReady = true;
    console.log('[MongoSync] Connected to MongoDB Atlas!');

    const restored = await hydrateSqliteFromMongo();
    const pushed = await syncAllToMongo();
    console.log(`[MongoSync] Hydrated ${restored} rows from Atlas, synced ${pushed.syncedRows || 0} rows to Atlas.`);

    // Periodic background sync every 12s so new signups/orders/follows persist to Atlas
    setInterval(() => {
      syncAllToMongo().catch(() => {});
    }, 12000).unref();

    return { connected: true, restored, syncedRows: pushed.syncedRows || 0 };
  } catch (err) {
    mongoReady = false;
    console.warn('[MongoSync] MongoDB Atlas connection failed:', err.message);
    return { connected: false, error: err.message };
  }
}

function getMongoStatus() {
  return {
    connected: mongoReady && mongoose.connection?.readyState === 1,
    readyState: mongoose.connection?.readyState ?? 0,
    lastSyncAt,
    tables: SYNC_TABLES.map((t) => t.table),
  };
}

module.exports = {
  initMongoSync,
  syncAllToMongo,
  getMongoStatus,
};
