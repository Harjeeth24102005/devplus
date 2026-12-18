const { z } = require('zod');
const ServiceDependency = require('../models/ServiceDependency');
const MonitoringTarget = require('../models/MonitoringTarget');
const Incident = require('../models/Incident');
const { isValidObjectId } = require('../utils/validators');

const CATEGORIES = [
  'frontend',
  'backend_api',
  'database',
  'external_service',
  'auth_service',
  'monitoring_target',
];

const dependencySchema = z.object({
  sourceName: z.string().trim().min(2).max(100),
  sourceCategory: z.enum(CATEGORIES).default('backend_api'),
  sourceTargetId: z.string().nullable().optional(),
  dependsOnName: z.string().trim().min(2).max(100),
  dependsOnCategory: z.enum(CATEGORIES).default('database'),
  dependsOnTargetId: z.string().nullable().optional(),
  criticality: z.enum(['Low', 'Medium', 'High', 'Critical']).default('High'),
  notes: z.string().trim().max(400).optional().default(''),
});

const validateOptionalTarget = async (userId, targetId) => {
  if (!targetId) return null;
  if (!isValidObjectId(targetId)) {
    const err = new Error('Invalid monitoring target reference');
    err.statusCode = 400;
    throw err;
  }
  const owned = await MonitoringTarget.findOne({ _id: targetId, userId }).select('_id name');
  if (!owned) {
    const err = new Error('Referenced monitoring target not found');
    err.statusCode = 404;
    throw err;
  }
  return owned._id;
};

exports.list = async (req, res, next) => {
  try {
    const [dependencies, openTargetIncidents] = await Promise.all([
      ServiceDependency.find({ userId: req.user._id })
        .populate('sourceTargetId', 'name type healthStatus lastCheckedAt')
        .populate('dependsOnTargetId', 'name type healthStatus lastCheckedAt')
        .sort('-createdAt')
        .lean(),
      Incident.find({ userId: req.user._id, status: { $ne: 'Resolved' }, monitoringTarget: { $ne: null } })
        .select('title severity status monitoringTarget createdAt')
        .lean(),
    ]);

    const incidentsByTarget = new Map();
    openTargetIncidents.forEach((inc) => {
      const key = String(inc.monitoringTarget);
      if (!incidentsByTarget.has(key)) incidentsByTarget.set(key, []);
      incidentsByTarget.get(key).push(inc);
    });

    const enriched = dependencies.map((dep) => {
      const upstreamStatus = dep.dependsOnTargetId?.healthStatus || 'Unlinked';
      const upstreamUnhealthy = upstreamStatus === 'Critical' || upstreamStatus === 'Degraded';
      const upstreamIncidents = dep.dependsOnTargetId
        ? incidentsByTarget.get(String(dep.dependsOnTargetId._id)) || []
        : [];
      const sourceIncidents = dep.sourceTargetId
        ? incidentsByTarget.get(String(dep.sourceTargetId._id)) || []
        : [];

      return {
        ...dep,
        impactWarning: upstreamUnhealthy
          ? `${dep.dependsOnName} is currently ${upstreamStatus}, which may impact downstream service ${dep.sourceName}.`
          : '',
        relatedIncidents: [...upstreamIncidents, ...sourceIncidents],
      };
    });

    // Compute downstream impact map for unhealthy upstream targets
    const unhealthyDependencies = enriched.filter(
      (d) => d.dependsOnTargetId && ['Critical', 'Degraded'].includes(d.dependsOnTargetId.healthStatus),
    );

    return res.json({
      success: true,
      data: {
        dependencies: enriched,
        impactedCount: unhealthyDependencies.length,
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const parsed = dependencySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0].message });
    }

    const sourceTargetId = await validateOptionalTarget(req.user._id, parsed.data.sourceTargetId);
    const dependsOnTargetId = await validateOptionalTarget(req.user._id, parsed.data.dependsOnTargetId);

    const dep = await ServiceDependency.create({
      userId: req.user._id,
      sourceName: parsed.data.sourceName,
      sourceCategory: parsed.data.sourceCategory,
      sourceTargetId,
      dependsOnName: parsed.data.dependsOnName,
      dependsOnCategory: parsed.data.dependsOnCategory,
      dependsOnTargetId,
      criticality: parsed.data.criticality,
      notes: parsed.data.notes,
    });

    await dep.populate('sourceTargetId', 'name type healthStatus lastCheckedAt');
    await dep.populate('dependsOnTargetId', 'name type healthStatus lastCheckedAt');

    return res.status(201).json({ success: true, message: 'Dependency added', data: dep });
  } catch (error) {
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid dependency ID' });
    }
    const deleted = await ServiceDependency.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Dependency not found' });
    return res.json({ success: true, message: 'Dependency removed', data: { _id: deleted._id } });
  } catch (error) {
    return next(error);
  }
};
