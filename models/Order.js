const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  buyerId: { type: String, default: 'u_me' },
  listingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SellerListing',
    required: true,
  },
  sellerId: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  totalAmount: { type: Number, required: true },
  shippingAddress: {
    name: String,
    phone: String,
    addressLine: String,
    city: String,
    pincode: String,
  },
  paymentMethod: { type: String, default: 'UPI' },
  paymentStatus: { type: String, enum: ['pending', 'paid', 'failed'], default: 'paid' },
  orderStatus: { type: String, enum: ['placed', 'shipped', 'delivered'], default: 'placed' },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
