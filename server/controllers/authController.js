const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const { sendAlertEmail, isSmtpConfigured } = require('../utils/emailService');
const { validatePasswordStrength } = require('../utils/validators');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').max(255).toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  confirmPassword: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80).optional(),
  preferences: z.object({
    defaultErrorThreshold: z.coerce.number().min(1).max(100).optional(),
    defaultWindowMinutes: z.coerce.number().min(1).max(1440).optional(),
    defaultMinRequests: z.coerce.number().min(1).max(1000).optional(),
    monitoringAlertsEnabled: z.boolean().optional(),
    emailAlertsEnabled: z.boolean().optional(),
    notificationEmail: z.string().trim().email('Please provide a valid notification email').or(z.literal('')).optional(),
    theme: z.enum(['editorial', 'compact']).optional(),
  }).optional(),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(72),
  confirmPassword: z.string().min(1, 'Please confirm your new password'),
});

const tutorialSchema = z.object({
  tutorialCompleted: z.boolean().optional(),
  tutorialSkipped: z.boolean().optional(),
  restart: z.boolean().optional(),
});

const signToken = (user) => jwt.sign(
  { sub: user.id, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
);

const publicUser = (user) => ({
  id: user.id || String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  preferences: user.preferences || {
    defaultErrorThreshold: 5,
    defaultWindowMinutes: 5,
    defaultMinRequests: 5,
    monitoringAlertsEnabled: true,
    emailAlertsEnabled: false,
    notificationEmail: '',
    theme: 'editorial',
  },
  tutorialCompleted: Boolean(user.tutorialCompleted),
  tutorialSkipped: Boolean(user.tutorialSkipped),
  tutorialLastViewed: user.tutorialLastViewed || null,
  createdAt: user.createdAt,
});

exports.register = async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);

    if (input.confirmPassword !== undefined && input.password !== input.confirmPassword) {
      return res.status(400).json({ success: false, message: 'Password and confirm password do not match' });
    }

    const strengthError = validatePasswordStrength(input.password);
    if (strengthError) {
      return res.status(400).json({ success: false, message: strengthError });
    }

    const existing = await User.findOne({ email: input.email });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email address is already registered' });
    }

    const user = await User.create({
      name: input.name,
      email: input.email,
      password: input.password,
    });

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      data: { token: signToken(user), user: publicUser(user) },
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid registration data',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await User.findOne({ email: input.email }).select('+password');
    if (!user || !(await user.comparePassword(input.password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    return res.json({
      success: true,
      message: 'Login successful',
      data: { token: signToken(user), user: publicUser(user) },
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid login data',
      });
    }
    return next(error);
  }
};

exports.me = async (req, res) => {
  res.json({ success: true, data: publicUser(req.user) });
};

exports.updateProfile = async (req, res, next) => {
  try {
    const input = profileSchema.parse(req.body);
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (input.name) user.name = input.name;
    if (input.preferences) {
      user.preferences = {
        ...(user.preferences?.toObject ? user.preferences.toObject() : user.preferences || {}),
        ...input.preferences,
      };
    }

    await user.save();
    return res.json({
      success: true,
      message: 'Profile and preferences updated successfully',
      data: publicUser(user),
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid profile data',
      });
    }
    return next(error);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const input = passwordChangeSchema.parse(req.body);

    if (input.newPassword !== input.confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match' });
    }

    const strengthError = validatePasswordStrength(input.newPassword);
    if (strengthError) {
      return res.status(400).json({ success: false, message: strengthError });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const matches = await user.comparePassword(input.currentPassword);
    if (!matches) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    user.password = input.newPassword;
    await user.save();

    return res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid password payload',
      });
    }
    return next(error);
  }
};

exports.updateTutorial = async (req, res, next) => {
  try {
    const input = tutorialSchema.parse(req.body);
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (input.restart) {
      user.tutorialCompleted = false;
      user.tutorialSkipped = false;
      user.tutorialLastViewed = new Date();
    } else {
      if (input.tutorialCompleted !== undefined) user.tutorialCompleted = input.tutorialCompleted;
      if (input.tutorialSkipped !== undefined) user.tutorialSkipped = input.tutorialSkipped;
      user.tutorialLastViewed = new Date();
    }

    await user.save();
    return res.json({
      success: true,
      message: input.restart ? 'Tutorial restarted' : 'Tutorial progress saved',
      data: publicUser(user),
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid tutorial state payload',
      });
    }
    return next(error);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = z.object({
      email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
    }).parse(req.body);

    const user = await User.findOne({ email }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');
    if (user) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      user.resetPasswordTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      user.resetPasswordExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();

      if (isSmtpConfigured()) {
        const resetUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/forgot-password?token=${rawToken}`;
        await sendAlertEmail({
          to: user.email,
          subject: 'DevPulse Password Reset',
          text: `Use the following token or link within 15 minutes to reset your DevPulse password:\n\nToken: ${rawToken}\nLink: ${resetUrl}`,
        }).catch(() => {});
      }
    }

    return res.json({
      success: true,
      message: isSmtpConfigured()
        ? 'If that email is registered, password reset instructions have been sent.'
        : 'Password reset request processed. Configure SMTP credentials in server/.env to deliver reset emails automatically.',
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid email address' });
    }
    return next(error);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const input = z.object({
      token: z.string().trim().min(10, 'Reset token is required'),
      newPassword: z.string().min(8).max(72),
      confirmPassword: z.string().min(1),
    }).parse(req.body);

    if (input.newPassword !== input.confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match' });
    }

    const strengthError = validatePasswordStrength(input.newPassword);
    if (strengthError) {
      return res.status(400).json({ success: false, message: strengthError });
    }

    const tokenHash = crypto.createHash('sha256').update(input.token).digest('hex');
    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    }).select('+password +resetPasswordTokenHash +resetPasswordExpiresAt');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired password reset token' });
    }

    user.password = input.newPassword;
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    await user.save();

    return res.json({ success: true, message: 'Password has been reset successfully. You may now sign in.' });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, message: error.issues?.[0]?.message || 'Invalid reset request' });
    }
    return next(error);
  }
};
