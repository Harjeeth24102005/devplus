const router = require('express').Router();
const controller = require('../controllers/incidentController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.getOne);
router.patch('/:id', controller.update);

module.exports = router;
