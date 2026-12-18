const crypto = require('crypto');

/**
 * Generate a unique API key for an application.
 * Format: dp_live_<48 hex characters>
 */
const generateApiKey = () => `dp_live_${crypto.randomBytes(24).toString('hex')}`;

/**
 * Compute a deterministic SHA-256 hash of an API key for secure storage and O(1) lookup.
 */
const hashApiKey = (rawKey) => crypto.createHash('sha256').update(String(rawKey)).digest('hex');

/**
 * Produce a safe masked preview of an API key for UI display.
 */
const getApiKeyPrefix = (rawKey) => {
  if (!rawKey || rawKey.length < 16) return 'dp_live_****';
  return `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
};

/**
 * Constant-time comparison between a raw API key and a stored SHA-256 hash.
 */
const verifyApiKeyHash = (rawKey, storedHash) => {
  if (!rawKey || !storedHash) return false;
  const computed = hashApiKey(rawKey);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

module.exports = {
  generateApiKey,
  hashApiKey,
  getApiKeyPrefix,
  verifyApiKeyHash,
};
