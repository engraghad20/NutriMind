import crypto from 'crypto';
import { Router, type Request } from 'express';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  notificationPreferences,
  notifications,
  nutritionGoals,
  rbacAuditLogs,
  userProfiles,
  users,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { consumeSharedRateLimit, createRateLimiter } from '../middleware/security.ts';
import {
  clearSessionCookie,
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  parseCookieHeader,
  resolveRequestOrigin,
  sanitizePublicUser,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../lib/localAuth.ts';
import {
  dispatchReturningLoginEmails,
  getConfiguredEmailProvider,
  isOptionalEmailEnabled,
  sendOrLogEmail,
} from '../lib/emailService.ts';
import { buildEmailStatsForUserId, ensureNotificationPrefs } from '../lib/reminderScheduler.ts';
import { isPrimaryAdminEmail, isVerifiedPrimaryAdmin, logRbacEvent } from '../lib/rbac.ts';
import { resolvePublicEmailAppUrl } from '../lib/emailTemplates/authEmails.ts';

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
}

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

const authWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'auth_write',
});

const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

const registerSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z
    .string()
    .min(6)
    .max(128)
    .refine((v) => v.trim().length >= 6, 'Password cannot be whitespace only.'),
  preferredLang: z.enum(['ar', 'en']).default('ar'),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
  preferredLang: z.enum(['ar', 'en']).optional(),
  rememberMe: z.boolean().optional().default(true),
});

const resetRequestSchema = z.object({
  email: z.string().trim().email().max(160),
  lang: z.enum(['ar', 'en']).default('ar'),
});

const resetConfirmSchema = z.object({
  token: z.string().trim().min(16).max(256),
  newPassword: z.string().min(6).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(6).max(128),
});

const requestEmailChangeSchema = z.object({
  newEmail: z.string().trim().email().max(160),
  currentPassword: z.string().max(128).optional(),
});

