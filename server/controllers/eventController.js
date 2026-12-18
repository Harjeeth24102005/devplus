const { z } = require('zod');
const Application = require('../models/Application');
const Event = require('../models/Event');
const MonitoringCheck = require('../models/MonitoringCheck');
const eventProcessor = require('../utils/eventProcessor');
const { escapeRegex, isValidObjectId } = require('../utils/validators');

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  applicationId: z.string().optional(),
  eventType: z.enum(['success', 'error', 'slow', 'slow_request', 'warning']).optional(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).optional(),
  statusCode: z.coerce.number().int().min(100).max(599).optional(),
  statusGroup: z.enum(['2xx', '3xx', '4xx', '5xx']).optional(),
  traceId: z.string().trim().max(128).optional(),
  search: z.string().trim().max(200).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sortBy: z.enum(['timestamp', 'responseTime', 'statusCode']).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

const mapMonitorCheckToEvent = (chk) => {
  const eventType = !chk.available || chk.healthStatus === 'Critical'
    ? 'error'
    : chk.healthStatus === 'Degraded'
      ? 'warning'
      : 'success';

  const message = chk.issues?.length
    ? chk.issues.join(' ')
    : chk.sslDetails || `Monitor check completed (${chk.healthStatus})`;

  return {
    _id: chk._id,
    source: 'Monitor Check',
    application: {
      _id: chk.targetId?._id || chk.targetId,
      name: chk.targetId?.name || 'Scheduled Monitor',
      environment: chk.targetType === 'api' ? 'Production' : 'Production',
    },
    eventType,
    endpoint: chk.url,
    method: chk.method || 'GET',
    statusCode: chk.statusCode ?? 0,
    responseTime: chk.responseTimeMs ?? 0,
    message,
    environment: 'Production',
    traceId: null,
    timestamp: chk.createdAt,
    createdAt: chk.createdAt,
  };
};

