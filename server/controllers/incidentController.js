const { z } = require('zod');
const Application = require('../models/Application');
const MonitoringTarget = require('../models/MonitoringTarget');
const Incident = require('../models/Incident');
const IncidentActivity = require('../models/IncidentActivity');
const User = require('../models/User');
const { escapeRegex, isValidObjectId } = require('../utils/validators');
const { emitToUser } = require('../utils/socketHandler');

const createIncidentSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(180),
  description: z.string().trim().max(4000).optional(),
  application: z.string().optional(),
  monitoringTarget: z.string().optional(),
  endpoint: z.string().trim().max(500).optional(),
  severity: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
  assignedDeveloper: z.string().nullable().optional(),
});

const updateIncidentSchema = z.object({
  severity: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
  status: z.enum(['Open', 'Investigating', 'In Progress', 'Resolved']).optional(),
  assignedDeveloper: z.string().nullable().optional(),
  description: z.string().trim().max(4000).optional(),
  investigationNotes: z.string().trim().max(4000).optional(),
  resolutionNotes: z.string().trim().max(4000).optional(),
  note: z.string().trim().min(1).max(2000).optional(),
});

const getOwnedResources = async (userId) => {
  const [apps, targets] = await Promise.all([
    Application.find({ owner: userId }).select('_id'),
    MonitoringTarget.find({ userId }).select('_id'),
  ]);
  return {
    ownedAppIds: apps.map((a) => a._id),
    ownedTargetIds: targets.map((t) => t._id),
  };
};

const canAccessIncident = (incident, { ownedAppIds, ownedTargetIds }, userId) => {
  const appId = incident.application ? String(incident.application?._id || incident.application) : null;
  const targetId = incident.monitoringTarget ? String(incident.monitoringTarget?._id || incident.monitoringTarget) : null;
  const isOwner = (appId && ownedAppIds.some((id) => String(id) === appId))
    || (targetId && ownedTargetIds.some((id) => String(id) === targetId));
  const isAssigned = incident.assignedDeveloper && String(incident.assignedDeveloper?._id || incident.assignedDeveloper) === String(userId);
  return isOwner || isAssigned;
};

exports.list = async (req, res, next) => {
  try {
    const { ownedAppIds, ownedTargetIds } = await getOwnedResources(req.user._id);
    const filter = {
      $or: [
        { application: { $in: ownedAppIds } },
        { monitoringTarget: { $in: ownedTargetIds } },
        { assignedDeveloper: req.user._id },
      ],
    };

    if (req.query.status) filter.status = req.query.status;
    if (req.query.severity) filter.severity = req.query.severity;
    if (req.query.applicationId) {
      if (!isValidObjectId(req.query.applicationId)) {
        return res.status(400).json({ success: false, message: 'Invalid applicationId filter' });
      }
      filter.application = req.query.applicationId;
    }

    if (req.query.search) {
      const pattern = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$and = [{
        $or: [
          { title: pattern },
          { endpoint: pattern },
          { incidentCode: pattern },
          { description: pattern },
        ],
      }];
    }

    const incidents = await Incident.find(filter)
      .populate('application', 'name environment errorThreshold')
      .populate('monitoringTarget', 'name type url')
      .populate('assignedDeveloper', 'name email')
      .sort('-createdAt');

    return res.json({ success: true, data: incidents });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const input = createIncidentSchema.parse(req.body);
    if (!input.application && !input.monitoringTarget) {
      return res.status(400).json({ success: false, message: 'Application or monitoring target is required' });
    }

    if (input.application) {
      if (!isValidObjectId(input.application)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
      }
      const app = await Application.findOne({ _id: input.application, owner: req.user._id });
      if (!app) return res.status(404).json({ success: false, message: 'Application not found or access denied' });
    }

    if (input.monitoringTarget) {
      if (!isValidObjectId(input.monitoringTarget)) {
        return res.status(400).json({ success: false, message: 'Invalid monitoring target ID' });
      }
      const target = await MonitoringTarget.findOne({ _id: input.monitoringTarget, userId: req.user._id });
      if (!target) return res.status(404).json({ success: false, message: 'Monitoring target not found or access denied' });
    }

    if (input.assignedDeveloper && !isValidObjectId(input.assignedDeveloper)) {
      return res.status(400).json({ success: false, message: 'Invalid assigned developer ID' });
    }

    const incident = await Incident.create({
      ...input,
      triggerReason: 'Manually logged by developer',
    });

    await IncidentActivity.create({
      incident: incident._id,
      user: req.user._id,
      action: 'incident_created',
      description: `Incident created manually by ${req.user.name}.`,
    });

    emitToUser(req.app.locals.io, req.user._id, 'incidents:new', { incident });

    return res.status(201).json({
      success: true,
      message: 'Incident created successfully',
      data: incident,
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid incident data',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid incident ID' });
    }

    const [owned, incident] = await Promise.all([
      getOwnedResources(req.user._id),
      Incident.findById(req.params.id)
        .populate('application', 'name environment errorThreshold windowMinutes')
        .populate('monitoringTarget', 'name type url')
        .populate('assignedDeveloper', 'name email')
        .populate({
          path: 'relatedEvents',
          options: { sort: { timestamp: -1 }, limit: 25 },
        }),
    ]);

    if (!incident || !canAccessIncident(incident, owned, req.user._id)) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }

    const activities = await IncidentActivity.find({ incident: incident._id })
      .populate('user', 'name email')
      .sort('createdAt');

    return res.json({ success: true, data: { incident, activities } });
  } catch (error) {
    return next(error);
  }
};

