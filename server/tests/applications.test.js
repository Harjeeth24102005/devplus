const request = require('supertest');
const app = require('../app');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Module 3: Application Management & API Key Security', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const registerUser = async (email) => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Dev User',
      email,
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    return res.body.data.token;
  };

  test('creates app with one-time API key, hides key on subsequent GETs, updates, regenerates, and deletes', async () => {
    const token = await registerUser('owner@devpulse.local');

    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'ShopEasy',
        description: 'Online store backend',
        environment: 'Production',
        url: 'https://shopeasy.example.com',
        errorThreshold: 5,
      });

    expect(created.status).toBe(201);
    const { application, apiKey } = created.body.data;
    expect(apiKey).toMatch(/^dp_live_/);
    expect(application.apiKeyPrefix).toBeTruthy();
    expect(application.apiKeyHash).toBeUndefined();

    // Subsequent GET must NOT expose plaintext apiKey or apiKeyHash
    const listRes = await request(app)
      .get('/api/applications')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].apiKey).toBeUndefined();
    expect(listRes.body.data[0].apiKeyHash).toBeUndefined();

    // Update application
    const updated = await request(app)
      .patch(`/api/applications/${application._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ environment: 'Staging', errorThreshold: 8 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.environment).toBe('Staging');
    expect(updated.body.data.errorThreshold).toBe(8);

    // Pause monitoring
    const paused = await request(app)
      .patch(`/api/applications/${application._id}/monitoring`)
      .set('Authorization', `Bearer ${token}`)
      .send({ monitoringStatus: 'Paused' });
    expect(paused.status).toBe(200);
    expect(paused.body.data.monitoringStatus).toBe('Paused');

    // Regenerate API key invalidates old key
    const regen = await request(app)
      .post(`/api/applications/${application._id}/regenerate-key`)
      .set('Authorization', `Bearer ${token}`);
    expect(regen.status).toBe(200);
    expect(regen.body.data.apiKey).not.toBe(apiKey);

    // Delete application
    const del = await request(app)
      .delete(`/api/applications/${application._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(200);
  });

  test('prevents unauthorized users from accessing or modifying another user application', async () => {
    const tokenA = await registerUser('usera@devpulse.local');
    const tokenB = await registerUser('userb@devpulse.local');

    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'PrivateApp', environment: 'Development' });
    const appId = created.body.data.application._id;

    const getB = await request(app).get(`/api/applications/${appId}`).set('Authorization', `Bearer ${tokenB}`);
    expect(getB.status).toBe(404);

    const patchB = await request(app).patch(`/api/applications/${appId}`).set('Authorization', `Bearer ${tokenB}`).send({ name: 'Hacked' });
    expect(patchB.status).toBe(404);

    const delB = await request(app).delete(`/api/applications/${appId}`).set('Authorization', `Bearer ${tokenB}`);
    expect(delB.status).toBe(404);
  });
});
