const router = require('express').Router();
const controller = require('../controllers/dashboardController');
const { protect } = require('../middleware/authMiddleware');

router.get('/overview', protect, controller.overview);

module.exports = router;
