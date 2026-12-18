const { z } = require('zod');
const WebsiteScan = require('../models/WebsiteScan');
const websiteScanner = require('../utils/websiteScannerService');
const scanJobManager = require('../utils/scanJobManager');
const { validateReport } = require('../utils/validateReport');
const { generateScanPdfBuffer } = require('../utils/pdfReportService');
const { validateStaticScanUrl } = require('../utils/ssrfGuard');
const { escapeRegex, isValidObjectId } = require('../utils/validators');

const scanRequestSchema = z.object({
  url: z.string().trim().min(3, 'Please enter a valid website URL (for example, example.com)').max(2048),
  maxPages: z.coerce.number().int().min(1).max(25).default(25),
});

const buildMarkdownExport = (scan) => {
  const report = scan.report || {};
  const summary = report.summary || {};
  const checks = report.checks || [];
  const timings = report.timings || {};
  const tls = report.tls || {};

  const lines = [
    `# DevPulse Website Checker Report`,
    ``,
    `- **Scanned URL:** ${scan.url || scan.websiteUrl}`,
    `- **Final URL:** ${scan.finalUrl || report.finalUrl || scan.url}`,
    `- **Scanned At:** ${(scan.finishedAt || scan.createdAt || new Date()).toISOString()}`,
    `- **Scanner Version:** ${scan.scannerVersion || report.scannerVersion || '2.0.0'}`,
    `- **Verdict:** ${report.verdict || scan.scanStatus}`,
    `- **Summary:** ${report.verdictSentence || ''}`,
    ``,
    `## Summary Counts`,
    `- Total Checks: ${summary.total ?? checks.length}`,
    `- Issues: ${summary.issues ?? 0}`,
    `- Warnings: ${summary.warnings ?? 0}`,
    `- Info: ${summary.info ?? 0}`,
    `- Passed: ${summary.passed ?? 0}`,
    `- Not Applicable: ${summary.notApplicable ?? 0}`,
    `- Not Verified: ${summary.notVerified ?? 0}`,
    ``,
  ];

  if (scan.validation && !scan.validation.ok) {
    lines.push(`## Report Self-Check Failed`);
    for (const e of scan.validation.errors || []) lines.push(`- ${e}`);
    lines.push(``);
  }

  if (timings.totalMedianMs !== undefined && timings.totalMedianMs !== null) {
    lines.push(
      `## Timings (Cold Sample 1 + 3-Sample Median)`,
      `- Cold DNS: ${timings.dnsMs ?? 'N/A'} ms | TCP: ${timings.tcpMs ?? 'N/A'} ms | TLS: ${timings.tlsMs ?? 'N/A'} ms`,
      `- TTFB Median: ${timings.ttfbMedianMs ?? timings.ttfbMs} ms (min ${timings.ttfbMinMs ?? timings.ttfbMs} / max ${timings.ttfbMaxMs ?? timings.ttfbMs})`,
      `- Total Median: ${timings.totalMedianMs} ms (min ${timings.totalMinMs ?? timings.totalMedianMs} / max ${timings.totalMaxMs ?? timings.totalMedianMs})`,
      `- Compression: ${timings.contentEncoding || 'identity'} (${timings.compressedSizeBytes ?? 0}B wire / ${timings.decodedSizeBytes ?? 0}B decoded)`,
      ``,
    );
  }

  if (tls.inspected) {
    lines.push(
      `## TLS Certificate`,
      `- Status: ${tls.sslStatus || tls.status}`,
      `- Issuer: ${tls.issuer || 'Unknown'} | Subject: ${tls.subject || 'Unknown'}`,
      `- Protocol: ${tls.protocol || 'Unknown'} | Hostname Match: ${tls.hostnameMatched ? 'Yes' : 'No'}`,
      `- Valid: ${tls.validFrom ? new Date(tls.validFrom).toISOString().slice(0, 10) : 'N/A'} to ${tls.validTo ? new Date(tls.validTo).toISOString().slice(0, 10) : 'N/A'} (${tls.daysLeft ?? '?'} days left)`,
      ``,
    );
  }

  lines.push(`## Detailed Checks`, ``);
  for (const c of checks) {
    lines.push(`### [${c.status}] ${c.title} (${c.category} · ${c.severity})`);
    lines.push(`- **Observed:** ${c.observed}`);
    lines.push(`- **Expected:** ${c.expected}`);
    lines.push(`- **Evidence:** ${c.evidence}`);
    lines.push(`- **Method:** ${c.method} · **Checked At:** ${c.checkedAt ? new Date(c.checkedAt).toISOString() : ''}`);
    if (c.whyItMatters) lines.push(`- **Why It Matters:** ${c.whyItMatters}`);
    if (c.fix) lines.push(`- **How to Fix:** ${c.fix}`);
    if (c.reproduceCommand) lines.push(`- **Reproduce:** \`${c.reproduceCommand}\``);
    lines.push(``);
  }

  lines.push(`---`, `*${report.footerDisclosure || 'Single-point public check from one location. Headers can vary by CDN, region or User-Agent. Public scans cannot see private backend logs.'}*`);
  return lines.join('\n');
};

exports.createScan = async (req, res, next) => {
  try {
    const input = scanRequestSchema.parse(req.body);
    const normalizedUrl = websiteScanner.normalizeInputUrl(input.url);
    const staticValidated = validateStaticScanUrl(normalizedUrl);
    const cleanUrl = staticValidated.url.toString();

    const queuedDoc = await WebsiteScan.create({
      userId: req.user._id,
      url: cleanUrl,
      websiteUrl: cleanUrl,
      finalUrl: cleanUrl,
      status: 'queued',
      startedAt: new Date(),
      scannerVersion: websiteScanner.SCANNER_VERSION,
      scanStatus: 'Queued',
      progress: { stage: 'queued', message: 'Scan queued...', percent: 2 },
    });

    // Trigger asynchronous execution immediately in background worker queue
    scanJobManager.enqueue(queuedDoc._id, { maxPages: input.maxPages });

    return res.status(201).json({
      success: true,
      message: 'Website scan queued',
      scanId: queuedDoc._id,
      status: queuedDoc.status,
      data: queuedDoc,
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid scan request',
      });
    }
    return next(error);
  }
};

