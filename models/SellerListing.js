const mongoose = require('mongoose');

const sellerListingSchema = new mongoose.Schema({
  sellerId: { type: String, required: true },
  sellerName: { type: String, default: 'ShopOn Seller' },
  masterProductId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MasterProduct',
    required: true,
  },
  price: { type: Number, required: true },
  stock: { type: Number, required: true, default: 1 },
  hasAIAvatar: { type: Boolean, default: true },
  avatarPlan: { type: String, enum: ['digital_twin', 'ready_made', 'free', 'paid'], default: 'ready_made' },
  avatarId: { type: String, default: 'av_priya_hinglish' },
  avatarVoiceLang: { type: String, default: 'hi-IN' },
  reviewVideoUrl: { type: String },
  reviewScript: { type: String },
  avatarFAQVideos: { type: mongoose.Schema.Types.Mixed, default: {} },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.SellerListing || mongoose.model('SellerListing', sellerListingSchema);
