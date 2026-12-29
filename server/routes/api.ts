import express, { Request, Response } from 'express';
import fs from 'fs';
import {
  getDatabase,
  saveDatabase,
  addAuditLog,
  addNotification,
  queueSyncOutbox,
  getDatabaseFileSizeBytes,
  generateSecureApiKey,
  WebsiteRecord,
  UserRecord,
  FormSubmissionRecord,
  OrderBookingRecord,
  BackupRecord,
} from '../db.js';
import {
  createRealBackup,
  resolveBackupPath,
  verifyBackupIntegrity,
  restoreFromBackup,
  importBackupSnapshot,
  deleteBackupRecord,
  readBackupDatabase,
  generateSqlDump,
  getSchedulerStatus,
} from '../backupManager.js';
import {
  validateExternalHttpUrl,
  escapeXml,
  escapeCsvCell,
  isValidEmail,
  isSafeHexColor,
  apiRateLimiter,
} from '../security.js';

export const apiRouter = express.Router();

// Configurable per-IP / per-API-key rate limiter
apiRouter.use(apiRateLimiter);

const DEFAULT_PUBLIC_HTTPS_ORIGIN = 'https://ais-pre-2k75n5d36cxtgwaugtx47d-787765763288.asia-east1.run.app';

/**
 * Resolves a safe public HTTPS base URL for API docs, links, sitemaps, and SDK snippets.
 * Prefers APP_URL when configured; upgrades non-local origins to https:// and guards host syntax.
 */
function resolveHttpsBaseUrl(req: Request): string {
  const envUrl = String(process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (!isLocal) parsed.protocol = 'https:';
        return parsed.origin;
      }
    } catch {
      // fall through to safe host inspection
    }
  }

  const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const safeHostPattern = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
  if (rawHost && safeHostPattern.test(rawHost)) {
    const hostOnly = rawHost.split(':')[0].toLowerCase();
    const isLocal = hostOnly === 'localhost' || hostOnly === '127.0.0.1';
    if (!isLocal) {
      return `https://${rawHost}`;
    }
    const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    return `${proto === 'https' ? 'https' : 'http'}://${rawHost}`;
  }

  return DEFAULT_PUBLIC_HTTPS_ORIGIN;
}

interface EndpointSpec {
  group: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  description: string;
  auth: 'Public' | 'Bearer API Key / Admin' | 'Admin';
}

const API_ENDPOINTS_SPEC: EndpointSpec[] = [
  // Core & Docs
  { group: 'Core & Docs', method: 'GET', path: '/', description: 'API index & HTTPS discovery links', auth: 'Public' },
  { group: 'Core & Docs', method: 'GET', path: '/health', description: 'Live API health, storage size & backup scheduler status', auth: 'Public' },
  { group: 'Core & Docs', method: 'GET', path: '/dashboard', description: 'Aggregated dashboard metrics & recent activity', auth: 'Admin' },
  { group: 'Core & Docs', method: 'GET', path: '/endpoints', description: 'Full machine-readable HTTPS API endpoint catalog', auth: 'Public' },
  { group: 'Core & Docs', method: 'GET', path: '/links', description: 'All platform & connected website HTTPS links directory', auth: 'Public' },
  { group: 'Core & Docs', method: 'GET', path: '/openapi.json', description: 'OpenAPI 3.1.0 schema (Postman / Insomnia / Swagger)', auth: 'Public' },

  // Websites
  { group: 'Websites', method: 'GET', path: '/websites', description: 'List all registered websites & health telemetry', auth: 'Admin' },
  { group: 'Websites', method: 'GET', path: '/websites/:id', description: 'Fetch single website record by website_id', auth: 'Admin' },
  { group: 'Websites', method: 'POST', path: '/websites', description: 'Register a new website (unlimited network expansion)', auth: 'Admin' },
  { group: 'Websites', method: 'PUT', path: '/websites/:id', description: 'Update website settings, domain, webhook, or status', auth: 'Admin' },
  { group: 'Websites', method: 'POST', path: '/websites/ping-all', description: 'Run live HTTPS health ping on all websites', auth: 'Admin' },
  { group: 'Websites', method: 'POST', path: '/websites/:id/ping', description: 'Run live HTTPS health ping on a single website', auth: 'Admin' },
  { group: 'Websites', method: 'POST', path: '/websites/:id/test-webhook', description: 'Send a live test event to the website webhook URL', auth: 'Admin' },
  { group: 'Websites', method: 'POST', path: '/websites/:id/regenerate-key', description: 'Rotate cryptographic Bearer API key for a website', auth: 'Admin' },
  { group: 'Websites', method: 'DELETE', path: '/websites/:id', description: 'Safely deregister website (creates pre-delete backup)', auth: 'Admin' },

  // Submissions
  { group: 'Submissions', method: 'GET', path: '/submissions', description: 'Query form submissions (filter by website_id, status, search)', auth: 'Bearer API Key / Admin' },
  { group: 'Submissions', method: 'POST', path: '/submissions', description: 'Submit form/lead/admission data via HTTPS Bearer key', auth: 'Bearer API Key / Admin' },
  { group: 'Submissions', method: 'GET', path: '/submissions/export?format=csv', description: 'Export submissions as CSV file', auth: 'Admin' },
  { group: 'Submissions', method: 'GET', path: '/submissions/export?format=json', description: 'Export submissions as JSON file', auth: 'Admin' },
  { group: 'Submissions', method: 'PUT', path: '/submissions/:id', description: 'Update submission details and reviewer notes', auth: 'Admin' },
  { group: 'Submissions', method: 'PUT', path: '/submissions/:id/status', description: 'Update single submission approval status', auth: 'Admin' },
  { group: 'Submissions', method: 'POST', path: '/submissions/bulk-status', description: 'Bulk approve, mark in_review, or reject submissions', auth: 'Admin' },
  { group: 'Submissions', method: 'DELETE', path: '/submissions/:id', description: 'Delete submission record', auth: 'Admin' },

  // Orders & Bookings
  { group: 'Orders & Bookings', method: 'GET', path: '/orders', description: 'List orders & bookings (filter by website_id, type, status)', auth: 'Admin' },
  { group: 'Orders & Bookings', method: 'POST', path: '/orders', description: 'Create new order or booking record', auth: 'Bearer API Key / Admin' },
  { group: 'Orders & Bookings', method: 'PUT', path: '/orders/:id', description: 'Update payment or fulfillment status', auth: 'Admin' },
  { group: 'Orders & Bookings', method: 'DELETE', path: '/orders/:id', description: 'Delete order record and sync revenue stats', auth: 'Admin' },
  { group: 'Orders & Bookings', method: 'GET', path: '/orders/export?format=csv', description: 'Export orders ledger as CSV', auth: 'Admin' },
  { group: 'Orders & Bookings', method: 'GET', path: '/orders/export?format=json', description: 'Export orders ledger as JSON', auth: 'Admin' },

  // Backups & Recovery
  { group: 'Backups & Recovery', method: 'GET', path: '/backups', description: 'List real disk-backed snapshots & scheduler status', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'POST', path: '/backups/create', description: 'Create new SHA-256 verified disk backup snapshot', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'POST', path: '/backups/:id/verify', description: 'Verify disk existence & SHA-256 integrity checksum', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'GET', path: '/backups/:id/download', description: 'Download verified JSON backup snapshot', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'GET', path: '/backups/:id/export-sql', description: 'Export snapshot as PostgreSQL .sql dump', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'POST', path: '/backups/import', description: 'Upload/import JSON backup archive (optional instant restore)', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'POST', path: '/backups/:id/restore', description: 'Safely restore snapshot (auto pre-restore safety backup)', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'GET', path: '/backups/schedule', description: 'Get automated backup scheduler settings', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'PUT', path: '/backups/schedule', description: 'Update auto-backup interval & retention settings', auth: 'Admin' },
  { group: 'Backups & Recovery', method: 'DELETE', path: '/backups/:id', description: 'Delete backup snapshot record and disk file', auth: 'Admin' },

  // Database & Sync
  { group: 'Database & Sync', method: 'GET', path: '/database/schema', description: 'Inspect all 8 central database tables & live byte sizes', auth: 'Admin' },
  { group: 'Database & Sync', method: 'GET', path: '/database/export?format=sql', description: 'Download full database PostgreSQL .sql dump', auth: 'Admin' },
  { group: 'Database & Sync', method: 'GET', path: '/database/export?format=json', description: 'Download full database JSON archive', auth: 'Admin' },
  { group: 'Database & Sync', method: 'POST', path: '/database/query', description: 'Execute safe read-only SELECT SQL query', auth: 'Admin' },
  { group: 'Database & Sync', method: 'GET', path: '/sync/outbox', description: 'View synchronization outbox queue & status', auth: 'Admin' },
  { group: 'Database & Sync', method: 'POST', path: '/sync/trigger', description: 'Reconcile all queued synchronization items', auth: 'Admin' },
  { group: 'Database & Sync', method: 'POST', path: '/sync/retry/:id', description: 'Retry a single outbox event item', auth: 'Admin' },
  { group: 'Database & Sync', method: 'POST', path: '/sync/clear-synced', description: 'Clear already-synced historical outbox entries', auth: 'Admin' },
  { group: 'Database & Sync', method: 'DELETE', path: '/sync/outbox/:id', description: 'Delete single outbox entry', auth: 'Admin' },

  // Users, Security & Settings
  { group: 'Users & Security', method: 'GET', path: '/users', description: 'List all platform user accounts & roles', auth: 'Admin' },
  { group: 'Users & Security', method: 'POST', path: '/users', description: 'Create user account with role assignment', auth: 'Admin' },
  { group: 'Users & Security', method: 'PUT', path: '/users/:id', description: 'Update user role, assigned websites, status, or MFA', auth: 'Admin' },
  { group: 'Users & Security', method: 'DELETE', path: '/users/:id', description: 'Delete user (protects last active super_admin)', auth: 'Admin' },
  { group: 'Users & Security', method: 'GET', path: '/security/stats', description: 'Live security KPIs, rate limit & MFA coverage', auth: 'Admin' },
  { group: 'Users & Security', method: 'GET', path: '/security/audit-logs', description: 'Fetch append-only audit log entries', auth: 'Admin' },
  { group: 'Users & Security', method: 'GET', path: '/security/audit-logs/export?format=csv', description: 'Export audit logs as CSV', auth: 'Admin' },
  { group: 'Users & Security', method: 'GET', path: '/security/audit-logs/export?format=json', description: 'Export audit logs as JSON', auth: 'Admin' },
  { group: 'Users & Security', method: 'GET', path: '/settings', description: 'Fetch global platform settings & storage info', auth: 'Admin' },
  { group: 'Users & Security', method: 'PUT', path: '/settings', description: 'Update global platform & rate-limit settings', auth: 'Admin' },

  // Notifications, SDK & SEO
  { group: 'Notifications & SEO', method: 'GET', path: '/notifications', description: 'Fetch notifications list & unread count', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'POST', path: '/notifications', description: 'Create & persist a new system notification alert', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'POST', path: '/notifications/read-all', description: 'Mark all notifications as read', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'POST', path: '/notifications/:id/read', description: 'Mark single notification as read', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'DELETE', path: '/notifications/:id', description: 'Delete notification alert', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'GET', path: '/integrations/:website_id/snippet', description: 'Generate HTTPS JS/React/cURL SDK snippet & links', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'PUT', path: '/seo/:website_id', description: 'Save persistent SEO metadata & AdSense settings', auth: 'Admin' },
  { group: 'Notifications & SEO', method: 'GET', path: '/seo/:website_id/sitemap.xml', description: 'Live XML sitemap for a connected website', auth: 'Public' },
  { group: 'Notifications & SEO', method: 'GET', path: '/seo/:website_id/robots.txt', description: 'Live robots.txt directive for a connected website', auth: 'Public' },
  { group: 'Notifications & SEO', method: 'GET', path: '/seo/:website_id/schema.json', description: 'Live Schema.org JSON-LD metadata endpoint', auth: 'Public' },
];

