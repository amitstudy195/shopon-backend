const mongoose = require('mongoose');

// roleCode: 0 = User (Buyer), 1 = Admin, 2 = Seller
const UserSchema = new mongoose.Schema(
  {
    uid: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, index: true },
    displayName: { type: String, default: '' },
    roleCode: { type: Number, enum: [0, 1, 2], default: 0 },
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', UserSchema);