exports.listScans = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const filter = { userId: req.user._id };

    if (req.query.status) {
      filter.scanStatus = req.query.status;
    }
    if (req.query.url) {
      const normalized = websiteScanner.normalizeInputUrl(req.query.url);
      try {
        const parsed = new URL(normalized);
        filter.$or = [{ url: parsed.toString() }, { websiteUrl: parsed.toString() }, { websiteUrl: req.query.url }];
      } catch {
        filter.url = new RegExp(escapeRegex(req.query.url), 'i');
      }
    } else if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ url: rx }, { websiteUrl: rx }];
    }

    const [scans, total] = await Promise.all([
      WebsiteScan.find(filter)
        .sort('-startedAt -createdAt')
        .skip((page - 1) * limit)
        .limit(limit),
      WebsiteScan.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: scans,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.getScan = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid scan ID' });
    }
    const scan = await WebsiteScan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!scan) {
      return res.status(404).json({ success: false, message: 'Scan report not found' });
    }

    // Re-run validateReport before sending completed reports (Section 7)
    if (scan.status === 'done' && scan.report) {
      const checkValidation = validateReport(scan.report);
      if (!checkValidation.ok) {
        scan.validation = checkValidation;
        console.error('[DevPulse Pre-Send Validation Failure]', scan._id, checkValidation.errors);
      }
    }

    return res.json({ success: true, data: scan });
  } catch (error) {
    return next(error);
  }
};

exports.streamScanEvents = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid scan ID' });
    }
    const scan = await WebsiteScan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!scan) {
      return res.status(404).json({ success: false, message: 'Scan report not found' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (eventObj) => {
      res.write(`data: ${JSON.stringify(eventObj)}\n\n`);
    };

    if (scan.status === 'done' || scan.status === 'failed') {
      sendEvent({
        type: scan.status,
        scanId: String(scan._id),
        status: scan.status,
        data: scan,
        message: scan.errorMessage || 'Scan finished',
      });
      return res.end();
    }

    sendEvent({
      type: 'progress',
      scanId: String(scan._id),
      status: scan.status,
      progress: scan.progress || { stage: 'queued', message: 'Waiting...', percent: 5 },
    });

    const channel = `scan:${String(scan._id)}`;
    const onUpdate = (payload) => {
      sendEvent(payload);
      if (payload.type === 'done' || payload.type === 'failed') {
        cleanup();
        res.end();
      }
    };

    const cleanup = () => {
      scanJobManager.off(channel, onUpdate);
    };

    scanJobManager.on(channel, onUpdate);
    req.on('close', cleanup);
  } catch (error) {
    return next(error);
  }
};

exports.retryScan = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid scan ID' });
    }
    const prev = await WebsiteScan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!prev) {
      return res.status(404).json({ success: false, message: 'Scan report not found' });
    }

    const queuedDoc = await WebsiteScan.create({
      userId: req.user._id,
      url: prev.url || prev.websiteUrl,
      websiteUrl: prev.websiteUrl || prev.url,
      finalUrl: prev.url || prev.websiteUrl,
      status: 'queued',
      startedAt: new Date(),
      scannerVersion: websiteScanner.SCANNER_VERSION,
      scanStatus: 'Queued',
      progress: { stage: 'queued', message: 'Retrying website scan...', percent: 2 },
    });

    scanJobManager.enqueue(queuedDoc._id, { maxPages: 25 });

    return res.status(201).json({
      success: true,
      message: 'Retry scan queued',
      scanId: queuedDoc._id,
      status: queuedDoc.status,
      data: queuedDoc,
    });
  } catch (error) {
    return next(error);
  }
};

exports.exportScan = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid scan ID' });
    }
    const scan = await WebsiteScan.findOne({ _id: req.params.id, userId: req.user._id });
    if (!scan) {
      return res.status(404).json({ success: false, message: 'Scan report not found' });
    }

    const format = String(req.query.format || 'json').toLowerCase();
    const safeHost = (() => {
      try {
        return new URL(scan.url || scan.websiteUrl).hostname.replace(/[^a-z0-9.-]/gi, '_');
      } catch {
        return 'report';
      }
    })();

    if (format === 'pdf') {
      const pdfBuffer = await generateScanPdfBuffer(scan);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="devpulse-${safeHost}-report.pdf"`);
      return res.send(pdfBuffer);
    }

    if (format === 'md' || format === 'markdown') {
      const md = buildMarkdownExport(scan);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="devpulse-${safeHost}.md"`);
      return res.send(md);
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="devpulse-${safeHost}.json"`);
    return res.send(JSON.stringify({
      scannerVersion: scan.scannerVersion,
      url: scan.url || scan.websiteUrl,
      finalUrl: scan.finalUrl,
      status: scan.status,
      startedAt: scan.startedAt,
      finishedAt: scan.finishedAt,
      durationMs: scan.durationMs,
      validation: scan.validation,
      report: scan.report,
    }, null, 2));
  } catch (error) {
    return next(error);
  }
};

exports.deleteScan = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid scan ID' });
    }
    const deleted = await WebsiteScan.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Scan report not found' });
    }
    return res.json({ success: true, message: 'Scan report deleted successfully' });
  } catch (error) {
    return next(error);
  }
};
