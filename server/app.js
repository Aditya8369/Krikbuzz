const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const defaultConfig = require('./config');
const { createDatabase } = require('./db');
const { seedDatabase } = require('./db/seed');
const { createAuthMiddleware } = require('./middleware/auth');
const { createPubSub } = require('./services/pubsub');
const { createWsHub } = require('./ws/hub');
const { createAiService } = require('./services/ai');
const { createSimulator } = require('./services/simulator');
const { createHealthRouter } = require('./routes/health');
const { createAuthRouter } = require('./routes/auth');
const { createMatchesRouter } = require('./routes/matches');
const { createPredictionsRouter } = require('./routes/predictions');
const { createChatRouter } = require('./routes/chat');
const { createAskRouter } = require('./routes/ask');

function createApp(overrides = {}) {
  const config = { ...defaultConfig, ...overrides };
  const db = createDatabase(config.dbPath);
  seedDatabase(db, config);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  const server = http.createServer(app);
  const pubsub = createPubSub(config.redisUrl);
  const wsHub = createWsHub({ server, db, pubsub });
  const ai = createAiService(config);
  const simulator = createSimulator({ db, wsHub, ai });
  const authMiddleware = createAuthMiddleware(config.jwtSecret, db);

  app.use('/api/health', createHealthRouter());
  app.use('/api/auth', createAuthRouter(db, config.jwtSecret, authMiddleware));
  app.use('/api/matches', createMatchesRouter({ db, authMiddleware, simulator }));
  app.use('/api/matches', createPredictionsRouter({ db, authMiddleware }));
  app.use('/api/matches', createChatRouter({ db, authMiddleware, ai, wsHub }));
  app.use('/api/matches', createAskRouter({ db, ai }));

  // Serve built frontend in production when client/dist exists
  const clientDist = path.resolve(__dirname, '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    // eslint-disable-next-line no-console
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  async function close() {
    simulator.stopAll();
    wsHub.close();
    await pubsub.close();
    await new Promise((resolve) => {
      if (server.listening) {
        server.close(() => resolve());
      } else {
        resolve();
      }
    });
    db.close();
  }

  return { app, server, db, wsHub, simulator, pubsub, config, close };
}

module.exports = { createApp };
