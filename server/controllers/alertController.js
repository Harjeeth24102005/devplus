const { z } = require('zod');
const AlertRule = require('../models/AlertRule');
const Notification = require('../models/Notification');
const { isValidObjectId } = require('../utils/validators');

const ruleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  targetId: z.string().nullable().optional(),
  applicationId: z.string().nullable().optional(),
  ruleType: z.enum(['latency_above', 'consecutive_failures', 'ssl_expiring', 'api_error_rate']),
  thresholdValue: z.coerce.number().min(1).max(100000),
  enabled: z.boolean().default(true),
  sendEmail: z.boolean().default(false),
});

exports.listRules = async (req, res, next) => {
  try {
    const rules = await AlertRule.find({ userId: req.user._id })
      .populate('targetId', 'name type url')
      .populate('applicationId', 'name environment')
      .sort('-createdAt');
    return res.json({ success: true, data: rules });
  } catch (error) {
    return next(error);
  }
};

exports.createRule = async (req, res, next) => {
  try {
    const input = ruleSchema.parse(req.body);
    if (input.targetId && !isValidObjectId(input.targetId)) {
      return res.status(400).json({ success: false, message: 'Invalid targetId' });
    }
    if (input.applicationId && !isValidObjectId(input.applicationId)) {
      return res.status(400).json({ success: false, message: 'Invalid applicationId' });
    }

    const rule = await AlertRule.create({
      userId: req.user._id,
      ...input,
      targetId: input.targetId || null,
      applicationId: input.applicationId || null,
    });

    return res.status(201).json({ success: true, message: 'Alert rule created', data: rule });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid alert rule' });
    }
    return next(error);
  }
};

exports.updateRule = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid rule ID' });
    }
    const input = ruleSchema.partial().parse(req.body);
    const updated = await AlertRule.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      input,
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) return res.status(404).json({ success: false, message: 'Alert rule not found' });
    return res.json({ success: true, message: 'Alert rule updated', data: updated });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid alert rule update' });
    }
    return next(error);
  }
};

exports.deleteRule = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid rule ID' });
    }
    const deleted = await AlertRule.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Alert rule not found' });
    return res.json({ success: true, message: 'Alert rule deleted' });
  } catch (error) {
    return next(error);
  }
};

exports.listNotifications = async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.user._id })
      .sort('-createdAt')
      .limit(50);
    return res.json({ success: true, data: notifications });
  } catch (error) {
    return next(error);
  }
};

exports.markNotificationRead = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID' });
    }
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { read: true },
      { returnDocument: 'after' },
    );
    if (!notif) return res.status(404).json({ success: false, message: 'Notification not found' });
    return res.json({ success: true, data: notif });
  } catch (error) {
    return next(error);
  }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ userId: req.user._id, read: false }, { read: true });
    return res.json({ success: true, message: 'All notifications marked as read' });
  } catch (error) {
    return next(error);
  }
};
