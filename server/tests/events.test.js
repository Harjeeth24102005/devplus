const request = require('supertest');
const app = require('../app');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Module 4 & 5: Event Ingestion & Event Monitoring API', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const setupApp = async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Event Tester',
      email: 'events@devpulse.local',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    const token = reg.body.data.token;
    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'ShopEasy', environment: 'Production', errorThreshold: 5 });
    return { token, application: created.body.data.application, apiKey: created.body.data.apiKey };
  };

  test('validates API key, rejects malformed events, and stores valid events via POST /api/events', async () => {
    const { token, apiKey, application } = await setupApp();

    const noKey = await request(app).post('/api/events').send({
      eventType: 'error',
      endpoint: '/api/payment',
      method: 'POST',
      statusCode: 500,
      responseTime: 1250,
      message: 'Payment failed',
    });
    expect(noKey.status).toBe(401);

    const badKey = await request(app)
      .post('/api/events')
      .set('x-api-key', 'dp_live_invalid_key_0000')
      .send({
        eventType: 'error',
        endpoint: '/api/payment',
        method: 'POST',
        statusCode: 500,
        responseTime: 1250,
        message: 'Payment failed',
      });
    expect(badKey.status).toBe(401);

    const malformed = await request(app)
      .post('/api/events')
      .set('x-api-key', apiKey)
      .send({ eventType: 'unknown', statusCode: 999, responseTime: -5 });
    expect(malformed.status).toBe(400);

    const valid = await request(app)
      .post('/api/events')
      .set('x-api-key', apiKey)
      .send({
        eventType: 'error',
        endpoint: '/api/payment',
        method: 'POST',
        statusCode: 500,
        responseTime: 1250,
        message: 'Payment processing failed',
        environment: 'production',
      });
    expect(valid.status).toBe(201);
    expect(valid.body.data.event.endpoint).toBe('/api/payment');
    expect(valid.body.data.event.environment).toBe('Production');

    // Pause monitoring blocks ingestion
    await request(app)
      .patch(`/api/applications/${application._id}/monitoring`)
      .set('Authorization', `Bearer ${token}`)
      .send({ monitoringStatus: 'Paused' });

    const pausedRes = await request(app)
      .post('/api/events')
      .set('x-api-key', apiKey)
      .send({
        eventType: 'success',
        endpoint: '/api/health',
        method: 'GET',
        statusCode: 200,
        responseTime: 40,
        message: 'OK',
      });
    expect(pausedRes.status).toBe(403);
  });

  test('supports backend pagination, search, statusGroup, and eventType filtering', async () => {
    const { token, apiKey } = await setupApp();

    await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'success',
      endpoint: '/api/orders',
      method: 'GET',
      statusCode: 200,
      responseTime: 95,
      message: 'Orders fetched',
    });
    await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/payment',
      method: 'POST',
      statusCode: 502,
      responseTime: 1800,
      message: 'Upstream gateway timeout',
    });

    const filtered = await request(app)
      .get('/api/events?eventType=error&statusGroup=5xx&search=payment&page=1&limit=10')
      .set('Authorization', `Bearer ${token}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].endpoint).toBe('/api/payment');
    expect(filtered.body.pagination.total).toBe(1);
  });

  test('includes Scheduled URL & API MonitorCheck executions in GET /api/events and GET /api/events/:id', async () => {
    const { token } = await setupApp();
    const regUser = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    const userId = regUser.body.data.id || regUser.body.data._id;

    const target = await MonitoringTarget.create({
      userId,
      name: 'grok',
      type: 'api',
      url: 'https://api.example.com/status',
      method: 'GET',
      healthStatus: 'Critical',
    });

    const chk = await MonitoringCheck.create({
      userId,
      targetId: target._id,
      targetType: 'api',
      url: target.url,
      method: 'GET',
      available: false,
      healthStatus: 'Critical',
      statusCode: 503,
      responseTimeMs: 420,
      issues: ['Expected HTTP 200, but received HTTP 503.'],
    });

    const listRes = await request(app).get('/api/events').set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].application.name).toBe('grok');
    expect(listRes.body.data[0].eventType).toBe('error');

    const oneRes = await request(app).get(`/api/events/${chk._id}`).set('Authorization', `Bearer ${token}`);
    expect(oneRes.status).toBe(200);
    expect(oneRes.body.data.statusCode).toBe(503);
  });
});
