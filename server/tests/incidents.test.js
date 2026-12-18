const request = require('supertest');
const app = require('../app');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Module 6 & 7: Automatic Incident Detection & Management', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const setupShopEasy = async (errorThreshold = 5) => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Incident Lead',
      email: 'lead@devpulse.local',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    const token = reg.body.data.token;
    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'ShopEasy',
        environment: 'Production',
        errorThreshold,
        windowMinutes: 5,
        minRequestsForAlert: 5,
      });
    return { token, application: created.body.data.application, apiKey: created.body.data.apiKey };
  };

  test('triggers incident on ShopEasy when error rate (10%) exceeds 5% threshold, prevents duplicates, and allows recurrence after resolution', async () => {
    const { token, apiKey, application } = await setupShopEasy(5);

    // Send 90 successful requests (Wait: 18 success + 2 errors = 20 requests, 10% error rate — fast and exact!)
    // Let's test 18 success + 2 error = 10% error rate > 5% threshold
    for (let i = 0; i < 18; i += 1) {
      await request(app).post('/api/events').set('x-api-key', apiKey).send({
        eventType: 'success',
        endpoint: '/api/payment',
        method: 'POST',
        statusCode: 200,
        responseTime: 110,
        message: 'Payment succeeded',
      });
    }

    const firstFail = await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/payment',
      method: 'POST',
      statusCode: 500,
      responseTime: 1200,
      message: 'Payment gateway error',
    });
    // 1 / 19 = 5.26% > 5% -> incident triggered!
    expect(firstFail.status).toBe(201);
    expect(firstFail.body.data.incidentTriggered).toBe(true);
    const incidentId = firstFail.body.data.incidentId;

    // Second failure should NOT create a duplicate incident
    const secondFail = await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/payment',
      method: 'POST',
      statusCode: 500,
      responseTime: 1300,
      message: 'Payment gateway error 2',
    });
    expect(secondFail.status).toBe(201);
    expect(secondFail.body.data.incidentId).toBe(incidentId);

    const listBefore = await request(app).get('/api/incidents').set('Authorization', `Bearer ${token}`);
    expect(listBefore.body.data).toHaveLength(1);
    expect(listBefore.body.data[0].errorRate).toBe(10); // 2 / 20 = 10%

    // Update status, assign developer, add investigation and resolution notes
    const devReg = await request(app).post('/api/auth/register').send({
      name: 'OnCall Dev',
      email: 'oncall@devpulse.local',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    const devId = devReg.body.data.user.id;

    const invRes = await request(app)
      .patch(`/api/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        status: 'Investigating',
        assignedDeveloper: devId,
        note: 'Inspecting Stripe webhook timeouts',
      });
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.status).toBe('Investigating');

    const resolveRes = await request(app)
      .patch(`/api/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        status: 'Resolved',
        resolutionNotes: 'Rolled back gateway config and verified recovery',
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('Resolved');
    expect(resolveRes.body.data.resolvedAt).toBeTruthy();

    // Verify activity timeline logged all actions
    const detail = await request(app).get(`/api/incidents/${incidentId}`).set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.activities.length).toBeGreaterThanOrEqual(4);

    // New error after resolution creates a NEW incident
    const postResolveFail = await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/payment',
      method: 'POST',
      statusCode: 503,
      responseTime: 1500,
      message: 'Payment regression',
    });
    expect(postResolveFail.body.data.incidentId).not.toBe(incidentId);

    const listAfter = await request(app)
      .get(`/api/incidents?applicationId=${application._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(listAfter.body.data).toHaveLength(2);
  });

  test('does not trigger incident when error rate stays below threshold', async () => {
    const { token, apiKey } = await setupShopEasy(25);

    for (let i = 0; i < 9; i += 1) {
      await request(app).post('/api/events').set('x-api-key', apiKey).send({
        eventType: 'success',
        endpoint: '/api/catalog',
        method: 'GET',
        statusCode: 200,
        responseTime: 60,
        message: 'Catalog loaded',
      });
    }
    const fail = await request(app).post('/api/events').set('x-api-key', apiKey).send({
      eventType: 'error',
      endpoint: '/api/catalog',
      method: 'GET',
      statusCode: 500,
      responseTime: 500,
      message: 'Single transient error',
    });
    // 1 / 10 = 10% <= 25% threshold
    expect(fail.body.data.incidentTriggered).toBe(false);
    const incidents = await request(app).get('/api/incidents').set('Authorization', `Bearer ${token}`);
    expect(incidents.body.data).toHaveLength(0);
  });
});