function hasAjaxOrSameOriginCheck(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '').toLowerCase();
  if (xrw === 'xmlhttprequest' || xrw === 'nutrimind') return true;
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeFirstName(displayName?: string | null): string {
  const raw = String(displayName || '').trim();
  if (!raw || raw.includes('@') || /^https?:\/\//i.test(raw)) return '';
  const first = raw.split(/\s+/)[0] || '';
  if (first.length < 2 || first.length > 32) return '';
  return first.replace(/[<>&"'`]/g, '');
}

export function createAuthRouter() {
  const router = Router();

  // -------------------------------------------------------------------------
  // POST /api/auth/register — Real PostgreSQL account creation + welcome & verify emails
  // -------------------------------------------------------------------------
  router.post('/register', authWriteLimiter, async (req, res) => {
    const rawLang = req.body && typeof req.body === 'object' ? (req.body as { preferredLang?: unknown }).preferredLang : undefined;
    const reqLang = rawLang === 'en' ? 'en' : 'ar';
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error:
          reqLang === 'ar'
            ? 'يرجى إدخال الاسم الكامل (٢–١٠٠ حرف)، وبريد إلكتروني صحيح، وكلمة مرور (٦–١٢٨ حرفاً).'
            : 'Please provide a valid full name (2–100 chars), email address, and password (6–128 characters).',
        code: 'INVALID_INPUT',
      });
    }

    const cleanEmail = parsed.data.email.toLowerCase();
    const cleanName = parsed.data.displayName;
    const lang = parsed.data.preferredLang;

    try {
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
        .limit(1);

      if (existing.length > 0) {
        return res.status(409).json({
          error:
            lang === 'ar'
              ? 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
              : 'This email is already registered. Please sign in or reset your password.',
          code: 'EMAIL_ALREADY_EXISTS',
        });
      }

      const passwordHash = hashPassword(parsed.data.password);
      const verifyToken = generateOpaqueToken();
      const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);
      const uid = `local_${crypto.randomUUID()}`;

      const createdUser = await db.transaction(async (tx) => {
        // RBAC: Self-registration NEVER grants admin privileges (neither to first user
        // nor by matching an email address supplied in the request body).
        const inserted = await tx
          .insert(users)
          .values({
            uid,
            email: cleanEmail,
            displayName: cleanName,
            photoUrl: '',
            role: 'user',
            preferredLang: lang,
            onboarded: false,
            passwordHash,
            emailVerified: false,
            authProvider: 'email',
            emailVerifyTokenHash: verifyToken.sha256,
            emailVerifyExpiresAt: verifyExpiresAt,
            lastLoginAt: new Date(),
          })
          .returning();

        const u = inserted[0];

        await tx
          .insert(userProfiles)
          .values({
            userId: u.id,
            gender: 'male',
            age: 28,
            heightCm: 172,
            currentWeightKg: 74,
            targetWeightKg: 70,
            activityLevel: 'moderate',
            goalType: 'lose',
            dietaryPreferences: [],
            allergies: [],
          })
          .onConflictDoNothing();

        await tx
          .insert(nutritionGoals)
          .values({
            userId: u.id,
            dailyCalories: 2000,
            proteinG: 140,
            carbsG: 210,
            fatsG: 65,
            waterMl: 2500,
          })
          .onConflictDoNothing();

        await tx
          .insert(notificationPreferences)
          .values({ userId: u.id })
          .onConflictDoNothing();

        return u;
      });

      const sessionToken = signSessionToken({
        userId: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        tokenVersion: createdUser.tokenVersion ?? 1,
      });
      setSessionCookie(req, res, sessionToken);

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const verifyUrl = `${appOrigin}/api/auth/verify-email?token=${encodeURIComponent(verifyToken.raw)}`;

      // Always persist a warm welcome in-app notification before responding (safe on serverless)
      const firstName = getSafeFirstName(createdUser.displayName);
      await db
        .insert(notifications)
        .values({
          userId: createdUser.id,
          type: 'system',
          dedupeKey: `welcome:user:${createdUser.id}`,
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

      const optionalEmailsActive = isOptionalEmailEnabled();
      let welcomeStatus: 'sent' | 'preview' | 'failed' | 'paused_in_app' = 'paused_in_app';
      let verifyStatus: 'sent' | 'preview' | 'failed' | 'optional_paused' = 'optional_paused';

      // Await optional signup emails when enabled so serverless containers do not freeze before delivery
      if (optionalEmailsActive) {
        try {
          const ctx = await buildEmailStatsForUserId(createdUser.id);
          if (ctx) {
            ctx.appUrl = appOrigin;
            ctx.lang = lang;
            ctx.emailVerified = false;
            const [wRes, vRes] = await Promise.allSettled([
              sendOrLogEmail({
                userId: createdUser.id,
                emailType: 'welcome',
                context: { ...ctx },
                idempotencyKey: `welcome:user:${createdUser.id}`,
              }),
              sendOrLogEmail({
                userId: createdUser.id,
                emailType: 'email_verification',
                context: { ...ctx, actionUrl: verifyUrl },
                idempotencyKey: `verify:user:${createdUser.id}:init`,
              }),
            ]);
            welcomeStatus = wRes.status === 'fulfilled' && wRes.value.status === 'sent' ? 'sent' : wRes.status === 'fulfilled' && wRes.value.status === 'preview' ? 'preview' : 'failed';
            verifyStatus = vRes.status === 'fulfilled' && vRes.value.status === 'sent' ? 'sent' : vRes.status === 'fulfilled' && vRes.value.status === 'preview' ? 'preview' : 'failed';
          }
        } catch (emailErr) {
          console.error('Signup email dispatch error:', emailErr);
          welcomeStatus = 'failed';
          verifyStatus = 'failed';
        }
      }

      const [profileRows, goalRows] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, createdUser.id)).limit(1),
        db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, createdUser.id)).limit(1),
      ]);

      res.status(201).json({
        authEvent: 'signup_success',
        isNewUser: true,
        token: sessionToken,
        user: sanitizePublicUser(createdUser),
        profile: profileRows[0] ?? null,
        goals: goalRows[0] ?? null,
        emailProvider: getConfiguredEmailProvider(),
        emailDelivery: {
          welcomeStatus,
          verifyStatus,
        },
      });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        return res.status(409).json({
          error:
            lang === 'ar'
              ? 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
              : 'This email is already registered. Please sign in or reset your password.',
          code: 'EMAIL_ALREADY_EXISTS',
        });
      }
      console.error('POST /api/auth/register failed:', err);
      res.status(500).json({
        error:
          lang === 'ar'
            ? 'حدث خطأ أثناء إنشاء الحساب في قاعدة البيانات. حاول مرة أخرى.'
            : 'Unable to create account right now. Please try again.',
        code: 'REGISTER_FAILED',
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/login — Email + Password sign in
  // -------------------------------------------------------------------------
  router.post('/login', authWriteLimiter, async (req, res) => {
    const rawLang =
      req.body && typeof req.body === 'object'
        ? (req.body as { preferredLang?: unknown }).preferredLang
        : undefined;
    const reqLang = rawLang === 'en' ? 'en' : 'ar';

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error:
          reqLang === 'ar'
            ? 'يرجى إدخال بريد إلكتروني صحيح وكلمة المرور.'
            : 'Valid email and password are required.',
        code: 'INVALID_INPUT',
      });
    }

    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const lang = parsed.data.preferredLang === 'en' ? 'en' : reqLang;
    const emailHashKey = `login_email:${crypto.createHash('sha256').update(cleanEmail).digest('hex')}`;

    try {
      const emailLimit = await consumeSharedRateLimit({
        key: emailHashKey,
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
      });
      if (!emailLimit.allowed) {
        res.setHeader('Retry-After', String(emailLimit.retryAfterSec));
        return res.status(429).json({
          error:
            lang === 'ar'
              ? 'تم إرسال محاولات كثيرة لهذا الحساب مؤقتًا. انتظر قليلًا ثم أعد المحاولة.'
              : 'Too many sign-in attempts for this account. Please wait a moment and try again.',
          code: 'RATE_LIMITED',
          retryAfterSec: emailLimit.retryAfterSec,
        });
      }

      const rows = await db
        .select()
        .from(users)
        .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
        .limit(1);

      const user = rows[0];
      const passwordMatches = verifyPassword(
        parsed.data.password,
        user?.passwordHash || DUMMY_PASSWORD_HASH
      );
      if (!user || !user.passwordHash || !passwordMatches) {
        return res.status(401).json({
          error:
            lang === 'ar'
              ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
              : 'Incorrect email or password.',
          code: 'INVALID_CREDENTIALS',
        });
      }

      const updatedRows = await db
        .update(users)
        .set({ lastLoginAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      const updatedUser = updatedRows[0] ?? user;

      const rememberMe = parsed.data.rememberMe !== false;
      const sessionToken = signSessionToken({
        userId: updatedUser.id,
        uid: updatedUser.uid,
        email: updatedUser.email,
        tokenVersion: updatedUser.tokenVersion ?? 1,
        ttlMs: rememberMe ? undefined : 12 * 60 * 60 * 1000,
      });
      setSessionCookie(req, res, sessionToken, rememberMe);

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 100);

      const todayBucket = new Date().toISOString().slice(0, 10);
      const firstName = getSafeFirstName(updatedUser.displayName);
      const [profileRows, goalRows] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, updatedUser.id)).limit(1),
        db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, updatedUser.id)).limit(1),
        db
          .insert(notifications)
          .values({
            userId: updatedUser.id,
            type: 'system',
            dedupeKey: `login_welcome:${updatedUser.id}:${todayBucket}`,
            titleAr: 'نورتينا من جديد، يا هلا بك! 💚',
            titleEn: firstName ? `Welcome back, ${firstName}!` : 'Welcome back!',
            bodyAr: firstName
              ? `نورتينا من جديد يا هلا بك ${firstName}! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.`
              : 'نورتينا من جديد، يا هلا بك! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.',
            bodyEn: firstName
              ? `So good to see you again, ${firstName}! Ready to continue your healthy day?`
              : 'So good to see you again! Ready to continue your healthy day?',
            actionRoute: '/dashboard',
            scheduledFor: new Date().toISOString().slice(11, 16),
            channel: 'in_app',
          })
          .onConflictDoNothing()
          .catch(() => undefined),
      ]);

      if (isOptionalEmailEnabled()) {
        try {
          const ctx = await buildEmailStatsForUserId(updatedUser.id);
          if (ctx) {
            ctx.appUrl = appOrigin;
            await dispatchReturningLoginEmails({
              userId: updatedUser.id,
              accountCreatedAt: updatedUser.createdAt,
              context: ctx,
              userAgent: ua,
            });
          }
        } catch (emailErr) {
          console.error('Returning login email dispatch error:', emailErr);
        }
      }

      res.json({
        authEvent: 'login_success',
        isNewUser: false,
        token: sessionToken,
        user: sanitizePublicUser(updatedUser),
        profile: profileRows[0] ?? null,
        goals: goalRows[0] ?? null,
      });
    } catch (err) {
      console.error('POST /api/auth/login failed:', err);
      res.status(500).json({
        error:
          lang === 'ar'
            ? 'تعذر تسجيل الدخول حاليًا. يرجى إعادة المحاولة بعد قليل.'
            : 'Unable to sign in right now. Please try again.',
        code: 'LOGIN_FAILED',
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/google-session — Sync verified Firebase Google Sign-In event
  // -------------------------------------------------------------------------
  router.post('/google-session', requireAuth, authWriteLimiter, async (req: AuthRequest, res) => {
    if (req.authSource !== 'firebase' || !req.dbUser) {
      return res.status(400).json({
        error: 'Google authentication token required.',
        code: 'INVALID_AUTH_SOURCE',
      });
    }

    const isNewUser = Boolean(req.isNewDbUser);
    const u = req.dbUser;

    try {
      const firstName = getSafeFirstName(u.displayName);
      const [profileRows, goalRows] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, u.id)).limit(1),
        db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, u.id)).limit(1),
        !isNewUser
          ? db
              .insert(notifications)
              .values({
                userId: u.id,
                type: 'system',
                dedupeKey: `login_welcome:${u.id}:${new Date().toISOString().slice(0, 10)}`,
                titleAr: 'نورتينا من جديد، يا هلا بك! 💚',
                titleEn: firstName ? `Welcome back, ${firstName}!` : 'Welcome back!',
                bodyAr: firstName
                  ? `نورتينا من جديد يا هلا بك ${firstName}! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.`
                  : 'نورتينا من جديد، يا هلا بك! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.',
                bodyEn: firstName
                  ? `So good to see you again, ${firstName}! Ready to continue your healthy day?`
                  : 'So good to see you again! Ready to continue your healthy day?',
                actionRoute: '/dashboard',
                scheduledFor: new Date().toISOString().slice(11, 16),
                channel: 'in_app',
              })
              .onConflictDoNothing()
              .catch(() => undefined)
          : Promise.resolve(undefined),
      ]);

      if (!isNewUser && isOptionalEmailEnabled()) {
        try {
          const ctx = await buildEmailStatsForUserId(u.id);
          if (ctx) {
            ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
            const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 100);
            await dispatchReturningLoginEmails({
              userId: u.id,
              accountCreatedAt: u.createdAt,
              context: ctx,
              userAgent: ua,
            });
          }
        } catch (emailErr) {
          console.error('Google returning login email dispatch error:', emailErr);
        }
      }

      res.json({
        ok: true,
        authEvent: isNewUser ? 'signup_success' : 'login_success',
        isNewUser,
        user: u,
        profile: profileRows[0] ?? null,
        goals: goalRows[0] ?? null,
      });
    } catch (err) {
      console.error('POST /api/auth/google-session failed:', err);
      res.status(500).json({
        error: 'Unable to synchronize Google session right now.',
        code: 'GOOGLE_SESSION_FAILED',
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/session — Bootstrap in-memory token from HttpOnly cookie
  // -------------------------------------------------------------------------
  router.post('/session', async (req, res) => {
    if (!hasAjaxOrSameOriginCheck(req)) {
      return res.status(403).json({ error: 'Cross-origin session check failed.' });
    }
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (!cookieToken) {
      return res.json({ authenticated: false, token: null, user: null });
    }

    const verified = verifySessionToken(cookieToken);
    if (!verified) {
      clearSessionCookie(req, res);
      return res.json({ authenticated: false, token: null, user: null });
    }

    try {
      const rows = await db.select().from(users).where(eq(users.id, verified.userId)).limit(1);
      if (rows.length === 0 || rows[0].uid !== verified.uid) {
        clearSessionCookie(req, res);
        return res.json({ authenticated: false, token: null, user: null });
      }
      const u = rows[0];
      if ((u.tokenVersion ?? 1) !== (verified.tokenVersion ?? 1)) {
        clearSessionCookie(req, res);
        return res.json({ authenticated: false, token: null, user: null });
      }
      const freshToken = signSessionToken({
        userId: u.id,
        uid: u.uid,
        email: u.email,
        tokenVersion: u.tokenVersion ?? 1,
      });
      res.json({
        authenticated: true,
        authEvent: 'session_restored',
        token: freshToken,
        user: sanitizePublicUser(u),
      });
    } catch (err) {
      console.error('POST /api/auth/session failed:', err);
      res.status(500).json({ error: 'Unable to verify session.' });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/logout — Revoke server-side token version & clear HttpOnly cookie
  // -------------------------------------------------------------------------
  router.post('/logout', async (req, res) => {
    if (!hasAjaxOrSameOriginCheck(req)) {
      return res.status(403).json({ error: 'Cross-origin logout blocked.' });
    }

    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
    const candidate = bearerToken.startsWith('nm1.')
      ? bearerToken
      : cookieToken.startsWith('nm1.')
        ? cookieToken
        : '';

    if (candidate) {
      const verified = verifySessionToken(candidate);
      if (verified) {
        try {
          await db
            .update(users)
            .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
            .where(
              and(
                eq(users.id, verified.userId),
                eq(users.uid, verified.uid),
                eq(users.tokenVersion, verified.tokenVersion)
              )
            );
        } catch (err) {
          console.error('POST /api/auth/logout token revocation failed:', err);
        }
      }
    }

    clearSessionCookie(req, res);
    res.json({ ok: true, authEvent: 'logout_success' });
  });

  // -------------------------------------------------------------------------
  // GET /api/auth/verify-email — Real token verification from email link
  // -------------------------------------------------------------------------
  router.get('/verify-email', async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));

    if (!rawToken || rawToken.length < 16) {
      res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>رابط غير صالح — NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:460px;background:#fff;border:1px solid #E4E6DC;border-radius:22px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:20px;">رابط التأكيد غير صالح أو منتهي</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.7;">يمكنك طلب رابط تأكيد جديد من إعدادات حسابك في NutriMind.</p>
    <a href="${escapeHtml(appUrl)}/profile" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">الانتقال إلى الإعدادات</a>
  </div>
</body></html>`);
    }

    try {
      const tokenHash = hashOpaqueToken(rawToken);
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.emailVerifyTokenHash, tokenHash))
        .limit(1);

      const u = rows[0];
      const expired =
        !u || !u.emailVerifyExpiresAt || u.emailVerifyExpiresAt.getTime() < Date.now();

      if (expired) {
        res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>انتهت صلاحية الرابط — NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:460px;background:#fff;border:1px solid #E4E6DC;border-radius:22px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:20px;">انتهت صلاحية رابط التأكيد</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.7;">يرجى طلب رابط تأكيد جديد من صفحة الإعدادات داخل NutriMind.</p>
    <a href="${escapeHtml(appUrl)}/profile" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">فتح إعدادات الحساب</a>
  </div>
</body></html>`);
      }

      await db
        .update(users)
        .set({
          emailVerified: true,
          emailVerifyTokenHash: null,
          emailVerifyExpiresAt: null,
        })
        .where(eq(users.id, u.id));

      const isAr = u.preferredLang !== 'en';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${
        isAr ? 'تم تأكيد البريد الإلكتروني — NutriMind' : 'Email Verified — NutriMind'
      }</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:480px;background:#fff;border:1px solid #D4E6D6;border-radius:24px;padding:32px;text-align:center;box-shadow:0 16px 40px -20px rgba(36,61,45,0.2);">
    <div style="width:52px;height:52px;border-radius:16px;background:#E8F4EA;color:#2E6F40;font-size:26px;line-height:52px;margin:0 auto 14px;">✓</div>
    <h1 style="margin:0 0 10px;font-size:22px;">${
      isAr ? 'تم تأكيد بريدك الإلكتروني بنجاح' : 'Email Verified Successfully'
    }</h1>
    <p style="margin:0 0 22px;font-size:14px;color:#4D5F53;line-height:1.7;">${
      isAr
        ? `شكراً ${escapeHtml(u.displayName || '')}! حسابك (${escapeHtml(u.email)}) مفعّل وجاهز الآن.`
        : `Thank you ${escapeHtml(u.displayName || '')}! Your account (${escapeHtml(u.email)}) is now verified and active.`
    }</p>
    <a href="${escapeHtml(appUrl)}/dashboard" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:13px 26px;border-radius:14px;font-weight:700;font-size:14px;">${
      isAr ? 'الانتقال إلى لوحة التحكم' : 'Go to Dashboard'
    }</a>
  </div>
</body></html>`);
    } catch (err) {
      console.error('GET /api/auth/verify-email failed:', err);
      res.status(500).send('Unable to verify email right now.');
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/verification-email — Issue & send fresh verification email
  // -------------------------------------------------------------------------
  router.post('/verification-email', requireAuth, authWriteLimiter, async (req: AuthRequest, res) => {
    try {
      const u = req.dbUser!;
      const verifyToken = generateOpaqueToken();
      await db
        .update(users)
        .set({
          emailVerifyTokenHash: verifyToken.sha256,
          emailVerifyExpiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
        })
        .where(eq(users.id, u.id));

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const verifyUrl = `${appOrigin}/api/auth/verify-email?token=${encodeURIComponent(verifyToken.raw)}`;

      const ctx = await buildEmailStatsForUserId(u.id);
      if (!ctx) {
        return res.status(404).json({ error: 'Account not found.' });
      }
      ctx.appUrl = appOrigin;
      ctx.actionUrl = verifyUrl;

      const result = await sendOrLogEmail({
        userId: u.id,
        emailType: 'email_verification',
        context: ctx,
        bypassPreferenceCheck: true,
      });

      res.json({
        sent: result.status === 'sent',
        status: result.status,
        provider: result.provider,
        errorMessage: result.errorMessage,
        fallbackToFirebaseClient: false,
      });
    } catch (err) {
      console.error('POST /api/auth/verification-email failed:', err);
      res.status(500).json({ error: 'Unable to send verification email.' });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/password-reset — Issue cryptographic reset token & send email
  // -------------------------------------------------------------------------
  router.post('/password-reset', authWriteLimiter, async (req, res) => {
    const parsed = resetRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email address required.' });
    }

    const cleanEmail = parsed.data.email.toLowerCase();
    const lang = parsed.data.lang;

    try {
      const rows = await db
        .select()
        .from(users)
        .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
        .limit(1);

      const u = rows[0];
      if (u) {
        const resetToken = generateOpaqueToken();
        await db
          .update(users)
          .set({
            passwordResetTokenHash: resetToken.sha256,
            passwordResetExpiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
          })
          .where(eq(users.id, u.id));

        await ensureNotificationPrefs(u.id);
        const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
        const resetUrl = `${appOrigin}/auth?resetToken=${encodeURIComponent(resetToken.raw)}`;

        // Await dispatch inside serverless request lifecycle so reset emails are not frozen mid-send
        try {
          const ctx = await buildEmailStatsForUserId(u.id);
          if (ctx) {
            ctx.lang = lang;
            ctx.appUrl = appOrigin;
            ctx.actionUrl = resetUrl;
            await sendOrLogEmail({
              userId: u.id,
              emailType: 'password_reset',
              context: ctx,
              bypassPreferenceCheck: true,
            });
          }
        } catch (emailErr) {
          console.error('Password reset email dispatch error:', emailErr);
        }
      }

      // Never reveal whether the email exists in the database
      res.json({ ok: true, fallbackToFirebaseClient: false });
    } catch (err) {
      console.error('POST /api/auth/password-reset failed:', err);
      res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/password-reset/confirm — Complete password reset via token
  // -------------------------------------------------------------------------
  router.post('/password-reset/confirm', authWriteLimiter, async (req, res) => {
    const parsed = resetConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Valid reset token and password (6+ characters) are required.',
        code: 'INVALID_INPUT',
      });
    }

    try {
      const tokenHash = hashOpaqueToken(parsed.data.token);
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.passwordResetTokenHash, tokenHash))
        .limit(1);

      const u = rows[0];
      if (!u || !u.passwordResetExpiresAt || u.passwordResetExpiresAt.getTime() < Date.now()) {
        return res.status(400).json({
          error: 'This password reset link is invalid or has expired.',
          code: 'RESET_TOKEN_INVALID',
        });
      }

      const newHash = hashPassword(parsed.data.newPassword);
      const nextProvider = u.authProvider === 'google' ? 'both' : u.authProvider;

      const updatedRows = await db
        .update(users)
        .set({
          passwordHash: newHash,
          authProvider: nextProvider,
          emailVerified: true, // proving inbox control via reset link
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          lastLoginAt: new Date(),
        })
        .where(eq(users.id, u.id))
        .returning();

      const updated = updatedRows[0] ?? u;
      const sessionToken = signSessionToken({
        userId: updated.id,
        uid: updated.uid,
        email: updated.email,
        tokenVersion: updated.tokenVersion ?? 1,
      });
      setSessionCookie(req, res, sessionToken);

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      buildEmailStatsForUserId(updated.id)
        .then((ctx) => {
          if (!ctx) return;
          ctx.appUrl = appOrigin;
          ctx.eventMeta = {
            timestampLabel: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
          };
          return sendOrLogEmail({
            userId: updated.id,
            emailType: 'password_changed',
            context: ctx,
            bypassPreferenceCheck: true,
          });
        })
        .catch(() => {});

      res.json({
        ok: true,
        token: sessionToken,
        user: sanitizePublicUser(updated),
      });
    } catch (err) {
      console.error('POST /api/auth/password-reset/confirm failed:', err);
      res.status(500).json({ error: 'Unable to reset password right now.' });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/change-password — Authenticated password change
  // -------------------------------------------------------------------------
  router.post('/change-password', requireAuth, authWriteLimiter, async (req: AuthRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid current and new password (6+ characters) required.' });
    }

    try {
      const uid = req.dbUser!.id;
      const rows = await db.select().from(users).where(eq(users.id, uid)).limit(1);
      const u = rows[0];
      if (!u || !u.passwordHash || !verifyPassword(parsed.data.currentPassword, u.passwordHash)) {
        return res.status(400).json({
          error:
            req.dbUser!.preferredLang === 'ar'
              ? 'كلمة المرور الحالية غير صحيحة.'
              : 'Current password is incorrect.',
          code: 'WRONG_PASSWORD',
        });
      }

      const newHash = hashPassword(parsed.data.newPassword);
      const updatedRows = await db
        .update(users)
        .set({
          passwordHash: newHash,
          tokenVersion: sql`${users.tokenVersion} + 1`,
        })
        .where(eq(users.id, uid))
        .returning();

      const updated = updatedRows[0] ?? u;
      const sessionToken = signSessionToken({
        userId: updated.id,
        uid: updated.uid,
        email: updated.email,
        tokenVersion: updated.tokenVersion ?? 1,
      });
      setSessionCookie(req, res, sessionToken);

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      buildEmailStatsForUserId(uid)
        .then((ctx) => {
          if (!ctx) return;
          ctx.appUrl = appOrigin;
          ctx.eventMeta = {
            timestampLabel: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
          };
          return sendOrLogEmail({
            userId: uid,
            emailType: 'password_changed',
            context: ctx,
            bypassPreferenceCheck: true,
          });
        })
        .catch(() => {});

      res.json({ ok: true, token: sessionToken, user: sanitizePublicUser(updated) });
    } catch (err) {
      console.error('POST /api/auth/change-password failed:', err);
      res.status(500).json({ error: 'Unable to update password right now.' });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/change-email/request — Tokenized email change verification
  // -------------------------------------------------------------------------
  router.post('/change-email/request', requireAuth, authWriteLimiter, async (req: AuthRequest, res) => {
    const parsed = requestEmailChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error:
          req.dbUser!.preferredLang === 'ar'
            ? 'يرجى إدخال بريد إلكتروني صحيح.'
            : 'Please enter a valid email address.',
      });
    }

    const uid = req.dbUser!.id;
    const isAr = req.dbUser!.preferredLang !== 'en';
    const nextEmail = parsed.data.newEmail.toLowerCase();

    try {
      const rows = await db.select().from(users).where(eq(users.id, uid)).limit(1);
      const u = rows[0];
      if (!u) return res.status(404).json({ error: 'Account not found.' });

      if (isPrimaryAdminEmail(u.email) && u.role === 'admin') {
        return res.status(403).json({
          error: isAr
            ? 'لا يمكن تغيير بريد المدير الأساسي من خلال الطلب الذاتي.'
            : 'The primary administrator email cannot be changed via self-service.',
          code: 'PRIMARY_ADMIN_PROTECTED',
        });
      }

      if (nextEmail === u.email.toLowerCase()) {
        return res.status(400).json({
          error: isAr ? 'هذا هو بريدك الإلكتروني الحالي بالفعل.' : 'This is already your current email address.',
        });
      }

      if (u.passwordHash) {
        const pw = parsed.data.currentPassword || '';
        if (!pw || !verifyPassword(pw, u.passwordHash)) {
          return res.status(400).json({
            error: isAr ? 'كلمة المرور الحالية مطلوبة وغير صحيحة.' : 'Current password is required and must match.',
          });
        }
      }

      const taken = await db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(btrim(${users.email})) = ${nextEmail}`, ne(users.id, uid)))
        .limit(1);
      if (taken.length > 0) {
        return res.status(409).json({
          error: isAr ? 'هذا البريد الإلكتروني مستخدم في حساب آخر.' : 'This email address is already associated with another account.',
        });
      }

      const token = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

      const updatedRows = await db
        .update(users)
        .set({
          pendingEmail: nextEmail,
          emailChangeTokenHash: token.sha256,
          emailChangeExpiresAt: expiresAt,
        })
        .where(eq(users.id, uid))
        .returning();

      const appOrigin = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const confirmUrl = `${appOrigin}/api/auth/change-email/confirm?token=${encodeURIComponent(token.raw)}`;
      const ctx = await buildEmailStatsForUserId(uid);
      let emailDelivery: { status: string; provider: string; errorMessage: string | null } = {
        status: 'preview',
        provider: getConfiguredEmailProvider(),
        errorMessage: null,
      };
      if (ctx) {
        ctx.appUrl = appOrigin;
        ctx.actionUrl = confirmUrl;
        ctx.eventMeta = { newEmail: nextEmail, oldEmail: u.email };
        const sentRes = await sendOrLogEmail({
          userId: uid,
          emailType: 'email_change_verification',
          context: ctx,
          bypassPreferenceCheck: true,
          recipientEmailOverride: nextEmail,
        });
        emailDelivery = {
          status: sentRes.status,
          provider: sentRes.provider,
          errorMessage: sentRes.errorMessage ?? null,
        };
      }

      res.json({
        ok: true,
        pendingEmail: nextEmail,
        user: updatedRows[0] ? sanitizePublicUser(updatedRows[0]) : req.dbUser,
        emailDelivery,
      });
    } catch (err) {
      console.error('POST /api/auth/change-email/request failed:', err);
      res.status(500).json({ error: 'Unable to initiate email change.' });
    }
  });

  router.post('/change-email/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await db
        .update(users)
        .set({
          pendingEmail: null,
          emailChangeTokenHash: null,
          emailChangeExpiresAt: null,
        })
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      res.json({ ok: true, user: updated[0] ? sanitizePublicUser(updated[0]) : req.dbUser });
    } catch (err) {
      console.error('POST /api/auth/change-email/cancel failed:', err);
      res.status(500).json({ error: 'Unable to cancel pending email change.' });
    }
  });

  router.get('/change-email/confirm', async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));

    if (!rawToken || rawToken.length < 16) {
      res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>رابط غير صالح — NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:460px;background:#fff;border:1px solid #E4E6DC;border-radius:22px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:20px;">رابط تأكيد البريد الجديد غير صالح</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.7;">يمكنك إعادة طلب تغيير البريد من إعدادات الأمان في NutriMind.</p>
    <a href="${escapeHtml(appUrl)}/profile" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">العودة إلى الإعدادات</a>
  </div>
</body></html>`);
    }

    try {
      const tokenHash = hashOpaqueToken(rawToken);
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.emailChangeTokenHash, tokenHash))
        .limit(1);

      const u = rows[0];
      const expired =
        !u ||
        !u.pendingEmail ||
        !u.emailChangeExpiresAt ||
        u.emailChangeExpiresAt.getTime() < Date.now();

      if (expired) {
        res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(`<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>انتهت صلاحية الرابط — NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:460px;background:#fff;border:1px solid #E4E6DC;border-radius:22px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:20px;">انتهت صلاحية رابط تغيير البريد</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.7;">يرجى طلب تغيير البريد الإلكتروني مجدداً من إعدادات حسابك.</p>
    <a href="${escapeHtml(appUrl)}/profile" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">الانتقال إلى الإعدادات</a>
  </div>
</body></html>`);
      }

      const nextEmail = u.pendingEmail!.toLowerCase();
      const collision = await db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(btrim(${users.email})) = ${nextEmail}`, ne(users.id, u.id)))
        .limit(1);
      if (collision.length > 0) {
        res.status(409).send('This email address is already registered to another account.');
        return;
      }

      const oldEmail = u.email;
      const updatedRows = await db
        .update(users)
        .set({
          email: nextEmail,
          emailVerified: true,
          pendingEmail: null,
          emailChangeTokenHash: null,
          emailChangeExpiresAt: null,
          tokenVersion: sql`${users.tokenVersion} + 1`,
        })
        .where(eq(users.id, u.id))
        .returning();

      const updated = updatedRows[0] ?? u;
      buildEmailStatsForUserId(updated.id)
        .then((ctx) => {
          if (!ctx) return;
          ctx.appUrl = resolvePublicEmailAppUrl(appUrl);
          ctx.eventMeta = { newEmail: nextEmail, oldEmail };
          return sendOrLogEmail({
            userId: updated.id,
            emailType: 'email_changed',
            context: ctx,
            bypassPreferenceCheck: true,
          });
        })
        .catch(() => {});

      const isAr = u.preferredLang !== 'en';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${
        isAr ? 'تم تحديث البريد الإلكتروني — NutriMind' : 'Email Address Updated — NutriMind'
      }</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:480px;background:#fff;border:1px solid #D4E6D6;border-radius:24px;padding:32px;text-align:center;box-shadow:0 16px 40px -20px rgba(36,61,45,0.2);">
    <div style="width:52px;height:52px;border-radius:16px;background:#E8F4EA;color:#2E6F40;font-size:26px;line-height:52px;margin:0 auto 14px;">✓</div>
    <h1 style="margin:0 0 10px;font-size:22px;">${
      isAr ? 'تم تحديث بريدك الإلكتروني بنجاح' : 'Email Updated Successfully'
    }</h1>
    <p style="margin:0 0 22px;font-size:14px;color:#4D5F53;line-height:1.7;">${
      isAr
        ? `تم اعتماد (${escapeHtml(nextEmail)}) كبريدك الأساسي الجديد. يرجى تسجيل الدخول به عند العودة.`
        : `Your primary email is now (${escapeHtml(nextEmail)}). Please sign in using your new email address.`
    }</p>
    <a href="${escapeHtml(appUrl)}/auth" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:13px 26px;border-radius:14px;font-weight:700;font-size:14px;">${
      isAr ? 'تسجيل الدخول بالبريد الجديد' : 'Sign In With New Email'
    }</a>
  </div>