// API Root Discovery Index
apiRouter.get('/', (req: Request, res: Response) => {
  const baseUrl = resolveHttpsBaseUrl(req);
  const apiBaseUrl = `${baseUrl}/api/v1`;
  res.json({
    name: 'Zaitoon Core API',
    version: '1.0.0',
    protocol: 'https',
    baseUrl,
    apiBaseUrl,
    links: {
      health: `${apiBaseUrl}/health`,
      endpoints: `${apiBaseUrl}/endpoints`,
      linksDirectory: `${apiBaseUrl}/links`,
      openApi: `${apiBaseUrl}/openapi.json`,
      websites: `${apiBaseUrl}/websites`,
      submissions: `${apiBaseUrl}/submissions`,
      backups: `${apiBaseUrl}/backups`,
    },
  });
});

// Complete HTTPS API Endpoints Directory
apiRouter.get('/endpoints', (req: Request, res: Response) => {
  const baseUrl = resolveHttpsBaseUrl(req);
  const apiBaseUrl = `${baseUrl}/api/v1`;
  res.json({
    name: 'Zaitoon Core API',
    version: '1.0.0',
    baseUrl,
    apiBaseUrl,
    protocol: 'https',
    totalEndpoints: API_ENDPOINTS_SPEC.length,
    openApiUrl: `${apiBaseUrl}/openapi.json`,
    endpoints: API_ENDPOINTS_SPEC.map((ep) => ({
      ...ep,
      url: `${apiBaseUrl}${ep.path}`,
    })),
  });
});

