const crypto = require('crypto');
const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema({
  incidentCode: {
    type: String,
    unique: true,
    index: true,
    default: () => `INC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
  },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 4000, default: '' },
  triggerReason: { type: String, trim: true, maxlength: 1000, default: '' },
  application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null, index: true },
  monitoringTarget: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', default: null, index: true },
  endpoint: { type: String, trim: true, maxlength: 500, default: 'Multiple endpoints' },
  severity: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Medium', index: true },
  errorRate: { type: Number, min: 0, max: 100, default: 0 },
  thresholdAtTrigger: { type: Number, min: 0, max: 100, default: 5 },
  status: { type: String, enum: ['Open', 'Investigating', 'In Progress', 'Resolved'], default: 'Open', index: true },
  assignedDeveloper: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  relatedEvents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Event' }],
  investigationNotes: { type: String, trim: true, maxlength: 4000, default: '' },
  resolutionNotes: { type: String, trim: true, maxlength: 4000, default: '' },
  resolvedAt: { type: Date, default: null },
  autoDetected: { type: Boolean, default: false },
  autoRecovered: { type: Boolean, default: false },
  fingerprint: { type: String, index: true, sparse: true },
}, { timestamps: true });

incidentSchema.index({ application: 1, endpoint: 1, status: 1 });
incidentSchema.index({ monitoringTarget: 1, status: 1 });
incidentSchema.index({ status: 1, severity: 1, createdAt: -1 });

module.exports = mongoose.model('Incident', incidentSchema);
