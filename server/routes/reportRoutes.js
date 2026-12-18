const router = require('express').Router();
const controller = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);
router.get('/', controller.getReport);
router.get('/export', controller.exportCsv);

module.exports = router;
