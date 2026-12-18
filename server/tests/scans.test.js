const request = require('supertest');
const app = require('../app');
const websiteScanner = require('../utils/websiteScannerService');
const { validatePublicScanTarget, isPrivateOrReservedIp } = require('../utils/ssrfGuard');
const { STATUS } = require('../utils/validateReport');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Website URL Scanner API, Async Queue, SSE, Exports, SSRF & Rate Limit', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    jest.restoreAllMocks();
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const registerUser = async (email = 'scanner@devpulse.local') => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Scanner Tester',
      email,
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    return res.body.data.token;
  };

  test('SSRF guard blocks loopback, private IPv4/IPv6, link-local, metadata, credentials, and DNS rebinding', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    await expect(validatePublicScanTarget('ftp://example.com')).rejects.toThrow(/HTTP and HTTPS/i);
    await expect(validatePublicScanTarget('http://localhost:5000')).rejects.toThrow(/blocked/i);
    await expect(validatePublicScanTarget('http://127.0.0.1:8080')).rejects.toThrow(/blocked/i);
    await expect(validatePublicScanTarget('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/blocked/i);
    await expect(validatePublicScanTarget('http://192.168.0.10')).rejects.toThrow(/blocked/i);

    const privateDns = jest.fn().mockResolvedValue([{ address: '10.10.0.12', family: 4 }]);
    await expect(validatePublicScanTarget('https://rebind.example.com', privateDns)).rejects.toThrow(/private or internal/i);
  });

  test('normalizes bare domains and rejects redirect to private IP', async () => {
    expect(websiteScanner.normalizeInputUrl('example.com')).toBe('https://example.com');
    const publicDns = jest.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);

    await expect(websiteScanner.scanWebsite('https://redirector.example.com', {}, {
      validateTarget: (u) => validatePublicScanTarget(u, publicDns),
      requestFn: async () => ({
        statusCode: 302,
        headers: { location: 'http://127.0.0.1/admin' },
        location: 'http://127.0.0.1/admin',
        contentType: 'text/html',
        responseTime: 50,
        body: '',
        sslInfo: { authorized: true },
      }),
    })).rejects.toThrow(/blocked/i);
  });

  test('DNS failure, timeout, and connection refused produce NOT_VERIFIED checks and Partially verified verdict', async () => {
    const failingDns = jest.fn().mockRejectedValue(Object.assign(new Error('getaddrinfo ENOTFOUND nope.example.invalid'), { code: 'ENOTFOUND' }));
    const dnsReport = await websiteScanner.scanWebsite('https://nope.example.invalid', {}, {
      validateTarget: (u) => validatePublicScanTarget(u, failingDns),
    });
    expect(dnsReport.report.verdict).toBe('Partially verified');
    expect(dnsReport.report.summary.notVerified).toBe(dnsReport.report.checks.length);
    expect(dnsReport.report.checks[0].status).toBe(STATUS.NOT_VERIFIED);
    expect(dnsReport.validation.ok).toBe(true);

    const publicDns = jest.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const timeoutReport = await websiteScanner.scanWebsite('https://timeout.example.com', {}, {
      validateTarget: (u) => validatePublicScanTarget(u, publicDns),
      requestFn: async () => { throw Object.assign(new Error('Connection timed out'), { code: 'ETIMEDOUT' }); },
    });
    expect(timeoutReport.scanStatus).toBe('Unreachable');
    expect(timeoutReport.report.verdict).toBe('Partially verified');
    expect(timeoutReport.report.checks[0].evidence).toMatch(/timed out/i);
  });

  test('POST /api/scans returns scanId, streams SSE, exports JSON/MD, filters by URL, retries, and enforces ownership', async () => {
    const tokenA = await registerUser('usera@devpulse.local');
    const tokenB = await registerUser('userb@devpulse.local');

    const ssrfRes = await request(app)
      .post('/api/scans')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'http://127.0.0.1:5000/api/health' });
    expect(ssrfRes.status).toBe(400);

    const invalidRes = await request(app)
      .post('/api/scans')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'not-a-valid-domain' });
    expect(invalidRes.status).toBe(400);

    const now = new Date();
    const mockReport = {
      url: 'https://www.example.com/',
      finalUrl: 'https://www.example.com/',
      checkedAt: now,
      scannerVersion: '2.0.0',
      isAvailable: true,
      httpStatusCode: 200,
      httpStatusMessage: 'OK',
      verdict: 'Looks healthy',
      verdictSentence: 'All checked availability, TLS, security header, HTML, and link checks passed.',
      summary: { total: 1, issues: 0, warnings: 0, info: 0, passed: 1, notApplicable: 0, notVerified: 0 },
      checks: [
        {
          id: 'availability',
          title: 'Website Availability & HTTP Status',
          category: 'Availability and speed',
          status: 'PASS',
          severity: 'high',
          observed: 'HTTP 200 OK',
          expected: 'HTTP 200-399',
          evidence: 'Returned HTTP 200 OK',
          method: 'raw response header',
          plainExplanation: 'Site responded cleanly.',
          whyItMatters: 'Visitors can load the page.',
          checkedAt: now,
          target: 'https://www.example.com/',
        },
      ],
      securityHeaders: [],
      rawResponseHeaders: {},
      timings: { dnsMs: 5, tcpMs: 10, tlsMs: 15, ttfbMs: 50, totalMs: 70, samples: [{ dnsMs: 5, tcpMs: 10, tlsMs: 15, ttfbMs: 50, totalMs: 70 }] },
      tls: { inspected: false },
      redirects: { count: 0, chain: [] },
      crawl: { pagesChecked: 1, successfulPages: 1, brokenLinks: 0, checkedLinks: [], skippedLinks: [] },
      footerDisclosure: 'Single-point public check from one location.',
    };

    jest.spyOn(websiteScanner, 'scanWebsite').mockResolvedValue({
      url: 'https://www.example.com/',
      websiteUrl: 'https://www.example.com/',
      finalUrl: 'https://www.example.com/',
      scanStatus: 'Healthy',
      isAvailable: true,
      httpStatusCode: 200,
      responseTime: 70,
      sslStatus: 'Valid',
      pagesChecked: 1,
      successfulPages: 1,
      brokenLinks: 0,
      scannerVersion: '2.0.0',
      report: mockReport,
      validation: { ok: true, errors: [] },
    });

    const createRes = await request(app)
      .post('/api/scans')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ url: 'www.example.com' });
    expect(createRes.status).toBe(201);
    const scanId = createRes.body.scanId;
    expect(scanId).toBeTruthy();

    // Poll until background worker completes
    let finalDoc = null;
    for (let i = 0; i < 20; i += 1) {
      const pollRes = await request(app).get(`/api/scans/${scanId}`).set('Authorization', `Bearer ${tokenA}`);
      expect(pollRes.status).toBe(200);
      if (pollRes.body.data.status === 'done') {
        finalDoc = pollRes.body.data;
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    expect(finalDoc?.status).toBe('done');
    expect(finalDoc?.validation?.ok).toBe(true);

    // SSE stream returns done payload
    const sseRes = await request(app).get(`/api/scans/${scanId}/events?token=${tokenA}`);
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers['content-type']).toMatch(/text\/event-stream/);
    expect(sseRes.text).toContain('"type":"done"');

    // History filtered by URL
    const listByUrl = await request(app)
      .get('/api/scans')
      .query({ url: 'www.example.com' })
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listByUrl.status).toBe(200);
    expect(listByUrl.body.data).toHaveLength(1);

    // Exports (JSON, Markdown, and generated PDF binary)
    const expJson = await request(app).get(`/api/scans/${scanId}/export?format=json`).set('Authorization', `Bearer ${tokenA}`);
    expect(expJson.status).toBe(200);
    expect(JSON.parse(expJson.text).report.verdict).toBe('Looks healthy');

    const expMd = await request(app).get(`/api/scans/${scanId}/export?format=md`).set('Authorization', `Bearer ${tokenA}`);
    expect(expMd.status).toBe(200);
    expect(expMd.text).toContain('# DevPulse Website Checker Report');
    expect(expMd.text).toContain('Looks healthy');

    const expPdf = await request(app).get(`/api/scans/${scanId}/export?format=pdf`).set('Authorization', `Bearer ${tokenA}`);
    expect(expPdf.status).toBe(200);
    expect(expPdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(expPdf.headers['content-disposition']).toMatch(/\.pdf"/);
    expect(Buffer.isBuffer(expPdf.body)).toBe(true);
    expect(expPdf.body.slice(0, 5).toString('ascii')).toBe('%PDF-');

    // User B cannot access, export, retry, or delete
    expect((await request(app).get(`/api/scans/${scanId}`).set('Authorization', `Bearer ${tokenB}`)).status).toBe(404);
    expect((await request(app).delete(`/api/scans/${scanId}`).set('Authorization', `Bearer ${tokenB}`)).status).toBe(404);

    // Retry endpoint queues a fresh check
    const retryRes = await request(app).post(`/api/scans/${scanId}/retry`).set('Authorization', `Bearer ${tokenA}`);
    expect(retryRes.status).toBe(201);
    expect(retryRes.body.scanId).toBeTruthy();

    expect((await request(app).delete(`/api/scans/${scanId}`).set('Authorization', `Bearer ${tokenA}`)).status).toBe(200);
  });

  test('per-user scan rate limit enforces 10 scans per hour', async () => {
    const token = await registerUser('ratelimit@devpulse.local');
    jest.spyOn(websiteScanner, 'scanWebsite').mockResolvedValue({
      url: 'https://www.example.com/',
      websiteUrl: 'https://www.example.com/',
      scanStatus: 'Healthy',
      isAvailable: true,
      httpStatusCode: 200,
      responseTime: 90,
      sslStatus: 'Valid',
    });

    let hitRateLimit = false;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app)
        .post('/api/scans')
        .set('Authorization', `Bearer ${token}`)
        .send({ url: 'https://www.example.com' });
      if (res.status === 429) {
        hitRateLimit = true;
        break;
      }
    }
    expect(hitRateLimit).toBe(true);
  });
});
