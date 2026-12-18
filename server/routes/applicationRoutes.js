const router = require('express').Router();
const controller = require('../controllers/applicationController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/health', controller.health);
router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.getOne);
router.patch('/:id', controller.update);
router.patch('/:id/monitoring', controller.toggleMonitoring);
router.post('/:id/regenerate-key', controller.regenerateKey);
router.delete('/:id', controller.remove);

module.exports = router;
