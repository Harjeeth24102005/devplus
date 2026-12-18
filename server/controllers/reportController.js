const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const Application = require('../models/Application');
const Event = require('../models/Event');
const Incident = require('../models/Incident');

const resolveWindow = (range) => {
  const now = Date.now();
  if (range === '24h') return new Date(now - 24 * 60 * 60 * 1000);
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000);
  if (range === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000);
  return null;
};

const buildReportData = async (userId, range = '7d') => {
  const startDate = resolveWindow(range);
  const timeMatch = startDate ? { createdAt: { $gte: startDate } } : {};

  const [targets, apps] = await Promise.all([
    MonitoringTarget.find({ userId }).sort('-createdAt'),
    Application.find({ owner: userId }).select('_id name environment'),
  ]);

  const targetIds = targets.map((t) => t._id);
  const appIds = apps.map((a) => a._id);

  const checkMatch = { targetId: { $in: targetIds }, cancelled: false, ...timeMatch };
  const eventMatch = { application: { $in: appIds }, ...(startDate ? { timestamp: { $gte: startDate } } : {}) };

  const [
    totalChecks,
    availableChecks,
    latencyAgg,
    perTargetAgg,
    totalEvents,
    failedEvents,
    incidentCounts,
    trendSeries,
  ] = await Promise.all([
    MonitoringCheck.countDocuments(checkMatch),
    MonitoringCheck.countDocuments({ ...checkMatch, available: true }),
    MonitoringCheck.aggregate([
      { $match: { ...checkMatch, responseTimeMs: { $ne: null } } },
      {
        $group: {
          _id: null,
          avg: { $avg: '$responseTimeMs' },
          min: { $min: '$responseTimeMs' },
          max: { $max: '$responseTimeMs' },
        },
      },
    ]),
    MonitoringCheck.aggregate([
      { $match: checkMatch },
      {
        $group: {
          _id: '$targetId',
          checks: { $sum: 1 },
          up: { $sum: { $cond: ['$available', 1, 0] } },
          avgLatency: { $avg: '$responseTimeMs' },
          anomalies: { $sum: { $cond: ['$isAnomaly', 1, 0] } },
        },
      },
    ]),
    Event.countDocuments(eventMatch),
    Event.countDocuments({ ...eventMatch, $or: [{ eventType: 'error' }, { statusCode: { $gte: 400 } }] }),
    Incident.aggregate([
      {
        $match: {
          $or: [{ application: { $in: appIds } }, { monitoringTarget: { $in: targetIds } }],
          ...timeMatch,
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    MonitoringCheck.aggregate([
      { $match: checkMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          checks: { $sum: 1 },
          up: { $sum: { $cond: ['$available', 1, 0] } },
          avgResponseMs: { $avg: '$responseTimeMs' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const perTargetMap = new Map(perTargetAgg.map((item) => [String(item._id), item]));
  const uptimePercentage = totalChecks > 0 ? Number(((availableChecks / totalChecks) * 100).toFixed(2)) : null;
  const downtimePercentage = uptimePercentage !== null ? Number((100 - uptimePercentage).toFixed(2)) : null;

  const targetBreakdown = targets.map((t) => {
    const stats = perTargetMap.get(String(t._id));
    const checks = stats?.checks || 0;
    const up = stats?.up || 0;
    return {
      _id: t._id,
      name: t.name,
      type: t.type,
      url: t.url,
      healthStatus: t.healthStatus,
      sslStatus: t.lastSslStatus || 'Unavailable',
      checks,
      uptimePercentage: checks > 0 ? Number(((up / checks) * 100).toFixed(2)) : null,
      avgResponseMs: checks > 0 && stats?.avgLatency !== null ? Number(stats.avgLatency.toFixed(2)) : null,
      anomalies: stats?.anomalies || 0,
    };
  });

  const statusMap = new Map(incidentCounts.map((i) => [i._id, i.count]));

  return {
    range,
    summary: {
      totalTargets: targets.length,
      totalChecks,
      uptimePercentage,
      downtimePercentage,
      avgResponseTimeMs: latencyAgg[0]?.avg ? Number(latencyAgg[0].avg.toFixed(2)) : null,
      minResponseTimeMs: latencyAgg[0]?.min ?? null,
      maxResponseTimeMs: latencyAgg[0]?.max ?? null,
      totalEvents,
      failedEvents,
      applicationErrorRate: totalEvents > 0 ? Number(((failedEvents / totalEvents) * 100).toFixed(2)) : null,
      openIncidents: (statusMap.get('Open') || 0) + (statusMap.get('Investigating') || 0) + (statusMap.get('In Progress') || 0),
      resolvedIncidents: statusMap.get('Resolved') || 0,
    },
    targetBreakdown,
    trends: trendSeries.map((row) => ({
      date: row._id,
      checks: row.checks,
      uptimePercentage: row.checks ? Number(((row.up / row.checks) * 100).toFixed(2)) : 0,
      avgResponseMs: row.avgResponseMs ? Number(row.avgResponseMs.toFixed(2)) : 0,
    })),
  };
};

exports.getReport = async (req, res, next) => {
  try {
    const range = ['24h', '7d', '30d', 'all'].includes(req.query.range) ? req.query.range : '7d';
    const report = await buildReportData(req.user._id, range);
    return res.json({ success: true, data: report });
  } catch (error) {
    return next(error);
  }
};

exports.exportCsv = async (req, res, next) => {
  try {
    const range = ['24h', '7d', '30d', 'all'].includes(req.query.range) ? req.query.range : '7d';
    const report = await buildReportData(req.user._id, range);

    const escapeCsv = (val) => {
      const str = val === null || val === undefined ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = ['Target Name', 'Type', 'URL', 'Health Status', 'SSL Status', 'Checks', 'Uptime %', 'Avg Latency (ms)', 'Anomalies'];
    const rows = report.targetBreakdown.map((row) => [
      row.name,
      row.type.toUpperCase(),
      row.url,
      row.healthStatus,
      row.sslStatus,
      row.checks,
      row.uptimePercentage ?? 'Insufficient Data',
      row.avgResponseMs ?? 'N/A',
      row.anomalies,
    ].map(escapeCsv).join(','));

    const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="devpulse-report-${range}.csv"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    return next(error);
  }
};
