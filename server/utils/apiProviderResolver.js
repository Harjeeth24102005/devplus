const PROVIDERS = require('../config/apiProviders.json');

/**
 * Infer real verification endpoint & auth header settings from a known API key prefix
 * or explicit provider selection. Never invents endpoints for unrecognized keys.
 */
const resolveApiProviderConfig = ({ apiKey = '', provider = 'auto' } = {}) => {
  const trimmedKey = String(apiKey || '').trim();
  const explicit = provider && provider !== 'auto'
    ? PROVIDERS.find((p) => p.id === provider)
    : null;

  if (explicit) return explicit;
  if (!trimmedKey) return null;

  // Match longest prefix first (so sk-ant- matches before sk-)
  const sorted = [...PROVIDERS].sort(
    (a, b) => Math.max(...b.prefixes.map((p) => p.length)) - Math.max(...a.prefixes.map((p) => p.length)),
  );
  return sorted.find((p) => p.prefixes.some((pref) => trimmedKey.startsWith(pref))) || null;
};

module.exports = {
  PROVIDERS,
  resolveApiProviderConfig,
};
