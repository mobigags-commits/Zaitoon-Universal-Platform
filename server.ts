import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiRouter } from './server/routes/api.js';
import { getDatabase } from './server/db.js';
import { startBackupScheduler } from './server/backupManager.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Security & Middleware
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const proto = String(req.get('x-forwarded-proto') || req.protocol || '');
    if (req.secure || proto.includes('https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      try {
        const allowed = getDatabase().systemSettings?.corsAllowedOrigins || ['*'];
        if (allowed.includes('*') || allowed.includes(origin)) return callback(null, true);
        const isLocalOrPreview = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) || /\.run\.app$/i.test(new URL(origin).hostname);
        if (isLocalOrPreview) return callback(null, true);
        return callback(null, false);
      } catch {
        return callback(null, true);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Zaitoon-Website-Id'],
  }));
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Initialize DB & start automated backup scheduler
  getDatabase();
  startBackupScheduler();

  // Core API v1 routes
  app.use('/api/v1', apiRouter);

  // Fallback for API 404
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API endpoint ${req.method} ${req.path} not found on Zaitoon Core API.` });
  });

  // Global JSON error handler (catches malformed JSON body and unhandled sync errors)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request payload.' });
    }
    console.error('[ZAITOON CORE API ERROR]', err);
    if (res.headersSent) return next(err);
    res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
  });

  if (!isProd) {
    // In dev: integrate Vite middlewares
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // In prod: serve built files
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ZAITOON CORE API] Running on port ${PORT}`);
    console.log(`[ZAITOON MASTER ADMIN] Ready at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ZAITOON STARTUP FATAL]', err);
  process.exit(1);
});
