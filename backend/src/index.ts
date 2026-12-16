import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { config } from './config';
import { runMigrations } from './db/migrations/migrator';
import { runSeed } from './db/seed';
import { BRANDING_UPLOAD_DIR, ensureUploadDir, QUESTIONS_UPLOAD_DIR } from './services/imageUpload';
import { apiRateLimiter } from './middleware/rateLimit';
import { logError } from './services/logger';
import publicRoutes from './routes/public';
import authRoutes from './routes/auth';
import testRoutes from './routes/test';
import reportRoutes from './routes/reports';
import checkoutRoutes from './routes/checkout';
import adminRoutes from './routes/admin';
import adminEmailsRoutes from './routes/adminEmails';
import { startEmailScheduler } from './services/emailService';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
const allowedOrigins = (() => {
  try {
    const u = new URL(config.appUrl);
    const list = new Set<string>([u.origin]);
    if (u.hostname.startsWith('www.')) {
      list.add(`${u.protocol}//${u.hostname.slice(4)}${u.port ? `:${u.port}` : ''}`);
    } else if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') {
      list.add(`${u.protocol}//www.${u.hostname}${u.port ? `:${u.port}` : ''}`);
    }
    return list;
  } catch {
    return new Set<string>();
  }
})();

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server requests (webhooks, curl, healthchecks)
      if (!origin || !config.isProd) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origem não autorizada pelo CORS.'));
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

// Serve uploaded images safely (PNG, JPEG, WebP, sanitized SVG) — NEVER exposes backend/storage/reports
ensureUploadDir();
const safeStaticOpts = {
  maxAge: '7d',
  setHeaders(res: express.Response, filePath: string) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (filePath.toLowerCase().endsWith('.svg')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; sandbox"
      );
    }
  },
};
app.use('/uploads/questions', express.static(QUESTIONS_UPLOAD_DIR, safeStaticOpts));
app.use('/uploads/branding', express.static(BRANDING_UPLOAD_DIR, safeStaticOpts));

// Apply baseline API rate limiting
app.use('/api', apiRateLimiter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'cogniva-api',
    env: config.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/test', testRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/webhooks', (req, res, next) => {
  if (req.url === '/asaas') {
    req.url = '/webhook/asaas';
    checkoutRoutes(req, res, next);
    return;
  }
  next();
});
app.use('/api/admin/emails', adminEmailsRoutes);
app.use('/api/admin', adminRoutes);

// 404 for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Rota da API não encontrada.' });
});

// Production: serve compiled frontend bundle (frontend/dist)
const frontendDistPath = path.resolve(__dirname, '../../frontend/dist');
if (config.isProd && fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// Global error handler with structured file logging
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logError('express', err, { method: req.method, path: req.originalUrl });
  if (res.headersSent) return;
  res.status(err?.status || 500).json({
    error: config.isProd ? 'Erro interno no servidor.' : err?.message || 'Erro interno no servidor.',
  });
});

process.on('unhandledRejection', (reason) => {
  logError('unhandledRejection', reason);
});

process.on('uncaughtException', (err) => {
  logError('uncaughtException', err);
});

async function start(): Promise<void> {
  if (
    config.isProd &&
    (!config.jwtSecret ||
      config.jwtSecret.includes('change-in-production') ||
      config.jwtSecret.length < 32)
  ) {
    throw new Error(
      'Segurança: defina um JWT_SECRET forte (mínimo 32 caracteres aleatórios) no .env antes de iniciar em produção.'
    );
  }

  runMigrations();
  await runSeed();
  startEmailScheduler();

  app.listen(config.port, () => {
    console.log(
      `[Cogniva API] Servidor ativo em http://localhost:${config.port} (${config.nodeEnv}) | DB: ${config.databasePath}`
    );
  });
}

start().catch((err) => {
  console.error('[Cogniva API] Falha ao iniciar servidor:', err);
  process.exit(1);
});
