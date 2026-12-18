const mongoose = require('mongoose');

/**
 * Validate ObjectId strings cleanly before querying MongoDB.
 */
const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

/**
 * Escape user-supplied strings before building safe MongoDB $regex filters.
 */
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Validate password complexity:
 * - Minimum 8 characters, maximum 72 characters
 * - At least 1 uppercase letter, 1 lowercase letter, 1 digit, and 1 special character
 */
const validatePasswordStrength = (password) => {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (password.length > 72) {
    return 'Password must be at most 72 characters long';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character';
  }
  return null;
};

/**
 * Normalize environment strings (e.g. "production" -> "Production").
 */
const normalizeEnvironment = (value) => {
  if (!value) return null;
  const lower = String(value).trim().toLowerCase();
  if (lower === 'development' || lower === 'dev') return 'Development';
  if (lower === 'staging' || lower === 'stage') return 'Staging';
  if (lower === 'production' || lower === 'prod') return 'Production';
  return null;
};

module.exports = {
  isValidObjectId,
  escapeRegex,
  validatePasswordStrength,
  normalizeEnvironment,
};
