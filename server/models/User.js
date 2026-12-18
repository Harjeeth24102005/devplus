const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const preferencesSchema = new mongoose.Schema({
  defaultErrorThreshold: { type: Number, min: 1, max: 100, default: 5 },
  defaultWindowMinutes: { type: Number, min: 1, max: 1440, default: 5 },
  defaultMinRequests: { type: Number, min: 1, max: 1000, default: 5 },
  monitoringAlertsEnabled: { type: Boolean, default: true },
  emailAlertsEnabled: { type: Boolean, default: false },
  notificationEmail: { type: String, trim: true, lowercase: true, default: '' },
  theme: { type: String, enum: ['editorial', 'compact'], default: 'editorial' },
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, minlength: 8, select: false },
  role: { type: String, enum: ['Admin', 'Developer'], default: 'Developer' },
  preferences: { type: preferencesSchema, default: () => ({}) },
  tutorialCompleted: { type: Boolean, default: false },
  tutorialSkipped: { type: Boolean, default: false },
  tutorialLastViewed: { type: Date, default: null },
  resetPasswordTokenHash: { type: String, select: false, default: null },
  resetPasswordExpiresAt: { type: Date, select: false, default: null },
}, { timestamps: true });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);
