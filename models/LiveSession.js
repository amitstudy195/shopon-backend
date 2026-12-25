const mongoose = require('mongoose');

const playlistItemSchema = new mongoose.Schema(
  {
    listingId: { type: String, required: true },
    reviewVideoUrl: { type: String, required: true },
    productClipUrl: { type: String, required: true },
    durationSec: { type: Number, default: 45 },
  },
  { _id: false }
);

const liveSessionSchema = new mongoose.Schema({
  sellerId: { type: String, required: true, index: true },
  status: {
    type: String,
    enum: ['live_24x7', 'paused_for_qa', 'ended'],
    default: 'live_24x7',
    index: true,
  },
  playlist: [playlistItemSchema],
  currentIndex: { type: Number, default: 0 },
  currentTimestampSec: { type: Number, default: 0 },
  startedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  viewerCount: { type: Number, default: 0 },
});

module.exports = mongoose.models.LiveSession || mongoose.model('LiveSession', liveSessionSchema);
