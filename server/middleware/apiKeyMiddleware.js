const Application = require('../models/Application');
const { hashApiKey, verifyApiKeyHash } = require('../utils/apiKey');

/**
 * Authenticate external event ingestion requests using an Application API key.
 * Accepts `x-api-key`, `x-ingestion-key`, or `Authorization: Bearer <key>`.
 */
const authenticateApiKey = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const bearerKey = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const rawKey = (req.headers['x-api-key'] || req.headers['x-ingestion-key'] || bearerKey || '').trim();

    if (!rawKey) {
      return res.status(401).json({
        success: false,
        message: 'Application API key is required in the x-api-key header',
      });
    }

    const keyHash = hashApiKey(rawKey);
    const application = await Application.findOne({ apiKeyHash: keyHash }).select('+apiKeyHash');

    if (!application || !verifyApiKeyHash(rawKey, application.apiKeyHash)) {
      return res.status(401).json({
        success: false,
        message: 'Invalid application API key',
      });
    }

    if (application.monitoringStatus === 'Paused') {
      return res.status(403).json({
        success: false,
        message: 'Monitoring is currently paused for this application',
      });
    }

    req.application = application;
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { authenticateApiKey };
