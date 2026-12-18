const Trace = require('../models/Trace');
const Application = require('../models/Application');
const { escapeRegex, isValidObjectId } = require('../utils/validators');

exports.list = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.applicationId) {
      if (!isValidObjectId(req.query.applicationId)) {
        return res.status(400).json({ success: false, message: 'Invalid applicationId filter' });
      }
      const owned = await Application.findOne({ _id: req.query.applicationId, owner: req.user._id }).select('_id');
      if (!owned) return res.status(403).json({ success: false, message: 'Application access denied' });
      filter.applicationId = owned._id;
    }
    if (req.query.hasErrors === 'true') filter.hasErrors = true;
    if (req.query.hasErrors === 'false') filter.hasErrors = false;
    if (req.query.search) {
      const pattern = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ traceId: pattern }, { rootEndpoint: pattern }];
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      Trace.find(filter)
        .populate('applicationId', 'name environment')
        .sort('-updatedAt')
        .skip(skip)
        .limit(limit),
      Trace.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: {
        items,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      },
    });
  } catch (error) {
    return next(error);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid trace record ID' });
    }
    const trace = await Trace.findOne({ _id: req.params.id, userId: req.user._id })
      .populate('applicationId', 'name environment');
    if (!trace) return res.status(404).json({ success: false, message: 'Trace not found' });
    return res.json({ success: true, data: trace });
  } catch (error) {
    return next(error);
  }
};
