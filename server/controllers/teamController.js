const User = require('../models/User');

exports.list = async (req, res, next) => {
  try {
    const users = await User.find().select('name email role createdAt').sort('name');
    return res.json({ success: true, data: users });
  } catch (error) {
    return next(error);
  }
};
