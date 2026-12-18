const router = require('express').Router();
const controller = require('../controllers/maintenanceController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', controller.list);
router.post('/', controller.create);
router.delete('/:id', controller.remove);

module.exports = router;
