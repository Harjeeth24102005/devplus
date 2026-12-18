const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Configure Socket.IO with JWT handshake verification and user-specific rooms.
 */
const setupSocketHandlers = (io) => {
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const rawToken = socket.handshake.auth?.token
        || (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null);

      if (!rawToken) {
        return next(new Error('Authentication required'));
      }

      const decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
      const user = await User.findById(decoded.sub).select('_id name email');
      if (!user) {
        return next(new Error('User not found'));
      }

      socket.userId = String(user._id);
      return next();
    } catch {
      return next(new Error('Invalid or expired socket token'));
    }
  });

  io.on('connection', (socket) => {
    const room = `user:${socket.userId}`;
    socket.join(room);
    socket.emit('connected', { service: 'DevPulse', userId: socket.userId });
  });
};

/**
 * Emit a Socket.IO event exclusively to the owning user's room.
 */
const emitToUser = (io, userId, eventName, payload) => {
  if (!io || !userId) return;
  io.to(`user:${String(userId)}`).emit(eventName, payload);
};

module.exports = { setupSocketHandlers, emitToUser };
