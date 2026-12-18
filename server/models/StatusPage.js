const crypto = require('crypto');
const mongoose = require('mongoose');

const statusPageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  slug: {
    type: String,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
    default: () => `status-${crypto.randomBytes(4).toString('hex')}`,
  },
  isPublic: { type: Boolean, default: true },
  targetIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget' }],
}, { timestamps: true });

module.exports = mongoose.model('StatusPage', statusPageSchema);
