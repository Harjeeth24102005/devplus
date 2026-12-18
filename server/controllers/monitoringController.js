const { z } = require('zod');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const Incident = require('../models/Incident');
const AlertRule = require('../models/AlertRule');
const unifiedMonitor = require('../utils/unifiedMonitorService');
const ssrfGuard = require('../utils/ssrfGuard');
const { encryptSecret, maskSecret } = require('../utils/cryptoVault');
const { resolveApiProviderConfig } = require('../utils/apiProviderResolver');
const { escapeRegex, isValidObjectId } = require('../utils/validators');

const headerSchema = z.object({
  key: z.string().trim().min(1).max(120),
  value: z.string().max(2000).default(''),
});

const ruleSchema = z.object({
  field: z.string().trim().min(1).max(200),
  operator: z.enum(['exists', 'equals', 'contains', 'not_empty']).default('exists'),
  expectedValue: z.string().max(500).default(''),
});

const targetSchema = z.object({
  name: z.string().trim().min(2, 'Target name must be at least 2 characters').max(120),
  type: z.enum(['url', 'api']),
  provider: z.string().trim().max(40).optional(),
  url: z.string().trim().max(2048).optional().default(''),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']).default('GET'),
  headers: z.array(headerSchema).max(20).optional(),
  authType: z.enum(['none', 'bearer', 'api_key', 'basic']).default('none'),
  authHeaderName: z.string().trim().max(100).default('Authorization'),
  authSecret: z.string().max(4000).optional(),
  removeAuthSecret: z.boolean().optional(),
  requestBody: z.string().max(20000).optional(),
  expectedStatus: z.coerce.number().int().min(100).max(599).default(200),
  requireJson: z.boolean().default(false),
  validationRules: z.array(ruleSchema).max(15).optional(),
  checkLinks: z.boolean().default(true),
  maxLinks: z.coerce.number().int().min(1).max(15).default(5),
  latencyThresholdMs: z.coerce.number().int().min(50).max(60000).default(1500),
  timeoutMs: z.coerce.number().int().min(1000).max(30000).default(8000),
  retryCount: z.coerce.number().int().min(0).max(3).default(1),
  consecutiveFailureThreshold: z.coerce.number().int().min(1).max(20).default(1),
  intervalMinutes: z.coerce.number().int().min(1).max(1440).default(5),
});

const serializeTarget = (doc) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.encryptedAuthSecret;
  return obj;
};

