const AlertRule = require('../models/AlertRule');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendAlertEmail } = require('./emailService');
const { emitToUser } = require('./socketHandler');

/**
 * Create an in-app notification and optionally dispatch an email via Nodemailer.
 */
const createNotification = async ({
  userId,
  title,
  message,
  severity = 'info',
  sendEmail = false,
  relatedTargetId = null,
  relatedIncidentId = null,
  io = null,
}) => {
  let emailSent = false;

  if (sendEmail) {
    const user = await User.findById(userId).select('email preferences');
    const recipient = user?.preferences?.notificationEmail || user?.email;
    if (user?.preferences?.emailAlertsEnabled && recipient) {
      try {
        const res = await sendAlertEmail({
          to: recipient,
          subject: `[DevPulse ${severity.toUpperCase()}] ${title}`,
          text: `${title}\n\n${message}`,
        });
        emailSent = res.delivered;
      } catch {
        emailSent = false;
      }
    }
  }

  const notification = await Notification.create({
    userId,
    title,
    message,
    severity,
    channel: emailSent ? 'email' : 'in_app',
    emailSent,
    relatedTargetId,
    relatedIncidentId,
  });

  emitToUser(io, userId, 'notifications:new', { notification });
  return notification;
};

/**
 * Evaluate all enabled custom AlertRules for a target check.
 */
const evaluateTargetAlertRules = async (target, check, io = null) => {
  if (check.inMaintenance) return [];

  const rules = await AlertRule.find({
    userId: target.userId,
    enabled: true,
    $or: [{ targetId: target._id }, { targetId: null }],
  });

  const triggered = [];

  for (const rule of rules) {
    let matched = false;
    let message = '';
    let severity = 'warning';

    if (rule.ruleType === 'latency_above' && check.responseTimeMs !== null && check.responseTimeMs > rule.thresholdValue) {
      matched = true;
      message = `${target.name} response time was ${check.responseTimeMs} ms, exceeding rule threshold of ${rule.thresholdValue} ms.`;
    } else if (rule.ruleType === 'consecutive_failures' && target.consecutiveFailures >= rule.thresholdValue) {
      matched = true;
      severity = 'critical';
      message = `${target.name} reached ${target.consecutiveFailures} consecutive failed check(s) (rule limit: ${rule.thresholdValue}).`;
    } else if (rule.ruleType === 'ssl_expiring' && check.sslExpiryDate) {
      const daysLeft = Math.floor((new Date(check.sslExpiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      if (daysLeft <= rule.thresholdValue) {
        matched = true;
        severity = daysLeft < 0 ? 'critical' : 'warning';
        message = daysLeft < 0
          ? `${target.name} SSL certificate has expired.`
          : `${target.name} SSL certificate expires in ${daysLeft} day(s) (threshold: ${rule.thresholdValue} days).`;
      }
    }

    if (matched) {
      rule.lastTriggeredAt = new Date();
      await rule.save();
      const notif = await createNotification({
        userId: target.userId,
        title: `Alert Rule Triggered: ${rule.name}`,
        message,
        severity,
        sendEmail: rule.sendEmail,
        relatedTargetId: target._id,
        io,
      });
      triggered.push(notif);
    }
  }

  return triggered;
};

/**
 * Evaluate API error-rate alert rules when application events arrive.
 */
const evaluateApplicationErrorRules = async (application, errorRate, io = null) => {
  const rules = await AlertRule.find({
    userId: application.owner,
    enabled: true,
    ruleType: 'api_error_rate',
    $or: [{ applicationId: application._id }, { applicationId: null }],
  });

  const triggered = [];
  for (const rule of rules) {
    if (errorRate > rule.thresholdValue) {
      rule.lastTriggeredAt = new Date();
      await rule.save();
      const notif = await createNotification({
        userId: application.owner,
        title: `API Error Rate Alert: ${rule.name}`,
        message: `${application.name} error rate reached ${errorRate}%, exceeding configured ${rule.thresholdValue}% rule.`,
        severity: 'critical',
        sendEmail: rule.sendEmail,
        io,
      });
      triggered.push(notif);
    }
  }
  return triggered;
};

module.exports = {
  createNotification,
  evaluateTargetAlertRules,
  evaluateApplicationErrorRules,
};
