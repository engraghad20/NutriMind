import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';

function parseAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const addOrigin = (raw: string | undefined) => {
    const v = (raw || '').trim();
    if (!v) return;
    try {
      const u = new URL(v);
      allowed.add(u.origin);
    } catch {
      if (v.startsWith('http://') || v.startsWith('https://')) {
        allowed.add(v.replace(/\/+$/, ''));
      }
    }
  };

  addOrigin(process.env.PUBLIC_APP_URL);
  addOrigin(process.env.APP_URL);
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',');
  for (const item of extra) addOrigin(item);

  return allowed;
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  // Never set X-Frame-Options so AI Studio iframe preview works seamlessly
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(), geolocation=(), payment=(), usb=()'
  );

  if (process.env.NODE_ENV === 'production' && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' https://apis.google.com https://www.gstatic.com https://www.googleapis.com"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://www.googleapis.com";

  // Content Security Policy compatible with Vite, Firebase Auth, Google Fonts, Open Food Facts, and sandboxed previews
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://*.openfoodfacts.org https://images.openfoodfacts.org",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://world.openfoodfacts.org https://generativelanguage.googleapis.com wss:",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "worker-src 'self' blob:",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);

  next();
}

export function corsMiddleware(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (!origin) {
    return next();
  }

  const allowed = parseAllowedOrigins();
  const hostHeader = (req.headers.host || '').trim();
  const rawForwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const validHostRe = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
  const sameHostHttp = hostHeader ? `http://${hostHeader}` : '';
  const sameHostHttps = hostHeader ? `https://${hostHeader}` : '';
  const fwdHostHttps =
    rawForwardedHost && validHostRe.test(rawForwardedHost)
      ? `https://${rawForwardedHost}`
      : '';
  const fwdHostHttp =
    rawForwardedHost && validHostRe.test(rawForwardedHost)
      ? `http://${rawForwardedHost}`
      : '';

  const isLocalDev =
    process.env.NODE_ENV !== 'production' &&
    (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'));

  const isAllowed =
    origin === sameHostHttp ||
    origin === sameHostHttps ||
    (fwdHostHttps.length > 0 && origin === fwdHostHttps) ||
    (fwdHostHttp.length > 0 && origin === fwdHostHttp) ||
    allowed.has(origin) ||
    isLocalDev;

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Original-Filename, X-Recipe-Id, X-Requested-With'
    );
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    return isAllowed ? res.status(204).end() : res.status(403).json({ error: 'Origin not allowed.' });
  }

  next();
}

function normalizeValidIp(raw: unknown): string | null {
  const value = Array.isArray(raw) ? String(raw[0] || '').trim() : String(raw || '').trim();
  if (!value || value.length > 64) return null;
  const cleaned = value.startsWith('::ffff:') ? value.slice(7) : value;
  return net.isIP(cleaned) !== 0 ? cleaned : null;
}

export function extractSafeClientIp(
  headers: Record<string, string | string[] | undefined>,
  fallbackIp?: string,
  options?: { trustNetlifyHeader?: boolean; trustProxyIp?: boolean; socketIp?: string }
): string {
  const isNetlifyRuntime =
    options?.trustNetlifyHeader ??
    Boolean(
      process.env.NETLIFY &&
        (process.env.NETLIFY_BLOBS_CONTEXT ||
          process.env.AWS_LAMBDA_FUNCTION_NAME ||
          process.env.LAMBDA_TASK_ROOT ||
          process.env.URL ||
          process.env.DEPLOY_ID)
    );

  // 1. Only trust Netlify's edge-injected header inside the actual Netlify runtime
  if (isNetlifyRuntime) {
    const netlifyIp = normalizeValidIp(headers['x-nf-client-connection-ip']);
    if (netlifyIp) return netlifyIp;
  }

  // 2. Trust Express-computed req.ip (from X-Forwarded-For) ONLY when TRUST_PROXY_HOPS is
  // explicitly opted in (>= 1) for a deployment behind a verified header-stripping reverse proxy.
  const configuredHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  const trustProxyIp =
    options?.trustProxyIp ?? (Number.isInteger(configuredHops) && configuredHops >= 1);

  if (trustProxyIp) {
    const proxyIp = normalizeValidIp(fallbackIp);
    if (proxyIp) return proxyIp;
  }

  // 3. Direct / unverified-proxy connections: strictly use the unspoofable TCP socket address.
  // Prevents clients from bypassing rate limiting with forged X-Forwarded-For headers.
  const socketIp = normalizeValidIp(options?.socketIp ?? fallbackIp);
  if (socketIp) return socketIp;

  // 4. Serverless fallback when no socket exists: use rightmost valid proxy-appended IP
  if (isNetlifyRuntime) {
    const rawXff = Array.isArray(headers['x-forwarded-for'])
      ? headers['x-forwarded-for'].join(',')
      : String(headers['x-forwarded-for'] || '');
    if (rawXff) {
      const parts = rawXff.split(',').map((p) => p.trim()).filter(Boolean);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const candidate = normalizeValidIp(parts[i]);
        if (candidate) return candidate;
      }
    }
  }

  return 'unknown';
}