exports.list = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.type && ['url', 'api'].includes(req.query.type)) filter.type = req.query.type;
    if (req.query.status) filter.healthStatus = req.query.status;
    if (req.query.search) {
      const pattern = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ name: pattern }, { url: pattern }];
    }

    const targets = await MonitoringTarget.find(filter).sort('-createdAt');
    return res.json({ success: true, data: targets.map(serializeTarget) });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const input = targetSchema.parse(req.body);

    const resolvedProvider = input.type === 'api' && !input.url
      ? resolveApiProviderConfig({ apiKey: input.authSecret, provider: input.provider })
      : null;

    const finalUrl = input.url || resolvedProvider?.url || '';
    if (!finalUrl || finalUrl.length < 4) {
      return res.status(400).json({
        success: false,
        message: input.type === 'api'
          ? 'Unrecognized API key prefix. Please select a Provider or enter the API Endpoint URL.'
          : 'Valid HTTP/HTTPS URL is required.',
      });
    }

    await ssrfGuard.validatePublicScanTarget(finalUrl);

    const finalAuthType = input.authType !== 'none'
      ? input.authType
      : (resolvedProvider?.authType || (input.authSecret ? 'bearer' : 'none'));
    const finalAuthHeader = input.authHeaderName !== 'Authorization'
      ? input.authHeaderName
      : (resolvedProvider?.authHeaderName || 'Authorization');
    const finalHeaders = input.headers?.length
      ? input.headers
      : (resolvedProvider?.extraHeaders || []);
    const finalRequireJson = input.url ? input.requireJson : (resolvedProvider?.requireJson ?? input.requireJson);

    const encryptedAuthSecret = input.authSecret ? encryptSecret(input.authSecret) : '';
    const authSecretMask = input.authSecret ? maskSecret(input.authSecret) : '';

    const created = await MonitoringTarget.create({
      userId: req.user._id,
      name: input.name,
      type: input.type,
      url: finalUrl,
      method: input.type === 'url' ? 'GET' : (resolvedProvider?.method || input.method),
      headers: finalHeaders,
      authType: finalAuthType,
      authHeaderName: finalAuthHeader,
      encryptedAuthSecret,
      authSecretMask,
      requestBody: input.requestBody || '',
      expectedStatus: resolvedProvider?.expectedStatus || input.expectedStatus,
      requireJson: finalRequireJson,
      validationRules: input.validationRules || [],
      checkLinks: input.checkLinks,
      maxLinks: input.maxLinks,
      latencyThresholdMs: input.latencyThresholdMs,
      timeoutMs: input.timeoutMs,
      retryCount: input.retryCount,
      consecutiveFailureThreshold: input.consecutiveFailureThreshold,
      intervalMinutes: input.intervalMinutes,
      healthStatus: 'Insufficient Data',
      nextCheckAt: new Date(),
    });

    if (process.env.NODE_ENV !== 'test') {
      try {
        await unifiedMonitor.runCheck(created, {
          triggerType: 'manual',
          io: req.app?.get?.('io') || null,
        });
      } catch {
        // Non-fatal: initial check failures should never block monitor creation
      }
    }

    const latestTarget = await MonitoringTarget.findById(created._id);

    return res.status(201).json({
      success: true,
      message: `${input.type.toUpperCase()} monitoring target created`,
      data: serializeTarget(latestTarget || created),
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid monitoring configuration' });
    }
    return next(error);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id });
    if (!target) {
      return res.status(404).json({ success: false, message: 'Monitoring target not found' });
    }

    const [checks, incidents] = await Promise.all([
      MonitoringCheck.find({ targetId: target._id }).sort('-createdAt').limit(25),
      Incident.find({ monitoringTarget: target._id }).sort('-createdAt').limit(10),
    ]);

    let comparison = null;
    if (checks.length >= 2 && checks[0].responseTimeMs !== null && checks[1].responseTimeMs !== null) {
      const deltaMs = checks[0].responseTimeMs - checks[1].responseTimeMs;
      comparison = {
        latestMs: checks[0].responseTimeMs,
        previousMs: checks[1].responseTimeMs,
        deltaMs,
        statusChanged: checks[0].statusCode !== checks[1].statusCode,
        responseChanged: checks[0].responseChanged,
      };
    }

    return res.json({
      success: true,
      data: {
        target: serializeTarget(target),
        checks,
        incidents,
        comparison,
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.update = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const input = targetSchema.partial().parse(req.body);
    if (input.url) {
      await ssrfGuard.validatePublicScanTarget(input.url);
    }

    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id }).select('+encryptedAuthSecret');
    if (!target) {
      return res.status(404).json({ success: false, message: 'Monitoring target not found' });
    }

    const updates = { ...input };
    delete updates.authSecret;
    delete updates.removeAuthSecret;

    if (input.removeAuthSecret) {
      updates.encryptedAuthSecret = '';
      updates.authSecretMask = '';
      updates.authType = 'none';
    } else if (input.authSecret) {
      updates.encryptedAuthSecret = encryptSecret(input.authSecret);
      updates.authSecretMask = maskSecret(input.authSecret);
    }

    const updated = await MonitoringTarget.findByIdAndUpdate(target._id, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    return res.json({
      success: true,
      message: 'Monitoring target updated',
      data: serializeTarget(updated),
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid update data' });
    }
    return next(error);
  }
};

exports.togglePause = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id });
    if (!target) return res.status(404).json({ success: false, message: 'Monitoring target not found' });

    const nextPaused = req.body?.isPaused !== undefined ? Boolean(req.body.isPaused) : !target.isPaused;
    target.isPaused = nextPaused;
    if (nextPaused) {
      target.healthStatus = 'Paused';
    } else {
      const hasChecks = await MonitoringCheck.exists({ targetId: target._id, cancelled: false });
      target.healthStatus = hasChecks ? (target.consecutiveFailures > 0 ? 'Critical' : 'Healthy') : 'Insufficient Data';
      target.nextCheckAt = new Date();
    }

    await target.save();
    return res.json({
      success: true,
      message: nextPaused ? 'Monitoring paused' : 'Monitoring resumed',
      data: serializeTarget(target),
    });
  } catch (error) {
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const deleted = await MonitoringTarget.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Monitoring target not found' });

    await Promise.all([
      MonitoringCheck.deleteMany({ targetId: deleted._id }),
      Incident.deleteMany({ monitoringTarget: deleted._id }),
      AlertRule.deleteMany({ targetId: deleted._id }),
    ]);

    return res.json({ success: true, message: 'Monitoring target and associated check history deleted' });
  } catch (error) {
    return next(error);
  }
};

exports.runCheckNow = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id }).select('+encryptedAuthSecret');
    if (!target) return res.status(404).json({ success: false, message: 'Monitoring target not found' });

    const check = await unifiedMonitor.runCheck(target, {
      triggerType: 'manual',
      io: req.app.locals.io,
    });

    const refreshed = await MonitoringTarget.findById(target._id);
    return res.status(201).json({
      success: true,
      message: check.cancelled ? 'Check was cancelled' : `Check completed (${check.healthStatus})`,
      data: {
        check,
        target: serializeTarget(refreshed),
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.cancelCheck = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }

    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id }).select('_id');
    if (!target) return res.status(404).json({ success: false, message: 'Monitoring target not found' });

    const aborted = unifiedMonitor.cancelRunningCheck(target._id);
    return res.json({
      success: true,
      message: aborted ? 'Active check cancellation requested' : 'No active check is currently running for this target',
      data: { cancelled: aborted },
    });
  } catch (error) {
    return next(error);
  }
};

exports.getChecks = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
    }
    const target = await MonitoringTarget.findOne({ _id: req.params.id, userId: req.user._id }).select('_id');
    if (!target) return res.status(404).json({ success: false, message: 'Monitoring target not found' });

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const [checks, total] = await Promise.all([
      MonitoringCheck.find({ targetId: target._id }).sort('-createdAt').skip((page - 1) * limit).limit(limit),
      MonitoringCheck.countDocuments({ targetId: target._id }),
    ]);

    return res.json({
      success: true,
      data: checks,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    return next(error);
  }
};
