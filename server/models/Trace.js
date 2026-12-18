const mongoose = require('mongoose');

const spanSchema = new mongoose.Schema({
  stepName: { type: String, required: true, trim: true, maxlength: 150 },
  endpoint: { type: String, required: true, trim: true, maxlength: 500 },
  method: { type: String, default: 'GET', maxlength: 16 },
  statusCode: { type: Number, required: true, min: 100, max: 599 },
  responseTime: { type: Number, required: true, min: 0 },
  errorMessage: { type: String, default: '', maxlength: 1000 },
  timestamp: { type: Date, default: Date.now },
}, { _id: false });

const traceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
  traceId: { type: String, required: true, trim: true, maxlength: 128, index: true },
  rootEndpoint: { type: String, required: true, trim: true, maxlength: 500 },
  totalDurationMs: { type: Number, default: 0, min: 0 },
  hasErrors: { type: Boolean, default: false, index: true },
  spans: { type: [spanSchema], default: [] },
}, { timestamps: true });

traceSchema.index({ userId: 1, traceId: 1 }, { unique: true });

module.exports = mongoose.model('Trace', traceSchema);
