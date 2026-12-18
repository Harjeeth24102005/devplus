const COLORS = {
  ink: '#18181B',
  muted: '#52525B',
  cobalt: '#1D4ED8',
  border: '#D6D3D1',
  surface: '#F5F2EB',
  green: '#15803D',
  red: '#B91C1C',
  amber: '#92400E',
};

/**
 * Render an evidence-based PDF buffer directly from a saved WebsiteScan document.
 */
const generateScanPdfBuffer = async (scan) => {
  const mod = await import('pdfkit');
  const PDFDocument = mod.default || mod;
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 45, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const report = scan.report || {};
    const summary = report.summary || {};
    const checks = Array.isArray(report.checks) ? report.checks : [];
    const timings = report.timings || {};
    const tls = report.tls || {};
    const ai = report.aiVerification || {};

    const issuesAndWarnings = checks.filter((c) => c.status === 'ISSUE' || c.status === 'WARNING');
    const notVerified = checks.filter((c) => c.status === 'NOT_VERIFIED');

    // Header
    doc.fontSize(20).fillColor(COLORS.cobalt).text('DevPulse Website Checker Report');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor(COLORS.muted).text(`Target URL: ${scan.url || scan.websiteUrl || 'N/A'}`);
    if (scan.finalUrl && scan.finalUrl !== (scan.url || scan.websiteUrl)) {
      doc.text(`Final Destination URL: ${scan.finalUrl}`);
    }
    doc.text(`Scanned At: ${new Date(report.checkedAt || scan.finishedAt || scan.createdAt || Date.now()).toISOString()}`);
    doc.text(`Scanner Version: ${scan.scannerVersion || report.scannerVersion || '2.0.0'}`);
    doc.moveDown(0.8);

    // Divider
    doc.moveTo(45, doc.y).lineTo(550, doc.y).strokeColor(COLORS.border).stroke();
    doc.moveDown(0.8);

    // Verdict Box
    const verdict = report.verdict || scan.scanStatus || 'Completed';
    const verdictColor = verdict === 'No issue' || verdict === 'Looks healthy'
      ? COLORS.green
      : verdict === 'Partially verified'
        ? COLORS.amber
        : COLORS.red;

    doc.fontSize(16).fillColor(verdictColor).text(`Verdict: ${verdict.toUpperCase()}`);
    doc.moveDown(0.25);
    doc.fontSize(10).fillColor(COLORS.ink).text(
      report.verdictSentence
      || (issuesAndWarnings.length === 0
        ? 'No issues detected in completed checks.'
        : `${issuesAndWarnings.length} issue/warning item(s) require attention.`),
    );
    doc.moveDown(0.6);

    // Summary Buckets
    doc.fontSize(10).fillColor(COLORS.muted).text(
      `Checks Summary — Total: ${summary.total ?? checks.length} | Issues: ${summary.issues ?? 0} | Warnings: ${summary.warnings ?? 0} | Info: ${summary.info ?? 0} | Passed: ${summary.passed ?? 0} | N/A: ${summary.notApplicable ?? 0} | Not Verified: ${summary.notVerified ?? 0}`,
    );
    doc.moveDown(0.8);

    // Validation warning if present
    if (scan.validation && scan.validation.ok === false) {
      doc.fontSize(11).fillColor(COLORS.red).text('REPORT SELF-CHECK FAILED:');
      for (const err of scan.validation.errors || []) {
        doc.fontSize(9).fillColor(COLORS.red).text(`- ${err}`);
      }
      doc.moveDown(0.8);
    }

    // Core Section: Issues Found & How to Solve Them OR Clear NO ISSUE statement
    doc.fontSize(13).fillColor(COLORS.ink).text(
      issuesAndWarnings.length === 0 ? 'Issue Check Result: NO ISSUE' : 'Detected Issues & How to Solve Them',
    );
    doc.moveDown(0.4);

    if (issuesAndWarnings.length === 0) {
      doc.fontSize(10).fillColor(COLORS.green).text(
        notVerified.length > 0
          ? 'No issues were detected in the checks that completed, though some checks could not be verified (see Not Verified section).'
          : 'No issues detected. Availability, HTTPS/TLS certificate, HTML structure, and checked links are working properly.',
      );
      doc.moveDown(0.8);
    } else {
      for (const item of issuesAndWarnings) {
        if (doc.y > 700) doc.addPage();
        doc.fontSize(11).fillColor(item.status === 'ISSUE' ? COLORS.red : COLORS.amber)
          .text(`[${item.status}] ${item.title} (${item.severity || 'medium'})`);
        doc.fontSize(9.5).fillColor(COLORS.ink).text(`What is wrong: ${item.plainExplanation || item.observed}`);
        doc.fontSize(9).fillColor(COLORS.muted).text(`Evidence: ${item.evidence}`);
        if (item.whyItMatters) {
          doc.fontSize(9).fillColor(COLORS.muted).text(`Why it matters: ${item.whyItMatters}`);
        }
        if (item.fix) {
          doc.fontSize(9.5).fillColor(COLORS.cobalt).text(`How to solve: ${item.fix}`);
        }
        doc.moveDown(0.5);
      }
    }

    if (notVerified.length > 0) {
      if (doc.y > 700) doc.addPage();
      doc.fontSize(12).fillColor(COLORS.amber).text('Not Verified Checks');
      doc.moveDown(0.3);
      for (const nv of notVerified) {
        doc.fontSize(9.5).fillColor(COLORS.ink).text(`- ${nv.title}: ${nv.evidence || nv.plainExplanation}`);
      }
      doc.moveDown(0.6);
    }

    // Performance & TLS Details
    if (doc.y > 680) doc.addPage();
    doc.fontSize(12).fillColor(COLORS.ink).text('Performance & Certificate Measurements');
    doc.moveDown(0.3);
    if (timings.totalMedianMs !== undefined && timings.totalMedianMs !== null) {
      doc.fontSize(9.5).fillColor(COLORS.muted).text(
        `Response Latency: ${timings.totalMedianMs} ms median (min ${timings.totalMinMs ?? timings.totalMedianMs} ms / max ${timings.totalMaxMs ?? timings.totalMedianMs} ms) | TTFB: ${timings.ttfbMedianMs ?? timings.ttfbMs} ms | DNS: ${timings.dnsMs ?? 0} ms | TCP: ${timings.tcpMs ?? 0} ms | TLS: ${timings.tlsMs ?? 0} ms`,
      );
      doc.text(
        `Payload Size: ${timings.compressedSizeBytes ?? 0} bytes compressed (${timings.contentEncoding || 'identity'}) -> ${timings.decodedSizeBytes ?? 0} bytes decoded`,
      );
    }
    if (tls.inspected) {
      doc.text(
        `TLS Certificate: ${tls.sslStatus || tls.status} | Issuer: ${tls.issuer || 'Unknown'} | Protocol: ${tls.protocol || 'Unknown'} | Valid Until: ${tls.validTo ? new Date(tls.validTo).toISOString().slice(0, 10) : 'N/A'} (${tls.daysLeft ?? '?'} days left)`,
      );
    }
    doc.moveDown(0.6);

    // NVIDIA AI / PII Verification Summary (when executed)
    if (ai && (ai.piiChecked || ai.aiChecked)) {
      if (doc.y > 700) doc.addPage();
      doc.fontSize(12).fillColor(COLORS.ink).text('NVIDIA NIM Fact & PII Verification');
      doc.moveDown(0.3);
      if (ai.piiSummary) doc.fontSize(9.5).fillColor(COLORS.muted).text(`GLiNER2 PII Scan: ${ai.piiSummary}`);
      if (ai.boltSummary) doc.fontSize(9.5).fillColor(COLORS.muted).text(`Nemotron Summary: ${ai.boltSummary}`);
      doc.moveDown(0.6);
    }

    // Complete Check Evidence Appendix
    if (checks.length > 0) {
      if (doc.y > 680) doc.addPage();
      doc.fontSize(12).fillColor(COLORS.ink).text('Complete Check Evidence Log');
      doc.moveDown(0.3);
      for (const chk of checks) {
        if (doc.y > 730) doc.addPage();
        doc.fontSize(9).fillColor(COLORS.ink).text(`[${chk.status}] ${chk.title} — Observed: ${chk.observed} (${chk.method || 'check'})`);
      }
    }

    // Footer Disclaimer
    doc.moveDown(1);
    doc.fontSize(8.5).fillColor(COLORS.muted).text(
      report.footerDisclosure
      || 'Single-point public check from one location. Headers can vary by CDN, region or User-Agent. Public scans cannot see private backend logs.',
      { align: 'left' },
    );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = {
  generateScanPdfBuffer,
};