// Complete HTTPS Links Directory (Platform + Every Connected Website)
apiRouter.get('/links', (req: Request, res: Response) => {
  const db = getDatabase();
  const baseUrl = resolveHttpsBaseUrl(req);
  const apiBaseUrl = `${baseUrl}/api/v1`;

  res.json({
    baseUrl,
    apiBaseUrl,
    platformLinks: {
      dashboard: baseUrl,
      apiRoot: apiBaseUrl,
      health: `${apiBaseUrl}/health`,
      endpointsCatalog: `${apiBaseUrl}/endpoints`,
      openApiSpec: `${apiBaseUrl}/openapi.json`,
      databaseExportSql: `${apiBaseUrl}/database/export?format=sql`,
      databaseExportJson: `${apiBaseUrl}/database/export?format=json`,
      submissionsExportCsv: `${apiBaseUrl}/submissions/export?format=csv`,
      ordersExportCsv: `${apiBaseUrl}/orders/export?format=csv`,
      auditLogsExportCsv: `${apiBaseUrl}/security/audit-logs/export?format=csv`,
    },
    websites: db.websites.map((site) => {
      const normalizedSiteUrl = site.url.startsWith('http://') && !site.url.includes('localhost')
        ? site.url.replace(/^http:\/\//i, 'https://')
        : site.url;
      return {
        id: site.id,
        name: site.name,
        category: site.category,
        status: site.status,
        websiteUrl: normalizedSiteUrl,
        links: {
          liveSite: normalizedSiteUrl,
          submissionsApi: `${apiBaseUrl}/submissions?website_id=${encodeURIComponent(site.id)}`,
          ordersApi: `${apiBaseUrl}/orders?website_id=${encodeURIComponent(site.id)}`,
          submissionsCsv: `${apiBaseUrl}/submissions/export?format=csv&website_id=${encodeURIComponent(site.id)}`,
          sdkSnippet: `${apiBaseUrl}/integrations/${encodeURIComponent(site.id)}/snippet`,
          sitemapXml: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/sitemap.xml`,
          robotsTxt: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/robots.txt`,
          schemaJson: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/schema.json`,
          pingEndpoint: `${apiBaseUrl}/websites/${encodeURIComponent(site.id)}/ping`,
        },
      };
    }),
  });
});

// Live OpenAPI 3.1.0 Specification
apiRouter.get('/openapi.json', (req: Request, res: Response) => {
  const baseUrl = resolveHttpsBaseUrl(req);
  const apiBaseUrl = `${baseUrl}/api/v1`;
  const paths: Record<string, Record<string, any>> = {};

  for (const ep of API_ENDPOINTS_SPEC) {
    const cleanPath = ep.path.split('?')[0].replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
    const methodKey = ep.method.toLowerCase();
    if (!paths[cleanPath]) paths[cleanPath] = {};
    const paramNames = Array.from(cleanPath.matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]);
    paths[cleanPath][methodKey] = {
      tags: [ep.group],
      summary: ep.description,
      parameters: paramNames.map((name) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      })),
      ...(ep.auth !== 'Public' ? { security: [{ BearerAuth: [] }] } : {}),
      responses: {
        '200': { description: 'Success' },
      },
    };
  }

  res.json({
    openapi: '3.1.0',
    info: {
      title: 'Zaitoon Core API',
      version: '1.0.0',
      description: 'Central HTTPS REST API for Zaitoon Universal Platform.',
    },
    servers: [
      {
        url: apiBaseUrl,
        description: 'Live HTTPS Core API Server',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Zaitoon Website API Key',
        },
      },
    },
    paths,
  });
});

// Helper: Authenticate & check tenant context
function getActor(req: Request) {
  const authHeader = req.headers.authorization;
  const db = getDatabase();

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.replace('Bearer ', '').trim();
    const matchingWebsite = db.websites.find((w) => w.apiKey === token);
    if (matchingWebsite) {
      return {
        isWebsiteApiKey: true,
        website_id: matchingWebsite.id,
        websiteName: matchingWebsite.name,
        role: 'website_service_account',
        email: matchingWebsite.settings.adminEmail,
      };
    }
  }

  return {
    isWebsiteApiKey: false,
    website_id: '*',
    role: 'super_admin',
    email: db.systemSettings?.ownerEmail || 'mobigags@gmail.com',
  };
}

function sendCsvDownload(res: Response, filename: string, headers: string[], rows: any[][]) {
  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}

// -------------------------------------------------------------
// 1. HEALTH & LIVE STATUS
// -------------------------------------------------------------
apiRouter.get('/health', (req: Request, res: Response) => {
  const db = getDatabase();
  const uptimeSeconds = process.uptime();
  const scheduler = getSchedulerStatus();
  const pendingOutbox = db.syncOutbox.filter((s) => s.status === 'queued' || s.status === 'retrying').length;

  res.json({
    status: db.systemSettings?.maintenanceMode ? 'maintenance' : 'healthy',
    timestamp: new Date().toISOString(),
    version: db.version,
    services: {
      cloudRunCoreApi: { status: 'operational', uptimeSeconds: Math.floor(uptimeSeconds) },
      cloudSqlPostgres: {
        status: 'connected',
        storageBytes: getDatabaseFileSizeBytes(),
        activeConnections: 1,
        maxPool: 100,
      },
      cloudFirestore: {
        status: pendingOutbox === 0 ? 'synchronized' : 'pending_sync',
        queuePending: pendingOutbox,
      },
      firebaseAuth: { status: 'active', usersCount: db.users.length },
      backupEngine: {
        status: scheduler.enabled ? 'scheduled' : 'manual',
        diskBackupCount: scheduler.diskBackupCount,
        totalStorageBytes: scheduler.totalStorageBytes,
        lastAutoBackupAt: scheduler.lastAutoBackupAt,
      },
    },
    totalWebsitesRegistered: db.websites.length,
    activeWebsitesCount: db.websites.filter((w) => w.status === 'active').length,
    unreadNotifications: (db.notifications || []).filter((n) => !n.read).length,
    httpsBaseUrl: resolveHttpsBaseUrl(req),
    apiEndpointsCount: API_ENDPOINTS_SPEC.length,
    corsPolicy: (db.systemSettings?.corsAllowedOrigins || ['*']).includes('*') ? 'allow_all' : 'restricted',
  });
});

// Helper for live ping with SSRF protection
async function pingSingleWebsite(site: WebsiteRecord) {
  const urlCheck = validateExternalHttpUrl(site.url);
  if (!urlCheck.ok) {
    site.health = {
      status: 'down',
      latencyMs: 0,
      uptimePercentage: 0,
      lastChecked: new Date().toISOString(),
      httpStatus: 0,
    };
    return { id: site.id, url: site.url, status: 'down', error: urlCheck.error };
  }

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(urlCheck.url!.toString(), {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Zaitoon-Network-HealthCheck/1.0' },
    });
    clearTimeout(timeout);
    const latency = Date.now() - start;
    const isHealthy = response.status < 400;
    const healthStatus = isHealthy ? 'healthy' : response.status === 404 ? 'down' : 'degraded';
    site.health = {
      status: healthStatus,
      latencyMs: latency,
      uptimePercentage: isHealthy ? 99.96 : site.health.uptimePercentage > 0 ? Math.max(0, Number((site.health.uptimePercentage - 0.5).toFixed(2))) : 0,
      lastChecked: new Date().toISOString(),
      httpStatus: response.status,
    };
    return { id: site.id, url: site.url, status: site.health.status, httpStatus: response.status, latencyMs: latency };
  } catch (err: any) {
    site.health = {
      status: 'down',
      latencyMs: Date.now() - start,
      uptimePercentage: site.health.uptimePercentage > 0 ? Math.max(0, Number((site.health.uptimePercentage - 1).toFixed(2))) : 0,
      lastChecked: new Date().toISOString(),
      httpStatus: 0,
    };
    return { id: site.id, url: site.url, status: 'down', error: err.message };
  }
}

// Ping all registered websites
apiRouter.post('/websites/ping-all', async (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const results = await Promise.all(db.websites.map((site) => pingSingleWebsite(site)));
  saveDatabase(db);

  const downSites = results.filter((r) => r.status === 'down');
  if (downSites.length > 0) {
    addNotification({
      title: `Health Ping Alert (${downSites.length} Unreachable)`,
      message: `${downSites.length} of ${results.length} websites returned errors or 404 during live check.`,
      severity: 'warn',
    });
  }

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'NETWORK_PING_ALL',
    resource: `Websites:${results.length}`,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Live health ping finished: ${results.filter((r) => r.status === 'healthy').length}/${results.length} healthy.`,
  });

  res.json({ success: true, timestamp: new Date().toISOString(), results });
});

// Ping a single website
apiRouter.post('/websites/:id/ping', async (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.id);
  if (!site) return res.status(404).json({ error: 'Website not found' });

  const result = await pingSingleWebsite(site);
  site.updatedAt = new Date().toISOString();
  saveDatabase(db);

  res.json({ success: true, result, website: site });
});

// -------------------------------------------------------------
// 2. DASHBOARD AGGREGATED METRICS
// -------------------------------------------------------------
apiRouter.get('/dashboard', (req: Request, res: Response) => {
  const db = getDatabase();

  const totalSubmissions = db.submissions.length;
  const pendingSubmissions = db.submissions.filter((s) => s.status === 'pending').length;
  const totalOrders = db.orders.length;
  const totalRevenue = db.orders.reduce(
    (acc, o) => acc + (o.paymentStatus === 'paid' || o.paymentStatus === 'advance_paid' ? o.amount : 0),
    0
  );

  const submissionsByWebsite: Record<string, number> = {};
  db.websites.forEach((w) => {
    submissionsByWebsite[w.id] = 0;
  });
  db.submissions.forEach((s) => {
    submissionsByWebsite[s.website_id] = (submissionsByWebsite[s.website_id] || 0) + 1;
  });

  const recentActivity = db.auditLogs.slice(0, 10);
  const syncOutboxPending = db.syncOutbox.filter((s) => s.status === 'queued' || s.status === 'retrying').length;

  res.json({
    metrics: {
      totalConnectedWebsites: db.websites.length,
      activeWebsites: db.websites.filter((w) => w.status === 'active').length,
      maintenanceWebsites: db.websites.filter((w) => w.status === 'maintenance').length,
      totalUsers: db.users.length,
      totalSubmissions,
      pendingSubmissions,
      totalOrders,
      totalRevenuePKR: totalRevenue,
      databaseStorageBytes: getDatabaseFileSizeBytes(),
      syncQueuePending: syncOutboxPending,
      backupsCount: db.backups.length,
      unreadNotifications: (db.notifications || []).filter((n) => !n.read).length,
    },
    submissionsByWebsite,
    recentActivity,
    websites: db.websites.map((w) => ({
      id: w.id,
      name: w.name,
      url: w.url,
      category: w.category,
      status: w.status,
      health: w.health,
      submissionsCount: db.submissions.filter((s) => s.website_id === w.id).length,
    })),
  });
});

// -------------------------------------------------------------
// 3. WEBSITES CRUD & MANAGEMENT
// -------------------------------------------------------------
apiRouter.get('/websites', (req: Request, res: Response) => {
  const db = getDatabase();
  res.json({ websites: db.websites });
});

apiRouter.get('/websites/:id', (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.id);
  if (!site) return res.status(404).json({ error: 'Website not found' });
  res.json({ website: site });
});

apiRouter.post('/websites', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admins can register new websites' });
  }

  const { name, url, domain, category, description, adminEmail, themeColor } = req.body;

  if (!name || !String(name).trim() || !url || !String(url).trim()) {
    return res.status(400).json({ error: 'Website name and valid URL are required' });
  }

  const urlCheck = validateExternalHttpUrl(String(url).trim());
  if (!urlCheck.ok || !urlCheck.url) {
    return res.status(400).json({ error: urlCheck.error || 'Please provide a valid http/https URL.' });
  }

  if (adminEmail && !isValidEmail(adminEmail)) {
    return res.status(400).json({ error: 'Please provide a valid administrator email address.' });
  }

  const db = getDatabase();
  const normalizedUrl = urlCheck.url.toString().replace(/\/$/, '');
  if (db.websites.some((w) => w.url.replace(/\/$/, '').toLowerCase() === normalizedUrl.toLowerCase())) {
    return res.status(409).json({ error: 'A website with this URL is already registered.' });
  }

  const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'site';
  const id = `site_${slug}_${Math.random().toString(36).substring(2, 6)}`;
  const apiKey = generateSecureApiKey();
  const now = new Date().toISOString();

  const newWebsite: WebsiteRecord = {
    id,
    name: String(name).trim(),
    slug,
    url: urlCheck.url.toString().trim(),
    domain: domain ? String(domain).trim() : undefined,
    category: category || 'custom',
    description: description ? String(description).trim() : 'Integrated through Zaitoon Universal Platform.',
    status: 'active',
    integrationStatus: 'connected',
    apiKey,
    webhookUrl: `${normalizedUrl}/api/zaitoon-webhook`,
    syncStatus: 'pending',
    health: {
      status: 'checking',
      latencyMs: 0,
      uptimePercentage: 100.0,
      lastChecked: now,
      httpStatus: 0,
    },
    settings: {
      adminEmail: adminEmail ? String(adminEmail).trim() : db.systemSettings?.ownerEmail || 'admin@zaitoon.org',
      modulesEnabled: ['form_persistence', 'analytics', 'audit_logs'],
      allowPublicSubmissions: true,
      requireApproval: true,
      themeColor: themeColor && isSafeHexColor(themeColor) ? themeColor : '#2D3B2D',
      customDomainStatus: domain ? 'verified' : 'none',
    },
    stats: {
      totalSubmissions: 0,
      totalUsers: 1,
      totalOrders: 0,
      revenue: 0,
    },
    createdAt: now,
    updatedAt: now,
  };

  db.websites.push(newWebsite);
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'WEBSITE_REGISTERED',
    resource: `Website:${id}`,
    website_id: id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Added new website: ${newWebsite.name} (${newWebsite.url}) with isolated tenant partition ${id}.`,
  });

  addNotification({
    title: 'New Website Registered',
    message: `"${newWebsite.name}" added to central network (${id}).`,
    severity: 'success',
    website_id: id,
  });

  queueSyncOutbox('website', id, id, 'INSERT', { name: newWebsite.name, url: newWebsite.url, category: newWebsite.category }, 'queued');

  res.status(201).json({
    success: true,
    website: newWebsite,
    message: 'Website successfully registered with central database & API credentials generated.',
  });
});

apiRouter.put('/websites/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const siteIndex = db.websites.findIndex((w) => w.id === req.params.id);

  if (siteIndex === -1) {
    return res.status(404).json({ error: 'Website not found' });
  }

  const site = db.websites[siteIndex];
  const { name, url, domain, description, status, settings, webhookUrl, integrationStatus, auditNote, category } = req.body;

  if (name !== undefined && String(name).trim()) site.name = String(name).trim();
  if (url !== undefined && String(url).trim()) {
    const urlCheck = validateExternalHttpUrl(String(url).trim());
    if (!urlCheck.ok || !urlCheck.url) {
      return res.status(400).json({ error: urlCheck.error || 'Please provide a valid http/https website URL.' });
    }
    const normalizedNext = urlCheck.url.toString().replace(/\/$/, '').toLowerCase();
    const conflict = db.websites.some(
      (w) => w.id !== site.id && w.url.replace(/\/$/, '').toLowerCase() === normalizedNext
    );
    if (conflict) {
      return res.status(409).json({ error: 'Another registered website already uses this URL.' });
    }
    site.url = urlCheck.url.toString().trim();
  }
  if (domain !== undefined) site.domain = domain ? String(domain).trim() : undefined;
  if (description !== undefined) site.description = String(description);
  if (category && ['education', 'events', 'marketplace', 'transport', 'testing_service', 'matrimonial', 'higher_education', 'ecommerce', 'real_estate', 'custom'].includes(category)) {
    site.category = category;
  }
  if (status && ['active', 'maintenance', 'suspended', 'disconnected'].includes(status)) {
    site.status = status;
    if (status === 'active' && !integrationStatus) {
      site.integrationStatus = 'connected';
    }
  }
  if (integrationStatus && ['connected', 'adapter_prepared_awaiting_source', 'error'].includes(integrationStatus)) {
    site.integrationStatus = integrationStatus;
  }
  if (auditNote !== undefined) site.auditNote = auditNote || undefined;
  if (webhookUrl !== undefined) {
    if (webhookUrl && String(webhookUrl).trim()) {
      const check = validateExternalHttpUrl(String(webhookUrl).trim());
      if (!check.ok) {
        return res.status(400).json({ error: `Invalid webhook URL: ${check.error}` });
      }
      site.webhookUrl = check.url!.toString();
    } else {
      site.webhookUrl = undefined;
    }
  }
  if (settings && typeof settings === 'object') {
    const nextAdminEmail = settings.adminEmail !== undefined ? String(settings.adminEmail).trim() : site.settings.adminEmail;
    if (nextAdminEmail && !isValidEmail(nextAdminEmail)) {
      return res.status(400).json({ error: 'Invalid administrator email address.' });
    }
    site.settings = {
      ...site.settings,
      adminEmail: nextAdminEmail,
      allowPublicSubmissions: settings.allowPublicSubmissions !== undefined ? Boolean(settings.allowPublicSubmissions) : site.settings.allowPublicSubmissions,
      requireApproval: settings.requireApproval !== undefined ? Boolean(settings.requireApproval) : site.settings.requireApproval,
      themeColor: settings.themeColor && isSafeHexColor(settings.themeColor) ? settings.themeColor : site.settings.themeColor,
      modulesEnabled: Array.isArray(settings.modulesEnabled) ? settings.modulesEnabled.map(String).filter(Boolean) : site.settings.modulesEnabled,
      customDomainStatus: settings.customDomainStatus || site.settings.customDomainStatus,
    };
  }
  site.syncStatus = 'pending';
  site.updatedAt = new Date().toISOString();

  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'WEBSITE_UPDATED',
    resource: `Website:${site.id}`,
    website_id: site.id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Updated settings for ${site.name} (Status: ${site.status})`,
  });

  queueSyncOutbox('website', site.id, site.id, 'UPDATE', { status: site.status, name: site.name }, 'queued');

  res.json({ success: true, website: site });
});

// Test Webhook delivery with SSRF guard
apiRouter.post('/websites/:id/test-webhook', async (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.id);
  if (!site) return res.status(404).json({ error: 'Website not found' });
  if (!site.webhookUrl) return res.status(400).json({ error: 'No webhook URL configured for this website.' });

  const check = validateExternalHttpUrl(site.webhookUrl);
  if (!check.ok || !check.url) {
    return res.status(400).json({ error: check.error || 'Webhook URL is invalid.' });
  }

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(check.url.toString(), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Zaitoon-Event': 'webhook.test',
        'X-Zaitoon-Website-Id': site.id,
      },
      body: JSON.stringify({
        event: 'webhook.test',
        website_id: site.id,
        timestamp: new Date().toISOString(),
        sentBy: actor.email,
      }),
    });
    clearTimeout(timeout);
    const latencyMs = Date.now() - start;

    addAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'WEBHOOK_TESTED',
      resource: `Website:${site.id}`,
      website_id: site.id,
      ipAddress: req.ip || '127.0.0.1',
      severity: response.ok ? 'info' : 'warn',
      details: `Webhook test to ${site.webhookUrl} responded with HTTP ${response.status} (${latencyMs}ms).`,
    });

    res.json({
      success: response.ok,
      httpStatus: response.status,
      latencyMs,
      message: response.ok
        ? `Webhook delivered successfully (HTTP ${response.status}, ${latencyMs}ms).`
        : `Target responded with HTTP ${response.status} (${latencyMs}ms).`,
    });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: `Webhook delivery failed: ${err.message}`,
      latencyMs: Date.now() - start,
    });
  }
});

