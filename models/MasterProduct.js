const mongoose = require('mongoose');

const faqSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    question: { type: String, required: true },
    answerScript: { type: String, required: true },
    clipKey: { type: String, default: 'overview' },
  },
  { _id: false }
);

const autoSlicedClipSchema = new mongoose.Schema(
  {
    questionText: { type: String, required: true },
    answerScript: { type: String, required: true },
    clipKey: { type: String, required: true },
    videoUrl: { type: String, required: true },
    embedding: { type: [Number], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const masterProductSchema = new mongoose.Schema({
  sku: { type: String, required: true, unique: true },
  title: { type: String, required: true, index: true },
  category: { type: String, required: true },
  description: { type: String, default: '' },
  features: [{ type: String }],
  images: [{ type: String }],
  productClips: {
    overview: String,
    camera: String,
    battery: String,
    build: String,
    box: String,
  },
  top5FAQs: [faqSchema],
  autoSlicedClips: [autoSlicedClipSchema],
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.MasterProduct || mongoose.model('MasterProduct', masterProductSchema);
