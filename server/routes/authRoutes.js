const router = require('express').Router();
const auth = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

router.post('/register', auth.register);
router.post('/login', auth.login);
router.post('/forgot-password', auth.forgotPassword);
router.post('/reset-password', auth.resetPassword);
router.post('/logout', protect, (req, res) => res.json({ success: true, message: 'Logged out successfully' }));
router.get('/me', protect, auth.me);
router.patch('/profile', protect, auth.updateProfile);
router.patch('/password', protect, auth.changePassword);
router.patch('/tutorial', protect, auth.updateTutorial);

module.exports = router;
