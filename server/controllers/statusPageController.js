const { z } = require('zod');
const StatusPage = require('../models/StatusPage');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const Incident = require('../models/Incident');
const { isValidObjectId } = require('../utils/validators');

const statusPageSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens')
    .min(3)
    .max(60)
    .optional(),
  isPublic: z.boolean().optional().default(true),
  targetIds: z.array(z.string()).max(30).optional().default([]),
});

const validateOwnedTargetIds = async (userId, targetIds = []) => {
  const validIds = targetIds.filter((id) => isValidObjectId(id));
  if (validIds.length !== targetIds.length) {
    return { error: 'One or more selected monitoring target IDs are invalid' };
  }
  if (!validIds.length) return { targets: [] };
  const owned = await MonitoringTarget.find({ _id: { $in: validIds }, userId }).select('_id');
  if (owned.length !== validIds.length) {
    return { error: 'All status page targets must belong to your account' };
  }
  return { targets: owned.map((t) => t._id) };
};

exports.list = async (req, res, next) => {
  try {
    const pages = await StatusPage.find({ userId: req.user._id })
      .populate('targetIds', 'name type url healthStatus lastCheckedAt lastResponseTimeMs')
      .sort('-createdAt');
    return res.json({ success: true, data: pages });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const parsed = statusPageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0].message });
    }

    const check = await validateOwnedTargetIds(req.user._id, parsed.data.targetIds);
    if (check.error) return res.status(400).json({ success: false, message: check.error });

    const page = await StatusPage.create({
      userId: req.user._id,
      title: parsed.data.title,
      description: parsed.data.description,
      ...(parsed.data.slug ? { slug: parsed.data.slug } : {}),
      isPublic: parsed.data.isPublic,
      targetIds: check.targets,
    });

    await page.populate('targetIds', 'name type url healthStatus lastCheckedAt lastResponseTimeMs');
    return res.status(201).json({ success: true, message: 'Status page created', data: page });
  } catch (error) {
    return next(error);
  }
};

exports.update = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid status page ID' });
    }
    const parsed = statusPageSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0].message });
    }

    const page = await StatusPage.findOne({ _id: req.params.id, userId: req.user._id });
    if (!page) return res.status(404).json({ success: false, message: 'Status page not found' });

    if (parsed.data.targetIds !== undefined) {
      const check = await validateOwnedTargetIds(req.user._id, parsed.data.targetIds);
      if (check.error) return res.status(400).json({ success: false, message: check.error });
      page.targetIds = check.targets;
    }

    if (parsed.data.title !== undefined) page.title = parsed.data.title;
    if (parsed.data.description !== undefined) page.description = parsed.data.description;
    if (parsed.data.slug !== undefined) page.slug = parsed.data.slug;
    if (parsed.data.isPublic !== undefined) page.isPublic = parsed.data.isPublic;

    await page.save();
    await page.populate('targetIds', 'name type url healthStatus lastCheckedAt lastResponseTimeMs');
    return res.json({ success: true, message: 'Status page updated', data: page });
  } catch (error) {
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid status page ID' });
    }
    const deleted = await StatusPage.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Status page not found' });
    return res.json({ success: true, message: 'Status page deleted', data: { _id: deleted._id } });
  } catch (error) {
    return next(error);
  }
};

// Public read-only endpoint — strictly omits credentials, headers, auth masks, and private metadata
exports.getPublicBySlug = async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const page = await StatusPage.findOne({ slug });
    if (!page || !page.isPublic) {
      return res.status(404).json({ success: false, message: 'Public status page not found or disabled' });
    }

    const targets = await MonitoringTarget.find({ _id: { $in: page.targetIds } })
      .select('name type healthStatus lastCheckedAt lastStatusCode lastResponseTimeMs lastSslStatus isPaused')
      .lean();

    const targetIds = targets.map((t) => t._id);

    const [recentChecks, activeIncidents] = await Promise.all([
      MonitoringCheck.find({ targetId: { $in: targetIds } })
        .select('targetId available healthStatus statusCode responseTimeMs createdAt')
        .sort('-createdAt')
        .limit(100)
        .lean(),
      Incident.find({ monitoringTarget: { $in: targetIds }, status: { $ne: 'Resolved' } })
        .select('title severity status errorRate affectedEndpoint monitoringTarget createdAt')
        .sort('-createdAt')
        .limit(20)
        .lean(),
    ]);

    const services = targets.map((target) => {
      const checks = recentChecks.filter((c) => String(c.targetId) === String(target._id)).slice(0, 15);
      const uptimePercent = checks.length
        ? Number(((checks.filter((c) => c.available).length / checks.length) * 100).toFixed(2))
        : null;

      return {
        _id: target._id,
        name: target.name,
        type: target.type,
        healthStatus: target.healthStatus,
        lastCheckedAt: target.lastCheckedAt,
        lastResponseTimeMs: target.lastResponseTimeMs,
        lastSslStatus: target.lastSslStatus,
        uptimePercent,
        recentHistory: checks.map((c) => ({
          available: c.available,
          healthStatus: c.healthStatus,
          responseTimeMs: c.responseTimeMs,
          createdAt: c.createdAt,
        })),
      };
    });

    return res.json({
      success: true,
      data: {
        title: page.title,
        description: page.description,
        slug: page.slug,
        updatedAt: page.updatedAt,
        services,
        incidents: activeIncidents,
      },
    });
  } catch (error) {
    return next(error);
  }
};
