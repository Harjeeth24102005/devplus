const EventEmitter = require('events');
const WebsiteScan = require('../models/WebsiteScan');
const websiteScanner = require('./websiteScannerService');
const { validateReport } = require('./validateReport');

const MAX_CONCURRENT_SCANS = Number(process.env.MAX_CONCURRENT_SCANS || 3);

class ScanJobManager extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
    this.queue = [];
    this.activeCount = 0;
  }

  emitProgress(scanId, payload) {
    this.emit(`scan:${String(scanId)}`, payload);
  }

  enqueue(scanId, options = {}) {
    return new Promise((resolve) => {
      this.queue.push({ scanId: String(scanId), options, resolve });
      this.drain();
    });
  }

  drain() {
    while (this.activeCount < MAX_CONCURRENT_SCANS && this.queue.length > 0) {
      const job = this.queue.shift();
      this.activeCount += 1;
      this.executeJob(job)
        .catch(() => {})
        .finally(() => {
          this.activeCount -= 1;
          job.resolve();
          this.drain();
        });
    }
  }

  async executeJob({ scanId, options }) {
    const startedAt = new Date();
    const updateProgress = async (stage, message, percent) => {
      const progress = { stage, message, percent };
      this.emitProgress(scanId, { type: 'progress', scanId, status: 'running', progress });
      await WebsiteScan.findByIdAndUpdate(scanId, { status: 'running', progress }).catch(() => {});
    };

    try {
      const scanDoc = await WebsiteScan.findById(scanId);
      if (!scanDoc) return;

      scanDoc.status = 'running';
      scanDoc.startedAt = startedAt;
      scanDoc.progress = { stage: 'dns', message: 'Starting website check...', percent: 5 };
      await scanDoc.save();
      this.emitProgress(scanId, { type: 'progress', scanId, status: 'running', progress: scanDoc.progress });

      const result = await websiteScanner.scanWebsite(scanDoc.url, {
        ...options,
        onProgress: (stage, message, percent) => {
          updateProgress(stage, message, percent);
        },
      });

      const finishedAt = new Date();
      const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());

      // Normalize validation even if scanWebsite was mocked in tests
      const report = result.report || null;
      const validation = result.validation || (report ? validateReport(report) : { ok: true, errors: [] });

      await WebsiteScan.findByIdAndUpdate(scanId, {
        status: 'done',
        finishedAt,
        durationMs,
        progress: { stage: 'done', message: 'Website scan completed.', percent: 100 },
        scannerVersion: result.scannerVersion || websiteScanner.SCANNER_VERSION,
        url: result.url || result.websiteUrl || scanDoc.url,
        websiteUrl: result.websiteUrl || result.url || scanDoc.url,
        finalUrl: result.finalUrl || scanDoc.url,
        report,
        validation,
        scanStatus: result.scanStatus || 'Healthy',
        isAvailable: result.isAvailable ?? false,
        httpStatusCode: result.httpStatusCode ?? null,
        httpStatusMessage: result.httpStatusMessage || '',
        responseTime: result.responseTime ?? null,
        responseCategory: result.responseCategory || 'Unavailable',
        sslStatus: result.sslStatus || 'Unavailable',
        sslIssuer: result.sslIssuer || null,
        sslExpiryDate: result.sslExpiryDate || null,
        sslDetails: result.sslDetails || '',
        pagesChecked: result.pagesChecked ?? 0,
        brokenLinks: result.brokenLinks ?? 0,
        successfulPages: result.successfulPages ?? 0,
        detectedIssues: result.detectedIssues || [],
        recommendations: result.recommendations || [],
        errorCode: result.errorCode || '',
        errorMessage: result.errorMessage || '',
      });

      const updated = await WebsiteScan.findById(scanId);
      this.emitProgress(scanId, { type: 'done', scanId, status: 'done', data: updated });
    } catch (err) {
      const finishedAt = new Date();
      const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());
      const errorCode = err.code || (err.statusCode === 400 ? 'BLOCKED_ADDRESS' : 'SCAN_FAILED');
      await WebsiteScan.findByIdAndUpdate(scanId, {
        status: 'failed',
        finishedAt,
        durationMs,
        scanStatus: 'Unreachable',
        errorCode,
        errorMessage: err.message || 'Scan failed unexpectedly',
        progress: { stage: 'failed', message: err.message || 'Scan failed', percent: 100 },
      }).catch(() => {});

      const updated = await WebsiteScan.findById(scanId).catch(() => null);
      this.emitProgress(scanId, {
        type: 'failed',
        scanId,
        status: 'failed',
        message: err.message || 'Scan failed',
        data: updated,
      });
    }
  }
}

module.exports = new ScanJobManager();
