import { Request, Response, NextFunction } from 'express';
import net from 'net';
import { getDatabase } from './db.js';

/**
 * Checks whether an IP address belongs to loopback, link-local, or private ranges.
 */
function isPrivateOrReservedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const parts = v4.split('.').map((n) => parseInt(n, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/**
 * Validates that an outbound URL uses http/https and does not point to internal/private hosts.
 */
export function validateExternalHttpUrl(rawUrl: string): { ok: boolean; url?: URL; error?: string } {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Only http:// and https:// URLs are permitted.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === 'metadata.google.internal') {
    return { ok: false, error: 'Internal or localhost URLs are not allowed.' };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, error: 'Private or reserved IP addresses are not allowed.' };
  }

  return { ok: true, url: parsed };
}

export function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeCsvCell(value: any): string {
  const str = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function isSafeHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{3,8}$/.test(String(color || '').trim());
}

// Sliding window in-memory rate limiter honoring systemSettings.rateLimitPerMinute
const buckets = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimiter(req: Request, res: Response, next: NextFunction) {
  // Never rate-limit backup file downloads or health checks aggressively
  if (req.path === '/health') return next();

  const db = getDatabase();
  const limitPerMin = Math.max(60, Math.min(10000, Number(db.systemSettings?.rateLimitPerMinute || 600)));
  const authHeader = req.headers.authorization || '';
  const key = authHeader.startsWith('Bearer ')
    ? `key:${authHeader.slice(7, 23)}`
    : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;

  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 60_000 };
    buckets.set(key, bucket);
  }

  bucket.count += 1;
  res.setHeader('X-RateLimit-Limit', String(limitPerMin));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limitPerMin - bucket.count)));

  if (bucket.count > limitPerMin) {
    return res.status(429).json({
      error: `Rate limit exceeded (${limitPerMin} requests/minute). Please retry shortly.`,
    });
  }

  // Opportunistic cleanup so Map stays bounded
  if (buckets.size > 2000) {
    for (const [k, v] of buckets.entries()) {
      if (now > v.resetAt) buckets.delete(k);
    }
  }

  next();
}