const localFallbackHits = new Map<string, number[]>();

function checkLocalFallback(key: string, windowMs: number, maxRequests: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (localFallbackHits.get(key) || []).filter((ts) => ts > cutoff);
  if (existing.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing[0] + windowMs - now) / 1000));
    localFallbackHits.set(key, existing);
    return { allowed: false, retryAfterSec };
  }
  existing.push(now);
  localFallbackHits.set(key, existing);
  if (localFallbackHits.size > 5000) {
    for (const [k, stamps] of localFallbackHits.entries()) {
      const fresh = stamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) localFallbackHits.delete(k);
      else localFallbackHits.set(k, fresh);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

export async function consumeSharedRateLimit(options: {
  key: string;
  windowMs: number;
  maxRequests: number;
}): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const safeKey = options.key.slice(0, 180);
  const windowSec = Math.max(1, Math.ceil(options.windowMs / 1000));

  try {
    const result = await db.execute(sql`
      INSERT INTO rate_limit_buckets (bucket_key, count, window_expires_at, updated_at)
      VALUES (${safeKey}, 1, NOW() + make_interval(secs => ${windowSec}), NOW())
      ON CONFLICT (bucket_key) DO UPDATE SET
        count = CASE
          WHEN rate_limit_buckets.window_expires_at <= NOW() THEN 1
          ELSE rate_limit_buckets.count + 1
        END,
        window_expires_at = CASE
          WHEN rate_limit_buckets.window_expires_at <= NOW() THEN NOW() + make_interval(secs => ${windowSec})
          ELSE rate_limit_buckets.window_expires_at
        END,
        updated_at = NOW()
      RETURNING count, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_expires_at - NOW()))))::int AS retry_after_sec
    `);

    // Opportunistic expired-row cleanup (~1% of calls) so table stays small on Free plan
    if (Math.random() < 0.01) {
      await db
        .execute(sql`DELETE FROM rate_limit_buckets WHERE window_expires_at < NOW() - INTERVAL '1 hour'`)
        .catch(() => undefined);
    }

    const row = result.rows[0] as { count?: number; retry_after_sec?: number } | undefined;
    const count = Number(row?.count ?? 1);
    const retryAfterSec = Math.max(1, Number(row?.retry_after_sec ?? windowSec));
    if (count > options.maxRequests) {
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    // Graceful fallback if DB is temporarily unreachable or table migration is pending
    return checkLocalFallback(safeKey, options.windowMs, options.maxRequests);
  }
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = extractSafeClientIp(
      req.headers as Record<string, string | string[] | undefined>,
      req.ip,
      { socketIp: req.socket?.remoteAddress }
    );
    const key = `${options.keyPrefix}:${ip}`;
    const verdict = await consumeSharedRateLimit({
      key,
      windowMs: options.windowMs,
      maxRequests: options.maxRequests,
    });

    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(verdict.retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        retryAfterSec: verdict.retryAfterSec,
      });
    }
    next();
  };
}
