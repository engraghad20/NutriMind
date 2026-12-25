import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications, users } from '../db/schema.ts';
import { adminAuth, type DecodedFirebaseIdToken } from '../lib/firebase-admin.ts';
import { ensureFoodsSeeded, getOrCreateUserWithMeta } from '../db/seed.ts';
import {
  parseCookieHeader,
  resolveRequestOrigin,
  sanitizePublicUser,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../lib/localAuth.ts';
import { isAdminUser, logRbacEvent } from '../lib/rbac.ts';
import { isOptionalEmailEnabled, sendOrLogEmail } from '../lib/emailService.ts';
import { buildEmailStatsForUserId } from '../lib/reminderScheduler.ts';
import { resolvePublicEmailAppUrl } from '../lib/emailTemplates/authEmails.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: string;
  preferredLang: string;
  onboarded: boolean;
  emailVerified: boolean;
  authProvider: string;
  hasPassword: boolean;
  pendingEmail?: string | null;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedFirebaseIdToken;
  authSource?: 'local' | 'firebase';
  dbUser?: DbUser;
  isNewDbUser?: boolean;
}

function hasSameOriginOrAjaxHeader(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  const xrw = String(req.headers['x-requested-with'] || '').toLowerCase();
  if (xrw === 'xmlhttprequest' || xrw === 'nutrimind') {
    return true;
  }
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let token = '';
  let fromCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookieHeader(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      if (!hasSameOriginOrAjaxHeader(req)) {
        return res.status(403).json({ error: 'Cross-origin session check failed.' });
      }
      token = cookies[SESSION_COOKIE_NAME];
      fromCookie = true;
    }
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  // Mode 1: First-party NutriMind HMAC-SHA256 session token (Email+Password auth)
  if (token.startsWith('nm1.')) {
    const verified = verifySessionToken(token);
    if (!verified) {
      return res.status(401).json({ error: 'Invalid or expired authentication session.' });
    }
    try {
      await ensureFoodsSeeded();
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, verified.userId))
        .limit(1);
      if (rows.length === 0 || rows[0].uid !== verified.uid) {
        return res.status(401).json({ error: 'Account no longer exists.' });
      }
      if ((rows[0].tokenVersion ?? 1) !== (verified.tokenVersion ?? 1)) {
        return res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
      }
      req.authSource = 'local';
      req.dbUser = sanitizePublicUser(rows[0]);
      return next();
    } catch (error) {
      console.error('Local auth lookup failed:', error);
      return res.status(500).json({ error: 'Authentication check failed.' });
    }
  }

  if (fromCookie) {
    return res.status(401).json({ error: 'Invalid session cookie.' });
  }

  // Mode 2: Firebase Google Sign-In ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.authSource = 'firebase';
    await ensureFoodsSeeded();
    const { user: dbUser, isNewUser } = await getOrCreateUserWithMeta(
      decoded.uid,
      decoded.email || '',
      decoded.name || '',
      decoded.picture || '',
      Boolean(decoded.email_verified)
    );
    req.dbUser = sanitizePublicUser(dbUser);
    req.isNewDbUser = isNewUser;
    if (isNewUser) {
      const rawName = String(dbUser.displayName || '').trim();
      const firstName =
        rawName && !rawName.includes('@') && !/^https?:\/\//i.test(rawName)
          ? (rawName.split(/\s+/)[0] || '').replace(/[<>&"'`]/g, '').slice(0, 32)
          : '';
      await db
        .insert(notifications)
        .values({
          userId: dbUser.id,
          type: 'system',
          dedupeKey: `welcome:user:${dbUser.id}`,
          titleAr: 'يا هلا والله! نوّرت NutriMind 💚',
          titleEn: firstName ? `Welcome to NutriMind, ${firstName}!` : 'Welcome to NutriMind!',
          bodyAr: firstName
            ? `يا هلا والله ${firstName}! تم إنشاء حسابك بنجاح، سعيدين بانضمامك معنا وبداية رحلتك الصحية.`
            : 'يا هلا والله! تم إنشاء حسابك بنجاح، سعيدين بانضمامك معنا وبداية رحلتك الصحية.',
          bodyEn: firstName
            ? `Hey ${firstName}! Your account is ready — excited to have you with us on your healthy journey.`
            : 'Your account is ready — excited to have you with us on your healthy journey.',
          actionRoute: '/onboarding',
          scheduledFor: new Date().toISOString().slice(11, 16),
          channel: 'in_app',
        })
        .onConflictDoNothing()
        .catch(() => undefined);

      if (isOptionalEmailEnabled()) {
        const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
        void (async () => {
          try {
            const ctx = await buildEmailStatsForUserId(dbUser.id);
            if (!ctx) return;
            ctx.appUrl = appOrigin;
            await sendOrLogEmail({
              userId: dbUser.id,
              emailType: 'welcome',
              context: ctx,
              idempotencyKey: `welcome:user:${dbUser.id}`,
            });
          } catch (emailErr) {
            console.error('Non-blocking Google signup welcome email failed:', emailErr);
          }
        })();
      }
    }
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!isAdminUser(req.dbUser)) {
    // Audit unauthorized mutation or role-management attempts without flooding read logs
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      void logRbacEvent({
        actorUserId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? null,
        action: 'admin_endpoint_access',
        outcome: 'denied',
        reason: !req.dbUser
          ? 'UNAUTHENTICATED'
          : req.dbUser.role !== 'admin'
            ? 'INSUFFICIENT_ROLE'
            : 'EMAIL_NOT_VERIFIED',
        metadata: { method: req.method, path: req.originalUrl },
      });
    }
    return res.status(403).json({
      error: 'Administrator permission required.',
      code: req.dbUser?.role === 'admin' && !req.dbUser.emailVerified
        ? 'ADMIN_EMAIL_VERIFICATION_REQUIRED'
        : 'ADMIN_REQUIRED',
    });
  }
  next();
};
