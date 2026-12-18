const request = require('supertest');
const app = require('../app');
const { connectDatabase } = require('../config/db');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Module 2 & 8: Dashboard Analytics, Health & Error Handling', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  test('returns zeroed metrics on empty database and Insufficient Data for apps with no events', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Dashboard User',
      email: 'dash@devpulse.local',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    const token = reg.body.data.token;

    const emptyDash = await request(app).get('/api/dashboard/overview').set('Authorization', `Bearer ${token}`);
    expect(emptyDash.status).toBe(200);
    expect(emptyDash.body.data.metrics.totalRequests).toBe(0);
    expect(emptyDash.body.data.metrics.errorRate).toBe(0);

    // Create an app with 0 events -> Health MUST be 'Insufficient Data', never 'Healthy'
    await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'NewService', environment: 'Production' });

    const healthRes = await request(app).get('/api/applications/health').set('Authorization', `Bearer ${token}`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data[0].healthStatus).toBe('Insufficient Data');
  });

  test('computes accurate dashboard totals, error rate, and average response time from MongoDB events', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Metrics User',
      email: 'metrics@devpulse.local',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    const token = reg.body.data.token;

    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'BillingAPI', environment: 'Production', errorThreshold: 20, minRequestsForAlert: 2 });
    const { apiKey } = created.body.data;

    await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'success',
      endpoint: '/api/invoice',
      method: 'GET',
      statusCode: 200,
      responseTime: 100,
      message: 'OK',
    });
    await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/invoice',
      method: 'POST',
      statusCode: 500,
      responseTime: 300,
      message: 'Error',
    });

    const dash = await request(app).get('/api/dashboard/overview?range=24h').set('Authorization', `Bearer ${token}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.metrics.totalApplications).toBe(1);
    expect(dash.body.data.metrics.totalRequests).toBe(2);
    expect(dash.body.data.metrics.successfulRequests).toBe(1);
    expect(dash.body.data.metrics.failedRequests).toBe(1);
    expect(dash.body.data.metrics.errorRate).toBe(50);
    expect(dash.body.data.metrics.averageResponseTime).toBe(200);
    expect(dash.body.data.metrics.openIncidents).toBe(1);
  });

  test('handles missing MONGODB_URI cleanly', async () => {
    const prev = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    await expect(connectDatabase()).rejects.toThrow('MONGODB_URI');
    process.env.MONGODB_URI = prev;
  });
});