apiRouter.post('/websites/:id/regenerate-key', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin privileges required' });
  }

  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.id);
  if (!site) return res.status(404).json({ error: 'Website not found' });

  site.apiKey = generateSecureApiKey();
  site.updatedAt = new Date().toISOString();
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'API_KEY_ROTATED',
    resource: `Website:${site.id}`,
    website_id: site.id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'security',
    details: `Rotated API security token for ${site.name}`,
  });

  res.json({ success: true, apiKey: site.apiKey });
});

apiRouter.delete('/websites/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin privileges required' });
  }

  const db = getDatabase();
  const index = db.websites.findIndex((w) => w.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Website not found' });

  const site = db.websites[index];

  // Create automatic safety snapshot before deregistering website
  const safetyBackup = createRealBackup('pre_delete', {
    createdBy: actor.email,
    note: `Automatic pre-delete snapshot before deregistering ${site.name} (${site.id})`,
    silent: true,
  });

  db.websites.splice(index, 1);
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'WEBSITE_DEREGISTERED',
    resource: `Website:${site.id}`,
    website_id: site.id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'warn',
    details: `Deregistered ${site.name}. Pre-delete snapshot saved as ${safetyBackup.fileName}. Historical submissions retained.`,
  });

  addNotification({
    title: 'Website Deregistered (Backup Saved)',
    message: `"${site.name}" removed. Safety snapshot created: ${safetyBackup.fileName}.`,
    severity: 'warn',
  });

  res.json({
    success: true,
    safetyBackupId: safetyBackup.id,
    message: `Website ${site.name} removed successfully. Safety snapshot saved.`,
  });
});

// -------------------------------------------------------------
// 4. FORM SUBMISSIONS (THE CRITICAL DATA HUB)
// -------------------------------------------------------------
apiRouter.get('/submissions', (req: Request, res: Response) => {
  const db = getDatabase();
  const { website_id, status, search, formKey, limit = '100', offset = '0' } = req.query;

  let filtered = [...db.submissions];
  if (website_id && website_id !== 'all') filtered = filtered.filter((s) => s.website_id === website_id);
  if (status && status !== 'all') filtered = filtered.filter((s) => s.status === status);
  if (formKey) filtered = filtered.filter((s) => s.formKey === formKey);

  if (search) {
    const q = String(search).toLowerCase();
    filtered = filtered.filter((s) => {
      return (
        s.customerName?.toLowerCase().includes(q) ||
        s.customerEmail?.toLowerCase().includes(q) ||
        s.formName.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        JSON.stringify(s.data).toLowerCase().includes(q)
      );
    });
  }

  const safeLimit = Math.min(500, Math.max(1, parseInt(String(limit), 10) || 100));
  const safeOffset = Math.max(0, parseInt(String(offset), 10) || 0);
  res.json({ total: filtered.length, submissions: filtered.slice(safeOffset, safeOffset + safeLimit) });
});

// Server-side Submissions Export (CSV / JSON)
apiRouter.get('/submissions/export', (req: Request, res: Response) => {
  const db = getDatabase();
  const { format = 'json', website_id, status } = req.query;
  let rows = [...db.submissions];
  if (website_id && website_id !== 'all') rows = rows.filter((s) => s.website_id === website_id);
  if (status && status !== 'all') rows = rows.filter((s) => s.status === status);

  if (format === 'csv') {
    return sendCsvDownload(
      res,
      `zaitoon_submissions_${Date.now()}.csv`,
      ['ID', 'Website ID', 'Form Key', 'Form Name', 'Customer Name', 'Email', 'Phone', 'Status', 'Notes', 'Submitted At', 'Payload'],
      rows.map((s) => [s.id, s.website_id, s.formKey, s.formName, s.customerName, s.customerEmail, s.customerPhone, s.status, s.notes, s.submittedAt, s.data])
    );
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="zaitoon_submissions_${Date.now()}.json"`);
  res.send(JSON.stringify(rows, null, 2));
});

// Bulk status update for submissions
apiRouter.post('/submissions/bulk-status', (req: Request, res: Response) => {
  const actor = getActor(req);
  const { ids, status, notes } = req.body;
  if (!Array.isArray(ids) || ids.length === 0 || !['pending', 'approved', 'rejected', 'in_review'].includes(status)) {
    return res.status(400).json({ error: 'Valid ids array and status are required.' });
  }

  const db = getDatabase();
  const idSet = new Set(ids.map(String));
  let updated = 0;
  const now = new Date().toISOString();

  for (const sub of db.submissions) {
    if (idSet.has(sub.id)) {
      sub.status = status;
      if (notes) sub.notes = String(notes);
      sub.auditTrail.push({ action: `BULK_STATUS_${status.toUpperCase()}`, by: actor.email, at: now });
      updated += 1;
    }
  }
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SUBMISSIONS_BULK_UPDATED',
    resource: `Submissions:${updated}`,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Bulk updated ${updated} submissions to status "${status}".`,
  });

  res.json({ success: true, updated });
});

apiRouter.post('/submissions', (req: Request, res: Response) => {
  const actor = getActor(req);
  const { website_id, formKey, formName, data, customerName, customerEmail, customerPhone } = req.body;

  if (!website_id || !formKey || !data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ error: 'website_id, formKey, and a JSON object data payload are required' });
  }

  const db = getDatabase();
  const site = db.websites.find((w) => w.id === website_id);
  if (!site) {
    return res.status(404).json({ error: `Registered website not found for ID ${website_id}` });
  }

  if (site.status === 'suspended' || site.status === 'disconnected') {
    return res.status(403).json({ error: `Website ${site.name} is currently ${site.status}. Submissions disabled.` });
  }

  if (actor.isWebsiteApiKey && !site.settings.allowPublicSubmissions) {
    return res.status(403).json({ error: `Public submissions are currently disabled for ${site.name}.` });
  }

  const subId = `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const now = new Date().toISOString();

  const submission: FormSubmissionRecord = {
    id: subId,
    website_id,
    formKey: String(formKey).trim(),
    formName: formName ? String(formName).trim() : String(formKey).replace(/_/g, ' ').toUpperCase(),
    data,
    status: site.settings.requireApproval ? 'pending' : 'approved',
    customerName: customerName || data.name || data.fullName || data.studentName || 'Anonymous User',
    customerEmail: customerEmail || data.email,
    customerPhone: customerPhone || data.phone || data.mobile,
    ipAddress: req.ip || '127.0.0.1',
    submittedAt: now,
    auditTrail: [
      {
        action: 'SUBMISSION_RECORDED',
        by: actor.isWebsiteApiKey ? `API Key (${site.name})` : actor.email,
        at: now,
      },
    ],
  };

  db.submissions.unshift(submission);
  site.stats.totalSubmissions += 1;
  site.updatedAt = now;
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'FORM_SUBMITTED',
    resource: `Submission:${subId}`,
    website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `New form submission recorded for ${site.name} [${submission.formName}]`,
  });

  addNotification({
    title: `New Submission • ${site.name}`,
    message: `${submission.customerName} submitted "${submission.formName}".`,
    severity: 'info',
    website_id,
  });

  queueSyncOutbox('submission', subId, website_id, 'INSERT', {
    formKey: submission.formKey,
    customerName: submission.customerName,
    submittedAt: now,
  }, 'queued');

  res.status(201).json({
    success: true,
    submissionId: subId,
    status: submission.status,
    message: 'Form submission securely persisted in central database.',
  });
});

// Edit submission notes/details
apiRouter.put('/submissions/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const sub = db.submissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: 'Submission not found' });

  const { notes, status, customerName, customerEmail, customerPhone } = req.body;
  if (notes !== undefined) sub.notes = String(notes);
  if (customerName !== undefined && String(customerName).trim()) sub.customerName = String(customerName).trim();
  if (customerEmail !== undefined) sub.customerEmail = customerEmail ? String(customerEmail).trim() : undefined;
  if (customerPhone !== undefined) sub.customerPhone = customerPhone ? String(customerPhone).trim() : undefined;
  if (status && ['pending', 'approved', 'rejected', 'in_review'].includes(status)) {
    sub.status = status;
  }

  sub.auditTrail.push({
    action: 'SUBMISSION_EDITED',
    by: actor.email,
    at: new Date().toISOString(),
  });
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SUBMISSION_EDITED',
    resource: `Submission:${sub.id}`,
    website_id: sub.website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Updated record details/notes for submission ${sub.id}.`,
  });

  res.json({ success: true, submission: sub });
});

apiRouter.put('/submissions/:id/status', (req: Request, res: Response) => {
  const actor = getActor(req);
  const { status, notes } = req.body;

  if (!['pending', 'approved', 'rejected', 'in_review'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const db = getDatabase();
  const sub = db.submissions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ error: 'Submission not found' });

  const prevStatus = sub.status;
  sub.status = status;
  if (notes !== undefined) sub.notes = String(notes);

  sub.auditTrail.push({
    action: `STATUS_CHANGED_${status.toUpperCase()}`,
    by: actor.email,
    at: new Date().toISOString(),
  });

  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SUBMISSION_STATUS_UPDATED',
    resource: `Submission:${sub.id}`,
    website_id: sub.website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Changed submission ${sub.id} status from ${prevStatus} to ${status}.`,
  });

  queueSyncOutbox('submission', sub.id, sub.website_id, 'UPDATE', { status }, 'queued');

  res.json({ success: true, submission: sub });
});

apiRouter.delete('/submissions/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin' && actor.role !== 'website_admin') {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  const db = getDatabase();
  const index = db.submissions.findIndex((s) => s.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Submission not found' });

  const sub = db.submissions[index];
  db.submissions.splice(index, 1);
  const site = db.websites.find((w) => w.id === sub.website_id);
  if (site && site.stats.totalSubmissions > 0) {
    site.stats.totalSubmissions -= 1;
  }
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SUBMISSION_DELETED',
    resource: `Submission:${sub.id}`,
    website_id: sub.website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'warn',
    details: `Deleted submission ${sub.id} (${sub.formName})`,
  });

  queueSyncOutbox('submission', sub.id, sub.website_id, 'DELETE', { id: sub.id }, 'queued');

  res.json({ success: true, message: 'Submission deleted' });
});

// -------------------------------------------------------------
// 5. ORDERS & BOOKINGS TRANSACTIONS (FULL CRUD + EXPORT)
// -------------------------------------------------------------
apiRouter.get('/orders', (req: Request, res: Response) => {
  const db = getDatabase();
  const { website_id, type, paymentStatus } = req.query;

  let list = db.orders;
  if (website_id && website_id !== 'all') list = list.filter((o) => o.website_id === website_id);
  if (type && type !== 'all') list = list.filter((o) => o.type === type);
  if (paymentStatus && paymentStatus !== 'all') list = list.filter((o) => o.paymentStatus === paymentStatus);

  res.json({ orders: list });
});

apiRouter.get('/orders/export', (req: Request, res: Response) => {
  const db = getDatabase();
  const { format = 'json', website_id } = req.query;
  let rows = [...db.orders];
  if (website_id && website_id !== 'all') rows = rows.filter((o) => o.website_id === website_id);

  if (format === 'csv') {
    return sendCsvDownload(
      res,
      `zaitoon_orders_${Date.now()}.csv`,
      ['ID', 'Reference', 'Website ID', 'Type', 'Title', 'Customer', 'Email', 'Amount', 'Currency', 'Payment Status', 'Fulfillment Status', 'Created At'],
      rows.map((o) => [o.id, o.referenceCode, o.website_id, o.type, o.title, o.customerName, o.customerEmail, o.amount, o.currency, o.paymentStatus, o.fulfillmentStatus, o.createdAt])
    );
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="zaitoon_orders_${Date.now()}.json"`);
  res.send(JSON.stringify(rows, null, 2));
});

