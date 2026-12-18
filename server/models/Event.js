const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
  application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
  eventType: { type: String, enum: ['success', 'error', 'slow', 'slow_request', 'warning'], required: true, index: true },
  endpoint: { type: String, required: true, trim: true, maxlength: 500, index: true },
  method: {
    type: String,
    enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
    default: 'GET',
    uppercase: true,
    trim: true,
  },
  statusCode: { type: Number, required: true, min: 100, max: 599, index: true },
  responseTime: { type: Number, required: true, min: 0 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  environment: { type: String, enum: ['Development', 'Staging', 'Production'], required: true },
  traceId: { type: String, trim: true, maxlength: 128, index: true, default: null },
  timestamp: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

eventSchema.index({ application: 1, endpoint: 1, timestamp: -1 });
eventSchema.index({ application: 1, timestamp: -1 });
eventSchema.index({ timestamp: -1 });
eventSchema.index({ eventType: 1, statusCode: 1 });
eventSchema.index({ traceId: 1, timestamp: 1 });

module.exports = mongoose.model('Event', eventSchema);