exports.update = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid incident ID' });
    }

    const allowed = updateIncidentSchema.parse(req.body);
    const [owned, before] = await Promise.all([
      getOwnedResources(req.user._id),
      Incident.findById(req.params.id),
    ]);

    if (!before || !canAccessIncident(before, owned, req.user._id)) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }

    if (allowed.assignedDeveloper) {
      if (!isValidObjectId(allowed.assignedDeveloper)) {
        return res.status(400).json({ success: false, message: 'Invalid developer ID' });
      }
      const assigneeExists = await User.findById(allowed.assignedDeveloper).select('name');
      if (!assigneeExists) {
        return res.status(404).json({ success: false, message: 'Assigned developer not found' });
      }
    }

    const changes = { ...allowed };
    delete changes.note;

    const activitiesToCreate = [];

    if (allowed.status && allowed.status !== before.status) {
      if (allowed.status === 'Resolved') {
        changes.resolvedAt = new Date();
      } else if (before.status === 'Resolved') {
        changes.resolvedAt = null;
      }

      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: allowed.status === 'Resolved' ? 'incident_resolved' : 'status_changed',
        description: `Status changed from ${before.status} to ${allowed.status}.`,
      });
    }

    if (allowed.severity && allowed.severity !== before.severity) {
      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: 'severity_changed',
        description: `Severity updated from ${before.severity} to ${allowed.severity}.`,
      });
    }

    if (
      Object.prototype.hasOwnProperty.call(allowed, 'assignedDeveloper')
      && String(allowed.assignedDeveloper || '') !== String(before.assignedDeveloper || '')
    ) {
      let assigneeDesc = 'Developer assignment cleared.';
      if (allowed.assignedDeveloper) {
        const assignee = await User.findById(allowed.assignedDeveloper).select('name');
        assigneeDesc = `Assigned to ${assignee?.name || 'developer'}.`;
      }
      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: 'incident_assigned',
        description: assigneeDesc,
      });
    }

    if (allowed.note) {
      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: 'investigation_note',
        description: allowed.note,
      });
    }

    if (allowed.investigationNotes !== undefined && allowed.investigationNotes !== before.investigationNotes && allowed.investigationNotes.trim()) {
      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: 'investigation_note',
        description: `Investigation notes updated: ${allowed.investigationNotes}`,
      });
    }

    if (allowed.resolutionNotes !== undefined && allowed.resolutionNotes !== before.resolutionNotes && allowed.resolutionNotes.trim()) {
      activitiesToCreate.push({
        incident: before._id,
        user: req.user._id,
        action: 'resolution_added',
        description: `Resolution notes recorded: ${allowed.resolutionNotes}`,
      });
    }

    if (activitiesToCreate.length) {
      await IncidentActivity.insertMany(activitiesToCreate);
    }

    const incident = await Incident.findByIdAndUpdate(before._id, changes, {
      returnDocument: 'after',
      runValidators: true,
    })
      .populate('application', 'name environment errorThreshold windowMinutes')
      .populate('monitoringTarget', 'name type url')
      .populate('assignedDeveloper', 'name email');

    emitToUser(req.app.locals.io, req.user._id, 'incidents:updated', { incident });

    return res.json({
      success: true,
      message: 'Incident updated successfully',
      data: incident,
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid incident update',
        errors: error.issues,
      });
    }
    return next(error);
  }
};