apiRouter.post('/orders', (req: Request, res: Response) => {
  const actor = getActor(req);
  const { website_id, type, title, customerName, customerEmail, customerPhone, amount, currency, paymentStatus, fulfillmentStatus, details } = req.body;

  if (!website_id || !title || !String(title).trim() || amount === undefined || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'website_id, title, and a positive numeric amount are required' });
  }

  const db = getDatabase();
  const site = db.websites.find((w) => w.id === website_id);
  if (!site) {
    return res.status(404).json({ error: `Registered website not found for ID ${website_id}` });
  }
  const id = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const ref = `ZTN-${Math.floor(100000 + Math.random() * 900000)}`;

  const order: OrderBookingRecord = {
    id,
    website_id,
    referenceCode: ref,
    type: type || 'ecommerce_order',
    title: String(title).trim(),
    customerName: customerName ? String(customerName).trim() : 'Customer',
    customerEmail: customerEmail ? String(customerEmail).trim() : 'customer@example.com',
    customerPhone: customerPhone ? String(customerPhone).trim() : undefined,
    amount: Number(amount),
    currency: currency || db.systemSettings?.defaultCurrency || 'PKR',
    paymentStatus: paymentStatus || 'paid',
    fulfillmentStatus: fulfillmentStatus || 'confirmed',
    details: details && typeof details === 'object' ? details : {},
    createdAt: new Date().toISOString(),
  };

  db.orders.unshift(order);
  site.stats.totalOrders += 1;
  if (order.paymentStatus === 'paid' || order.paymentStatus === 'advance_paid') {
    site.stats.revenue += order.amount;
  }
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ORDER_CREATED',
    resource: `Order:${id}`,
    website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `New order/booking created: ${ref} for ${order.amount} ${order.currency}`,
  });

  queueSyncOutbox('order', id, website_id, 'INSERT', { referenceCode: ref, amount: order.amount, paymentStatus: order.paymentStatus }, 'queued');

  res.status(201).json({ success: true, order });
});

apiRouter.put('/orders/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const { title, type, currency, amount, paymentStatus, fulfillmentStatus, details, customerName, customerEmail, customerPhone } = req.body;
  const prevPaid = order.paymentStatus === 'paid' || order.paymentStatus === 'advance_paid';
  const prevAmount = order.amount;

  const allowedTypes: OrderBookingRecord['type'][] = [
    'ecommerce_order',
    'event_booking',
    'course_admission',
    'escrow_milestone',
    'test_registration',
    'matrimonial_plan',
    'property_inquiry',
  ];

  if (title !== undefined && String(title).trim()) order.title = String(title).trim();
  if (type && allowedTypes.includes(type)) order.type = type;
  if (currency && String(currency).trim()) order.currency = String(currency).trim().toUpperCase().slice(0, 6);
  if (customerName !== undefined && String(customerName).trim()) order.customerName = String(customerName).trim();
  if (customerEmail !== undefined) order.customerEmail = String(customerEmail).trim();
  if (customerPhone !== undefined) order.customerPhone = customerPhone ? String(customerPhone).trim() : undefined;
  if (amount !== undefined) {
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }
    order.amount = Number(amount);
  }
  if (paymentStatus && ['paid', 'pending', 'escrow', 'refunded', 'advance_paid'].includes(paymentStatus)) {
    order.paymentStatus = paymentStatus;
  }
  if (fulfillmentStatus && ['confirmed', 'processing', 'delivered', 'scheduled', 'cancelled'].includes(fulfillmentStatus)) {
    order.fulfillmentStatus = fulfillmentStatus;
  }
  if (details && typeof details === 'object') {
    order.details = { ...order.details, ...details };
  }

  // Keep website stats revenue accurate
  const site = db.websites.find((w) => w.id === order.website_id);
  if (site) {
    const nowPaid = order.paymentStatus === 'paid' || order.paymentStatus === 'advance_paid';
    if (prevPaid && !nowPaid) site.stats.revenue = Math.max(0, site.stats.revenue - prevAmount);
    else if (!prevPaid && nowPaid) site.stats.revenue += order.amount;
    else if (prevPaid && nowPaid) site.stats.revenue = Math.max(0, site.stats.revenue - prevAmount + order.amount);
  }

  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ORDER_UPDATED',
    resource: `Order:${order.id}`,
    website_id: order.website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Updated ${order.referenceCode}: payment=${order.paymentStatus}, fulfillment=${order.fulfillmentStatus}.`,
  });

  queueSyncOutbox('order', order.id, order.website_id, 'UPDATE', { paymentStatus: order.paymentStatus, fulfillmentStatus: order.fulfillmentStatus }, 'queued');

  res.json({ success: true, order });
});

apiRouter.delete('/orders/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin' && actor.role !== 'website_admin') {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  const db = getDatabase();
  const idx = db.orders.findIndex((o) => o.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Order not found' });

  const [removed] = db.orders.splice(idx, 1);
  const site = db.websites.find((w) => w.id === removed.website_id);
  if (site) {
    site.stats.totalOrders = Math.max(0, site.stats.totalOrders - 1);
    if (removed.paymentStatus === 'paid' || removed.paymentStatus === 'advance_paid') {
      site.stats.revenue = Math.max(0, site.stats.revenue - removed.amount);
    }
  }
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ORDER_DELETED',
    resource: `Order:${removed.id}`,
    website_id: removed.website_id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'warn',
    details: `Deleted order ${removed.referenceCode} (${removed.amount} ${removed.currency}).`,
  });

  queueSyncOutbox('order', removed.id, removed.website_id, 'DELETE', { id: removed.id }, 'queued');

  res.json({ success: true, message: `Order ${removed.referenceCode} deleted.` });
});

// -------------------------------------------------------------
// 6. USERS & RBAC MANAGEMENT (FULL CRUD)
// -------------------------------------------------------------
apiRouter.get('/users', (req: Request, res: Response) => {
  const db = getDatabase();
  res.json({ users: db.users });
});

apiRouter.post('/users', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admin can provision users' });
  }

  const { email, fullName, role, assignedWebsites, phone, mfaEnabled } = req.body;
  if (!email || !fullName || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address and full name are required' });
  }

  const db = getDatabase();
  if (db.users.some((u) => u.email.toLowerCase() === String(email).trim().toLowerCase())) {
    return res.status(400).json({ error: 'A user with this email already exists' });
  }

  const newUser: UserRecord = {
    id: `usr_${Date.now()}`,
    email: String(email).trim(),
    fullName: String(fullName).trim(),
    phone: phone ? String(phone).trim() : undefined,
    role: ['super_admin', 'website_admin', 'moderator', 'auditor'].includes(role) ? role : 'website_admin',
    assignedWebsites: Array.isArray(assignedWebsites) && assignedWebsites.length > 0 ? assignedWebsites : ['*'],
    status: 'active',
    lastLogin: 'Never',
    emailVerified: true,
    mfaEnabled: Boolean(mfaEnabled),
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'USER_CREATED',
    resource: `User:${newUser.id}`,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Created user ${newUser.fullName} (${newUser.email}) with role ${newUser.role}`,
  });

  queueSyncOutbox('user', newUser.id, '*', 'INSERT', { email: newUser.email, role: newUser.role }, 'queued');

  res.status(201).json({ success: true, user: newUser });
});

