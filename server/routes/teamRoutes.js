const router = require('express').Router();
const controller = require('../controllers/teamController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/users', controller.list);

module.exports = router;