exports.ingest = async (req, res, next) => {
  try {
    const result = await eventProcessor.ingest(req.body, req.application, req.app.locals.io);
    return res.status(201).json({
      success: true,
      message: 'Event recorded successfully',
      data: {
        eventId: result.event.id,
        event: result.event,
        incidentTriggered: Boolean(result.incident),
        incidentId: result.incident?.id || null,
      },
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid event payload',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.list = async (req, res, next) => {
  try {
    const rawQuery = Object.fromEntries(
      Object.entries(req.query).filter(([, value]) => value !== '' && value !== undefined),
    );
    const query = listQuerySchema.parse(rawQuery);

    const ownedApps = await Application.find({ owner: req.user._id }).select('_id');
    const ownedIds = ownedApps.map((a) => a._id);

    const filter = { application: { $in: ownedIds } };
    let includeMonitorChecks = !query.traceId;

    if (query.applicationId) {
      if (!isValidObjectId(query.applicationId)) {
        return res.status(400).json({ success: false, message: 'Invalid applicationId filter' });
      }
      const isOwned = ownedIds.some((id) => String(id) === query.applicationId);
      if (!isOwned) {
        return res.status(403).json({ success: false, message: 'You do not have access to events for this application' });
      }
      filter.application = query.applicationId;
      includeMonitorChecks = false;
    }

    if (query.eventType) filter.eventType = query.eventType;
    if (query.method) filter.method = query.method;
    if (query.traceId) filter.traceId = query.traceId;

    if (query.statusCode) {
      filter.statusCode = query.statusCode;
    } else if (query.statusGroup) {
      const base = Number(query.statusGroup[0]) * 100;
      filter.statusCode = { $gte: base, $lt: base + 100 };
    }

    let searchRx = null;
    if (query.search) {
      searchRx = new RegExp(escapeRegex(query.search), 'i');
      const orConditions = [{ endpoint: searchRx }, { message: searchRx }, { traceId: searchRx }];
      if (isValidObjectId(query.search)) {
        orConditions.push({ _id: query.search });
      }
      filter.$or = orConditions;
    }

    let fromDate = null;
    let toDate = null;
    if (query.from || query.to) {
      filter.timestamp = {};
      if (query.from) {
        fromDate = new Date(query.from);
        if (Number.isNaN(fromDate.getTime())) {
          return res.status(400).json({ success: false, message: 'Invalid from date' });
        }
        filter.timestamp.$gte = fromDate;
      }
      if (query.to) {
        toDate = new Date(query.to);
        if (Number.isNaN(toDate.getTime())) {
          return res.status(400).json({ success: false, message: 'Invalid to date' });
        }
        filter.timestamp.$lte = toDate;
      }
    }

    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortObj = { [query.sortBy]: sortDir, _id: sortDir };

    // Fast DB pagination path when user only has Application telemetry or filtered to a specific app
    const hasMonitorChecks = includeMonitorChecks
      ? await MonitoringCheck.exists({ userId: req.user._id })
      : false;

    if (!hasMonitorChecks) {
      const [events, total] = await Promise.all([
        Event.find(filter)
          .populate('application', 'name environment')
          .sort(sortObj)
          .skip((query.page - 1) * query.limit)
          .limit(query.limit),
        Event.countDocuments(filter),
      ]);

      return res.json({
        success: true,
        data: events,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          pages: Math.max(1, Math.ceil(total / query.limit)),
        },
      });
    }

    // Unified view merging pushed Application Events + real Scheduled Monitor Check executions
    const monFilter = { userId: req.user._id };
    if (query.method) monFilter.method = query.method;
    if (fromDate || toDate) {
      monFilter.createdAt = {};
      if (fromDate) monFilter.createdAt.$gte = fromDate;
      if (toDate) monFilter.createdAt.$lte = toDate;
    }

    const [rawEvents, rawMonitorChecks] = await Promise.all([
      Event.find(filter).populate('application', 'name environment').sort(sortObj).limit(200).lean(),
      MonitoringCheck.find(monFilter).populate('targetId', 'name type').sort('-createdAt').limit(200).lean(),
    ]);

    const mappedMonitorEvents = rawMonitorChecks
      .map(mapMonitorCheckToEvent)
      .filter((ev) => {
        if (query.eventType && ev.eventType !== query.eventType) return false;
        if (query.statusCode && ev.statusCode !== query.statusCode) return false;
        if (query.statusGroup) {
          const base = Number(query.statusGroup[0]) * 100;
          if (ev.statusCode < base || ev.statusCode >= base + 100) return false;
        }
        if (searchRx) {
          const hit = searchRx.test(ev.endpoint) || searchRx.test(ev.message) || searchRx.test(ev.application?.name || '');
          if (!hit && (!isValidObjectId(query.search) || String(ev._id) !== query.search)) return false;
        }
        return true;
      });

    const combined = [...rawEvents, ...mappedMonitorEvents];
    combined.sort((a, b) => {
      const valA = query.sortBy === 'responseTime'
        ? Number(a.responseTime || 0)
        : query.sortBy === 'statusCode'
          ? Number(a.statusCode || 0)
          : new Date(a.timestamp || a.createdAt).getTime();
      const valB = query.sortBy === 'responseTime'
        ? Number(b.responseTime || 0)
        : query.sortBy === 'statusCode'
          ? Number(b.statusCode || 0)
          : new Date(b.timestamp || b.createdAt).getTime();
      return (valA - valB) * sortDir;
    });

    const total = combined.length;
    const start = (query.page - 1) * query.limit;
    const paged = combined.slice(start, start + query.limit);

    return res.json({
      success: true,
      data: paged,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    });
  } catch (error) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        message: error.issues?.[0]?.message || 'Invalid event filter parameters',
        errors: error.issues,
      });
    }
    return next(error);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid event ID' });
    }
    const ownedApps = await Application.find({ owner: req.user._id }).select('_id');
    const ownedIds = ownedApps.map((a) => a._id);

    const event = await Event.findOne({ _id: req.params.id, application: { $in: ownedIds } })
      .populate('application', 'name environment url');
    if (event) {
      return res.json({ success: true, data: event });
    }

    const monCheck = await MonitoringCheck.findOne({ _id: req.params.id, userId: req.user._id })
      .populate('targetId', 'name type');
    if (monCheck) {
      return res.json({ success: true, data: mapMonitorCheckToEvent(monCheck) });
    }

    return res.status(404).json({ success: false, message: 'Event not found' });
  } catch (error) {
    return next(error);
  }
};
