const mongoose = require('mongoose');

const checkedLinkSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 2048 },
  statusCode: { type: Number, default: null },
  ok: { type: Boolean, required: true },
  responseTime: { type: Number, default: null },
  error: { type: String, default: '' },
}, { _id: false });

const skippedLinkSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 2048 },
  reason: { type: String, required: true, maxlength: 300 },
}, { _id: false });

const monitoringCheckSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', required: true, index: true },
  targetType: { type: String, enum: ['url', 'api'], required: true },
  url: { type: String, required: true, maxlength: 2048 },
  method: { type: String, default: 'GET' },
  available: { type: Boolean, required: true },
  healthStatus: {
    type: String,
    enum: ['Healthy', 'Degraded', 'Critical', 'Insufficient Data', 'Paused'],
    required: true,
  },
  statusCode: { type: Number, default: null },
  responseTimeMs: { type: Number, default: null },
  responseHeaders: { type: mongoose.Schema.Types.Mixed, default: {} },
  responseBodySnippet: { type: String, default: '', maxlength: 4000 },
  responseHash: { type: String, default: '' },
  responseChanged: { type: Boolean, default: false },
  jsonValid: { type: Boolean, default: null },
  validationPassed: { type: Boolean, default: null },
  validationErrors: { type: [String], default: [] },
  sslStatus: { type: String, default: 'Unavailable' },
  sslIssuer: { type: String, default: null },
  sslExpiryDate: { type: Date, default: null },
  sslDetails: { type: String, default: '' },
  pagesChecked: { type: Number, default: 0 },
  successfulPages: { type: Number, default: 0 },
  brokenLinks: { type: Number, default: 0 },
  checkedLinks: { type: [checkedLinkSchema], default: [] },
  skippedLinks: { type: [skippedLinkSchema], default: [] },
  attempts: { type: Number, default: 1 },
  cancelled: { type: Boolean, default: false },
  inMaintenance: { type: Boolean, default: false },
  isAnomaly: { type: Boolean, default: false },
  anomalyDetails: {
    status: { type: String, enum: ['Normal', 'Anomaly', 'Insufficient Data'], default: 'Insufficient Data' },
    measuredValue: { type: Number, default: null },
    baselineMean: { type: Number, default: null },
    baselineStdDev: { type: Number, default: null },
    differenceMs: { type: Number, default: null },
    explanation: { type: String, default: '' },
  },
  issues: { type: [String], default: [] },
  recommendations: { type: [String], default: [] },
  triggerType: { type: String, enum: ['manual', 'scheduled'], default: 'manual' },
}, { timestamps: true });

monitoringCheckSchema.index({ targetId: 1, createdAt: -1 });
monitoringCheckSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('MonitoringCheck', monitoringCheckSchema);
