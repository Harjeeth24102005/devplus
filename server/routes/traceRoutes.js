const router = require('express').Router();
const controller = require('../controllers/traceController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', controller.list);
router.get('/:id', controller.getOne);

module.exports = router;
