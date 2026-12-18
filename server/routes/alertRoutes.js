const router = require('express').Router();
const { protect } = require('../middleware/authMiddleware');
const Application = require('../models/Application');
const alertController = require('../controllers/alertController');
const { isValidObjectId } = require('../utils/validators');

router.use(protect);

// Alert rules & notification history
router.get('/rules', alertController.listRules);
router.post('/rules', alertController.createRule);
router.put('/rules/:id', alertController.updateRule);
router.delete('/rules/:id', alertController.deleteRule);

router.get('/notifications', alertController.listNotifications);
router.patch('/notifications/read-all', alertController.markAllRead);
router.patch('/notifications/:id/read', alertController.markNotificationRead);

// Legacy per-application threshold routes preserved for compatibility
router.get('/:applicationId', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.applicationId)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }
    const app = await Application.findOne({ _id: req.params.applicationId, owner: req.user._id });
    if (!app) return res.status(404).json({ success: false, message: 'Application not found' });

    return res.json({
      success: true,
      data: {
        application: app._id,
        windowMinutes: app.windowMinutes,
        errorThreshold: app.errorThreshold,
        minRequestsForAlert: app.minRequestsForAlert,
        enabled: app.monitoringStatus === 'Active',
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.put('/:applicationId', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.applicationId)) {
      return res.status(400).json({ success: false, message: 'Invalid application ID' });
    }
    const windowMinutes = Number(req.body.windowMinutes);
    const errorThreshold = Number(req.body.errorThreshold);
    const minRequestsForAlert = req.body.minRequestsForAlert !== undefined ? Number(req.body.minRequestsForAlert) : undefined;

    if (!Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1440) {
      return res.status(400).json({ success: false, message: 'windowMinutes must be between 1 and 1440' });
    }
    if (Number.isNaN(errorThreshold) || errorThreshold < 1 || errorThreshold > 100) {
      return res.status(400).json({ success: false, message: 'errorThreshold must be between 1 and 100 (%)' });
    }

    const update = {
      windowMinutes,
      errorThreshold,
      monitoringStatus: req.body.enabled === false ? 'Paused' : 'Active',
    };
    if (minRequestsForAlert !== undefined && Number.isInteger(minRequestsForAlert) && minRequestsForAlert >= 1) {
      update.minRequestsForAlert = minRequestsForAlert;
    }

    const app = await Application.findOneAndUpdate(
      { _id: req.params.applicationId, owner: req.user._id },
      update,
      { returnDocument: 'after', runValidators: true },
    );

    if (!app) return res.status(404).json({ success: false, message: 'Application not found' });

    return res.json({
      success: true,
      message: 'Threshold configuration updated',
      data: {
        application: app._id,
        windowMinutes: app.windowMinutes,
        errorThreshold: app.errorThreshold,
        minRequestsForAlert: app.minRequestsForAlert,
        enabled: app.monitoringStatus === 'Active',
      },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
