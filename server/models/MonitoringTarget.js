const mongoose = require('mongoose');

const headerPairSchema = new mongoose.Schema({
  key: { type: String, required: true, trim: true, maxlength: 120 },
  value: { type: String, default: '', maxlength: 2000 },
}, { _id: false });

const validationRuleSchema = new mongoose.Schema({
  field: { type: String, required: true, trim: true, maxlength: 200 },
  operator: { type: String, enum: ['exists', 'equals', 'contains', 'not_empty'], default: 'exists' },
  expectedValue: { type: String, default: '', maxlength: 500 },
}, { _id: false });

const monitoringTargetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  type: { type: String, enum: ['url', 'api'], required: true, index: true },
  url: { type: String, required: true, trim: true, maxlength: 2048 },

  // API-specific configuration
  method: {
    type: String,
    enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'],
    default: 'GET',
    uppercase: true,
  },
  headers: { type: [headerPairSchema], default: [] },
  authType: { type: String, enum: ['none', 'bearer', 'api_key', 'basic'], default: 'none' },
  authHeaderName: { type: String, trim: true, default: 'Authorization', maxlength: 100 },
  encryptedAuthSecret: { type: String, select: false, default: '' },
  authSecretMask: { type: String, default: '' },
  requestBody: { type: String, default: '', maxlength: 20000 },
  expectedStatus: { type: Number, min: 100, max: 599, default: 200 },
  requireJson: { type: Boolean, default: false },
  validationRules: { type: [validationRuleSchema], default: [] },

  // URL-specific options
  checkLinks: { type: Boolean, default: true },
  maxLinks: { type: Number, min: 1, max: 15, default: 5 },

  // Common thresholds & scheduling
  latencyThresholdMs: { type: Number, min: 50, max: 60000, default: 1500 },
  timeoutMs: { type: Number, min: 1000, max: 30000, default: 8000 },
  retryCount: { type: Number, min: 0, max: 3, default: 1 },
  consecutiveFailureThreshold: { type: Number, min: 1, max: 20, default: 1 },
  intervalMinutes: { type: Number, min: 1, max: 1440, default: 5 },
  isPaused: { type: Boolean, default: false, index: true },

  // Current computed state (never fabricated)
  healthStatus: {
    type: String,
    enum: ['Healthy', 'Degraded', 'Critical', 'Insufficient Data', 'Paused'],
    default: 'Insufficient Data',
    index: true,
  },
  consecutiveFailures: { type: Number, default: 0 },
  lastCheckedAt: { type: Date, default: null },
  nextCheckAt: { type: Date, default: Date.now, index: true },
  lastStatusCode: { type: Number, default: null },
  lastResponseTimeMs: { type: Number, default: null },
  lastSslStatus: { type: String, default: 'Unavailable' },
  lastSslExpiryDate: { type: Date, default: null },
  lastResponseHash: { type: String, default: '' },
}, { timestamps: true });

monitoringTargetSchema.index({ userId: 1, type: 1, createdAt: -1 });
monitoringTargetSchema.index({ isPaused: 1, nextCheckAt: 1 });

module.exports = mongoose.model('MonitoringTarget', monitoringTargetSchema);
