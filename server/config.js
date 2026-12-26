const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

module.exports = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'krikbuzz-live-dev-secret-change-in-prod',
  dbPath: process.env.DB_PATH || path.resolve(__dirname, 'data', 'krikbuzz.sqlite'),
  adminEmail: process.env.ADMIN_EMAIL || 'admin@krikbuzz.live',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin1234',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  groqApiKey: process.env.GROQ_API_KEY || '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  redisUrl: process.env.REDIS_URL || '',
  simulatorIntervalMs: Math.min(Number(process.env.SIMULATOR_INTERVAL_MS || 2500), 2900),
};
