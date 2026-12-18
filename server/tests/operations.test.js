const crypto = require('crypto');
const request = require('supertest');
const app = require('../app');
const User = require('../models/User');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('DevPulse Operational Modules API Tests', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const registerUser = async (email = 'ops@devpulse.local') => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Ops User',
      email,
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    return res.body.data;
  };

  test('supports forgot-password and reset-password flow end-to-end', async () => {
    await registerUser('reset@devpulse.local');

    const fixedRawBuf = Buffer.from('123456789012345678901234', 'utf8');
    jest.spyOn(crypto, 'randomBytes').mockReturnValueOnce(fixedRawBuf);

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'reset@devpulse.local' });

    expect(forgotRes.status).toBe(200);
    const saved = await User.findOne({ email: 'reset@devpulse.local' }).select('+resetPasswordTokenHash');
    expect(saved.resetPasswordTokenHash).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({
        token: fixedRawBuf.toString('hex'),
        newPassword: 'NewStrong@456',
        confirmPassword: 'NewStrong@456',
      });
    expect(resetRes.status).toBe(200);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'reset@devpulse.local', password: 'NewStrong@456' });
    expect(loginRes.status).toBe(200);
  });

  test('generates real monitoring reports and exports valid CSV', async () => {
    const { token, user } = await registerUser('rep@devpulse.local');

    const target = await MonitoringTarget.create({
      userId: user.id,
      name: 'Checkout Portal',
      type: 'url',
      url: 'https://checkout.example.com',
      healthStatus: 'Healthy',
      lastSslStatus: 'Valid',
    });

    await MonitoringCheck.create({
      userId: user.id,
      targetId: target._id,
      targetType: 'url',
      url: target.url,
      available: true,
      healthStatus: 'Healthy',
      statusCode: 200,
      responseTimeMs: 140,
      sslStatus: 'Valid',
    });

    const repRes = await request(app)
      .get('/api/reports?range=7d')
      .set('Authorization', `Bearer ${token}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.summary.totalChecks).toBe(1);
    expect(repRes.body.data.summary.uptimePercentage).toBe(100);

    const csvRes = await request(app)
      .get('/api/reports/export?range=7d')
      .set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toMatch(/text\/csv/);
    expect(csvRes.text).toContain('Checkout Portal');
    expect(csvRes.text).toContain('100');
  });

  test('creates public status page without exposing API secrets or headers and enforces public toggle', async () => {
    const { token, user } = await registerUser('status@devpulse.local');

    const target = await MonitoringTarget.create({
      userId: user.id,
      name: 'Secret API',
      type: 'api',
      url: 'https://api.example.com/private',
      authType: 'bearer',
      encryptedAuthSecret: 'iv:tag:cipher',
      authSecretMask: '****9999',
      headers: [{ key: 'X-Internal-Secret', value: 'should-never-appear' }],
      healthStatus: 'Healthy',
    });

    const spRes = await request(app)
      .post('/api/status-pages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Example Status',
        slug: 'example-public-status',
        isPublic: true,
        targetIds: [String(target._id)],
      });
    expect(spRes.status).toBe(201);

    const pubRes = await request(app).get('/api/status-pages/public/example-public-status');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.services[0].name).toBe('Secret API');
    const serialized = JSON.stringify(pubRes.body);
    expect(serialized).not.toContain('should-never-appear');
    expect(serialized).not.toContain('iv:tag:cipher');
    expect(serialized).not.toContain('****9999');

    // Disable public access -> 404
    await request(app)
      .put(`/api/status-pages/${spRes.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isPublic: false });

    const disabledRes = await request(app).get('/api/status-pages/public/example-public-status');
    expect(disabledRes.status).toBe(404);
  });

  test('tracks service dependencies with downstream impact warnings and correlates event traceId spans', async () => {
    const { token, user } = await registerUser('trace@devpulse.local');

    const unhealthyTarget = await MonitoringTarget.create({
      userId: user.id,
      name: 'Primary Auth DB',
      type: 'api',
      url: 'https://auth.example.com/health',
      healthStatus: 'Critical',
    });

    const depRes = await request(app)
      .post('/api/dependencies')
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceName: 'Web Storefront',
        sourceCategory: 'frontend',
        dependsOnName: 'Primary Auth DB',
        dependsOnCategory: 'auth_service',
        dependsOnTargetId: String(unhealthyTarget._id),
        criticality: 'Critical',
      });
    expect(depRes.status).toBe(201);

    const listDeps = await request(app)
      .get('/api/dependencies')
      .set('Authorization', `Bearer ${token}`);
    expect(listDeps.status).toBe(200);
    expect(listDeps.body.data.impactedCount).toBe(1);
    expect(listDeps.body.data.dependencies[0].impactWarning).toMatch(/Critical/);

    // Register app and submit traced events
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'TraceApp', environment: 'Production' });
    const apiKey = appRes.body.data.apiKey;

    await request(app)
      .post('/api/events')
      .set('x-api-key', apiKey)
      .send({
        eventType: 'success',
        endpoint: '/api/cart',
        method: 'GET',
        statusCode: 200,
        responseTime: 50,
        traceId: 'tr_order_77',
        message: 'Cart fetched successfully',
      });

    await request(app)
      .post('/api/events')
      .set('x-api-key', apiKey)
      .send({
        eventType: 'error',
        endpoint: '/api/payment',
        method: 'POST',
        statusCode: 500,
        responseTime: 420,
        traceId: 'tr_order_77',
        message: 'Card declined by processor',
      });

    const traceRes = await request(app)
      .get('/api/traces')
      .set('Authorization', `Bearer ${token}`);
    expect(traceRes.status).toBe(200);
    expect(traceRes.body.data.items).toHaveLength(1);
    expect(traceRes.body.data.items[0].traceId).toBe('tr_order_77');
    expect(traceRes.body.data.items[0].hasErrors).toBe(true);
    expect(traceRes.body.data.items[0].spans).toHaveLength(2);
    expect(traceRes.body.data.items[0].totalDurationMs).toBe(470);
  });
});
