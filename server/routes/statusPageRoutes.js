const router = require('express').Router();
const controller = require('../controllers/statusPageController');
const { protect } = require('../middleware/authMiddleware');

// Public read-only status page route
router.get('/public/:slug', controller.getPublicBySlug);

// Authenticated owner management routes
router.use(protect);
router.get('/', controller.list);
router.post('/', controller.create);
router.put('/:id', controller.update);
router.delete('/:id', controller.remove);

module.exports = router;
