const crypto = require('crypto');
const MonitoringTarget = require('../models/MonitoringTarget');
const MonitoringCheck = require('../models/MonitoringCheck');
const Incident = require('../models/Incident');
const IncidentActivity = require('../models/IncidentActivity');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const websiteScanner = require('./websiteScannerService');
const alertService = require('./alertService');
const ssrfGuard = require('./ssrfGuard');
const { decryptSecret } = require('./cryptoVault');
const { emitToUser } = require('./socketHandler');

// Track in-flight checks by targetId so users can cancel running checks cleanly
const activeCheckControllers = new Map();

/**
 * Evaluate dot-notation JSON property rules (e.g. "data.status").
 */
const resolveJsonPath = (obj, pathExpr) => {
  if (!obj || typeof obj !== 'object') return undefined;
  return String(pathExpr)
    .split('.')
    .reduce((acc, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), obj);
};

const evaluateJsonRules = (parsedJson, rules = []) => {
  const errors = [];
  for (const rule of rules) {
    const val = resolveJsonPath(parsedJson, rule.field);
    if (rule.operator === 'exists' && val === undefined) {
      errors.push(`Expected JSON field "${rule.field}" to exist.`);
    } else if (rule.operator === 'not_empty' && (val === undefined || val === null || String(val).trim() === '')) {
      errors.push(`Expected JSON field "${rule.field}" to be non-empty.`);
    } else if (rule.operator === 'equals' && String(val) !== String(rule.expectedValue)) {
      errors.push(`Expected "${rule.field}" to equal "${rule.expectedValue}", got "${val}".`);
    } else if (rule.operator === 'contains' && !String(val || '').includes(String(rule.expectedValue))) {
      errors.push(`Expected "${rule.field}" to contain "${rule.expectedValue}".`);
    }
  }
  return errors;
};

/**
 * Explainable statistical anomaly detection using historical MonitoringCheck latency.
 * Requires at least 5 historical measurements; otherwise returns Insufficient Data.
 */
