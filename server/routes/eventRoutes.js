const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/eventController');
const { protect } = require('../middleware/authMiddleware');
const { authenticateApiKey } = require('../middleware/apiKeyMiddleware');

const eventIngestionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Event ingestion rate limit exceeded. Please slow down.' },
});

router.post('/', eventIngestionLimiter, authenticateApiKey, controller.ingest);
router.post('/ingest', eventIngestionLimiter, authenticateApiKey, controller.ingest);
router.get('/', protect, controller.list);
router.get('/:id', protect, controller.getOne);

module.exports = router;
