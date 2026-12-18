const mongoose = require('mongoose');

const applicationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  environment: { type: String, enum: ['Development', 'Staging', 'Production'], required: true, default: 'Development' },
  url: { type: String, trim: true, maxlength: 500, default: '' },
  monitoringStatus: { type: String, enum: ['Active', 'Paused'], default: 'Active', index: true },
  errorThreshold: { type: Number, min: 1, max: 100, default: 5 },
  windowMinutes: { type: Number, min: 1, max: 1440, default: 5 },
  minRequestsForAlert: { type: Number, min: 1, max: 1000, default: 5 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  apiKeyHash: { type: String, required: true, unique: true, select: false },
  apiKeyPrefix: { type: String, required: true },
  lastEventAt: { type: Date, default: null },
}, { timestamps: true });

applicationSchema.index({ owner: 1, createdAt: -1 });
applicationSchema.index({ owner: 1, name: 1 });

module.exports = mongoose.model('Application', applicationSchema);