</body></html>`);
    } catch (err) {
      console.error('GET /api/auth/change-email/confirm failed:', err);
      res.status(500).send('Unable to confirm email change right now.');
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/auth/bootstrap-primary-admin — Disabled unless ADMIN_BOOTSTRAP_SECRET is configured
  // -------------------------------------------------------------------------
  router.post('/bootstrap-primary-admin', requireAuth, authWriteLimiter, async (req: AuthRequest, res) => {
    const configuredSecret = (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim();
    if (!configuredSecret || configuredSecret.length < 24) {
      return res.status(403).json({
        error: 'Authorized admin bootstrap endpoint is disabled.',
        code: 'BOOTSTRAP_DISABLED',
      });
    }

    const suppliedSecret = String(req.headers['x-bootstrap-secret'] || '').trim();
    const expectedBuf = Buffer.from(configuredSecret, 'utf8');
    const suppliedBuf = Buffer.from(suppliedSecret, 'utf8');
    if (
      !suppliedSecret ||
      expectedBuf.length !== suppliedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, suppliedBuf)
    ) {
      await logRbacEvent({
        actorUserId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? null,
        action: 'primary_admin_bootstrap',
        outcome: 'denied',
        reason: 'INVALID_BOOTSTRAP_SECRET',
        metadata: { source: 'http' },
      });
      return res.status(403).json({ error: 'Invalid bootstrap authorization.', code: 'FORBIDDEN' });
    }

    if (!isVerifiedPrimaryAdmin(req.dbUser)) {
      await logRbacEvent({
        actorUserId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? null,
        action: 'primary_admin_bootstrap',
        outcome: 'denied',
        reason: 'CALLER_NOT_VERIFIED_PRIMARY_ADMIN',
        metadata: { source: 'http' },
      });
      return res.status(403).json({
        error: 'Only the verified primary administrator account may complete bootstrap.',
        code: 'FORBIDDEN',
      });
    }

    try {
      const result = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(781234561)`);
        const rows = await tx.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
        const target = rows[0];
        if (!target || !isVerifiedPrimaryAdmin(target)) {
          return { status: 403 as const, body: { error: 'Not authorized.', code: 'FORBIDDEN' } };
        }
        if (target.role === 'admin') {
          return {
            status: 409 as const,
            body: { error: 'Primary administrator is already initialized.', code: 'ALREADY_INITIALIZED' },
          };
        }
        const updated = await tx
          .update(users)
          .set({
            role: 'admin',
            tokenVersion: sql`${users.tokenVersion} + 1`,
          })
          .where(eq(users.id, target.id))
          .returning();

        await tx.insert(rbacAuditLogs).values({
          actorUserId: target.id,
          actorEmail: target.email,
          targetUserId: target.id,
          targetEmail: target.email,
          action: 'primary_admin_bootstrap',
          previousRole: target.role,
          newRole: 'admin',
          outcome: 'allowed',
          reason: 'AUTHORIZED_HTTP_BOOTSTRAP',
          metadata: { source: 'http' },
        });

        return {
          status: 200 as const,
          body: {
            ok: true,
            user: sanitizePublicUser(updated[0]),
            reauthRequired: true,
          },
        };
      });

      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('POST /api/auth/bootstrap-primary-admin failed:', err);
      return res.status(500).json({ error: 'Unable to complete bootstrap.' });
    }
  });

  return router;
}
