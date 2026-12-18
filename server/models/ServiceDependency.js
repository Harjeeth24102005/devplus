const mongoose = require('mongoose');

const serviceDependencySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  sourceName: { type: String, required: true, trim: true, maxlength: 100 },
  sourceCategory: {
    type: String,
    enum: ['frontend', 'backend_api', 'database', 'external_service', 'auth_service', 'monitoring_target'],
    default: 'backend_api',
  },
  sourceTargetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', default: null },
  dependsOnName: { type: String, required: true, trim: true, maxlength: 100 },
  dependsOnCategory: {
    type: String,
    enum: ['frontend', 'backend_api', 'database', 'external_service', 'auth_service', 'monitoring_target'],
    default: 'database',
  },
  dependsOnTargetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MonitoringTarget', default: null },
  criticality: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'High' },
  notes: { type: String, trim: true, maxlength: 400, default: '' },
}, { timestamps: true });

serviceDependencySchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('ServiceDependency', serviceDependencySchema);
