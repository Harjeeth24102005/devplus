const Application = require('../models/Application');
const Event = require('../models/Event');
const Incident = require('../models/Incident');
const IncidentActivity = require('../models/IncidentActivity');

const ACTIVE_INCIDENT_STATUSES = ['Open', 'Investigating', 'In Progress'];

/**
 * Determine whether an event represents a failed request.
 */
const isFailedEvent = (event) => event.eventType === 'error' || event.statusCode >= 400;

/**
 * Compute severity dynamically from the observed error rate relative to threshold.
 */
const computeSeverity = (errorRate, threshold) => {
  if (errorRate >= Math.max(50, threshold * 5)) return 'Critical';
  if (errorRate >= Math.max(25, threshold * 3)) return 'High';
  if (errorRate >= Math.max(10, threshold * 2)) return 'Medium';
  return 'Low';
};

/**
 * Evaluate error-rate thresholds over the application's configured time window.
 * Automatically creates an Incident when the error rate exceeds the threshold,
 * prevents duplicate active incidents for the same app+endpoint, and allows a
 * new incident if a previously resolved problem recurs.
 */
const detect = async (event, applicationDoc = null) => {
  if (!isFailedEvent(event)) return { incident: null, created: false };

  const application = applicationDoc || await Application.findById(event.application);
  if (!application || application.monitoringStatus === 'Paused') {
    return { incident: null, created: false };
  }

  const windowMinutes = Number(application.windowMinutes || process.env.INCIDENT_WINDOW_MINUTES || 5);
  const errorThreshold = Number(application.errorThreshold || process.env.INCIDENT_ERROR_THRESHOLD || 5);
  const minRequests = Number(application.minRequestsForAlert || 5);

  const eventTime = event.timestamp ? new Date(event.timestamp) : new Date();
  const windowStart = new Date(eventTime.getTime() - windowMinutes * 60 * 1000);

  const baseWindowFilter = {
    application: application._id,
    endpoint: event.endpoint,
    timestamp: { $gte: windowStart, $lte: eventTime },
  };

  const failureFilter = {
    ...baseWindowFilter,
    $or: [{ eventType: 'error' }, { statusCode: { $gte: 400 } }],
  };

  const [totalRequests, failedEvents] = await Promise.all([
    Event.countDocuments(baseWindowFilter),
    Event.find(failureFilter).sort('-timestamp').limit(25),
  ]);

  if (totalRequests < minRequests) {
    return { incident: null, created: false };
  }

  // Count total failed requests in window accurately even if > 25 failed
  const failedCount = failedEvents.length < 25
    ? failedEvents.length
    : await Event.countDocuments(failureFilter);

  const errorRate = Number(((failedCount / totalRequests) * 100).toFixed(2));
  if (errorRate <= errorThreshold) {
    return { incident: null, created: false };
  }

  const fingerprint = `${application._id}:${event.endpoint}:error_rate`;
  const triggerReason = `Error rate reached ${errorRate}% (${failedCount} of ${totalRequests} requests failed in ${windowMinutes} min), exceeding the ${errorThreshold}% threshold.`;

  const existingActive = await Incident.findOne({
    fingerprint,
    status: { $in: ACTIVE_INCIDENT_STATUSES },
  });

  const relatedIds = failedEvents.map((item) => item._id);

  if (existingActive) {
    const updated = await Incident.findByIdAndUpdate(
      existingActive._id,
      {
        errorRate,
        triggerReason,
        $addToSet: { relatedEvents: { $each: relatedIds } },
      },
      { returnDocument: 'after' },
    );
    return { incident: updated, created: false };
  }

  const severity = computeSeverity(errorRate, errorThreshold);
  const incident = await Incident.create({
    title: `High error rate on ${event.endpoint}`,
    description: `${application.name} (${application.environment}) experienced ${failedCount} failed requests out of ${totalRequests} total requests on ${event.endpoint}.`,
    triggerReason,
    application: application._id,
    endpoint: event.endpoint,
    severity,
    errorRate,
    thresholdAtTrigger: errorThreshold,
    status: 'Open',
    relatedEvents: relatedIds,
    autoDetected: true,
    fingerprint,
  });

  await IncidentActivity.create({
    incident: incident._id,
    action: 'incident_created',
    description: `Automatically created: ${triggerReason}`,
  });

  return { incident, created: true };
};

module.exports = {
  detect,
  computeSeverity,
  isFailedEvent,
};
