import crypto from 'crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'nm_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

let runtimeEphemeralAuthSecret: string | null = null;
let warnedMissingSecret = false;

function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  const isServerlessProd = Boolean(
    process.env.NODE_ENV === 'production' &&
      (process.env.VERCEL ||
        process.env.NETLIFY ||
        process.env.AWS_LAMBDA_FUNCTION_NAME ||
        process.env.LAMBDA_TASK_ROOT)
  );

  if (configured && configured.length >= 32) {
    return configured;
  }
  if (configured && configured.length >= 16) {
    if (!warnedMissingSecret && process.env.NODE_ENV === 'production') {
      warnedMissingSecret = true;
      console.warn(
        '[Security] AUTH_SECRET should be at least 32 characters in production. Rotate to a stronger random secret.'
      );
    }
    return configured;
  }
  if (isServerlessProd) {
    throw new Error(
      'AUTH_SECRET_REQUIRED: AUTH_SECRET (minimum 32 characters) must be configured in serverless production.'
    );
  }
  if (!runtimeEphemeralAuthSecret) {
    // Ephemeral CSPRNG fallback for non-serverless local/preview runs only (never hardcoded)
    runtimeEphemeralAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  if (!warnedMissingSecret && process.env.NODE_ENV === 'production') {
    warnedMissingSecret = true;
    console.warn(
      '[Security] AUTH_SECRET is missing or <16 chars in production; using an ephemeral secret (sessions will reset on restart). Configure AUTH_SECRET.'
    );
  }
  return runtimeEphemeralAuthSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(): { raw: string; sha256: string } {
  const raw = crypto.randomBytes(32).toString('base64url');
  const sha256 = hashOpaqueToken(raw);
  return { raw, sha256 };
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export interface LocalSessionPayload {
  userId: number;
  uid: string;
  email: string;
  tokenVersion: number;
  exp: number;
}

export function signSessionToken(params: {
  userId: number;
  uid: string;
  email: string;
  tokenVersion?: number;
  ttlMs?: number;
}): string {
  const payload: LocalSessionPayload = {
    userId: params.userId,
    uid: params.uid,
    email: params.email,
    tokenVersion: Number.isInteger(params.tokenVersion) ? Number(params.tokenVersion) : 1,
    exp: Date.now() + (params.ttlMs ?? SESSION_TTL_MS),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`nm1.${encoded}`)
    .digest('base64url');
  return `nm1.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): LocalSessionPayload | null {
  const raw = String(token || '').trim();
  if (!raw.startsWith('nm1.')) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`nm1.${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      userId?: unknown;
      uid?: unknown;
      email?: unknown;
      tokenVersion?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.userId !== 'number' ||
      !Number.isInteger(parsed.userId) ||
      parsed.userId <= 0 ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      uid: parsed.uid,
      email: parsed.email,
      tokenVersion:
        typeof parsed.tokenVersion === 'number' && Number.isInteger(parsed.tokenVersion)
          ? parsed.tokenVersion
          : 1,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (xfProto === 'https') return true;
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string, rememberMe = true): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    ...(rememberMe ? [`Max-Age=${maxAgeSec}`] : []),
    'HttpOnly',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function resolveRequestOrigin(req: Request): string {
  const configured = (process.env.PUBLIC_APP_URL || process.env.APP_URL || '').trim();
  if (configured && (configured.startsWith('https://') || configured.startsWith('http://'))) {
    return configured.replace(/\/+$/, '');
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const safeProto = proto === 'https' ? 'https' : 'http';
    return `${safeProto}://${host}`;
  }
  return 'http://localhost:3000';
}

export function sanitizePublicUser<
  T extends {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    photoUrl: string;
    role: string;
    preferredLang: string;
    onboarded: boolean;
    emailVerified?: boolean;
    authProvider?: string;
    passwordHash?: string | null;
    pendingEmail?: string | null;
    createdAt: Date;
  },
>(u: T) {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoUrl: u.photoUrl,
    role: u.role,
    preferredLang: u.preferredLang,
    onboarded: u.onboarded,
    emailVerified: Boolean(u.emailVerified),
    authProvider: u.authProvider || 'google',
    hasPassword: Boolean(u.passwordHash),
    pendingEmail: u.pendingEmail ?? null,
    createdAt: u.createdAt,
  };
}