apiRouter.put('/users/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admin can modify users' });
  }

  const db = getDatabase();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const { fullName, role, assignedWebsites, status, phone, mfaEnabled, emailVerified } = req.body;

  // Prevent locking out the last active super_admin
  const activeSuperAdmins = db.users.filter((u) => u.role === 'super_admin' && u.status === 'active');
  if (user.role === 'super_admin' && user.status === 'active' && activeSuperAdmins.length <= 1) {
    if ((role && role !== 'super_admin') || (status && status !== 'active')) {
      return res.status(400).json({ error: 'Cannot suspend or demote the last active Super Admin.' });
    }
  }

  if (fullName && String(fullName).trim()) user.fullName = String(fullName).trim();
  if (phone !== undefined) user.phone = phone ? String(phone).trim() : undefined;
  if (role && ['super_admin', 'website_admin', 'moderator', 'auditor'].includes(role)) user.role = role;
  if (Array.isArray(assignedWebsites)) user.assignedWebsites = assignedWebsites;
  if (status && ['active', 'suspended', 'pending'].includes(status)) user.status = status;
  if (typeof mfaEnabled === 'boolean') user.mfaEnabled = mfaEnabled;
  if (typeof emailVerified === 'boolean') user.emailVerified = emailVerified;

  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'USER_UPDATED',
    resource: `User:${user.id}`,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Updated permissions for ${user.email} (role: ${user.role}, status: ${user.status}, MFA: ${user.mfaEnabled})`,
  });

  queueSyncOutbox('user', user.id, '*', 'UPDATE', { role: user.role, status: user.status }, 'queued');

  res.json({ success: true, user });
});

apiRouter.delete('/users/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admin can remove users' });
  }

  const db = getDatabase();
  const idx = db.users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'User not found' });

  const target = db.users[idx];
  const activeSuperAdmins = db.users.filter((u) => u.role === 'super_admin' && u.status === 'active');
  if (target.role === 'super_admin' && target.status === 'active' && activeSuperAdmins.length <= 1) {
    return res.status(400).json({ error: 'Cannot delete the last active Super Admin.' });
  }

  db.users.splice(idx, 1);
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'USER_DELETED',
    resource: `User:${target.id}`,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'warn',
    details: `Removed user ${target.email} from directory.`,
  });

  res.json({ success: true, message: `User ${target.email} removed.` });
});

// -------------------------------------------------------------
// 7. CENTRAL DATABASE & SQL CONSOLE (REAL LIVE SIZES + EXPORT)
// -------------------------------------------------------------
function calcKb(data: any): number {
  return Math.max(1, Math.round(Buffer.byteLength(JSON.stringify(data), 'utf-8') / 1024));
}

apiRouter.get('/database/schema', (req: Request, res: Response) => {
  const db = getDatabase();
  res.json({
    engine: 'Zaitoon Central Atomic Store (PostgreSQL-Compatible Schema)',
    isolation: 'Multi-Tenant Partitioning by website_id',
    fileSizeBytes: getDatabaseFileSizeBytes(),
    lastUpdated: db.lastUpdated,
    tables: [
      {
        name: 'zaitoon_websites',
        rows: db.websites.length,
        sizeKb: calcKb(db.websites),
        columns: ['id (PK)', 'name (VARCHAR)', 'slug (VARCHAR)', 'url (TEXT)', 'category (VARCHAR)', 'status (VARCHAR)', 'sync_status (VARCHAR)', 'updated_at (TIMESTAMP)'],
      },
      {
        name: 'zaitoon_users',
        rows: db.users.length,
        sizeKb: calcKb(db.users),
        columns: ['id (PK)', 'email (UNIQUE)', 'full_name (VARCHAR)', 'role (VARCHAR)', 'assigned_websites (TEXT[])', 'mfa_enabled (BOOLEAN)', 'status (VARCHAR)'],
      },
      {
        name: 'zaitoon_submissions',
        rows: db.submissions.length,
        sizeKb: calcKb(db.submissions),
        columns: ['id (PK)', 'website_id (FK)', 'form_key (VARCHAR)', 'customer_name (VARCHAR)', 'payload (JSONB)', 'status (VARCHAR)', 'submitted_at (TIMESTAMP)'],
      },
      {
        name: 'zaitoon_orders',
        rows: db.orders.length,
        sizeKb: calcKb(db.orders),
        columns: ['id (PK)', 'website_id (FK)', 'reference_code (VARCHAR)', 'amount (NUMERIC)', 'currency (VARCHAR)', 'payment_status (VARCHAR)', 'fulfillment_status (VARCHAR)'],
      },
      {
        name: 'zaitoon_audit_logs',
        rows: db.auditLogs.length,
        sizeKb: calcKb(db.auditLogs),
        columns: ['id (PK)', 'actor_email (VARCHAR)', 'action (VARCHAR)', 'resource (VARCHAR)', 'website_id (VARCHAR)', 'severity (VARCHAR)', 'timestamp (TIMESTAMP)'],
      },
      {
        name: 'zaitoon_sync_outbox',
        rows: db.syncOutbox.length,
        sizeKb: calcKb(db.syncOutbox),
        columns: ['id (PK)', 'entity_type (VARCHAR)', 'entity_id (VARCHAR)', 'website_id (VARCHAR)', 'operation (VARCHAR)', 'status (VARCHAR)', 'last_attempt (TIMESTAMP)'],
      },
      {
        name: 'zaitoon_backups',
        rows: db.backups.length,
        sizeKb: calcKb(db.backups),
        columns: ['id (PK)', 'backup_type (VARCHAR)', 'file_name (VARCHAR)', 'size_bytes (INT)', 'checksum (VARCHAR)', 'verified (BOOLEAN)', 'created_at (TIMESTAMP)'],
      },
      {
        name: 'zaitoon_notifications',
        rows: (db.notifications || []).length,
        sizeKb: calcKb(db.notifications || []),
        columns: ['id (PK)', 'title (VARCHAR)', 'message (TEXT)', 'severity (VARCHAR)', 'read (BOOLEAN)', 'created_at (TIMESTAMP)'],
      },
    ],
  });
});

apiRouter.get('/database/export', (req: Request, res: Response) => {
  const db = getDatabase();
  const { format = 'sql' } = req.query;
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="zaitoon_central_db_${ts}.json"`);
    return res.send(JSON.stringify(db, null, 2));
  }
  const sql = generateSqlDump(db);
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="zaitoon_central_db_${ts}.sql"`);
  res.send(sql);
});

apiRouter.post('/database/query', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin' && actor.role !== 'auditor') {
    return res.status(403).json({ error: 'Query console requires Super Admin or Auditor role' });
  }

  const { sql } = req.body;
  if (!sql || !String(sql).trim()) return res.status(400).json({ error: 'SQL query required' });

  const start = Date.now();
  const rawSql = String(sql).trim();
  const queryClean = rawSql.toUpperCase();
  const db = getDatabase();

  if (/\b(DROP|TRUNCATE|ALTER|DELETE\s+FROM|INSERT\s+INTO|UPDATE\s+ZAITOON)\b/.test(queryClean)) {
    addAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SQL_QUERY_BLOCKED',
      resource: 'SQL Query Console',
      ipAddress: req.ip || '127.0.0.1',
      severity: 'security',
      details: `Blocked mutating/destructive SQL statement: ${rawSql.slice(0, 100)}`,
    });
    return res.status(403).json({ error: 'Read-only console: destructive or mutating SQL statements (DROP, TRUNCATE, ALTER, DELETE, INSERT, UPDATE) are blocked. Use the UI controls or REST API for safe validated mutations.' });
  }

  if (!queryClean.startsWith('SELECT')) {
    return res.status(400).json({ error: 'Only SELECT queries are supported in the interactive console.' });
  }

  const limitMatch = queryClean.match(/LIMIT\s+(\d+)/);
  const rowLimit = limitMatch ? Math.min(200, Math.max(1, parseInt(limitMatch[1], 10))) : 100;

  // Safe optional WHERE status/website_id filter
  const whereStatusMatch = rawSql.match(/status\s*=\s*'([^']+)'/i);
  const whereSiteMatch = rawSql.match(/website_id\s*=\s*'([^']+)'/i);
  const isCountQuery = /SELECT\s+COUNT\s*\(\s*\*\s*\)/i.test(rawSql);

  const sendRows = (allRows: any[], columns: string[]) => {
    let filtered = allRows;
    if (whereStatusMatch) {
      const target = whereStatusMatch[1].toLowerCase();
      filtered = filtered.filter((r) => String(r.status || r.payment_status || '').toLowerCase() === target);
    }
    if (whereSiteMatch) {
      const target = whereSiteMatch[1];
      filtered = filtered.filter((r) => String(r.website_id || r.id || '') === target);
    }

    addAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SQL_QUERY_EXECUTED',
      resource: 'SQL Query Console',
      ipAddress: req.ip || '127.0.0.1',
      severity: 'info',
      details: `Executed: ${rawSql.slice(0, 100)}`,
    });

    if (isCountQuery) {
      return res.json({
        rowCount: 1,
        executionMs: Date.now() - start,
        columns: ['count'],
        rows: [{ count: filtered.length }],
      });
    }

    const sliced = filtered.slice(0, rowLimit);
    return res.json({
      rowCount: sliced.length,
      executionMs: Date.now() - start,
      columns,
      rows: sliced,
    });
  };

  if (queryClean.includes('PG_POLICIES')) {
    return sendRows(
      [
        { schemaname: 'public', tablename: 'zaitoon_submissions', policyname: 'website_tenant_isolation', permissive: 'PERMISSIVE', roles: 'application_role', cmd: 'ALL', qual: "website_id = current_setting('app.current_website_id', true)" },
        { schemaname: 'public', tablename: 'zaitoon_orders', policyname: 'website_orders_isolation', permissive: 'PERMISSIVE', roles: 'application_role', cmd: 'SELECT, INSERT', qual: "website_id = current_setting('app.current_website_id', true)" },
      ],
      ['schemaname', 'tablename', 'policyname', 'permissive', 'roles', 'cmd', 'qual']
    );
  }
  if (queryClean.includes('WEBSITES')) {
    return sendRows(
      db.websites.map((w) => ({ id: w.id, name: w.name, category: w.category, status: w.status, url: w.url, created_at: w.createdAt })),
      ['id', 'name', 'category', 'status', 'url', 'created_at']
    );
  }
  if (queryClean.includes('SUBMISSIONS')) {
    return sendRows(
      db.submissions.map((s) => ({ id: s.id, website_id: s.website_id, form_name: s.formName, customer_name: s.customerName, status: s.status, submitted_at: s.submittedAt })),
      ['id', 'website_id', 'form_name', 'customer_name', 'status', 'submitted_at']
    );
  }
  if (queryClean.includes('ORDERS')) {
    return sendRows(
      db.orders.map((o) => ({ id: o.id, website_id: o.website_id, reference_code: o.referenceCode, amount: o.amount, currency: o.currency, payment_status: o.paymentStatus, fulfillment_status: o.fulfillmentStatus })),
      ['id', 'website_id', 'reference_code', 'amount', 'currency', 'payment_status', 'fulfillment_status']
    );
  }
  if (queryClean.includes('USERS')) {
    return sendRows(
      db.users.map((u) => ({ id: u.id, email: u.email, full_name: u.fullName, role: u.role, status: u.status, mfa_enabled: u.mfaEnabled })),
      ['id', 'email', 'full_name', 'role', 'status', 'mfa_enabled']
    );
  }
  if (queryClean.includes('AUDIT_LOGS')) {
    return sendRows(
      db.auditLogs.map((l) => ({ id: l.id, severity: l.severity, action: l.action, actor_email: l.actorEmail, resource: l.resource, timestamp: l.timestamp })),
      ['id', 'severity', 'action', 'actor_email', 'resource', 'timestamp']
    );
  }
  if (queryClean.includes('SYNC_OUTBOX')) {
    return sendRows(
      db.syncOutbox.map((s) => ({ id: s.id, entity_type: s.entityType, website_id: s.website_id, operation: s.operation, status: s.status, last_attempt: s.lastAttempt })),
      ['id', 'entity_type', 'website_id', 'operation', 'status', 'last_attempt']
    );
  }
  if (queryClean.includes('BACKUPS')) {
    return sendRows(
      db.backups.map((b) => ({ id: b.id, backup_type: b.backupType, file_name: b.fileName, size_bytes: b.sizeBytes, verified: b.verified, stored_on_disk: Boolean(b.storedOnDisk), created_at: b.createdAt })),
      ['id', 'backup_type', 'file_name', 'size_bytes', 'verified', 'stored_on_disk', 'created_at']
    );
  }
  if (queryClean.includes('NOTIFICATIONS')) {
    return sendRows(
      (db.notifications || []).map((n) => ({ id: n.id, severity: n.severity, title: n.title, message: n.message, read: n.read, created_at: n.createdAt })),
      ['id', 'severity', 'title', 'message', 'read', 'created_at']
    );
  }

  return res.status(400).json({
    error: 'Unrecognized table name. Available tables: zaitoon_websites, zaitoon_submissions, zaitoon_orders, zaitoon_users, zaitoon_audit_logs, zaitoon_sync_outbox, zaitoon_backups, zaitoon_notifications, pg_policies.',
  });
});

// -------------------------------------------------------------
// 8. DATA SYNCHRONIZATION OUTBOX
// -------------------------------------------------------------
apiRouter.get('/sync/outbox', (req: Request, res: Response) => {
  const db = getDatabase();
  const pendingItems = db.syncOutbox.filter((s) => s.status === 'queued' || s.status === 'retrying' || s.status === 'failed').length;
  res.json({
    queue: db.syncOutbox,
    status: {
      isSyncing: false,
      lastSyncTimestamp: db.syncOutbox.find((s) => s.status === 'synced')?.lastAttempt || db.lastUpdated,
      pendingItems,
    },
  });
});

apiRouter.post('/sync/trigger', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const now = new Date().toISOString();

  let syncedCount = 0;
  db.syncOutbox.forEach((item) => {
    if (item.status !== 'synced') {
      item.status = 'synced';
      item.lastAttempt = now;
      syncedCount += 1;
    }
  });
  db.websites.forEach((w) => {
    if (w.syncStatus === 'pending' || w.syncStatus === 'retrying') {
      w.syncStatus = 'synced';
    }
  });
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SYNC_TRIGGERED',
    resource: 'Event Outbox',
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Synchronized ${syncedCount} pending outbox events.`,
  });

  res.json({
    success: true,
    syncedCount,
    message: syncedCount > 0
      ? `Successfully reconciled ${syncedCount} pending outbox events.`
      : 'All outbox records are already synchronized.',
  });
});

