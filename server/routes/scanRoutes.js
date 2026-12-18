const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/scanController');
const { protect } = require('../middleware/authMiddleware');

const scanLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour window
  limit: Number(process.env.SCAN_RATE_LIMIT || 10),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: {
    success: false,
    message: 'Rate limit reached: up to 10 website scans per hour are permitted. Please wait before scanning again.',
  },
});

const attachQueryTokenIfPresent = (req, res, next) => {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  return next();
};

router.get('/:id/events', attachQueryTokenIfPresent, protect, controller.streamScanEvents);

router.use(protect);
router.post('/', scanLimiter, controller.createScan);
router.get('/', controller.listScans);
router.get('/:id', controller.getScan);
router.get('/:id/export', controller.exportScan);
router.post('/:id/retry', scanLimiter, controller.retryScan);
router.delete('/:id', controller.deleteScan);

module.exports = router;
