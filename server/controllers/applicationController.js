const { z } = require('zod');
const Application = require('../models/Application');
const Event = require('../models/Event');
const Incident = require('../models/Incident');
const IncidentActivity = require('../models/IncidentActivity');
const { generateApiKey, hashApiKey, getApiKeyPrefix } = require('../utils/apiKey');
const { isValidObjectId } = require('../utils/validators');

const optionalUrlSchema = z.string().trim().max(500).refine((val) => {
  if (!val) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}, 'Application URL must start with http:// or https://').optional();

const createSchema = z.object({
  name: z.string().trim().min(2, 'Application name must be at least 2 characters').max(100),
  description: z.string().trim().max(1000).optional(),
  environment: z.enum(['Development', 'Staging', 'Production']),
  url: optionalUrlSchema,
  errorThreshold: z.coerce.number().min(1).max(100).optional(),
  windowMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  minRequestsForAlert: z.coerce.number().int().min(1).max(1000).optional(),
});

const updateSchema = createSchema.partial().extend({
  monitoringStatus: z.enum(['Active', 'Paused']).optional(),
});

const serializeApp = (doc) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.apiKeyHash;
  return obj;
};

exports.list = async (req, res, next) => {
  try {
    const applications = await Application.find({ owner: req.user._id })
      .populate('owner', 'name email')
      .sort('-createdAt');

    const appIds = applications.map((app) => app._id);
    const [eventCounts, openIncidentCounts] = await Promise.all([
      Event.aggregate([
        { $match: { application: { $in: appIds } } },
        { $group: { _id: '$application', count: { $sum: 1 } } },
      ]),
      Incident.aggregate([
        { $match: { application: { $in: appIds }, status: { $in: ['Open', 'Investigating', 'In Progress'] } } },
        { $group: { _id: '$application', count: { $sum: 1 } } },
      ]),
    ]);

    const eventMap = new Map(eventCounts.map((item) => [String(item._id), item.count]));
    const incidentMap = new Map(openIncidentCounts.map((item) => [String(item._id), item.count]));

    const enriched = applications.map((app) => ({
      ...serializeApp(app),
      totalEvents: eventMap.get(String(app._id)) || 0,
      activeIncidents: incidentMap.get(String(app._id)) || 0,
    }));

    return res.json({ success: true, data: enriched });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const prefs = req.user.preferences || {};

    const rawApiKey = generateApiKey();
    const apiKeyHash = hashApiKey(rawApiKey);
    const apiKeyPrefix = getApiKeyPrefix(rawApiKey);

    const application = await Application.create({
      name: input.name,
      description: input.description || '',
      environment: input.environment,
      url: input.url || '',
      errorThreshold: input.errorThreshold ?? prefs.defaultErrorThreshold ?? 5,
      windowMinutes: input.windowMinutes ?? prefs.defaultWindowMinutes ?? 5,
      minRequestsForAlert: input.minRequestsForAlert ?? prefs.defaultMinRequests ?? 5,
      owner: req.user._id,
      apiKeyHash,
      apiKeyPrefix,
    });

    return res.status(201).json({
      success: true,
      message: 'Application registered successfully. Copy your API key now—it will not be displayed again.',
      data: {
        application: serializeApp(application),
        apiKey: rawApiKey,
      },
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid application data',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const application = await Application.findOne({ _id: req.params.id, owner: req.user._id })
      .populate('owner', 'name email');

    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const [totalRequests, failedRequests, avgLatencyAgg, openIncidents, recentEvents, recentIncidents] = await Promise.all([
      Event.countDocuments({ application: application._id }),
      Event.countDocuments({
        application: application._id,
        $or: [{ eventType: 'error' }, { statusCode: { $gte: 400 } }],
      }),
      Event.aggregate([
        { $match: { application: application._id } },
        { $group: { _id: null, avg: { $avg: '$responseTime' } } },
      ]),
      Incident.countDocuments({
        application: application._id,
        status: { $in: ['Open', 'Investigating', 'In Progress'] },
      }),
      Event.find({ application: application._id }).sort('-timestamp').limit(8),
      Incident.find({ application: application._id }).sort('-createdAt').limit(5),
    ]);

    const errorRate = totalRequests ? Number(((failedRequests / totalRequests) * 100).toFixed(2)) : 0;

    return res.json({
      success: true,
      data: {
        ...serializeApp(application),
        stats: {
          totalRequests,
          failedRequests,
          errorRate,
          averageResponseTime: Number((avgLatencyAgg[0]?.avg || 0).toFixed(2)),
          openIncidents,
        },
        recentEvents,
        recentIncidents,
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.update = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const input = updateSchema.parse(req.body);
    const application = await Application.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      input,
      { returnDocument: 'after', runValidators: true },
    ).populate('owner', 'name email');

    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    return res.json({
      success: true,
      message: 'Application updated successfully',
      data: serializeApp(application),
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid application data',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.toggleMonitoring = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const application = await Application.findOne({ _id: req.params.id, owner: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const requestedStatus = req.body?.monitoringStatus;
    if (requestedStatus && !['Active', 'Paused'].includes(requestedStatus)) {
      return res.status(400).json({ success: false, message: 'monitoringStatus must be Active or Paused' });
    }

    application.monitoringStatus = requestedStatus || (application.monitoringStatus === 'Active' ? 'Paused' : 'Active');
    await application.save();

    return res.json({
      success: true,
      message: `Monitoring ${application.monitoringStatus === 'Active' ? 'activated' : 'deactivated'} for ${application.name}`,
      data: serializeApp(application),
    });
  } catch (error) {
    return next(error);
  }
};

exports.regenerateKey = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const application = await Application.findOne({ _id: req.params.id, owner: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const rawApiKey = generateApiKey();
    application.apiKeyHash = hashApiKey(rawApiKey);
    application.apiKeyPrefix = getApiKeyPrefix(rawApiKey);
    await application.save();

    return res.json({
      success: true,
      message: 'API key regenerated successfully. Save this key now—it will not be shown again.',
      data: {
        application: serializeApp(application),
        apiKey: rawApiKey,
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }

    const application = await Application.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const incidents = await Incident.find({ application: application._id }).select('_id');
    const incidentIds = incidents.map((i) => i._id);
    await Promise.all([
      Event.deleteMany({ application: application._id }),
      IncidentActivity.deleteMany({ incident: { $in: incidentIds } }),
      Incident.deleteMany({ application: application._id }),
    ]);

    return res.json({ success: true, message: 'Application and associated monitoring records deleted' });
  } catch (error) {
    return next(error);
  }
};

exports.health = async (req, res, next) => {
  try {
    const applications = await Application.find({ owner: req.user._id }).sort('-createdAt');
    const appIds = applications.map((a) => a._id);

    const [eventStats, activeIncidents] = await Promise.all([
      Event.aggregate([
        { $match: { application: { $in: appIds } } },
        {
          $group: {
            _id: '$application',
            totalRequests: { $sum: 1 },
            failedRequests: {
              $sum: {
                $cond: [
                  { $or: [{ $eq: ['$eventType', 'error'] }, { $gte: ['$statusCode', 400] }] },
                  1,
                  0,
                ],
              },
            },
            avgResponseTime: { $avg: '$responseTime' },
            lastEventAt: { $max: '$timestamp' },
          },
        },
      ]),
      Incident.aggregate([
        {
          $match: {
            application: { $in: appIds },
            status: { $in: ['Open', 'Investigating', 'In Progress'] },
          },
        },
        {
          $group: {
            _id: '$application',
            count: { $sum: 1 },
            criticalOrHigh: {
              $sum: {
                $cond: [{ $in: ['$severity', ['Critical', 'High']] }, 1, 0],
              },
            },
          },
        },
      ]),
    ]);

    const statsMap = new Map(eventStats.map((item) => [String(item._id), item]));
    const incidentMap = new Map(activeIncidents.map((item) => [String(item._id), item]));

    const healthRows = applications.map((app) => {
      const stats = statsMap.get(String(app._id));
      const inc = incidentMap.get(String(app._id));
      const totalRequests = stats?.totalRequests || 0;
      const failedRequests = stats?.failedRequests || 0;
      const errorPercentage = totalRequests ? Number(((failedRequests / totalRequests) * 100).toFixed(2)) : 0;
      const avgResponseTime = Number((stats?.avgResponseTime || 0).toFixed(2));
      const activeCount = inc?.count || 0;
      const severeCount = inc?.criticalOrHigh || 0;
      const lastEventReceived = stats?.lastEventAt || app.lastEventAt || null;

      let healthStatus = 'Healthy';
      let healthReason = `Error rate (${errorPercentage}%) is within the ${app.errorThreshold}% threshold.`;

      if (app.monitoringStatus === 'Paused') {
        healthStatus = 'Insufficient Data';
        healthReason = 'Monitoring is currently paused for this application.';
      } else if (totalRequests === 0 || totalRequests < app.minRequestsForAlert) {
        healthStatus = 'Insufficient Data';
        healthReason = totalRequests === 0
          ? 'No monitoring events have been received yet.'
          : `Only ${totalRequests} event(s) received (minimum ${app.minRequestsForAlert} required for evaluation).`;
      } else if (errorPercentage > app.errorThreshold || severeCount > 0) {
        healthStatus = 'Critical';
        healthReason = errorPercentage > app.errorThreshold
          ? `Error rate (${errorPercentage}%) exceeds configured ${app.errorThreshold}% threshold.`
          : `${severeCount} High/Critical active incident(s) require attention.`;
      } else if (errorPercentage > app.errorThreshold * 0.5 || avgResponseTime > 1500 || activeCount > 0) {
        healthStatus = 'Degraded';
        healthReason = activeCount > 0
          ? `${activeCount} active incident(s) under investigation.`
          : avgResponseTime > 1500
            ? `Elevated average latency (${avgResponseTime} ms).`
            : `Error rate (${errorPercentage}%) is approaching the ${app.errorThreshold}% threshold.`;
      }

      return {
        _id: app._id,
        name: app.name,
        environment: app.environment,
        monitoringStatus: app.monitoringStatus,
        errorThreshold: app.errorThreshold,
        totalRequests,
        failedRequests,
        errorPercentage,
        averageResponseTime: avgResponseTime,
        activeIncidents: activeCount,
        lastEventReceived,
        healthStatus,
        healthReason,
      };
    });

    return res.json({ success: true, data: healthRows });
  } catch (error) {
    return next(error);
  }
};