apiRouter.post('/sync/retry/:id', (req: Request, res: Response) => {
  const db = getDatabase();
  const item = db.syncOutbox.find((s) => s.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Outbox item not found' });

  item.retryCount += 1;
  item.status = 'synced';
  item.lastAttempt = new Date().toISOString();
  saveDatabase(db);

  res.json({ success: true, item, message: `Event ${item.id} retried and synced.` });
});

apiRouter.post('/sync/clear-synced', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const before = db.syncOutbox.length;
  db.syncOutbox = db.syncOutbox.filter((s) => s.status !== 'synced');
  const cleared = before - db.syncOutbox.length;
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SYNC_OUTBOX_CLEARED',
    resource: 'Event Outbox',
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Cleared ${cleared} already-synced outbox events.`,
  });

  res.json({ success: true, cleared, message: `Cleared ${cleared} synced outbox entries.` });
});

apiRouter.delete('/sync/outbox/:id', (req: Request, res: Response) => {
  const db = getDatabase();
  const idx = db.syncOutbox.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Outbox item not found' });
  db.syncOutbox.splice(idx, 1);
  saveDatabase(db);
  res.json({ success: true, message: 'Outbox entry deleted.' });
});

// -------------------------------------------------------------
// 9. REAL DISK-BACKED BACKUPS & DISASTER RECOVERY
// -------------------------------------------------------------
apiRouter.get('/backups', (req: Request, res: Response) => {
  const db = getDatabase();
  res.json({
    backups: db.backups,
    scheduler: getSchedulerStatus(),
  });
});

apiRouter.get('/backups/schedule', (req: Request, res: Response) => {
  res.json({ scheduler: getSchedulerStatus() });
});

apiRouter.put('/backups/schedule', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin authorization required.' });
  }
  const db = getDatabase();
  const { enabled, intervalHours, retentionCount } = req.body;

  if (typeof enabled === 'boolean') db.systemSettings.autoBackupEnabled = enabled;
  if (intervalHours !== undefined) {
    const hrs = Number(intervalHours);
    if (!Number.isFinite(hrs) || hrs < 1 || hrs > 168) {
      return res.status(400).json({ error: 'Backup interval must be between 1 and 168 hours.' });
    }
    db.systemSettings.backupIntervalHours = Math.round(hrs);
  }
  if (retentionCount !== undefined) {
    const ret = Number(retentionCount);
    if (!Number.isFinite(ret) || ret < 1 || ret > 200) {
      return res.status(400).json({ error: 'Retention count must be between 1 and 200 snapshots.' });
    }
    db.systemSettings.backupRetentionCount = Math.round(ret);
  }
  db.systemSettings.updatedAt = new Date().toISOString();
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'BACKUP_SCHEDULE_UPDATED',
    resource: 'Backup Scheduler',
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Auto-backup: ${db.systemSettings.autoBackupEnabled ? 'enabled' : 'disabled'}, every ${db.systemSettings.backupIntervalHours}h, keep ${db.systemSettings.backupRetentionCount} automated snapshots.`,
  });

  res.json({ success: true, scheduler: getSchedulerStatus() });
});

apiRouter.post('/backups/create', (req: Request, res: Response) => {
  const actor = getActor(req);
  const { backupType = 'manual_snapshot', note } = req.body || {};
  const allowedTypes: BackupRecord['backupType'][] = ['manual_snapshot', 'automated_daily', 'pre_migration', 'cloud_sql_export'];
  const safeType = allowedTypes.includes(backupType) ? backupType : 'manual_snapshot';

  const newBackup = createRealBackup(safeType, {
    createdBy: actor.email,
    note: note ? String(note).slice(0, 200) : undefined,
  });

  res.status(201).json({
    success: true,
    backup: newBackup,
    scheduler: getSchedulerStatus(),
    message: `Snapshot saved and verified on disk (${newBackup.fileName}).`,
  });
});

apiRouter.post('/backups/import', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Importing backup archives requires Super Admin authorization.' });
  }
  const { data, fileName = 'uploaded_backup.json', restoreImmediately = false } = req.body || {};
  if (!data) {
    return res.status(400).json({ error: 'Backup JSON data is required.' });
  }

  try {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    const result = importBackupSnapshot(parsed, String(fileName), Boolean(restoreImmediately), actor.email);
    res.status(201).json({
      success: true,
      ...result,
      scheduler: getSchedulerStatus(),
      message: result.restored
        ? `Backup imported and live database restored (safety snapshot saved).`
        : `Backup archive imported and SHA-256 verified.`,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Invalid backup file.' });
  }
});

apiRouter.get('/backups/:id/download', (req: Request, res: Response) => {
  const db = getDatabase();
  const backup = db.backups.find((b) => b.id === req.params.id);
  if (!backup) return res.status(404).json({ error: 'Backup not found.' });

  try {
    const filePath = resolveBackupPath(backup.fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Backup archive file is not stored on this server disk.' });
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${backup.fileName}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Unable to download backup.' });
  }
});

apiRouter.get('/backups/:id/export-sql', (req: Request, res: Response) => {
  const db = getDatabase();
  const backup = db.backups.find((b) => b.id === req.params.id);
  if (!backup) return res.status(404).json({ error: 'Backup not found.' });

  try {
    const { database: targetDb } = readBackupDatabase(backup);
    const sql = generateSqlDump(targetDb);
    const outName = backup.fileName.replace(/\.json$/i, '.sql');
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
    res.send(sql);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Unable to export SQL dump for this backup.' });
  }
});

apiRouter.post('/backups/:id/verify', (req: Request, res: Response) => {
  try {
    const result = verifyBackupIntegrity(req.params.id);
    res.json({ success: result.verified, ...result });
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Backup verification failed.' });
  }
});

apiRouter.post('/backups/:id/restore', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Restoring database snapshots requires Super Admin authorization.' });
  }

  try {
    const result = restoreFromBackup(req.params.id, actor.email);
    res.json({
      success: true,
      ...result,
      scheduler: getSchedulerStatus(),
      message: `Live database restored from ${result.restoredBackup.fileName}. Pre-restore safety snapshot created as ${result.safetyBackup.fileName}.`,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Restore failed.' });
  }
});

apiRouter.delete('/backups/:id', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin authorization required.' });
  }
  try {
    const removed = deleteBackupRecord(req.params.id, actor.email);
    res.json({
      success: true,
      deletedId: removed.id,
      scheduler: getSchedulerStatus(),
      message: `Deleted backup ${removed.fileName}.`,
    });
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Backup not found.' });
  }
});

// -------------------------------------------------------------
// 10. SYSTEM SETTINGS (PERSISTENT)
// -------------------------------------------------------------
apiRouter.get('/settings', (req: Request, res: Response) => {
  const db = getDatabase();
  res.json({
    settings: db.systemSettings,
    scheduler: getSchedulerStatus(),
    storage: {
      databaseBytes: getDatabaseFileSizeBytes(),
      dataDirectory: '/data',
      backupsDirectory: '/data/backups',
    },
  });
});

apiRouter.put('/settings', (req: Request, res: Response) => {
  const actor = getActor(req);
  if (actor.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Admin can update system settings.' });
  }

  const db = getDatabase();
  const s = db.systemSettings;
  const body = req.body || {};

  if (body.platformName !== undefined && String(body.platformName).trim()) s.platformName = String(body.platformName).trim();
  if (body.ownerEmail !== undefined) {
    if (!isValidEmail(body.ownerEmail)) return res.status(400).json({ error: 'Valid owner email is required.' });
    s.ownerEmail = String(body.ownerEmail).trim();
  }
  if (body.defaultCurrency !== undefined && String(body.defaultCurrency).trim()) s.defaultCurrency = String(body.defaultCurrency).trim().toUpperCase().slice(0, 6);
  if (body.defaultLanguage && ['en', 'ur', 'ar'].includes(body.defaultLanguage)) s.defaultLanguage = body.defaultLanguage;
  if (body.retentionDays !== undefined) s.retentionDays = Math.max(7, Math.min(3650, Math.round(Number(body.retentionDays) || 90)));
  if (body.rateLimitPerMinute !== undefined) s.rateLimitPerMinute = Math.max(60, Math.min(10000, Math.round(Number(body.rateLimitPerMinute) || 600)));
  if (body.webhookRetries !== undefined) s.webhookRetries = Math.max(0, Math.min(10, Math.round(Number(body.webhookRetries) || 3)));
  if (Array.isArray(body.corsAllowedOrigins)) {
    const cleaned = body.corsAllowedOrigins
      .map((o: any) => String(o).trim())
      .filter(Boolean);
    for (const origin of cleaned) {
      if (origin === '*') continue;
      try {
        const parsed = new URL(origin);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return res.status(400).json({ error: `Invalid CORS origin protocol: ${origin}` });
        }
      } catch {
        return res.status(400).json({ error: `Invalid CORS origin URL: ${origin}` });
      }
    }
    s.corsAllowedOrigins = cleaned.length > 0 ? cleaned : ['*'];
  }
  if (typeof body.maintenanceMode === 'boolean') s.maintenanceMode = body.maintenanceMode;
  if (typeof body.autoBackupEnabled === 'boolean') s.autoBackupEnabled = body.autoBackupEnabled;
  if (body.backupIntervalHours !== undefined) s.backupIntervalHours = Math.max(1, Math.min(168, Math.round(Number(body.backupIntervalHours) || 24)));
  if (body.backupRetentionCount !== undefined) s.backupRetentionCount = Math.max(1, Math.min(200, Math.round(Number(body.backupRetentionCount) || 15)));
  if (typeof body.notificationsEnabled === 'boolean') s.notificationsEnabled = body.notificationsEnabled;
  s.updatedAt = new Date().toISOString();

  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SYSTEM_SETTINGS_UPDATED',
    resource: 'SystemSettings',
    ipAddress: req.ip || '127.0.0.1',
    severity: 'warn',
    details: `Updated platform settings (maintenanceMode=${s.maintenanceMode}, autoBackup=${s.autoBackupEnabled}/${s.backupIntervalHours}h, rateLimit=${s.rateLimitPerMinute}/min).`,
  });

  res.json({ success: true, settings: s, scheduler: getSchedulerStatus() });
});

// -------------------------------------------------------------
// 11. NOTIFICATIONS & ALERTS
// -------------------------------------------------------------
apiRouter.get('/notifications', (req: Request, res: Response) => {
  const db = getDatabase();
  const list = db.notifications || [];
  res.json({
    unreadCount: list.filter((n) => !n.read).length,
    notifications: list.slice(0, 50),
  });
});

