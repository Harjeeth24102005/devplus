require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const { errorHandler, notFound } = require('./middleware/errorMiddleware');
const authRoutes = require('./routes/authRoutes');
const applicationRoutes = require('./routes/applicationRoutes');
const eventRoutes = require('./routes/eventRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const teamRoutes = require('./routes/teamRoutes');
const alertRoutes = require('./routes/alertRoutes');
const scanRoutes = require('./routes/scanRoutes');
const monitoringRoutes = require('./routes/monitoringRoutes');
const reportRoutes = require('./routes/reportRoutes');
const statusPageRoutes = require('./routes/statusPageRoutes');
const dependencyRoutes = require('./routes/dependencyRoutes');
const traceRoutes = require('./routes/traceRoutes');
const maintenanceRoutes = require('./routes/maintenanceRoutes');

const app = express();

app.use(helmet());

const allowedOrigins = new Set([
  process.env.CLIENT_URL,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
].filter(Boolean));

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));

app.use(express.json({ limit: '100kb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 500,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.path.startsWith('/events') && req.method === 'POST',
});

app.use('/api', apiLimiter);

app.get('/api/health', (req, res) => {
  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const dbState = dbStates[mongoose.connection.readyState] || 'unknown';
  res.json({
    success: true,
    data: {
      status: 'ok',
      service: 'DevPulse API',
      database: dbState,
      timestamp: new Date().toISOString(),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/scans', scanRoutes);
app.use('/api/monitoring', monitoringRoutes);
app.use('/api/api-targets', monitoringRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/status-pages', statusPageRoutes);
app.use('/api/dependencies', dependencyRoutes);
app.use('/api/traces', traceRoutes);
app.use('/api/maintenance', maintenanceRoutes);

const productionClient = path.resolve(__dirname, '../client/dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(productionClient)) {
  app.use(express.static(productionClient));
  app.get(/^\/(?!api).*/, (req, res) => {
    res.sendFile(path.join(productionClient, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
