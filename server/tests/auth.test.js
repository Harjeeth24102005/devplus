const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Module 1: Authentication & Profile API', () => {
  beforeAll(async () => {
    await connectTestDB();
  }, 60000);

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await closeTestDB();
  });

  const validUser = {
    name: 'Aarav Sharma',
    email: 'aarav@devpulse.local',
    password: 'Password@123',
    confirmPassword: 'Password@123',
  };

  test('registers a user, rejects duplicate email, and validates weak passwords', async () => {
    const weakRes = await request(app).post('/api/auth/register').send({
      name: 'Weak User',
      email: 'weak@devpulse.local',
      password: 'password',
      confirmPassword: 'password',
    });
    expect(weakRes.status).toBe(400);
    expect(weakRes.body.success).toBe(false);

    const mismatchRes = await request(app).post('/api/auth/register').send({
      ...validUser,
      confirmPassword: 'Different@123',
    });
    expect(mismatchRes.status).toBe(400);

    const regRes = await request(app).post('/api/auth/register').send(validUser);
    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.token).toBeTruthy();
    expect(regRes.body.data.user.email).toBe(validUser.email);
    expect(regRes.body.data.user.password).toBeUndefined();

    const dupRes = await request(app).post('/api/auth/register').send(validUser);
    expect(dupRes.status).toBe(409);
  });

  test('logs in with valid credentials and rejects incorrect password', async () => {
    await request(app).post('/api/auth/register').send(validUser);

    const badRes = await request(app).post('/api/auth/login').send({
      email: validUser.email,
      password: 'WrongPassword@1',
    });
    expect(badRes.status).toBe(401);

    const okRes = await request(app).post('/api/auth/login').send({
      email: validUser.email,
      password: validUser.password,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.token).toBeTruthy();
  });

  test('enforces JWT authentication on protected routes and rejects expired tokens', async () => {
    const missing = await request(app).get('/api/auth/me');
    expect(missing.status).toBe(401);

    const expiredToken = jwt.sign({ sub: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET, { expiresIn: '-10s' });
    const expired = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);

    const reg = await request(app).post('/api/auth/register').send(validUser);
    const ok = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.data.token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.email).toBe(validUser.email);
  });

  test('updates profile preferences and changes password securely', async () => {
    const reg = await request(app).post('/api/auth/register').send(validUser);
    const { token } = reg.body.data;

    const profRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Aarav Updated',
        preferences: { defaultErrorThreshold: 10, theme: 'compact' },
      });
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.name).toBe('Aarav Updated');
    expect(profRes.body.data.preferences.defaultErrorThreshold).toBe(10);

    const wrongPwRes = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Wrong@123',
        newPassword: 'NewPassword@456',
        confirmPassword: 'NewPassword@456',
      });
    expect(wrongPwRes.status).toBe(401);

    const pwRes = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: validUser.password,
        newPassword: 'NewPassword@456',
        confirmPassword: 'NewPassword@456',
      });
    expect(pwRes.status).toBe(200);

    const loginNew = await request(app).post('/api/auth/login').send({
      email: validUser.email,
      password: 'NewPassword@456',
    });
    expect(loginNew.status).toBe(200);
  });

  test('persists onboarding tutorial skip, completion, and restart across logout/login', async () => {
    const reg = await request(app).post('/api/auth/register').send(validUser);
    const { token, user } = reg.body.data;
    expect(user.tutorialCompleted).toBe(false);
    expect(user.tutorialSkipped).toBe(false);

    const skipRes = await request(app)
      .patch('/api/auth/tutorial')
      .set('Authorization', `Bearer ${token}`)
      .send({ tutorialSkipped: true });
    expect(skipRes.status).toBe(200);
    expect(skipRes.body.data.tutorialSkipped).toBe(true);

    const reLogin = await request(app).post('/api/auth/login').send({
      email: validUser.email,
      password: validUser.password,
    });
    expect(reLogin.body.data.user.tutorialSkipped).toBe(true);

    const completeRes = await request(app)
      .patch('/api/auth/tutorial')
      .set('Authorization', `Bearer ${reLogin.body.data.token}`)
      .send({ tutorialCompleted: true, tutorialSkipped: false });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.tutorialCompleted).toBe(true);

    const restartRes = await request(app)
      .patch('/api/auth/tutorial')
      .set('Authorization', `Bearer ${reLogin.body.data.token}`)
      .send({ restart: true });
    expect(restartRes.status).toBe(200);
    expect(restartRes.body.data.tutorialCompleted).toBe(false);
    expect(restartRes.body.data.tutorialSkipped).toBe(false);
  });
});
