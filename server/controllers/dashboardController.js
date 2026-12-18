const Application = require('../models/Application');
const Event = require('../models/Event');
const Incident = require('../models/Incident');
const WebsiteScan = require('../models/WebsiteScan');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const { isValidObjectId } = require('../utils/validators');

const resolveRangeStart = (range) => {
  const now = Date.now();
  switch (range) {
    case '1h': return new Date(now - 60 * 60 * 1000);
    case '24h': return new Date(now - 24 * 60 * 60 * 1000);
    case '7d': return new Date(now - 7 * 24 * 60 * 60 * 1000);
    case '30d': return new Date(now - 30 * 24 * 60 * 60 * 1000);
    default: return null;
  }
};

exports.overview = async (req, res, next) => {
  try {
    const ownedApps = await Application.find({ owner: req.user._id }).sort('-createdAt');
    const ownedAppIds = ownedApps.map((app) => app._id);

    let scopedAppIds = ownedAppIds;
    if (req.query.applicationId) {
      if (!isValidObjectId(req.query.applicationId)) {
        return res.status(400).json({ success: false, message: 'Invalid applicationId filter' });
      }
      const matchedApp = ownedApps.find((app) => String(app._id) === req.query.applicationId);
      if (!matchedApp) {
        return res.status(403).json({ success: false, message: 'Application access denied' });
      }
      scopedAppIds = [matchedApp._id];
    }

    const timeFilter = {};
    const rangeStart = resolveRangeStart(req.query.range);
    if (rangeStart) {
      timeFilter.$gte = rangeStart;
    } else {
      if (req.query.from) {
        const fromDate = new Date(req.query.from);
        if (!Number.isNaN(fromDate.getTime())) timeFilter.$gte = fromDate;
      }
      if (req.query.to) {
        const toDate = new Date(req.query.to);
        if (!Number.isNaN(toDate.getTime())) timeFilter.$lte = toDate;
      }
    }

    const eventMatch = { application: { $in: scopedAppIds } };
    if (Object.keys(timeFilter).length) eventMatch.timestamp = timeFilter;

    const ownedTargets = req.query.applicationId
      ? []
      : await MonitoringTarget.find({ userId: req.user._id }).select('-encryptedAuthSecret').sort('-updatedAt');
    const ownedTargetIds = ownedTargets.map((t) => t._id);

    const incidentMatch = req.query.applicationId
      ? { application: { $in: scopedAppIds } }
      : {
          $or: [
            { application: { $in: scopedAppIds } },
            { monitoringTarget: { $in: ownedTargetIds } },
          ],
        };

    const checkMatch = { userId: req.user._id };
    if (Object.keys(timeFilter).length) checkMatch.createdAt = timeFilter;

    const [
      totalRequests,
      successfulRequests,
      failedRequests,
      avgLatencyAgg,
      openIncidents,
      investigatingIncidents,
      criticalIncidents,
      resolvedIncidents,
      recentEvents,
      recentIncidents,
      recentlyResolvedIncidents,
      severityAgg,
      recentScans,
      totalScans,
      uniqueWebsitesAgg,
      recentChecks,
    ] = await Promise.all([
      Event.countDocuments(eventMatch),
      Event.countDocuments({ ...eventMatch, eventType: { $ne: 'error' }, statusCode: { $lt: 400 } }),
      Event.countDocuments({ ...eventMatch, $or: [{ eventType: 'error' }, { statusCode: { $gte: 400 } }] }),
      Event.aggregate([
        { $match: eventMatch },
        { $group: { _id: null, value: { $avg: '$responseTime' } } },
      ]),
      Incident.countDocuments({ ...incidentMatch, status: { $in: ['Open', 'Investigating', 'In Progress'] } }),
      Incident.countDocuments({ ...incidentMatch, status: { $in: ['Investigating', 'In Progress'] } }),
      Incident.countDocuments({ ...incidentMatch, severity: 'Critical', status: { $ne: 'Resolved' } }),
      Incident.countDocuments({ ...incidentMatch, status: 'Resolved' }),
      Event.find(eventMatch).populate('application', 'name environment').sort('-timestamp').limit(8),
      Incident.find(incidentMatch)
        .populate('application', 'name environment')
        .populate('monitoringTarget', 'name type url')
        .populate('assignedDeveloper', 'name')
        .sort('-createdAt')
        .limit(5),
      Incident.find({ ...incidentMatch, status: 'Resolved' })
        .populate('application', 'name environment')
        .populate('monitoringTarget', 'name type url')
        .sort('-resolvedAt')
        .limit(5),
      Incident.aggregate([
        { $match: incidentMatch },
        { $group: { _id: '$severity', count: { $sum: 1 } } },
      ]),
      WebsiteScan.find({ userId: req.user._id }).sort('-createdAt').limit(5),
      WebsiteScan.countDocuments({ userId: req.user._id }),
      WebsiteScan.aggregate([
        { $match: { userId: req.user._id } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$websiteUrl',
            latestStatus: { $first: '$scanStatus' },
            isAvailable: { $first: '$isAvailable' },
          },
        },
      ]),
      MonitoringCheck.find(checkMatch)
        .populate('targetId', 'name type url')
        .sort('-createdAt')
        .limit(10)
        .lean(),
    ]);

    const dateFormat = req.query.range === '1h'
      ? '%Y-%m-%d %H:%M'
      : req.query.range === '30d' || req.query.range === '7d'
        ? '%Y-%m-%d'
        : '%Y-%m-%d %H:00';

    const rawSeries = await Event.aggregate([
      { $match: eventMatch },
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$timestamp' } },
          requests: { $sum: 1 },
          successful: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$eventType', 'error'] }, { $lt: ['$statusCode', 400] }] },
                1,
                0,
              ],
            },
          },
          failures: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ['$eventType', 'error'] }, { $gte: ['$statusCode', 400] }] },
                1,
                0,
              ],
            },
          },
          avgResponseTime: { $avg: '$responseTime' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]);

    const series = rawSeries.map((bucket) => ({
      bucket: bucket._id,
      requests: bucket.requests,
      successful: bucket.successful,
      failures: bucket.failures,
      errorRate: bucket.requests ? Number(((bucket.failures / bucket.requests) * 100).toFixed(2)) : 0,
      avgResponseTime: Number((bucket.avgResponseTime || 0).toFixed(2)),
    }));

    const failingEndpoints = await Event.aggregate([
      {
        $match: {
          ...eventMatch,
          $or: [{ eventType: 'error' }, { statusCode: { $gte: 400 } }],
        },
      },
      { $group: { _id: '$endpoint', failures: { $sum: 1 } } },
      { $sort: { failures: -1 } },
      { $limit: 6 },
    ]);

    const severityOrder = ['Low', 'Medium', 'High', 'Critical'];
    const sevMap = new Map(severityAgg.map((item) => [item._id, item.count]));
    const severityDistribution = severityOrder.map((severity) => ({
      severity,
      count: sevMap.get(severity) || 0,
    }));

    const appEventStats = await Event.aggregate([
      { $match: { application: { $in: ownedAppIds } } },
      {
        $group: {
          _id: '$application',
          total: { $sum: 1 },
          failed: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ['$eventType', 'error'] }, { $gte: ['$statusCode', 400] }] },
                1,
                0,
              ],
            },
          },
          avgResponseTime: { $avg: '$responseTime' },
        },
      },
    ]);
    const appStatsMap = new Map(appEventStats.map((item) => [String(item._id), item]));

    const applicationHealth = ownedApps.slice(0, 6).map((app) => {
      const s = appStatsMap.get(String(app._id));
      const total = s?.total || 0;
      const failed = s?.failed || 0;
      const errPct = total ? Number(((failed / total) * 100).toFixed(2)) : 0;
      let status = 'Healthy';
      if (app.monitoringStatus === 'Paused' || total < app.minRequestsForAlert) status = 'Insufficient Data';
      else if (errPct > app.errorThreshold) status = 'Critical';
      else if (errPct > app.errorThreshold * 0.5) status = 'Degraded';

      return {
        _id: app._id,
        name: app.name,
        environment: app.environment,
        monitoringStatus: app.monitoringStatus,
        totalRequests: total,
        errorRate: errPct,
        averageResponseTime: Number((s?.avgResponseTime || 0).toFixed(2)),
        healthStatus: status,
      };
    });

    const totalWebsitesScanned = uniqueWebsitesAgg.length;
    const websitesAvailable = uniqueWebsitesAgg.filter((w) => w.isAvailable).length;
    const websitesWithIssues = uniqueWebsitesAgg.filter((w) => w.latestStatus !== 'Healthy').length;

    const rawMonitoringTrend = await MonitoringCheck.aggregate([
      { $match: checkMatch },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
          totalChecks: { $sum: 1 },
          upChecks: { $sum: { $cond: ['$available', 1, 0] } },
          avgResponseTime: { $avg: '$responseTimeMs' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]);

    const uptimeTrend = rawMonitoringTrend.map((b) => ({
      bucket: b._id,
      totalChecks: b.totalChecks,
      uptimePercent: b.totalChecks ? Number(((b.upChecks / b.totalChecks) * 100).toFixed(2)) : 0,
      avgResponseTime: Number((b.avgResponseTime || 0).toFixed(2)),
    }));

    const monitoringSummary = {
      totalTargets: ownedTargets.length,
      urlTargets: ownedTargets.filter((t) => t.type === 'url').length,
      apiTargets: ownedTargets.filter((t) => t.type === 'api').length,
      healthyTargets: ownedTargets.filter((t) => t.healthStatus === 'Healthy').length,
      degradedTargets: ownedTargets.filter((t) => t.healthStatus === 'Degraded').length,
      criticalTargets: ownedTargets.filter((t) => t.healthStatus === 'Critical').length,
      insufficientDataTargets: ownedTargets.filter((t) => t.healthStatus === 'Insufficient Data').length,
      pausedTargets: ownedTargets.filter((t) => t.healthStatus === 'Paused' || t.isPaused).length,
      recentChecks,
      uptimeTrend,
    };

    return res.json({
      success: true,
      data: {
        metrics: {
          totalApplications: ownedApps.length,
          activeApplications: ownedApps.filter((a) => a.monitoringStatus === 'Active').length,
          totalRequests,
          successfulRequests,
          failedRequests,
          errorRate: totalRequests ? Number(((failedRequests / totalRequests) * 100).toFixed(2)) : 0,
          averageResponseTime: Number((avgLatencyAgg[0]?.value || 0).toFixed(2)),
          openIncidents,
          investigatingIncidents,
          criticalIncidents,
          resolvedIncidents,
        },
        monitoringSummary,
        websiteMonitoring: {
          totalScans,
          totalWebsitesScanned,
          websitesAvailable,
          websitesWithIssues,
          latestScans: recentScans,
        },
        incidentSummary: {
          open: openIncidents,
          critical: criticalIncidents,
          investigating: investigatingIncidents,
          resolved: resolvedIncidents,
        },
        recentActivity: {
          recentScans,
          recentChecks: recentChecks.slice(0, 6),
          recentEvents: recentEvents.slice(0, 5),
          recentlyCreatedIncidents: recentIncidents,
          recentlyResolvedIncidents,
        },
        series,
        severityDistribution,
        applicationHealth,
        failingEndpoints,
        recentEvents,
        recentIncidents,
      },
    });
  } catch (error) {
    return next(error);
  }
};
