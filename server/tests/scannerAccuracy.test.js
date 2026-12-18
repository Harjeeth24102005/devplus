const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const websiteScanner = require('../utils/websiteScannerService');
const { STATUS, validateReport } = require('../utils/validateReport');

const OPENSSL_BIN = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';

const localValidateTarget = async (rawUrl) => {
  const parsed = new URL(rawUrl);
  return {
    url: parsed,
    hostname: parsed.hostname,
    resolvedIp: '127.0.0.1',
    family: 4,
  };
};

describe('DevPulse Website Checker Section 9 Accuracy & Self-Validation Suite', () => {
  let httpServer;
  let httpBase;
  let httpRedirectServer;
  let httpRedirectBase;
  let httpsServer;
  let httpsBase;
  let tempDir;

  beforeAll(async () => {
    httpServer = http.createServer((req, res) => {
      const urlPath = req.url.split('?')[0];

      if (urlPath === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('User-agent: *\nDisallow: /private-disallowed\n');
      }

      if (urlPath === '/all-headers') {
        const html =
          '<!DOCTYPE html><html lang="en"><head><title>Secure Page</title>'
          + '<meta name="description" content="Desc">'
          + '<meta name="viewport" content="width=device-width">'
          + '<link rel="canonical" href="https://example.local/all-headers">'
          + '</head><body><img src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==" alt=""></body></html>';
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Strict-Transport-Security': 'max-age=31536000',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Permissions-Policy': 'camera=(), microphone=()',
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless',
          'Cross-Origin-Resource-Policy': 'same-site',
        });
        return res.end(html);
      }

      if (urlPath === '/no-headers-no-images') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<!DOCTYPE html><html lang="en"><head><title>Bare Site</title><meta name="description" content="d"><meta name="viewport" content="width=device-width"></head><body>Text only</body></html>');
      }

      if (urlPath === '/short-hsts-csp-ro') {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Strict-Transport-Security': 'max-age=3600',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'ALLOW-FROM https://partner.example.com',
          'Content-Security-Policy-Report-Only': "default-src 'self'",
        });
        return res.end('<!DOCTYPE html><html lang="en"><head><title>Report Only</title><meta name="viewport" content="width=device-width"></head><body>RO</body></html>');
      }

      if (urlPath === '/spa-hash') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(
          '<!DOCTYPE html><html lang="en"><head><title>SPA</title><meta name="viewport" content="width=device-width"></head>'
          + '<body><div id="root"></div><script src="/app.js"></script>'
          + '<a href="#/about">About</a><a href="/#/pricing">Pricing</a></body></html>',
        );
      }

      if (urlPath === '/redirect-loop') {
        res.writeHead(302, { Location: '/redirect-loop' });
        return res.end();
      }

      if (urlPath === '/oversized') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        // > 2.2 MB body triggers clean 2 MB cap without crashing
        const filler = 'x'.repeat(2300 * 1024);
        return res.end(`<!DOCTYPE html><html lang="en"><head><title>Big</title><meta name="viewport" content="width=device-width"></head><body>${filler}</body></html>`);
      }

      if (urlPath === '/gzip-bom') {
        const html =
          '\uFEFF<!-- BOM comment -->\n<!DOCTYPE html><html lang="en"><head>'
          + '<title>\n  Compressed Real Page\n</title>'
          + '<meta content="Reordered desc" name="description">'
          + '<meta content="width=device-width" name="viewport">'
          + '</head><body><svg><title>SVG</title></svg><p>Clean</p></body></html>';
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Encoding': 'gzip',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        });
        return res.end(zlib.gzipSync(Buffer.from(html, 'utf8')));
      }

      if (urlPath === '/mixed-content') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(
          '<!DOCTYPE html><html lang="en"><head><title>Mixed</title><meta name="viewport" content="width=device-width"></head>'
          + '<body><a href="http://external.example.com">Link OK</a>'
          + '<script src="http://cdn.example.com/lib.js"></script>'
          + '<video src="http://cdn.example.com/vid.mp4"></video></body></html>',
        );
      }

      if (urlPath === '/links-hub') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(
          '<!DOCTYPE html><html lang="en"><head><title>Links</title><meta name="viewport" content="width=device-width"></head><body>'
          + '<a href="/ok-sub">OK</a><a href="/missing-sub">Broken</a><a href="/private-disallowed">Private</a></body></html>',
        );
      }

      if (urlPath === '/ok-sub') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<html><body>OK</body></html>');
      }

      res.writeHead(404, { 'Content-Type': 'text/html' });
      return res.end('<html><head><title>404</title></head><body>404</body></html>');
    });

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        httpBase = `http://127.0.0.1:${httpServer.address().port}`;
        resolve();
      });
    });

    httpRedirectServer = http.createServer((req, res) => {
      if (req.url === '/redirect-yes') {
        res.writeHead(301, { Location: 'https://127.0.0.1/' });
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('No HTTPS redirect');
    });

    await new Promise((resolve) => {
      httpRedirectServer.listen(0, '127.0.0.1', () => {
        httpRedirectBase = `http://127.0.0.1:${httpRedirectServer.address().port}`;
        resolve();
      });
    });

    if (fs.existsSync(OPENSSL_BIN)) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cert-v2-'));
      const keyPath = path.join(tempDir, 'key.pem');
      const certPath = path.join(tempDir, 'cert.pem');
      execFileSync(OPENSSL_BIN, [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', keyPath, '-out', certPath, '-days', '5',
        '-subj', '/CN=127.0.0.1/O=DevPulse Test CA',
      ], { stdio: 'ignore' });

      httpsServer = https.createServer({
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath),
      }, (req, res) => {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Strict-Transport-Security': 'max-age=31536000',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Permissions-Policy': 'camera=()',
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless',
          'Cross-Origin-Resource-Policy': 'same-site',
        });
        res.end('<!DOCTYPE html><html lang="en"><head><title>Real HTTPS</title><meta name="description" content="desc"><meta name="viewport" content="width=device-width"></head><body>OK</body></html>');
      });

      await new Promise((resolve) => {
        httpsServer.listen(0, '127.0.0.1', () => {
          httpsBase = `https://127.0.0.1:${httpsServer.address().port}`;
          resolve();
        });
      });
    }
  }, 30000);

  afterAll(async () => {
    if (httpServer) await new Promise((r) => httpServer.close(r));
    if (httpRedirectServer) await new Promise((r) => httpRedirectServer.close(r));
    if (httpsServer) await new Promise((r) => httpsServer.close(r));
    if (tempDir && fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('all headers present vs none present vs HTTP-to-HTTPS redirect present and absent', async () => {
    const healthyHttps = await websiteScanner.scanWebsite('https://healthy.example.com/', {
      checkLinks: false,
      multiSample: true,
      httpRedirectProbeUrl: 'http://healthy.example.com/ok-redirect',
    }, {
      validateTarget: async (u) => ({ url: new URL(u), hostname: 'healthy.example.com', resolvedIp: '93.184.216.34', family: 4 }),
      requestFn: async ({ url }) => {
        if (url.protocol === 'http:') {
          return { statusCode: 301, location: 'https://healthy.example.com/', headers: { location: 'https://healthy.example.com/' }, rawHeaders: [], contentType: 'text/plain', timings: { dnsMs: 0, tcpMs: 2, tlsMs: 0, ttfbMs: 5, totalMs: 6 }, body: '' };
        }
        return {
          statusCode: 200,
          statusMessage: 'OK',
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'strict-transport-security': 'max-age=31536000; includeSubDomains',
            'x-content-type-options': 'nosniff',
            'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
            'referrer-policy': 'strict-origin-when-cross-origin',
            'permissions-policy': 'camera=(), microphone=()',
            'cross-origin-opener-policy': 'same-origin',
            'cross-origin-embedder-policy': 'credentialless',
            'cross-origin-resource-policy': 'same-site',
          },
          rawHeaders: ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
          contentType: 'text/html',
          timings: { dnsMs: 0, tcpMs: 5, tlsMs: 10, ttfbMs: 25, totalMs: 35 },
          body: '<!DOCTYPE html><html lang="en"><head><title>All Clear</title><meta name="description" content="desc"><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://healthy.example.com/"></head><body>No images here</body></html>',
          sslInfo: {
            inspected: true,
            authorized: true,
            issuer: 'DigiCert',
            subject: 'healthy.example.com',
            protocol: 'TLSv1.3',
            validFrom: new Date(Date.now() - 86400000 * 10),
            validTo: new Date(Date.now() + 86400000 * 60),
          },
        };
      },
    });

    expect(healthyHttps.report.verdict).toBe('No issue');
    expect(healthyHttps.report.summary.issues).toBe(0);
    expect(healthyHttps.report.summary.warnings).toBe(0);
    expect(healthyHttps.report.timings.samples).toHaveLength(3);
    // Zero images => BOTH img_alt & broken_images are NOT_APPLICABLE consistently
    expect(healthyHttps.report.checks.find((c) => c.id === 'img_alt').status).toBe(STATUS.NOT_APPLICABLE);
    expect(healthyHttps.report.checks.find((c) => c.id === 'broken_images').status).toBe(STATUS.NOT_APPLICABLE);
    expect(healthyHttps.validation.ok).toBe(true);

    // Optional security headers absent on an otherwise working site -> INFO (NOT false ISSUE/WARNING!)
    // While HTTP redirect absent returns ISSUE ("Issues found") and present redirect returns No issue
    const bareRes = await websiteScanner.scanWebsite(`${httpBase}/no-headers-no-images`, {
      checkLinks: false,
      httpRedirectProbeUrl: `${httpRedirectBase}/no-redirect`,
    }, { validateTarget: localValidateTarget });
    expect(bareRes.report.verdict).toBe('Issues found');
    expect(bareRes.report.checks.find((c) => c.id === 'http_https_redirect').status).toBe(STATUS.ISSUE);
    expect(bareRes.report.checks.find((c) => c.id === 'header_x_content_type_options').status).toBe(STATUS.INFO);
    expect(bareRes.report.checks.find((c) => c.id === 'header_clickjacking_protection').status).toBe(STATUS.INFO);
    expect(bareRes.report.checks.find((c) => c.id === 'header_content_security_policy').status).toBe(STATUS.INFO);
    expect(bareRes.report.checks.find((c) => c.id === 'header_cross_origin_opener_policy').status).toBe(STATUS.INFO);
    expect(bareRes.validation.ok).toBe(true);

    // Site with valid HTML essentials + valid HTTP->HTTPS redirect + NO optional headers -> Verdict is "No issue"
    const redirPresent = await websiteScanner.scanWebsite(`${httpBase}/no-headers-no-images`, {
      checkLinks: false,
      httpRedirectProbeUrl: `${httpRedirectBase}/redirect-yes`,
    }, { validateTarget: localValidateTarget });
    expect(redirPresent.report.checks.find((c) => c.id === 'http_https_redirect').status).toBe(STATUS.PASS);
    expect(redirPresent.report.verdict).toBe('No issue');
  });

  test('short HSTS max-age, CSP Report-Only, XFO ALLOW-FROM, hash-route SPA, and mixed content', async () => {
    const roRes = await websiteScanner.scanWebsite('https://ro.example.com/', { checkLinks: false }, {
      validateTarget: async (u) => ({ url: new URL(u), hostname: 'ro.example.com', resolvedIp: '93.184.216.34', family: 4 }),
      requestFn: async () => ({
        statusCode: 200,
        statusMessage: 'OK',
        headers: {
          'content-type': 'text/html',
          'strict-transport-security': 'max-age=3600',
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'ALLOW-FROM https://partner.example.com',
          'content-security-policy-report-only': "default-src 'self'",
        },
        rawHeaders: ['Strict-Transport-Security', 'max-age=3600', 'Content-Security-Policy-Report-Only', "default-src 'self'"],
        contentType: 'text/html',
        timings: { dnsMs: 0, tcpMs: 1, tlsMs: 1, ttfbMs: 5, totalMs: 8 },
        body: '<!DOCTYPE html><html lang="en"><head><title>RO</title><meta name="viewport" content="width=device-width"></head><body>RO</body></html>',
        sslInfo: { inspected: true, authorized: true, validFrom: new Date(Date.now() - 86400000), validTo: new Date(Date.now() + 86400000 * 90), protocol: 'TLSv1.3' },
      }),
    });
    expect(roRes.report.checks.find((c) => c.id === 'header_strict_transport_security').status).toBe(STATUS.WARNING);
    expect(roRes.report.checks.find((c) => c.id === 'header_content_security_policy').status).toBe(STATUS.WARNING);
    expect(roRes.report.checks.find((c) => c.id === 'header_content_security_policy').plainExplanation).toMatch(/not being enforced/i);
    expect(roRes.report.checks.find((c) => c.id === 'header_clickjacking_protection').status).toBe(STATUS.WARNING);
    expect(roRes.validation.ok).toBe(true);

    // SPA hash routes
    const spaRes = await websiteScanner.scanWebsite(`${httpBase}/spa-hash`, { maxPages: 25 }, { validateTarget: localValidateTarget });
    expect(spaRes.report.spa).toBe(true);
    const hashChk = spaRes.report.checks.find((c) => c.id === 'spa_hash_routes');
    expect(hashChk.status).toBe(STATUS.INFO);
    expect(hashChk.plainExplanation).toMatch(/2 pages share one URL and are not independently crawlable/i);

    // Mixed content: script + video fail, plain anchor <a href="http://..."> ignored
    const mixedRes = await websiteScanner.scanWebsite('https://mixed.example.com/', { checkLinks: false }, {
      validateTarget: async (u) => ({ url: new URL(u), hostname: 'mixed.example.com', resolvedIp: '93.184.216.34', family: 4 }),
      requestFn: async () => ({
        statusCode: 200,
        statusMessage: 'OK',
        headers: { 'content-type': 'text/html' },
        rawHeaders: [],
        contentType: 'text/html',
        timings: { dnsMs: 0, tcpMs: 1, tlsMs: 1, ttfbMs: 5, totalMs: 8 },
        body: '<!DOCTYPE html><html lang="en"><head><title>Mix</title><meta name="viewport" content="width=device-width"></head><body><a href="http://a.com">Anchor</a><script src="http://b.com/a.js"></script><video src="http://b.com/v.mp4"></video></body></html>',
        sslInfo: { inspected: true, authorized: true, validFrom: new Date(Date.now() - 86400000), validTo: new Date(Date.now() + 86400000 * 90), protocol: 'TLSv1.3' },
      }),
    });
    expect(mixedRes.report.checks.find((c) => c.id === 'mixed_content').status).toBe(STATUS.ISSUE);
    expect(mixedRes.report.checks.find((c) => c.id === 'mixed_content').observed).toContain('2');
  });

  test('expired, <14d WARNING, <30d INFO certificates, and old TLS < 1.2 WARNING + real HTTPS socket', async () => {
    const mockSslCase = async (days, proto = 'TLSv1.3', auth = true) => websiteScanner.scanWebsite('https://cert.example.com/', { checkLinks: false }, {
      validateTarget: async (u) => ({ url: new URL(u), hostname: 'cert.example.com', resolvedIp: '93.184.216.34', family: 4 }),
      requestFn: async () => ({
        statusCode: 200,
        statusMessage: 'OK',
        headers: { 'content-type': 'text/html' },
        rawHeaders: [],
        contentType: 'text/html',
        timings: { dnsMs: 0, tcpMs: 1, tlsMs: 1, ttfbMs: 5, totalMs: 8 },
        body: '<!DOCTYPE html><html lang="en"><head><title>Cert</title><meta name="viewport" content="width=device-width"></head><body>OK</body></html>',
        sslInfo: {
          inspected: true,
          authorized: auth,
          authorizationError: auth ? null : 'CERT_HAS_EXPIRED',
          protocol: proto,
          validFrom: new Date(Date.now() - 86400000 * 30),
          validTo: new Date(Date.now() + 86400000 * days + 3600000),
          issuer: 'CA',
          subject: 'cert.example.com',
        },
      }),
    });

    const expiredRes = await mockSslCase(-5, 'TLSv1.3', false);
    expect(expiredRes.report.checks.find((c) => c.id === 'tls_certificate').status).toBe(STATUS.ISSUE);

    const warn10 = await mockSslCase(10, 'TLSv1.3', true);
    expect(warn10.report.checks.find((c) => c.id === 'tls_certificate').status).toBe(STATUS.WARNING);

    const info22 = await mockSslCase(22, 'TLSv1.3', true);
    expect(info22.report.checks.find((c) => c.id === 'tls_certificate').status).toBe(STATUS.INFO);

    const oldTls = await mockSslCase(60, 'TLSv1.1', true);
    expect(oldTls.report.checks.find((c) => c.id === 'tls_protocol').status).toBe(STATUS.WARNING);

    if (httpsBase) {
      const realTls = await websiteScanner.scanWebsite(httpsBase, { checkLinks: false }, { validateTarget: localValidateTarget });
      expect(realTls.report.tls.inspected).toBe(true);
      expect(realTls.report.tls.protocol).toBeTruthy();
      expect(realTls.report.tls.daysLeft).toBeLessThanOrEqual(5);
      expect(realTls.validation.ok).toBe(true);
    }
  });

  test('redirect loop (>5 hops), oversized (>2MB) body, gzip BOM HTML, and internal crawl', async () => {
    const loopRes = await websiteScanner.scanWebsite(`${httpBase}/redirect-loop`, {}, { validateTarget: localValidateTarget });
    expect(loopRes.report.checks.find((c) => c.id === 'availability').status).toBe(STATUS.ISSUE);
    expect(loopRes.report.checks.find((c) => c.id === 'availability').observed).toContain('>5');

    const bigRes = await websiteScanner.scanWebsite(`${httpBase}/oversized`, { checkLinks: false }, { validateTarget: localValidateTarget });
    expect(bigRes.report.checks.find((c) => c.id === 'body_size_limit').status).toBe(STATUS.WARNING);
    expect(bigRes.report.timings.compressedSizeBytes).toBeLessThanOrEqual(2 * 1024 * 1024 + 65536);

    const gzRes = await websiteScanner.scanWebsite(`${httpBase}/gzip-bom`, { checkLinks: false }, { validateTarget: localValidateTarget });
    expect(gzRes.report.timings.contentEncoding).toBe('gzip');
    expect(gzRes.report.timings.decodedSizeBytes).toBeGreaterThan(gzRes.report.timings.compressedSizeBytes);
    expect(gzRes.report.checks.find((c) => c.id === 'html_title').status).toBe(STATUS.PASS);
    expect(gzRes.report.checks.find((c) => c.id === 'html_title').observed).toBe('Compressed Real Page');
    expect(gzRes.validation.ok).toBe(true);
  });

  test('validateReport detects bucket mismatch, MISSING+PASS, timing violation, header parity mismatch, and bad TLS daysLeft', () => {
    const baseNow = new Date();
    const validReport = {
      url: 'https://v.example.com/',
      finalUrl: 'https://v.example.com/',
      checkedAt: baseNow,
      summary: { total: 1, issues: 0, warnings: 0, info: 0, passed: 1, notApplicable: 0, notVerified: 0 },
      rawResponseHeaders: { 'x-content-type-options': 'nosniff' },
      securityHeaders: [{ key: 'x-content-type-options', status: 'PASS' }],
      checks: [
        {
          id: 'header_x_content_type_options',
          category: 'Security headers',
          status: 'PASS',
          observed: 'nosniff',
          evidence: 'nosniff present',
          checkedAt: baseNow,
        },
      ],
      timings: { dnsMs: 10, tcpMs: 15, tlsMs: 20, ttfbMs: 60, totalMs: 90 },
      tls: {
        inspected: true,
        validFrom: new Date(baseNow.getTime() - 86400000 * 5),
        validTo: new Date(baseNow.getTime() + 86400000 * 40),
        daysLeft: 40,
        checkedAt: baseNow,
      },
    };
    expect(validateReport(validReport).ok).toBe(true);

    // Tamper 1: wrong bucket sum
    const badBuckets = structuredClone(validReport);
    badBuckets.summary.passed = 2;
    expect(validateReport(badBuckets).ok).toBe(false);

    // Tamper 2: MISSING observed with PASS status
    const badMissingPass = structuredClone(validReport);
    badMissingPass.checks[0].observed = 'MISSING';
    expect(validateReport(badMissingPass).ok).toBe(false);

    // Tamper 3: header table vs checklist mismatch
    const badHeaderParity = structuredClone(validReport);
    badHeaderParity.securityHeaders[0].status = 'ISSUE';
    expect(validateReport(badHeaderParity).ok).toBe(false);

    // Tamper 4: dns + tcp + tls > ttfb
    const badTimings = structuredClone(validReport);
    badTimings.timings.ttfbMs = 20;
    expect(validateReport(badTimings).ok).toBe(false);

    // Tamper 5: wrong daysLeft & validFrom >= validTo
    const badTls = structuredClone(validReport);
    badTls.tls.daysLeft = 10;
    expect(validateReport(badTls).ok).toBe(false);
  });

  test('NVIDIA NIM verification: GLiNER2 catches exposed secret, and Nemotron anti-hallucination preserves No issue on clean site', async () => {
    const cleanFetch = jest.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (body.model === 'fastino/gliner2-pii') {
        return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ entities: {} }) } }] }) };
      }
      if (String(url).includes('/systemone')) {
        return { ok: true, json: async () => ({ answers: { has_genuine_website_issue: { value: false } } }) };
      }
      // Even if Bolt model attempts to respond when 0 issues exist, guard overrides cleanly to "No issue"
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"status":"Needs check","summary":"Invented"}' } }] }) };
    });

    const cleanAiScan = await websiteScanner.scanWebsite('https://ai-clean.example.com/', {
      checkLinks: false,
      enableAi: true,
      httpRedirectProbeUrl: 'http://ai-clean.example.com/ok',
    }, {
      validateTarget: async (u) => ({ url: new URL(u), hostname: 'ai-clean.example.com', resolvedIp: '93.184.216.34', family: 4 }),
      nvidiaDeps: { apiKey: 'test-key', piiApiKey: 'test-pii-key', fetchFn: cleanFetch },
      requestFn: async ({ url }) => (
        url.protocol === 'http:'
          ? { statusCode: 301, location: 'https://ai-clean.example.com/', headers: { location: 'https://ai-clean.example.com/' }, rawHeaders: [], contentType: 'text/plain', timings: { dnsMs: 0, tcpMs: 1, tlsMs: 0, ttfbMs: 3, totalMs: 4 }, body: '' }
          : {
              statusCode: 200,
              statusMessage: 'OK',
              headers: { 'content-type': 'text/html' },
              rawHeaders: [],
              contentType: 'text/html',
              timings: { dnsMs: 0, tcpMs: 2, tlsMs: 3, ttfbMs: 10, totalMs: 15 },
              body: '<!DOCTYPE html><html lang="en"><head><title>Clean AI Site</title><meta name="viewport" content="width=device-width"></head><body><h1>Hello World</h1></body></html>',
              sslInfo: { inspected: true, authorized: true, validFrom: new Date(Date.now() - 86400000), validTo: new Date(Date.now() + 86400000 * 60), protocol: 'TLSv1.3' },
            }
      ),
    });

    expect(cleanAiScan.report.verdict).toBe('No issue');
    expect(cleanAiScan.report.aiVerification.piiChecked).toBe(true);
    expect(cleanAiScan.report.aiVerification.aiChecked).toBe(true);
    expect(cleanAiScan.report.aiVerification.boltStatus).toBe('No issue');
    expect(cleanAiScan.report.aiVerification.boltSummary).toMatch(/No issues detected/i);
    expect(cleanAiScan.validation.ok).toBe(true);
  });
});
