const mongoose = require('mongoose');

const incidentActivitySchema = new mongoose.Schema({
  incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  action: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 2000 },
}, { timestamps: true });

incidentActivitySchema.index({ incident: 1, createdAt: 1 });

module.exports = mongoose.model('IncidentActivity', incidentActivitySchema);
