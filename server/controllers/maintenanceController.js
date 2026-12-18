const { z } = require('zod');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const MonitoringTarget = require('../models/MonitoringTarget');
const { isValidObjectId } = require('../utils/validators');

const maintenanceSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional().default(''),
  targetIds: z.array(z.string()).min(1, 'Select at least one monitoring target').max(30),
  startTime: z.string().refine((val) => !Number.isNaN(new Date(val).getTime()), 'Invalid start time'),
  endTime: z.string().refine((val) => !Number.isNaN(new Date(val).getTime()), 'Invalid end time'),
  suppressAlerts: z.boolean().optional().default(true),
});

exports.list = async (req, res, next) => {
  try {
    const windows = await MaintenanceWindow.find({ userId: req.user._id })
      .populate('targetIds', 'name type url healthStatus')
      .sort('-startTime')
      .lean();

    const now = Date.now();
    const categorized = windows.map((w) => {
      const start = new Date(w.startTime).getTime();
      const end = new Date(w.endTime).getTime();
      let state = 'Scheduled';
      if (now >= start && now <= end) state = 'Active';
      else if (now > end) state = 'Completed';
      return { ...w, state };
    });

    return res.json({ success: true, data: categorized });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const parsed = maintenanceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0].message });
    }

    const start = new Date(parsed.data.startTime);
    const end = new Date(parsed.data.endTime);
    if (end <= start) {
      return res.status(400).json({ success: false, message: 'End time must be after start time' });
    }

    const validIds = parsed.data.targetIds.filter((id) => isValidObjectId(id));
    if (validIds.length !== parsed.data.targetIds.length) {
      return res.status(400).json({ success: false, message: 'One or more target IDs are invalid' });
    }

    const ownedTargets = await MonitoringTarget.find({
      _id: { $in: validIds },
      userId: req.user._id,
    }).select('_id');

    if (ownedTargets.length !== validIds.length) {
      return res.status(403).json({ success: false, message: 'All targets must belong to your account' });
    }

    const windowDoc = await MaintenanceWindow.create({
      userId: req.user._id,
      title: parsed.data.title,
      description: parsed.data.description,
      targetIds: validIds,
      startTime: start,
      endTime: end,
      suppressAlerts: parsed.data.suppressAlerts,
    });

    await windowDoc.populate('targetIds', 'name type url healthStatus');
    return res.status(201).json({ success: true, message: 'Maintenance window scheduled', data: windowDoc });
  } catch (error) {
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid maintenance window ID' });
    }
    const deleted = await MaintenanceWindow.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Maintenance window not found' });
    return res.json({ success: true, message: 'Maintenance window removed', data: { _id: deleted._id } });
  } catch (error) {
    return next(error);
  }
};
