const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { connectDatabase } = require('./config/db');
const { setupSocketHandlers } = require('./utils/socketHandler');
const { startScheduler } = require('./utils/schedulerJob');

const port = process.env.PORT || 5000;

const startServer = async () => {
  await connectDatabase();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      credentials: true,
    },
  });

  setupSocketHandlers(io);
  app.locals.io = io;
  startScheduler(io);

  httpServer.listen(port, () => {
    console.log(`DevPulse API listening on http://localhost:${port}`);
  });
};

startServer().catch((error) => {
  console.error('Unable to start DevPulse API:', error.message);
  process.exit(1);
});
