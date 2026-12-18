const { z } = require('zod');
const Application = require('../models/Application');
const Event = require('../models/Event');
const Trace = require('../models/Trace');
const incidentDetection = require('./incidentDetectionService');
const alertService = require('./alertService');
const { normalizeEnvironment } = require('./validators');
const { emitToUser } = require('./socketHandler');

const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const eventSchema = z.object({
  eventType: z.enum(['success', 'error', 'slow', 'slow_request', 'warning']),
  endpoint: z.string().trim().min(1, 'Endpoint is required').max(500),
  method: z.string().trim().toUpperCase().refine((val) => ALLOWED_METHODS.includes(val), {
    message: `HTTP method must be one of: ${ALLOWED_METHODS.join(', ')}`,
  }).default('GET'),
  statusCode: z.coerce.number().int().min(100).max(599),
  responseTime: z.coerce.number().min(0).max(3600000),
  message: z.string().trim().min(1, 'Message is required').max(2000),
  environment: z.string().trim().optional(),
  traceId: z.string().trim().max(128).optional(),
  timestamp: z.union([z.string(), z.date()]).optional(),
});

/**
 * Validate, persist, trace, and analyze an incoming application event.
 */
const ingest = async (body, application, io = null) => {
  const input = eventSchema.parse(body);

  let normalizedEnv = application.environment;
  if (input.environment) {
    const parsedEnv = normalizeEnvironment(input.environment);
    if (!parsedEnv) {
      const error = new Error('Invalid environment value. Use Development, Staging, or Production.');
      error.statusCode = 400;
      throw error;
    }
    normalizedEnv = parsedEnv;
  }

  let eventTimestamp = new Date();
  if (input.timestamp) {
    const parsedDate = new Date(input.timestamp);
    if (Number.isNaN(parsedDate.getTime())) {
      const error = new Error('Invalid timestamp format');
      error.statusCode = 400;
      throw error;
    }
    eventTimestamp = parsedDate;
  }

  const event = await Event.create({
    application: application._id,
    eventType: input.eventType,
    endpoint: input.endpoint,
    method: input.method,
    statusCode: input.statusCode,
    responseTime: input.responseTime,
    message: input.message,
    environment: normalizedEnv,
    traceId: input.traceId || null,
    timestamp: eventTimestamp,
  });

  await Application.findByIdAndUpdate(application._id, { lastEventAt: event.timestamp });

  // Record trace span if traceId was submitted by the connected application
  if (input.traceId) {
    const isErr = input.eventType === 'error' || input.statusCode >= 400;
    const span = {
      stepName: `${input.method} ${input.endpoint}`,
      endpoint: input.endpoint,
      method: input.method,
      statusCode: input.statusCode,
      responseTime: input.responseTime,
      errorMessage: isErr ? input.message : '',
      timestamp: eventTimestamp,
    };

    const existingTrace = await Trace.findOne({ userId: application.owner, traceId: input.traceId });
    if (existingTrace) {
      existingTrace.spans.push(span);
      existingTrace.totalDurationMs += input.responseTime;
      existingTrace.hasErrors = existingTrace.hasErrors || isErr;
      await existingTrace.save();
    } else {
      await Trace.create({
        userId: application.owner,
        applicationId: application._id,
        traceId: input.traceId,
        rootEndpoint: input.endpoint,
        totalDurationMs: input.responseTime,
        hasErrors: isErr,
        spans: [span],
      });
    }
  }

  const detectionResult = await incidentDetection.detect(event, application);

  if (detectionResult.incident?.errorRate) {
    await alertService.evaluateApplicationErrorRules(application, detectionResult.incident.errorRate, io);
  }

  emitToUser(io, application.owner, 'events:new', { event, applicationId: String(application._id) });
  if (detectionResult.incident) {
    emitToUser(io, application.owner, detectionResult.created ? 'incidents:new' : 'incidents:updated', {
      incident: detectionResult.incident,
      applicationId: String(application._id),
    });
  }

  return {
    event,
    incident: detectionResult.incident,
    incidentCreated: detectionResult.created,
  };
};

module.exports = { ingest, eventSchema };