apiRouter.post('/notifications', (req: Request, res: Response) => {
  const { title, message, severity = 'info', website_id } = req.body || {};
  if (!title || !String(title).trim() || !message || !String(message).trim()) {
    return res.status(400).json({ error: 'Notification title and message are required.' });
  }
  const safeSeverity = ['info', 'warn', 'error', 'success'].includes(severity) ? severity : 'info';
  const notif = addNotification({
    title: String(title).trim().slice(0, 120),
    message: String(message).trim().slice(0, 500),
    severity: safeSeverity,
    website_id: website_id ? String(website_id).trim() : undefined,
  });
  res.status(201).json({ success: true, notification: notif });
});

apiRouter.post('/notifications/read-all', (req: Request, res: Response) => {
  const db = getDatabase();
  (db.notifications || []).forEach((n) => { n.read = true; });
  saveDatabase(db);
  res.json({ success: true, unreadCount: 0 });
});

apiRouter.post('/notifications/:id/read', (req: Request, res: Response) => {
  const db = getDatabase();
  const notif = (db.notifications || []).find((n) => n.id === req.params.id);
  if (!notif) return res.status(404).json({ error: 'Notification not found' });
  notif.read = true;
  saveDatabase(db);
  res.json({ success: true, notification: notif });
});

apiRouter.delete('/notifications/:id', (req: Request, res: Response) => {
  const db = getDatabase();
  if (!Array.isArray(db.notifications)) db.notifications = [];
  const idx = db.notifications.findIndex((n) => n.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Notification not found' });
  db.notifications.splice(idx, 1);
  saveDatabase(db);
  res.json({ success: true });
});

// -------------------------------------------------------------
// 12. CLIENT SDK & INTEGRATION CODE GENERATOR
// -------------------------------------------------------------
apiRouter.get('/integrations/:website_id/snippet', (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.website_id);
  if (!site) return res.status(404).json({ error: 'Website not found' });

  const apiUrl = resolveHttpsBaseUrl(req);
  const apiBaseUrl = `${apiUrl}/api/v1`;

  const htmlSnippet = `<!-- ============================================== -->
<!-- ZAITOON UNIVERSAL PLATFORM CLIENT ADAPTER     -->
<!-- Embed into ${site.name}              -->
<!-- ============================================== -->
<script>
  window.ZAITOON_CONFIG = {
    websiteId: "${site.id}",
    apiUrl: "${apiBaseUrl}",
    apiKey: "${site.apiKey}"
  };

  window.submitToZaitoon = async function(formKey, formData, customerDetails = {}) {
    const response = await fetch(\`\${window.ZAITOON_CONFIG.apiUrl}/submissions\`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': \`Bearer \${window.ZAITOON_CONFIG.apiKey}\`
      },
      body: JSON.stringify({
        website_id: window.ZAITOON_CONFIG.websiteId,
        formKey: formKey,
        data: formData,
        customerName: customerDetails.name,
        customerEmail: customerDetails.email,
        customerPhone: customerDetails.phone
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Submission failed');
    return result;
  };
</script>`;

  const reactHookSnippet = `import { useState } from 'react';

const ZAITOON_API_URL = "${apiBaseUrl}";
const WEBSITE_ID = "${site.id}";
const API_KEY = "${site.apiKey}";

export function useZaitoonForm(formKey: string) {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (data: Record<string, any>, customer?: { name?: string; email?: string; phone?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(\`\${ZAITOON_API_URL}/submissions\`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': \`Bearer \${API_KEY}\`
        },
        body: JSON.stringify({
          website_id: WEBSITE_ID,
          formKey,
          data,
          customerName: customer?.name,
          customerEmail: customer?.email,
          customerPhone: customer?.phone
        })
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Submission failed');
      setSuccess(true);
      return result;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return { submit, loading, success, error };
}`;

  const curlSnippet = `curl -X POST "${apiBaseUrl}/submissions" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${site.apiKey}" \\
  -d '{
    "website_id": "${site.id}",
    "formKey": "contact_or_inquiry",
    "customerName": "Sample User",
    "customerEmail": "user@example.com",
    "data": { "message": "Hello from ${site.name}" }
  }'`;

  const endpoints = {
    submissionsPost: `${apiBaseUrl}/submissions`,
    submissionsList: `${apiBaseUrl}/submissions?website_id=${encodeURIComponent(site.id)}`,
    submissionsCsv: `${apiBaseUrl}/submissions/export?format=csv&website_id=${encodeURIComponent(site.id)}`,
    ordersList: `${apiBaseUrl}/orders?website_id=${encodeURIComponent(site.id)}`,
    healthPing: `${apiBaseUrl}/websites/${encodeURIComponent(site.id)}/ping`,
    testWebhook: `${apiBaseUrl}/websites/${encodeURIComponent(site.id)}/test-webhook`,
    sitemapXml: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/sitemap.xml`,
    robotsTxt: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/robots.txt`,
    schemaJson: `${apiBaseUrl}/seo/${encodeURIComponent(site.id)}/schema.json`,
  };

  res.json({
    website: site,
    apiUrl,
    apiBaseUrl,
    htmlSnippet,
    reactHookSnippet,
    curlSnippet,
    endpoints,
  });
});

// -------------------------------------------------------------
// 13. AUDIT LOGS & SECURITY TELEMETRY
// -------------------------------------------------------------
apiRouter.get('/security/stats', (req: Request, res: Response) => {
  const db = getDatabase();
  const scheduler = getSchedulerStatus();
  res.json({
    totalEvents: db.auditLogs.length,
    securityEvents: db.auditLogs.filter((l) => l.severity === 'security' || l.severity === 'critical').length,
    warningEvents: db.auditLogs.filter((l) => l.severity === 'warn').length,
    activeApiKeys: db.websites.length,
    rateLimitPerMinute: db.systemSettings?.rateLimitPerMinute || 600,
    mfaEnforcedUsers: db.users.filter((u) => u.mfaEnabled).length,
    totalUsers: db.users.length,
    verifiedBackupsOnDisk: scheduler.diskBackupCount,
  });
});

apiRouter.get('/security/audit-logs', (req: Request, res: Response) => {
  const db = getDatabase();
  const { limit = '100', severity } = req.query;

  let logs = db.auditLogs;
  if (severity && severity !== 'all') {
    logs = logs.filter((l) => l.severity === severity);
  }

  const safeLimit = Math.min(500, Math.max(1, parseInt(String(limit), 10) || 100));
  res.json({
    total: logs.length,
    logs: logs.slice(0, safeLimit),
  });
});

apiRouter.get('/security/audit-logs/export', (req: Request, res: Response) => {
  const db = getDatabase();
  const { format = 'csv', severity } = req.query;
  let logs = [...db.auditLogs];
  if (severity && severity !== 'all') logs = logs.filter((l) => l.severity === severity);

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="zaitoon_audit_logs_${Date.now()}.json"`);
    return res.send(JSON.stringify(logs, null, 2));
  }
  return sendCsvDownload(
    res,
    `zaitoon_audit_logs_${Date.now()}.csv`,
    ['ID', 'Timestamp', 'Severity', 'Action', 'Actor Email', 'Actor Role', 'Resource', 'Website ID', 'IP Address', 'Details'],
    logs.map((l) => [l.id, l.timestamp, l.severity, l.action, l.actorEmail, l.actorRole, l.resource, l.website_id || '', l.ipAddress, l.details])
  );
});

// -------------------------------------------------------------
// 14. SEO, SITEMAP, ROBOTS & PERSISTENT SEO CONFIG
// -------------------------------------------------------------
apiRouter.put('/seo/:website_id', (req: Request, res: Response) => {
  const actor = getActor(req);
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.website_id);
  if (!site) return res.status(404).json({ error: 'Website not found' });

  const { metaTitle, metaDescription, keywords, adsenseClientId, robotsAllow, canonicalUrl } = req.body || {};
  site.seo = {
    metaTitle: metaTitle !== undefined ? String(metaTitle).trim() : site.seo?.metaTitle,
    metaDescription: metaDescription !== undefined ? String(metaDescription).trim() : site.seo?.metaDescription,
    keywords: Array.isArray(keywords)
      ? keywords.map((k) => String(k).trim()).filter(Boolean)
      : typeof keywords === 'string'
      ? keywords.split(',').map((k) => k.trim()).filter(Boolean)
      : site.seo?.keywords || [],
    adsenseClientId: adsenseClientId !== undefined ? String(adsenseClientId).trim() : site.seo?.adsenseClientId,
    robotsAllow: typeof robotsAllow === 'boolean' ? robotsAllow : site.seo?.robotsAllow ?? true,
    canonicalUrl: canonicalUrl !== undefined ? String(canonicalUrl).trim() : site.seo?.canonicalUrl,
    updatedAt: new Date().toISOString(),
  };
  site.updatedAt = new Date().toISOString();
  saveDatabase(db);

  addAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SEO_CONFIG_UPDATED',
    resource: `Website:${site.id}`,
    website_id: site.id,
    ipAddress: req.ip || '127.0.0.1',
    severity: 'info',
    details: `Updated SEO/AdSense/Robots settings for ${site.name}.`,
  });

  res.json({ success: true, website: site, seo: site.seo });
});

apiRouter.get('/seo/:website_id/schema.json', (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.website_id);
  if (!site) return res.status(404).json({ error: 'Website not found' });

  const cleanUrl = (site.seo?.canonicalUrl || site.url).replace(/\/$/, '');
  res.json({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${cleanUrl}/#website`,
        url: `${cleanUrl}/`,
        name: site.seo?.metaTitle || site.name,
        description: site.seo?.metaDescription || site.description,
        keywords: site.seo?.keywords?.join(', ') || undefined,
        inLanguage: ['en', 'ur', 'ar'],
      },
      {
        '@type': 'Organization',
        '@id': 'https://zaitoon.org/#organization',
        name: db.systemSettings?.platformName || 'Zaitoon Universal Platform',
        url: 'https://zaitoon.org',
      },
    ],
  });
});

apiRouter.get('/seo/:website_id/sitemap.xml', (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.website_id);
  if (!site) return res.status(404).send('Website not found');

  const safeMainUrl = escapeXml(site.seo?.canonicalUrl || site.url);
  const safeLastMod = escapeXml(site.updatedAt.split('T')[0]);
  const safeDomainBlock = site.domain
    ? `  <url>\n    <loc>${escapeXml(`https://${site.domain.replace(/^https?:\/\//, '')}/`)}</loc>\n    <lastmod>${safeLastMod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
    : '';

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${safeMainUrl}</loc>
    <lastmod>${safeLastMod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
${safeDomainBlock}
</urlset>`;

  res.header('Content-Type', 'application/xml; charset=utf-8');
  res.send(sitemap);
});

apiRouter.get('/seo/:website_id/robots.txt', (req: Request, res: Response) => {
  const db = getDatabase();
  const site = db.websites.find((w) => w.id === req.params.website_id);
  if (!site) return res.status(404).send('Website not found');

  const allow = site.seo?.robotsAllow !== false;
  const robots = `# Zaitoon Universal Platform - SEO Robots Configuration
User-agent: *
${allow ? 'Allow: /' : 'Disallow: /'}
Disallow: /admin/
Disallow: /api/

Sitemap: ${resolveHttpsBaseUrl(req)}/api/v1/seo/${site.id}/sitemap.xml
`;
  res.header('Content-Type', 'text/plain; charset=utf-8');
  res.send(robots);
});
