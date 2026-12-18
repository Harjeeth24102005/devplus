const mongoose = require('mongoose');

const alertRuleSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  targetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', default: null },
  applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
  ruleType: {
    type: String,
    enum: ['latency_above', 'consecutive_failures', 'ssl_expiring', 'api_error_rate'],
    required: true,
  },
  thresholdValue: { type: Number, required: true, min: 1 },
  enabled: { type: Boolean, default: true },
  sendEmail: { type: Boolean, default: false },
  lastTriggeredAt: { type: Date, default: null },
}, { timestamps: true });

alertRuleSchema.index({ userId: 1, enabled: 1 });

module.exports = mongoose.model('AlertRule', alertRuleSchema);
