import express from 'express';
import cors from 'cors';
import { apiRouter } from '../server/routes/api.js';
import { getDatabase } from '../server/db.js';

const app = express();
app.set('trust proxy', 1);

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

// Initialize DB
getDatabase();

// Mount API routes
app.use('/api/v1', apiRouter);

// Fallback
app.all('/api/*', (req, res) => {
  res.status(404).json({ error: `API endpoint ${req.method} ${req.path} not found on Zaitoon Core API.` });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  if (res.headersSent) return next(err);
  res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
});

export default app;
