const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/monitoringController');
const { protect } = require('../middleware/authMiddleware');

const checkLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: {
    success: false,
    message: 'Too many manual check requests. Please wait a moment before trying again.',
  },
});

router.use(protect);

// If accessed via /api/api-targets, scope list/create automatically to API targets
router.use((req, _res, next) => {
  if (req.baseUrl === '/api/api-targets') {
    if (req.method === 'GET' && req.path === '/') req.query.type = 'api';
    if (req.method === 'POST' && req.path === '/' && req.body) req.body.type = 'api';
  }
  return next();
});

router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.getOne);
router.put('/:id', controller.update);
router.patch('/:id/pause', controller.togglePause);
router.delete('/:id', controller.remove);
router.post('/:id/check', checkLimiter, controller.runCheckNow);
router.post('/:id/cancel', controller.cancelCheck);
router.get('/:id/checks', controller.getChecks);

module.exports = router;
