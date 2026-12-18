const cron = require('node-cron');
const MonitoringTarget = require('../models/MonitoringTarget');
const unifiedMonitor = require('./unifiedMonitorService');

let scheduledTask = null;
let isTickRunning = false;

/**
 * Start the background node-cron monitoring scheduler (disabled in NODE_ENV=test).
 */
const startScheduler = (io = null) => {
  if (process.env.NODE_ENV === 'test' || scheduledTask) return null;

  scheduledTask = cron.schedule('* * * * *', async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      const dueTargets = await MonitoringTarget.find({
        isPaused: false,
        nextCheckAt: { $lte: new Date() },
      }).select('+encryptedAuthSecret').limit(20);

      for (const target of dueTargets) {
        await unifiedMonitor.runCheck(target, { triggerType: 'scheduled', io }).catch(() => {});
      }
    } catch (err) {
      console.error('Scheduler tick error:', err.message);
    } finally {
      isTickRunning = false;
    }
  });

  return scheduledTask;
};

const stopScheduler = () => {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
};

module.exports = { startScheduler, stopScheduler };
