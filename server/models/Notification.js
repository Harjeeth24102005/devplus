const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, maxlength: 180 },
  message: { type: String, required: true, maxlength: 1000 },
  severity: { type: String, enum: ['info', 'warning', 'critical', 'resolved'], default: 'info' },
  channel: { type: String, enum: ['in_app', 'email'], default: 'in_app' },
  emailSent: { type: Boolean, default: false },
  read: { type: Boolean, default: false, index: true },
  relatedTargetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', default: null },
  relatedIncidentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', default: null },
}, { timestamps: true });

notificationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
