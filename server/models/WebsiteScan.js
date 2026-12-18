const mongoose = require('mongoose');

const checkItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  category: { type: String, required: true },
  status: {
    type: String,
    enum: ['PASS', 'ISSUE', 'WARNING', 'INFO', 'NOT_APPLICABLE', 'NOT_VERIFIED'],
    required: true,
  },
  severity: { type: String, enum: ['high', 'medium', 'low'], default: 'low' },
  observed: { type: String, default: '' },
  expected: { type: String, default: '' },
  evidence: { type: String, default: '' },
  rawHeaders: { type: [String], default: [] },
  method: { type: String, default: '' },
  plainExplanation: { type: String, default: '' },
  whyItMatters: { type: String, default: '' },
  fix: { type: String, default: '' },
  fixKey: { type: String, default: null },
  fixSnippets: { type: mongoose.Schema.Types.Mixed, default: null },
  cautionNote: { type: String, default: '' },
  reproduceCommand: { type: String, default: '' },
  checkedAt: { type: Date, default: Date.now },
  target: { type: String, default: '' },
}, { _id: false });

const websiteScanSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  websiteUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  finalUrl: { type: String, trim: true, maxlength: 2048, default: '' },
  status: {
    type: String,
    enum: ['queued', 'running', 'done', 'failed'],
    default: 'done',
    index: true,
  },
  startedAt: { type: Date, default: Date.now },
  finishedAt: { type: Date, default: null },
  durationMs: { type: Number, default: null },
  errorCode: { type: String, default: '' },
  errorMessage: { type: String, default: '' },
  progress: {
    stage: { type: String, default: 'queued' },
    message: { type: String, default: 'Waiting in queue...' },
    percent: { type: Number, default: 0 },
  },
  scannerVersion: { type: String, default: '2.0.0' },

  // Primary structured evidence-based report (Section 6)
  report: {
    type: {
      url: String,
      finalUrl: String,
      checkedAt: Date,
      scannerVersion: String,
      isAvailable: Boolean,
      httpStatusCode: Number,
      httpStatusMessage: String,
      contentType: String,
      spa: Boolean,
      renderMethod: String,
      verdict: {
        type: String,
        enum: ['No issue', 'Issues found', 'Looks healthy', 'Needs attention', 'Partially verified'],
      },
      verdictSentence: String,
      aiVerification: { type: mongoose.Schema.Types.Mixed, default: null },
      summary: {
        total: Number,
        issues: Number,
        warnings: Number,
        info: Number,
        passed: Number,
        notApplicable: Number,
        notVerified: Number,
      },
      checks: { type: [checkItemSchema], default: [] },
      securityHeaders: { type: [mongoose.Schema.Types.Mixed], default: [] },
      rawResponseHeaders: { type: mongoose.Schema.Types.Mixed, default: {} },
      rawHeaderPairs: { type: [String], default: [] },
      timings: { type: mongoose.Schema.Types.Mixed, default: {} },
      tls: { type: mongoose.Schema.Types.Mixed, default: {} },
      redirects: { type: mongoose.Schema.Types.Mixed, default: {} },
      crawl: { type: mongoose.Schema.Types.Mixed, default: {} },
      crawlSummary: { type: mongoose.Schema.Types.Mixed, default: {} },
      footerDisclosure: {
        type: String,
        default: 'Single-point public check from one location. Headers can vary by CDN, region or User-Agent. Public scans cannot see private backend logs.',
      },
    },
    default: null,
  },

  validation: {
    ok: { type: Boolean, default: true },
    errors: { type: [String], default: [] },
  },

  // Backward-compatible flat summary fields consumed by Dashboard & Monitoring Integrations
  scanStatus: {
    type: String,
    enum: ['Healthy', 'Warning', 'Critical', 'Unreachable', 'Queued'],
    default: 'Queued',
    index: true,
  },
  isAvailable: { type: Boolean, default: false },
  httpStatusCode: { type: Number, default: null },
  httpStatusMessage: { type: String, default: '' },
  responseTime: { type: Number, default: null },
  responseCategory: {
    type: String,
    enum: ['Fast', 'Moderate', 'Slow', 'Unavailable'],
    default: 'Unavailable',
  },
  sslStatus: {
    type: String,
    enum: ['Valid', 'Expiring Soon', 'Invalid', 'Not Applicable (HTTP)', 'Unavailable'],
    default: 'Unavailable',
  },
  sslIssuer: { type: String, default: null },
  sslExpiryDate: { type: Date, default: null },
  sslDetails: { type: String, default: '' },
  pagesChecked: { type: Number, default: 0 },
  brokenLinks: { type: Number, default: 0 },
  successfulPages: { type: Number, default: 0 },
  detectedIssues: { type: [String], default: [] },
  recommendations: { type: [String], default: [] },
}, { timestamps: true });

websiteScanSchema.index({ userId: 1, url: 1, startedAt: -1 });
websiteScanSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('WebsiteScan', websiteScanSchema);
