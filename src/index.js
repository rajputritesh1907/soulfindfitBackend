import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

import { connectDatabase } from './config/db.js';
import { ensureSeeded } from './seed/seedData.js';
import { extractIdentity } from './middleware/auth.js';
import stylesRouter from './routes/styles.js';
import looksRouter from './routes/looks.js';
import profileRouter from './routes/profile.js';
import adminRouter from './routes/admin.js';
import authRouter from './routes/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 5000;
const SERVER_URL = (
  process.env.SERVER_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  'https://soulfindfitbackend.onrender.com'
)
  .trim()
  .replace(/\/+$/, '');
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/soulfindfit';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'https://soulfindfit.vercel.app',
  'https://soulfindfit-872eqqj4r-ritesh-singhs-projects-ad82d3f8.vercel.app',
];

function parseAllowedOrigins(rawOrigin) {
  if (!rawOrigin) return DEFAULT_ALLOWED_ORIGINS;
  const origins = rawOrigin
    .split(',')
    .map((entry) =>
      entry
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .replace(/\/+$/, '')
    )
    .filter(Boolean);
  return origins.length > 0 ? origins : DEFAULT_ALLOWED_ORIGINS;
}

const allowedOrigins = parseAllowedOrigins(process.env.CLIENT_ORIGIN);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin(requestOrigin, callback) {
      if (!requestOrigin) return callback(null, true);
      const normalized = requestOrigin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(extractIdentity);

const uploadsDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'soulfindfit-api',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

app.use('/api/styles', stylesRouter);
app.use('/api/looks', looksRouter);
app.use('/api/profile', profileRouter);
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);

// Serve production Vite build if present
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'soulfindfit-api',
      health: '/api/health',
    });
  });
}

app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

async function start() {
  try {
    await connectDatabase(MONGODB_URI);
    await ensureSeeded();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Server] SOULFINDFIT API listening on ${SERVER_URL} (port ${PORT})`);
    });
  } catch (err) {
    console.error('[Startup] Unable to connect to MongoDB:', err.message);
    process.exit(1);
  }
}

start();
