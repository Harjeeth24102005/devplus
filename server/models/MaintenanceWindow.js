const mongoose = require('mongoose');

const maintenanceWindowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  targetIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', required: true }],
  startTime: { type: Date, required: true, index: true },
  endTime: { type: Date, required: true, index: true },
  suppressAlerts: { type: Boolean, default: true },
}, { timestamps: true });

maintenanceWindowSchema.index({ userId: 1, startTime: 1, endTime: 1 });

module.exports = mongoose.model('MaintenanceWindow', maintenanceWindowSchema);
