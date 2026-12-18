const request = require('supertest');
const axios = require('axios');
const app = require('../app');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const AlertRule = require('../models/AlertRule');
const Notification = require('../models/Notification');
const unifiedMonitor = require('../utils/unifiedMonitorService');
const ssrfGuard = require('../utils/ssrfGuard');
const scannerService = require('../utils/websiteScannerService');
const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

describe('Unified URL & API Monitoring Engine Tests', () => {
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

  const registerUser = async (email = 'mon@devpulse.local') => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Monitor Engineer',
      email,
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });
    return res.body.data;
  };

  test('blocks SSRF targets on creation and encrypts/masks API credentials', async () => {
    const { token } = await registerUser();

    const ssrfRes = await request(app)
      .post('/api/monitoring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Internal Metadata',
        type: 'url',
        url: 'http://169.254.169.254/latest/meta-data/',
      });
    expect(ssrfRes.status).toBe(400);

    jest.spyOn(ssrfGuard, 'validatePublicScanTarget').mockResolvedValue({
      url: new URL('https://api.example.com/v1/health'),
      resolvedIp: '93.184.216.34',
      family: 4,
    });

    const apiRes = await request(app)
      .post('/api/api-targets')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Billing API',
        url: 'https://api.example.com/v1/health',
        method: 'GET',
        authType: 'bearer',
        authSecret: 'super-secret-bearer-token-987654',
        expectedStatus: 200,
        requireJson: true,
        validationRules: [{ field: 'status', operator: 'equals', expectedValue: 'ok' }],
      });

    expect(apiRes.status).toBe(201);
    expect(apiRes.body.data.encryptedAuthSecret).toBeUndefined();
    expect(apiRes.body.data.authSecret).toBeUndefined();
    expect(apiRes.body.data.authSecretMask).toMatch(/^•+7654$/);

    const listRes = await request(app)
      .get('/api/api-targets')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].encryptedAuthSecret).toBeUndefined();

    // Direct API key creation without supplying endpoint URL infers real provider endpoint
    jest.spyOn(ssrfGuard, 'validatePublicScanTarget').mockResolvedValueOnce({
      url: new URL('https://integrate.api.nvidia.com/v1/models'),
      resolvedIp: '34.120.1.10',
      family: 4,
    });
    const keyOnlyRes = await request(app)
      .post('/api/monitoring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'NVIDIA NIM Key',
        type: 'api',
        authSecret: 'nvapi-test-abcdef1234',
      });
    expect(keyOnlyRes.status).toBe(201);
    expect(keyOnlyRes.body.data.url).toBe('https://integrate.api.nvidia.com/v1/models');
    expect(keyOnlyRes.body.data.authType).toBe('bearer');
    expect(keyOnlyRes.body.data.authSecretMask).toMatch(/^•+1234$/);

    // Direct API key auto-resolution for xAI (Grok) xai-... prefix
    const xaiKeyRes = await request(app)
      .post('/api/monitoring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'grok',
        type: 'api',
        authSecret: 'xai-test-key-secret-5678',
      });
    expect(xaiKeyRes.status).toBe(201);
    expect(xaiKeyRes.body.data.url).toBe('https://api.x.ai/v1/models');
    expect(xaiKeyRes.body.data.authType).toBe('bearer');
    expect(xaiKeyRes.body.data.authSecretMask).toMatch(/^•+5678$/);

    // Unrecognized key prefix without URL returns clean validation error (never guesses)
    const unknownKeyRes = await request(app)
      .post('/api/monitoring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Unknown Key',
        type: 'api',
        authSecret: 'custom_unknown_prefix_xyz',
      });
    expect(unknownKeyRes.status).toBe(400);
  });

  test('detects statistical latency anomalies only when >= 5 baseline samples exist', () => {
    const insufficient = unifiedMonitor.computeAnomalyFromValues(500, [100, 120, 110, 105]);
    expect(insufficient.anomalyDetails.status).toBe('Insufficient Data');
    expect(insufficient.isAnomaly).toBe(false);

    const normal = unifiedMonitor.computeAnomalyFromValues(112, [100, 110, 105, 115, 108, 112]);
    expect(normal.anomalyDetails.status).toBe('Normal');
    expect(normal.isAnomaly).toBe(false);

    const spike = unifiedMonitor.computeAnomalyFromValues(950, [100, 110, 105, 115, 108, 112]);
    expect(spike.anomalyDetails.status).toBe('Anomaly');
    expect(spike.isAnomaly).toBe(true);
    expect(spike.anomalyDetails.baselineMean).toBeGreaterThan(0);
    expect(spike.anomalyDetails.explanation).toMatch(/baseline/i);
  });

  test('validates API JSON responses and triggers + auto-recovers incidents across consecutive failures', async () => {
    const { token, user } = await registerUser('recovery@devpulse.local');

    jest.spyOn(ssrfGuard, 'validatePublicScanTarget').mockResolvedValue({
      url: new URL('https://api.example.com/v1/health'),
      resolvedIp: '93.184.216.34',
      family: 4,
    });

    const created = await request(app)
      .post('/api/api-targets')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Orders Health',
        url: 'https://api.example.com/v1/health',
        method: 'GET',
        expectedStatus: 200,
        requireJson: true,
        validationRules: [{ field: 'status', operator: 'equals', expectedValue: 'ok' }],
        consecutiveFailureThreshold: 2,
        retryCount: 0,
      });

    const target = await MonitoringTarget.findById(created.body.data._id).select('+encryptedAuthSecret');
    await AlertRule.create({
      userId: user.id,
      name: 'Two Failures Rule',
      targetId: target._id,
      ruleType: 'consecutive_failures',
      thresholdValue: 2,
      enabled: true,
    });

    // Mock 2 failing checks (unexpected 500 + invalid JSON)
    jest.spyOn(scannerService, 'performPinnedRequest').mockResolvedValue({
      statusCode: 500,
      headers: { 'content-type': 'text/plain' },
      body: 'Upstream Gateway Error',
      responseTime: 85,
      location: null,
      sslInfo: {
        authorized: true,
        authorizationError: null,
        issuer: 'DigiCert',
        validTo: new Date(Date.now() + 90 * 86400000),
      },
    });

    await unifiedMonitor.runCheck(target, { triggerType: 'manual' });
    let openCount = await Incident.countDocuments({ monitoringTarget: target._id, status: { $ne: 'Resolved' } });
    expect(openCount).toBe(0); // threshold is 2

    const refreshedAfterOne = await MonitoringTarget.findById(target._id).select('+encryptedAuthSecret');
    await unifiedMonitor.runCheck(refreshedAfterOne, { triggerType: 'manual' });

    const openIncidents = await Incident.find({ monitoringTarget: target._id, status: { $ne: 'Resolved' } });
    expect(openIncidents).toHaveLength(1);

    const notifs = await Notification.find({ userId: user.id });
    expect(notifs.length).toBeGreaterThanOrEqual(1);

    // Mock healthy JSON recovery
    scannerService.performPinnedRequest.mockResolvedValue({
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'ok' }),
      responseTime: 65,
      location: null,
      sslInfo: {
        authorized: true,
        authorizationError: null,
        issuer: 'DigiCert',
        validTo: new Date(Date.now() + 90 * 86400000),
      },
    });

    const refreshedAfterTwo = await MonitoringTarget.findById(target._id).select('+encryptedAuthSecret');
    const recoveryCheck = await unifiedMonitor.runCheck(refreshedAfterTwo, { triggerType: 'manual' });
    expect(recoveryCheck.healthStatus).toBe('Healthy');

    const resolvedIncident = await Incident.findById(openIncidents[0]._id);
    expect(resolvedIncident.status).toBe('Resolved');
    expect(resolvedIncident.autoRecovered).toBe(true);
  });

  test('suppresses incident creation during active Maintenance Window while recording check history', async () => {
    const { user } = await registerUser('maint@devpulse.local');

    jest.spyOn(ssrfGuard, 'validatePublicScanTarget').mockResolvedValue({
      url: new URL('https://example.com'),
      resolvedIp: '93.184.216.34',
      family: 4,
    });

    jest.spyOn(scannerService, 'performPinnedRequest').mockResolvedValue({
      statusCode: 503,
      headers: { 'content-type': 'text/html' },
      body: 'Service Unavailable',
      responseTime: 90,
      location: null,
      sslInfo: {
        authorized: true,
        authorizationError: null,
        issuer: 'DigiCert',
        validTo: new Date(Date.now() + 90 * 86400000),
      },
    });

    const target = await MonitoringTarget.create({
      userId: user.id,
      name: 'Marketing Web',
      type: 'url',
      url: 'https://example.com',
      consecutiveFailureThreshold: 1,
      retryCount: 0,
      checkLinks: false,
    });

    await MaintenanceWindow.create({
      userId: user.id,
      title: 'Planned Deploy',
      targetIds: [target._id],
      startTime: new Date(Date.now() - 60000),
      endTime: new Date(Date.now() + 600000),
      suppressAlerts: true,
    });

    const chk = await unifiedMonitor.runCheck(target, { triggerType: 'scheduled' });
    expect(chk.inMaintenance).toBe(true);

    const incCount = await Incident.countDocuments({ monitoringTarget: target._id });
    expect(incCount).toBe(0);
    expect(await MonitoringCheck.countDocuments({ targetId: target._id })).toBe(1);
  });

  test('triggers real incident immediately for HTTP 403 API error when threshold is default 1', async () => {
    const { token } = await registerUser('forbidden@devpulse.local');

    jest.spyOn(ssrfGuard, 'validatePublicScanTarget').mockResolvedValue({
      url: new URL('https://api.x.ai/v1/models'),
      resolvedIp: '104.18.10.20',
      family: 4,
    });

    const created = await request(app)
      .post('/api/monitoring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'xAI (Grok) API',
        type: 'api',
        authSecret: 'xai-test-key-9999',
      });

    expect(created.status).toBe(201);
    expect(created.body.data.consecutiveFailureThreshold).toBe(1);

    jest.spyOn(scannerService, 'performPinnedRequest').mockResolvedValue({
      statusCode: 403,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'permission-denied', error: 'Team has used all available credits.' }),
      responseTime: 180,
      location: null,
      sslInfo: {
        authorized: true,
        authorizationError: null,
        issuer: 'Google Trust Services',
        validTo: new Date(Date.now() + 54 * 86400000),
      },
    });

    const target = await MonitoringTarget.findById(created.body.data._id).select('+encryptedAuthSecret');
    const chk = await unifiedMonitor.runCheck(target, { triggerType: 'manual' });
    expect(chk.healthStatus).toBe('Critical');
    expect(chk.issues[0]).toContain('HTTP 403');
    expect(chk.issues[0]).toContain('Team has used all available credits.');

    const openIncidents = await Incident.find({ monitoringTarget: target._id, status: 'Open' });
    expect(openIncidents).toHaveLength(1);
    expect(openIncidents[0].triggerReason).toContain('Team has used all available credits.');
  });
});