const computeAnomalyFromValues = (measuredMs, values = []) => {
  if (measuredMs === null || measuredMs === undefined) {
    return {
      isAnomaly: false,
      anomalyDetails: {
        status: 'Insufficient Data',
        measuredValue: null,
        baselineMean: null,
        baselineStdDev: null,
        differenceMs: null,
        explanation: 'Response time could not be measured for this check.',
      },
    };
  }

  if (!Array.isArray(values) || values.length < 5) {
    const count = Array.isArray(values) ? values.length : 0;
    return {
      isAnomaly: false,
      anomalyDetails: {
        status: 'Insufficient Data',
        measuredValue: measuredMs,
        baselineMean: null,
        baselineStdDev: null,
        differenceMs: null,
        explanation: `Only ${count} historical measurement(s) available; at least 5 are required for baseline calculation.`,
      },
    };
  }

  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + ((v - mean) ** 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  const roundedMean = Number(mean.toFixed(2));
  const roundedStd = Number(stdDev.toFixed(2));
  const diff = Number((measuredMs - mean).toFixed(2));

  // Flag anomaly when response exceeds moving average + max(2*stdDev, 50% baseline, 150ms)
  const threshold = mean + Math.max(2 * stdDev, mean * 0.5, 150);
  const isAnomaly = measuredMs > threshold;

  return {
    isAnomaly,
    anomalyDetails: {
      status: isAnomaly ? 'Anomaly' : 'Normal',
      measuredValue: measuredMs,
      baselineMean: roundedMean,
      baselineStdDev: roundedStd,
      differenceMs: diff,
      explanation: isAnomaly
        ? `Measured ${measuredMs} ms exceeded historical baseline (${roundedMean} ms ± ${roundedStd} ms) by ${diff} ms.`
        : `Measured ${measuredMs} ms is within expected baseline (${roundedMean} ms ± ${roundedStd} ms).`,
    },
  };
};

const detectLatencyAnomaly = async (targetId, measuredMs) => {
  if (measuredMs === null || measuredMs === undefined) {
    return computeAnomalyFromValues(measuredMs, []);
  }

  const history = await MonitoringCheck.find({
    targetId,
    cancelled: false,
    responseTimeMs: { $ne: null },
  })
    .sort('-createdAt')
    .limit(20)
    .select('responseTimeMs');

  return computeAnomalyFromValues(measuredMs, history.map((h) => h.responseTimeMs));
};

/**
 * Determine whether a monitoring target is currently inside an active MaintenanceWindow.
 */
const isTargetInMaintenance = async (userId, targetId) => {
  const now = new Date();
  const active = await MaintenanceWindow.findOne({
    userId,
    targetIds: targetId,
    suppressAlerts: true,
    startTime: { $lte: now },
    endTime: { $gte: now },
  });
  return Boolean(active);
};

/**
 * Execute an API endpoint check with decrypted credentials, SSRF guard, retries, and JSON validation.
 */
const executeApiCheck = async (target, signal, customDeps = {}) => {
  const validateTarget = customDeps.validateTarget || ((u) => ssrfGuard.validatePublicScanTarget(u));
  const requestFn = customDeps.requestFn || websiteScanner.performPinnedRequest;

  await validateTarget(target.url);

  const reqHeaders = {};
  for (const pair of target.headers || []) {
    if (pair.key) reqHeaders[pair.key] = pair.value || '';
  }

  const secret = target.encryptedAuthSecret ? decryptSecret(target.encryptedAuthSecret) : '';
  if (secret) {
    if (target.authType === 'bearer') {
      reqHeaders.Authorization = `Bearer ${secret}`;
    } else if (target.authType === 'api_key') {
      reqHeaders[target.authHeaderName || 'x-api-key'] = secret;
    } else if (target.authType === 'basic') {
      reqHeaders.Authorization = `Basic ${Buffer.from(secret, 'utf8').toString('base64')}`;
    }
  }

  if (target.requestBody && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type')) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  const result = await websiteScanner.fetchWithSafeRedirects(
    target.url,
    { validateTarget, requestFn },
    {
      method: target.method || 'GET',
      headers: reqHeaders,
      body: target.requestBody || '',
      timeoutMs: target.timeoutMs || 8000,
      signal,
    },
  );

  const { target: finalTarget, response } = result;
  const issues = [];
  const recommendations = [];
  const statusCode = response.statusCode;
  const responseTimeMs = response.responseTime;
  const statusMismatch = statusCode !== target.expectedStatus;
  const available = !statusMismatch && statusCode >= 100 && (statusCode < 400 || statusCode === target.expectedStatus);

  const ssl = await websiteScanner.evaluateSsl(finalTarget.url, response);
  if (ssl.sslStatus === 'Invalid') {
    issues.push(ssl.sslDetails || 'TLS certificate validation failed.');
    recommendations.push('Replace or renew the TLS certificate on this API endpoint.');
  } else if (ssl.sslStatus === 'Not Applicable (HTTP)') {
    issues.push('API endpoint uses unencrypted HTTP.');
    recommendations.push('Serve this API over HTTPS to protect credentials and payloads in transit.');
  }

  let parsedJson = null;
  let parsedSuccessfully = false;
  if (typeof response.body === 'string' && response.body.trim().length > 0) {
    try {
      parsedJson = JSON.parse(response.body);
      parsedSuccessfully = true;
    } catch {
      parsedJson = null;
      parsedSuccessfully = false;
    }
  }

  if (statusMismatch) {
    const apiErrMsg = parsedSuccessfully && parsedJson && typeof parsedJson === 'object'
      ? (parsedJson.error?.message
        || (typeof parsedJson.error === 'string' ? parsedJson.error : '')
        || (typeof parsedJson.message === 'string' ? parsedJson.message : '')
        || (typeof parsedJson.detail === 'string' ? parsedJson.detail : ''))
      : '';
    const trimmedDetail = apiErrMsg ? ` (${String(apiErrMsg).slice(0, 220)})` : '';
    issues.push(`Expected HTTP ${target.expectedStatus}, but received HTTP ${statusCode}${trimmedDetail}.`);
    recommendations.push(
      statusCode === 401 || statusCode === 403
        ? 'Check API key permissions, billing/credit quota, or authentication header for this endpoint.'
        : 'Inspect endpoint logs or update expected status if this endpoint changed behavior.',
    );
  }

  if (responseTimeMs > target.latencyThresholdMs) {
    issues.push(`Response time (${responseTimeMs} ms) exceeded threshold (${target.latencyThresholdMs} ms).`);
    recommendations.push('Profile endpoint database queries, upstream calls, or caching.');
  }

  let jsonValid = null;
  let validationPassed = null;
  let validationErrors = [];

  if (target.requireJson || (target.validationRules && target.validationRules.length > 0)) {
    if (parsedSuccessfully) {
      jsonValid = true;
      if (target.validationRules?.length) {
        validationErrors = evaluateJsonRules(parsedJson, target.validationRules);
        validationPassed = validationErrors.length === 0;
        if (!validationPassed) {
          issues.push(...validationErrors);
          recommendations.push('Verify API response payload shape against configured validation rules.');
        }
      } else {
        validationPassed = true;
      }
    } else {
      jsonValid = false;
      validationPassed = false;
      validationErrors = ['Response body is not valid JSON.'];
      issues.push('Expected valid JSON response body, but parsing failed.');
      recommendations.push('Check Content-Type and API error responses returning non-JSON HTML/text.');
    }
  }

  const responseHash = crypto.createHash('sha256').update(response.body || '').digest('hex');
  const responseChanged = Boolean(target.lastResponseHash && target.lastResponseHash !== responseHash);

  let healthStatus = 'Healthy';
  if (statusCode >= 500 || statusMismatch || statusCode >= 400 || ssl.sslStatus === 'Invalid' || validationPassed === false) {
    healthStatus = 'Critical';
  } else if (responseTimeMs > target.latencyThresholdMs || ssl.sslStatus === 'Expiring Soon' || ssl.sslStatus === 'Not Applicable (HTTP)') {
    healthStatus = 'Degraded';
  }

  if (recommendations.length === 0) {
    recommendations.push('API endpoint passed all status, latency, and validation checks.');
  }

  return {
    available,
    healthStatus,
    statusCode,
    responseTimeMs,
    responseHeaders: websiteScanner.pickSafeHeaders(response.headers),
    responseBodySnippet: String(response.body || '').slice(0, 1500),
    responseHash,
    responseChanged,
    jsonValid,
    validationPassed,
    validationErrors,
    sslStatus: ssl.sslStatus,
    sslIssuer: ssl.sslIssuer,
    sslExpiryDate: ssl.sslExpiryDate,
    sslDetails: ssl.sslDetails,
    pagesChecked: 1,
    successfulPages: healthStatus === 'Healthy' ? 1 : 0,
    brokenLinks: 0,
    checkedLinks: [],
    skippedLinks: [],
    issues,
    recommendations,
  };
};

/**
 * Run a unified monitoring check (URL or API) with retries, cancellation, maintenance check,
 * statistical anomaly detection, consecutive failure tracking, and auto-recovery.
 */
const runCheck = async (targetDoc, options = {}, customDeps = {}) => {
  const target = targetDoc;
  const targetIdStr = String(target._id);
  const controller = new AbortController();
  activeCheckControllers.set(targetIdStr, controller);

  const maxAttempts = 1 + Math.max(0, Number(target.retryCount || 0));
  let attempts = 0;
  let outcome = null;

  try {
    while (attempts < maxAttempts) {
      attempts += 1;
      if (controller.signal.aborted) {
        throw Object.assign(new Error('Check cancelled by user'), { code: 'ABORT_ERR' });
      }

      try {
        if (target.type === 'url') {
          const scan = await websiteScanner.scanWebsite(
            target.url,
            {
              maxPages: target.maxLinks || 5,
              checkLinks: target.checkLinks !== false,
              latencyThresholdMs: target.latencyThresholdMs,
              timeoutMs: target.timeoutMs,
              signal: controller.signal,
            },
            customDeps,
          );
          const healthStatus = !scan.isAvailable || scan.scanStatus === 'Critical'
            ? 'Critical'
            : scan.scanStatus === 'Warning'
              ? 'Degraded'
              : 'Healthy';

          outcome = {
            available: scan.isAvailable,
            healthStatus,
            statusCode: scan.httpStatusCode,
            responseTimeMs: scan.responseTime,
            responseHeaders: scan.responseHeaders || {},
            responseBodySnippet: '',
            responseHash: '',
            responseChanged: false,
            jsonValid: null,
            validationPassed: null,
            validationErrors: [],
            sslStatus: scan.sslStatus,
            sslIssuer: scan.sslIssuer,
            sslExpiryDate: scan.sslExpiryDate,
            sslDetails: scan.sslDetails,
            pagesChecked: scan.pagesChecked,
            successfulPages: scan.successfulPages,
            brokenLinks: scan.brokenLinks,
            checkedLinks: scan.checkedLinks,
            skippedLinks: scan.skippedLinks || [],
            issues: scan.detectedIssues,
            recommendations: scan.recommendations,
          };
        } else {
          outcome = await executeApiCheck(target, controller.signal, customDeps);
        }

        // Stop retrying if check succeeded without critical failure
        if (outcome.available && outcome.healthStatus !== 'Critical') {
          break;
        }
      } catch (err) {
        if (err.code === 'ABORT_ERR') throw err;
        if (err.statusCode === 400) throw err;

        outcome = {
          available: false,
          healthStatus: 'Critical',
          statusCode: null,
          responseTimeMs: null,
          responseHeaders: {},
          responseBodySnippet: '',
          responseHash: '',
          responseChanged: false,
          jsonValid: target.requireJson ? false : null,
          validationPassed: target.validationRules?.length ? false : null,
          validationErrors: [],
          sslStatus: target.url.startsWith('https://') ? 'Unavailable' : 'Not Applicable (HTTP)',
          sslIssuer: null,
          sslExpiryDate: null,
          sslDetails: err.message,
          pagesChecked: 0,
          successfulPages: 0,
          brokenLinks: 0,
          checkedLinks: [],
          skippedLinks: [],
          issues: [err.code === 'ETIMEDOUT' ? `Request timed out after ${target.timeoutMs} ms.` : `Connection failed: ${err.message}`],
          recommendations: ['Verify target availability, DNS resolution, and firewall rules.'],
        };
      }
    }
  } catch (err) {
    if (err.code === 'ABORT_ERR') {
      const cancelledCheck = await MonitoringCheck.create({
        userId: target.userId,
        targetId: target._id,
        targetType: target.type,
        url: target.url,
        method: target.method,
        available: false,
        healthStatus: target.healthStatus === 'Insufficient Data' ? 'Insufficient Data' : target.healthStatus,
        cancelled: true,
        attempts,
        triggerType: options.triggerType || 'manual',
        issues: ['Check was cancelled before completion.'],
      });
      return cancelledCheck;
    }
    throw err;
  } finally {
    activeCheckControllers.delete(targetIdStr);
  }

  const [inMaintenance, anomaly] = await Promise.all([
    isTargetInMaintenance(target.userId, target._id),
    detectLatencyAnomaly(target._id, outcome.responseTimeMs),
  ]);

  if (anomaly.isAnomaly) {
    outcome.issues.push(anomaly.anomalyDetails.explanation);
    if (outcome.healthStatus === 'Healthy') outcome.healthStatus = 'Degraded';
  }

  const isFailure = !outcome.available || outcome.healthStatus === 'Critical';
  const nextConsecutiveFailures = isFailure ? (target.consecutiveFailures || 0) + 1 : 0;

  const check = await MonitoringCheck.create({
    userId: target.userId,
    targetId: target._id,
    targetType: target.type,
    url: target.url,
    method: target.method,
    ...outcome,
    attempts,
    inMaintenance,
    isAnomaly: anomaly.isAnomaly,
    anomalyDetails: anomaly.anomalyDetails,
    triggerType: options.triggerType || 'manual',
  });

  const now = new Date();
  await MonitoringTarget.findByIdAndUpdate(target._id, {
    healthStatus: target.isPaused ? 'Paused' : outcome.healthStatus,
    consecutiveFailures: nextConsecutiveFailures,
    lastCheckedAt: now,
    nextCheckAt: new Date(now.getTime() + (target.intervalMinutes || 5) * 60 * 1000),
    lastStatusCode: outcome.statusCode,
    lastResponseTimeMs: outcome.responseTimeMs,
    lastSslStatus: outcome.sslStatus,
    lastSslExpiryDate: outcome.sslExpiryDate,
    lastResponseHash: outcome.responseHash || target.lastResponseHash,
  });

  const io = options.io || null;
  const updatedTarget = await MonitoringTarget.findById(target._id);

  // Consecutive failure incident creation OR automatic recovery resolution
  const fingerprint = `target:${target._id}`;
  const activeIncident = await Incident.findOne({
    fingerprint,
    status: { $in: ['Open', 'Investigating', 'In Progress'] },
  });

  if (isFailure && !inMaintenance && nextConsecutiveFailures >= (target.consecutiveFailureThreshold || 3)) {
    const reason = `${target.name} failed ${nextConsecutiveFailures} consecutive check(s): ${outcome.issues[0] || 'Target unavailable'}`;
    if (activeIncident) {
      await Incident.findByIdAndUpdate(activeIncident._id, { triggerReason: reason });
    } else {
      const incident = await Incident.create({
        title: `${target.type.toUpperCase()} monitor down: ${target.name}`,
        description: `${target.url} failed ${nextConsecutiveFailures} consecutive automated check(s).`,
        triggerReason: reason,
        monitoringTarget: target._id,
        endpoint: target.url,
        severity: outcome.sslStatus === 'Invalid' || !outcome.available ? 'Critical' : 'High',
        status: 'Open',
        autoDetected: true,
        fingerprint,
      });
      await IncidentActivity.create({
        incident: incident._id,
        action: 'incident_created',
        description: `Automatically opened after ${nextConsecutiveFailures} consecutive failed checks.`,
      });
      await alertService.createNotification({
        userId: target.userId,
        title: `Incident Opened: ${target.name}`,
        message: reason,
        severity: 'critical',
        sendEmail: true,
        relatedTargetId: target._id,
        relatedIncidentId: incident._id,
        io,
      });
      emitToUser(io, target.userId, 'monitoring:incident', { incident });
      emitToUser(io, target.userId, 'incidents:new', { incident });
      emitToUser(io, target.userId, 'incident:created', incident);
    }
  } else if (!isFailure && activeIncident) {
    // Automatic Recovery Detection!
    const resolved = await Incident.findByIdAndUpdate(
      activeIncident._id,
      {
        status: 'Resolved',
        autoRecovered: true,
        resolvedAt: now,
        resolutionNotes: `Target recovered automatically on check (${outcome.statusCode || 'OK'} in ${outcome.responseTimeMs ?? 0} ms).`,
      },
      { returnDocument: 'after' },
    );
    await IncidentActivity.create({
      incident: resolved._id,
      action: 'incident_recovered',
      description: `Automatic recovery detected: ${target.name} returned HTTP ${outcome.statusCode} (${outcome.responseTimeMs} ms).`,
    });
    await alertService.createNotification({
      userId: target.userId,
      title: `Incident Recovered: ${target.name}`,
      message: `${target.name} (${target.url}) recovered and passed monitoring checks.`,
      severity: 'resolved',
      sendEmail: true,
      relatedTargetId: target._id,
      relatedIncidentId: resolved._id,
      io,
    });
    emitToUser(io, target.userId, 'monitoring:recovered', { targetId: target._id, name: target.name, incident: resolved });
    emitToUser(io, target.userId, 'incident:updated', resolved);
  }

  await alertService.evaluateTargetAlertRules(updatedTarget, check, io);
  emitToUser(io, target.userId, 'monitoring:check', { target: updatedTarget, check });
  emitToUser(io, target.userId, 'events:new', { checkId: check._id });

  return check;
};

/**
 * Abort an in-flight check for a given targetId if one is currently executing.
 */
const cancelRunningCheck = (targetId) => {
  const controller = activeCheckControllers.get(String(targetId));
  if (!controller) return false;
  controller.abort();
  return true;
};

module.exports = {
  runCheck,
  cancelRunningCheck,
  computeAnomalyFromValues,
  detectLatencyAnomaly,
  evaluateJsonRules,
  executeApiCheck,
};
