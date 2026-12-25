import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { emailIdempotencyClaims, emailLogs, notificationPreferences } from '../db/schema.ts';
import { getPrimaryAdminEmail } from './rbac.ts';
import {
  buildUnifiedEmailShell,
  EMAIL_LOGO_CID,
  formatEmailCopyHtml,
  isDirectEmailImageUrl,
  isolateLtrHtml,
  renderRegistrationWelcomeEmail,
  renderWelcomeBackEmail,
  resolveEmailLogoUrl,
  resolvePublicEmailAppUrl,
} from './emailTemplates/authEmails.ts';

const __emailFile = fileURLToPath(import.meta.url);
const __emailDir = path.dirname(__emailFile);
let cachedInlineLogoBuffer: Buffer | null | undefined;

export function loadInlineEmailLogoBuffer(): Buffer | null {
  if (cachedInlineLogoBuffer !== undefined) return cachedInlineLogoBuffer;
  const candidates = [
    path.resolve(__emailDir, '..', '..', 'public', 'email-logo.png'),
    path.resolve(__emailDir, '..', '..', 'public', 'pwa-192x192.png'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        cachedInlineLogoBuffer = fs.readFileSync(filePath);
        return cachedInlineLogoBuffer;
      }
    } catch {
      // continue to fallback candidate
    }
  }
  cachedInlineLogoBuffer = null;
  return null;
}

/**
 * Rewrites NutriMind brand logo <img> src attributes to `cid:nutrimind-logo`
 * right before handing HTML to Resend/SMTP so the real PNG renders instantly
 * in Gmail, Apple Mail, and Outlook with zero dependence on external hosts
 * (also heals retries of legacy rows that stored broken webpage links like ibb.co).
 */
export function prepareEmailHtmlForDelivery(htmlBody: string): {
  html: string;
  hasInlineLogo: boolean;
} {
  const logoBuf = loadInlineEmailLogoBuffer();
  if (!logoBuf) {
    return { html: htmlBody, hasInlineLogo: false };
  }
  let replaced = false;
  const updated = htmlBody.replace(
    /(<img\b[^>]*\bsrc=")([^"]+)("[^>]*\balt="NutriMind"[^>]*>)/gi,
    (_full, prefix: string, src: string, suffix: string) => {
      const isNutriMindLogo =
        src.includes('/email-logo.png') ||
        src.includes('/pwa-192x192.png') ||
        src.includes('ibb.co/') ||
        src === resolveEmailLogoUrl();
      if (isNutriMindLogo) {
        replaced = true;
        return `${prefix}cid:${EMAIL_LOGO_CID}${suffix}`;
      }
      return _full;
    }
  );
  return { html: updated, hasInlineLogo: replaced };
}

export type EmailTemplateType =
  | 'welcome'
  | 'welcome_back'
  | 'email_verification'
  | 'password_reset'
  | 'password_changed'
  | 'login_security_alert'
  | 'email_changed'
  | 'email_change_verification'
  | 'daily_summary'
  | 'weekly_summary'
  | 'hydration_reminder'
  | 'meal_reminder'
  | 'goal_progress'
  | 'platform_update'
  | 'test_digest';

export type EmailCategory = 'security' | 'account' | 'reminders' | 'updates';

export interface EmailStatsContext {
  userId?: number;
  displayName: string;
  email: string;
  emailVerified?: boolean;
  lang: 'ar' | 'en';
  dailyCalorieGoal: number;
  caloriesConsumed: number;
  proteinG: number;
  proteinGoalG: number;
  carbsG: number;
  fatsG: number;
  waterMl: number;
  waterGoalMl: number;
  activityMinutesToday: number;
  activityMinutesWeek: number;
  habitsCompletedToday: number;
  habitsTotal: number;
  streakDays: number;
  appUrl?: string;
  actionUrl?: string;
  eventMeta?: {
    ipHint?: string;
    deviceHint?: string;
    timestampLabel?: string;
    newEmail?: string;
    oldEmail?: string;
    updateTitleAr?: string;
    updateTitleEn?: string;
    updateSummaryAr?: string;
    updateSummaryEn?: string;
  };
}

let fallbackEphemeralSecret: string | null = null;

function getUnsubscribeSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!fallbackEphemeralSecret) {
    fallbackEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackEphemeralSecret;
}

export function getTemplateCategory(type: EmailTemplateType): EmailCategory {
  switch (type) {
    case 'email_verification':
    case 'password_reset':
    case 'password_changed':
    case 'login_security_alert':
    case 'email_changed':
    case 'email_change_verification':
      return 'security';
    case 'welcome':
    case 'welcome_back':
      return 'account';
    case 'platform_update':
      return 'updates';
    default:
      return 'reminders';
  }
}

/**
 * Security-only email types that remain active when optional outbound emails
 * are paused (ENABLE_OPTIONAL_EMAILS !== 'true'). All other welcome, login,
 * reminder, digest, and marketing emails move into instant in-app notifications.
 */
export const SECURITY_ONLY_EMAIL_TYPES: ReadonlySet<EmailTemplateType> = new Set([
  'password_reset',
  'password_changed',
  'email_changed',
  'email_change_verification',
]);

export function isOptionalEmailEnabled(): boolean {
  const flag = (process.env.ENABLE_OPTIONAL_EMAILS || '').trim().toLowerCase();
  return flag === 'true' || flag === '1';
}

export function isEmailTypePaused(type: EmailTemplateType): boolean {
  if (isOptionalEmailEnabled()) return false;
  return !SECURITY_ONLY_EMAIL_TYPES.has(type);
}

export function resolveSmtpConfig(): {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  pass: string;
  isGmail: boolean;
} | null {
  const user = (process.env.SMTP_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || '';
  const trimmedPass = rawPass.trim();
  if (!user || !trimmedPass) return null;

  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const isGmail =
    host.toLowerCase() === 'smtp.gmail.com' ||
    host.toLowerCase() === 'smtp.googlemail.com';
  // Google displays 16-char App Passwords grouped with spaces; strip whitespace safely for Gmail.
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : trimmedPass;
  const defaultPort = isGmail ? 465 : 587;
  const parsedPort = Number(process.env.SMTP_PORT || defaultPort);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : defaultPort;
  const secure = port === 465;
  const requireTLS = port === 587;

  return { host, port, secure, requireTLS, user, pass, isGmail };
}

export function getConfiguredEmailProvider(): 'smtp' | 'preview_only' {
  return resolveSmtpConfig() ? 'smtp' : 'preview_only';
}

const ASCII_EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

export function resolveSafeFromAddress(): string {
  const raw = (process.env.SMTP_FROM || '')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  const smtpUser = (process.env.SMTP_USER || '').trim();

  if (raw) {
    const match = raw.match(ASCII_EMAIL_RE);
    if (match) {
      const email = match[0];
      const isCleanAscii = /^[\x20-\x7E]+$/.test(raw);
      if (isCleanAscii && (raw === email || /^[^<>"]+<[^>]+>$/.test(raw))) {
        return raw;
      }
      return `NutriMind Team <${email}>`;
    }
  }

  const userMatch = smtpUser.match(ASCII_EMAIL_RE);
  if (userMatch) {
    return `NutriMind Team <${userMatch[0]}>`;
  }
  return '';
}

export function resolveSafeReplyTo(): string | undefined {
  const raw = (process.env.EMAIL_REPLY_TO || '')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  if (!raw) return undefined;
  const match = raw.match(ASCII_EMAIL_RE);
  return match ? match[0] : undefined;
}

export function resolveContactOwnerEmail(): string | undefined {
  const raw = (
    process.env.CONTACT_OWNER_EMAIL ||
    process.env.OWNER_EMAIL ||
    getPrimaryAdminEmail() ||
    ''
  )
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  if (!raw) return undefined;
  const match = raw.match(ASCII_EMAIL_RE);
  return match ? match[0].toLowerCase() : undefined;
}

export function getEmailSenderDomain(): string {
  const from = resolveSafeFromAddress();
  const match = from.match(ASCII_EMAIL_RE);
  if (!match) return '';
  const atIdx = match[0].lastIndexOf('@');
  return atIdx >= 0 ? match[0].slice(atIdx + 1).toLowerCase() : '';
}

export function isSandboxEmailSender(): boolean {
  const smtp = resolveSmtpConfig();
  const fromDomain = getEmailSenderDomain();
  return (
    Boolean(smtp?.host.toLowerCase().includes('resend.com')) ||
    Boolean(smtp?.user.toLowerCase() === 'resend') ||
    fromDomain === 'resend.dev'
  );
}

export function getEmailConfigSummary() {
  const provider = getConfiguredEmailProvider();
  const smtp = resolveSmtpConfig();
  const replyTo = resolveSafeReplyTo() || '';
  const from = resolveSafeFromAddress();
  const fromDomain = getEmailSenderDomain();
  const rawLogoEnv = (process.env.EMAIL_LOGO_URL || '').trim();
  const inlineLogoReady = loadInlineEmailLogoBuffer() !== null;
  const isSandboxSender = isSandboxEmailSender();
  return {
    provider,
    liveDeliveryEnabled: provider === 'smtp',
    smtpHost: smtp?.host ?? '',
    smtpPort: smtp?.port ?? 0,
    replyToConfigured: replyTo.length > 0,
    fromConfigured: from.length > 0,
    fromDomain,
    isSandboxSender,
    webhookConfigured: false,
    publicAppUrl: resolvePublicEmailAppUrl(),
    logoUrl: resolveEmailLogoUrl(),
    inlineLogoCidEnabled: inlineLogoReady,
    ignoredInvalidLogoEnv: rawLogoEnv.length > 0 && !isDirectEmailImageUrl(rawLogoEnv),
    welcomeBackCooldownHours: getWelcomeBackCooldownHours(),
    optionalEmailsEnabled: isOptionalEmailEnabled(),
    emailPauseMode: isOptionalEmailEnabled() ? 'all_enabled' : 'security_only',
  };
}

export function resolveSafeAppUrl(explicitUrl?: string): string {
  return resolvePublicEmailAppUrl(explicitUrl);
}

function sanitizeProviderErrorMessage(raw: string): string {
  return String(raw || '')
    .replace(/re_[a-zA-Z0-9_]{12,}/g, 're_[redacted]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function signUnsubscribeToken(params: {
  userId: number;
  category: Exclude<EmailCategory, 'security'>;
  lang: 'ar' | 'en';
}): string {
  const payload = {
    uid: params.userId,
    cat: params.category,
    lang: params.lang,
    exp: Date.now() + 90 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): {
  userId: number;
  category: Exclude<EmailCategory, 'security'>;
  lang: 'ar' | 'en';
} | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: unknown;
      cat?: unknown;
      lang?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.uid !== 'number' ||
      !Number.isInteger(parsed.uid) ||
      parsed.uid <= 0 ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp ||
      (parsed.cat !== 'account' && parsed.cat !== 'reminders' && parsed.cat !== 'updates')
    ) {
      return null;
    }
    return {
      userId: parsed.uid,
      category: parsed.cat,
      lang: parsed.lang === 'en' ? 'en' : 'ar',
    };
  } catch {
    return null;
  }
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractFirstName(displayName: string, isAr: boolean): string {
  const clean = (displayName || '').trim();
  if (!clean) return isAr ? 'صديق NutriMind' : 'there';
  const first = clean.split(/\s+/)[0];
  return first || clean;
}

function sanitizeHref(url: string, fallback: string): string {
  const trimmed = String(url || '').trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return fallback;
}

function buildEmailLayout(params: {
  lang: 'ar' | 'en';
  category: EmailCategory;
  preheader: string;
  badge: string;
  heading: string;
  headingHtml?: string;
  intro: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
  appUrl: string;
  unsubscribeUrl?: string;
}): string {
  const isAr = params.lang === 'ar';
  const safeCtaUrl = sanitizeHref(params.ctaUrl, params.appUrl);
  const prefsUrl = `${params.appUrl}/notifications`;
  const isSecurity = params.category === 'security';
  const footerNoticeHtml = isSecurity
    ? isAr
      ? `أُرسلت هذه الرسالة الأمنية الضرورية لحماية حسابك في ${isolateLtrHtml('NutriMind')}. إذا لم تقم بهذا الإجراء، يرجى تحديث كلمة المرور فوراً.`
      : 'This essential security notification was sent to protect your NutriMind account. If this was not you, update your password immediately.'
    : isAr
      ? 'هذه الرسالة تدعم تنظيم التغذية والعافية ولا تُعد استشارة طبية.'
      : 'This email supports daily nutrition & wellness tracking and is not medical advice.';

  return buildUnifiedEmailShell({
    lang: params.lang,
    preheader: params.preheader,
    eyebrow: params.badge,
    plainTitle: params.heading,
    headingHtml: params.headingHtml ?? formatEmailCopyHtml(params.heading, isAr),
    supportingLead: undefined,
    bodyHtml: `
      <p style="margin:0 0 18px;font-size:15px;line-height:1.8;text-align:center;">
        ${formatEmailCopyHtml(params.intro, isAr)}
      </p>
      <div style="text-align:${isAr ? 'right' : 'left'};">
        ${params.bodyHtml}
      </div>`,
    ctaLabel: params.ctaLabel,
    ctaUrl: safeCtaUrl,
    closingLead: isAr ? 'نتمنى لك دوام الصحة والعافية،' : 'Wishing you steady wellness,',
    closingSignature: isAr ? 'فريق NutriMind' : 'The NutriMind Team',
    footerTagline: params.footerNote,
    footerNoticeHtml,
    logoUrl: resolveEmailLogoUrl(params.appUrl),
    prefsUrl,
    unsubscribeUrl: !isSecurity ? params.unsubscribeUrl : undefined,
    contentAlign: 'center',
    maxWidthPx: 580,
  });
}

export function renderEmailTemplate(
  type: EmailTemplateType,
  ctx: EmailStatsContext
): { subject: string; htmlBody: string; textBody: string; category: EmailCategory; unsubscribeUrl?: string } {
  const isAr = ctx.lang === 'ar';
  const category = getTemplateCategory(type);
  const firstName = extractFirstName(ctx.displayName, isAr);
  const safeFirstName = escapeHtml(firstName);
  const appUrl = resolvePublicEmailAppUrl(ctx.appUrl);
  const waterPct = Math.min(100, Math.round((ctx.waterMl / Math.max(1, ctx.waterGoalMl)) * 100));
  const calPct = Math.min(100, Math.round((ctx.caloriesConsumed / Math.max(1, ctx.dailyCalorieGoal)) * 100));

  let unsubscribeUrl: string | undefined;
  if (category !== 'security' && ctx.userId) {
    const token = signUnsubscribeToken({
      userId: ctx.userId,
      category,
      lang: ctx.lang,
    });
    unsubscribeUrl = `${appUrl}/api/emails/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  if (type === 'email_verification') {
    const verifyUrl = sanitizeHref(ctx.actionUrl || `${appUrl}/profile`, `${appUrl}/profile`);
    const subject = isAr
      ? 'تأكيد بريدك الإلكتروني — NutriMind'
      : 'Verify Your Email Address — NutriMind';
    const bodyHtml = `
      <div class="nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:16px;padding:18px;">
        <div class="nm-panel-title" style="font-size:14px;font-weight:700;color:#243D2D;margin-bottom:8px;">
          ${isAr ? 'خطوة سريعة لحماية حسابك' : 'Quick step to verify your account'}
        </div>
        <p class="nm-body" style="margin:0;font-size:13.5px;line-height:1.75;color:#3F5246;">
          ${isAr
            ? `اضغط على الزر أدناه لتأكيد عنوان بريدك الإلكتروني (${isolateLtrHtml(ctx.email)}) وتفعيل كافة مزايا الأمان والتقارير في ${isolateLtrHtml('NutriMind')}. الرابط صالح لمدة ٢٤ ساعة ويُستخدم لمرة واحدة فقط.`
            : `Confirm your email address (${escapeHtml(ctx.email)}) below so we can keep your NutriMind account secure and verified. This one-time link expires in 24 hours.`}
        </p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'أكّد بريدك الإلكتروني لبدء استخدام NutriMind بأمان' : 'Verify your email address for NutriMind',
      badge: isAr ? 'تأكيد البريد الإلكتروني' : 'Email Verification',
      heading: isAr ? `مرحباً ${firstName}` : `Hi ${firstName}`,
      headingHtml: isAr ? `مرحباً ${isolateLtrHtml(firstName)}` : `Hi ${safeFirstName}`,
      intro: isAr
        ? 'نحتاج فقط لتأكيد ملكيتك لهذا البريد الإلكتروني لضمان وصول تنبيهات الأمان وتقاريرك بنجاح.'
        : 'Please confirm that this email address belongs to you so your account remains protected.',
      bodyHtml,
      ctaLabel: isAr ? 'تأكيد البريد الإلكتروني' : 'Verify Email Address',
      ctaUrl: verifyUrl,
      footerNote: isAr ? 'إذا لم تنشئ هذا الحساب، يمكنك تجاهل هذه الرسالة بأمان.' : 'If you did not create this account, you can safely ignore this message.',
      appUrl,
    });
    const textBody = isAr
      ? `مرحباً ${firstName} — أكّد بريدك الإلكتروني في NutriMind (صالح لمدة 24 ساعة ولمرة واحدة): ${verifyUrl}`
      : `Hi ${firstName} — Verify your NutriMind email (one-time link, expires in 24 hours): ${verifyUrl}`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'password_reset') {
    const resetUrl = sanitizeHref(ctx.actionUrl || `${appUrl}/auth`, `${appUrl}/auth`);
    const subject = isAr
      ? 'طلب إعادة تعيين كلمة المرور — NutriMind'
      : 'Reset Your NutriMind Password';
    const bodyHtml = `
      <div class="nm-panel-warm" style="background:#FAF6EE;border:1px solid #EADDC2;border-radius:16px;padding:18px;">
        <div class="nm-panel-title" style="font-size:14px;font-weight:700;color:#243D2D;margin-bottom:8px;">
          ${isAr ? 'رابط آمن ومحدود المدة' : 'Secure Time-Limited Reset Link'}
        </div>
        <p class="nm-body" style="margin:0;font-size:13.5px;line-height:1.75;color:#4D5F53;">
          ${isAr
            ? 'تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك. لن تتغير كلمة المرور الحالية ما لم تستخدم الرابط أدناه. ينتهي الرابط خلال ساعة واحدة ويُستخدم لمرة واحدة فقط.'
            : 'We received a request to reset your password. Your current password remains unchanged unless you complete the reset below. This one-time link expires in 1 hour.'}
        </p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'رابط إعادة تعيين كلمة المرور لحساب NutriMind' : 'Password reset instructions for NutriMind',
      badge: isAr ? 'أمان الحساب' : 'Account Security',
      heading: isAr ? 'إعادة تعيين كلمة المرور' : 'Password Reset Request',
      intro: isAr
        ? `مرحباً ${firstName}، استخدم الزر الآمن أدناه لاختيار كلمة مرور جديدة وقوية لحسابك.`
        : `Hi ${firstName}, use the secure button below to choose a new password for your NutriMind account.`,
      bodyHtml,
      ctaLabel: isAr ? 'تعيين كلمة مرور جديدة' : 'Reset Password',
      ctaUrl: resetUrl,
      footerNote: isAr ? 'إذا لم تطلب تغيير كلمة المرور، تجاهل هذه الرسالة ولا تشارك الرابط.' : 'If you did not request a password reset, ignore this email and do not share the link.',
      appUrl,
    });
    const textBody = isAr
      ? `مرحباً ${firstName} — لإعادة تعيين كلمة مرور NutriMind (صالح لمدة ساعة واحدة ولمرة واحدة): ${resetUrl}`
      : `Hi ${firstName} — Reset your NutriMind password (one-time link, expires in 1 hour): ${resetUrl}`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'password_changed') {
    const timeStr = ctx.eventMeta?.timestampLabel || new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const subject = isAr
      ? 'تنبيه أمني: تم تغيير كلمة المرور — NutriMind'
      : 'Security Alert: Your Password Was Changed — NutriMind';
    const bodyHtml = `
      <div class="nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:16px;padding:18px;">
        <div class="nm-stat-accent" style="font-size:13.5px;color:#3D7148;font-weight:700;margin-bottom:6px;">
          ${isAr ? 'تحديث كلمة المرور بنجاح' : 'Password Updated Successfully'}
        </div>
        <p class="nm-body" style="margin:0;font-size:13.5px;line-height:1.75;color:#3F5246;">
          ${isAr
            ? `تم تحديث كلمة مرور حسابك (${isolateLtrHtml(ctx.email)}) بتاريخ ${isolateLtrHtml(timeStr)}.`
            : `Your account password (${escapeHtml(ctx.email)}) was changed at ${escapeHtml(timeStr)}.`}
        </p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'تم تحديث كلمة المرور لحسابك في NutriMind' : 'Your NutriMind password was updated',
      badge: isAr ? 'إشعار أمني' : 'Security Alert',
      heading: isAr ? 'تم تغيير كلمة المرور' : 'Password Changed',
      intro: isAr
        ? `مرحباً ${firstName}، نؤكد لك نجاح تحديث كلمة المرور الخاصة بحسابك.`
        : `Hi ${firstName}, this is a confirmation that your NutriMind account password was updated.`,
      bodyHtml,
      ctaLabel: isAr ? 'مراجعة أمان الحساب' : 'Review Account Security',
      ctaUrl: `${appUrl}/profile`,
      footerNote: isAr ? 'إذا لم تقم بهذا التغيير، يرجى إعادة تعيين كلمة المرور فوراً.' : 'If you did not make this change, reset your password immediately.',
      appUrl,
    });
    const textBody = isAr
      ? `تنبيه أمني — تم تغيير كلمة مرور حساب NutriMind (${ctx.email}) في ${timeStr}.`
      : `Security Alert — Your NutriMind password (${ctx.email}) was changed at ${timeStr}.`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'login_security_alert') {
    const timeStr = ctx.eventMeta?.timestampLabel || new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const deviceHint = ctx.eventMeta?.deviceHint || (isAr ? 'متصفح ويب' : 'Web Browser');
    const subject = isAr
      ? 'تنبيه أمني: تسجيل دخول من جهاز جديد — NutriMind'
      : 'Security Alert: New Device Sign-In — NutriMind';
    const bodyHtml = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:16px;">
        <tr>
          <td class="nm-body" style="padding:16px 18px;font-size:13.5px;line-height:1.95;color:#3F5246;">
            <div><strong class="nm-panel-title" style="color:#243D2D;">${isAr ? 'الحساب:' : 'Account:'}</strong> ${isolateLtrHtml(ctx.email)}</div>
            <div><strong class="nm-panel-title" style="color:#243D2D;">${isAr ? 'الجهاز / المتصفح:' : 'Device / Browser:'}</strong> ${isolateLtrHtml(deviceHint)}</div>
            <div><strong class="nm-panel-title" style="color:#243D2D;">${isAr ? 'الوقت:' : 'Time:'}</strong> ${isolateLtrHtml(timeStr)}</div>
          </td>
        </tr>
      </table>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr
        ? 'تم رصد تسجيل دخول جديد لحسابك في NutriMind'
        : 'A new sign-in was detected on your NutriMind account',
      badge: isAr ? 'تنبيه أمني' : 'Security Alert',
      heading: isAr ? 'تسجيل دخول من جهاز جديد' : 'New Device Sign-In',
      intro: isAr
        ? `مرحباً ${firstName}، تم تسجيل دخول جديد إلى حسابك في NutriMind من الجهاز الموضح أدناه.`
        : `Hi ${firstName}, a new sign-in to your NutriMind account was detected from the device below.`,
      bodyHtml,
      ctaLabel: isAr ? 'مراجعة أمان الحساب' : 'Review Account Security',
      ctaUrl: `${appUrl}/profile`,
      footerNote: isAr
        ? 'إذا كنت أنت من سجّل الدخول، لا يلزمك اتخاذ أي إجراء.'
        : 'If this was you, no action is needed.',
      appUrl,
    });
    const textBody = isAr
      ? `تنبيه أمني — تم تسجيل دخول جديد إلى حساب NutriMind (${ctx.email}) عبر ${deviceHint} في ${timeStr}.\nإذا لم تقم بذلك، قم بتأمين حسابك فوراً: ${appUrl}/profile`
      : `Security Alert — A new sign-in to your NutriMind account (${ctx.email}) occurred via ${deviceHint} at ${timeStr}.\nIf this was not you, secure your account immediately: ${appUrl}/profile`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'email_changed') {
    const newEmail = ctx.eventMeta?.newEmail || ctx.email;
    const subject = isAr
      ? 'تم تحديث البريد الإلكتروني للحساب — NutriMind'
      : 'Your NutriMind Account Email Was Updated';
    const bodyHtml = `
      <div class="nm-panel-warm nm-body" style="background:#FAF6EE;border:1px solid #EADDC2;border-radius:16px;padding:18px;font-size:13.5px;line-height:1.75;color:#3F5246;">
        ${isAr
          ? `تم تحديث البريد الإلكتروني المرتبط بحسابك إلى: <strong class="nm-panel-title" style="color:#243D2D;">${isolateLtrHtml(newEmail)}</strong>.`
          : `The primary email associated with your NutriMind account was updated to: <strong class="nm-panel-title" style="color:#243D2D;">${escapeHtml(newEmail)}</strong>.`}
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'تحديث البريد الإلكتروني لحسابك' : 'Account email address updated',
      badge: isAr ? 'إشعار أمني' : 'Security Alert',
      heading: isAr ? 'تحديث البريد الإلكتروني' : 'Account Email Updated',
      intro: isAr
        ? `مرحباً ${firstName}، نحيطك علماً بتحديث عنوان البريد الإلكتروني لحسابك.`
        : `Hi ${firstName}, this confirms that your account email address was changed.`,
      bodyHtml,
      ctaLabel: isAr ? 'مراجعة الحساب' : 'Review Account',
      ctaUrl: `${appUrl}/profile`,
      footerNote: isAr ? 'تواصل مع الأمان فوراً إذا لم تطلب هذا التغيير.' : 'If you did not authorize this update, secure your account immediately.',
      appUrl,
    });
    const textBody = isAr
      ? `تم تحديث البريد الإلكتروني لحساب NutriMind إلى ${newEmail}.`
      : `Your NutriMind account email was updated to ${newEmail}.`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'email_change_verification') {
    const newEmail = ctx.eventMeta?.newEmail || ctx.email;
    const confirmUrl = sanitizeHref(ctx.actionUrl || `${appUrl}/profile`, `${appUrl}/profile`);
    const subject = isAr
      ? 'تأكيد تغيير البريد الإلكتروني — NutriMind'
      : 'Confirm Your New Email Address — NutriMind';
    const bodyHtml = `
      <div class="nm-panel-warm" style="background:#FAF6EE;border:1px solid #EADDC2;border-radius:16px;padding:18px;">
        <div class="nm-panel-title" style="font-size:14px;font-weight:700;color:#243D2D;margin-bottom:8px;">
          ${isAr ? 'طلب تحديث البريد الإلكتروني' : 'Email Address Update Request'}
        </div>
        <p class="nm-body" style="margin:0;font-size:13.5px;line-height:1.75;color:#4D5F53;">
          ${isAr
            ? `اضغط على الزر أدناه لتأكيد اعتماد <strong class="nm-panel-title" style="color:#243D2D;">${isolateLtrHtml(newEmail)}</strong> كبريد إلكتروني أساسي جديد لحسابك في ${isolateLtrHtml('NutriMind')}.`
            : `Click the button below to confirm <strong class="nm-panel-title" style="color:#243D2D;">${escapeHtml(newEmail)}</strong> as the new primary email address for your NutriMind account.`}
        </p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'أكّد عنوان بريدك الإلكتروني الجديد في NutriMind' : 'Confirm your new NutriMind email address',
      badge: isAr ? 'أمان الحساب' : 'Account Security',
      heading: isAr ? 'تأكيد البريد الإلكتروني الجديد' : 'Confirm Your New Email',
      intro: isAr
        ? `مرحباً ${firstName}، تلقّينا طلباً لتغيير البريد الإلكتروني المرتبط بحسابك. لن يتم التغيير حتى تضغط على زر التأكيد أدناه.`
        : `Hi ${firstName}, we received a request to change your account email address. No change takes effect until you confirm below.`,
      bodyHtml,
      ctaLabel: isAr ? 'تأكيد البريد الجديد' : 'Confirm New Email',
      ctaUrl: confirmUrl,
      footerNote: isAr
        ? 'إذا لم تطلب تغيير البريد الإلكتروني، يمكنك تجاهل هذه الرسالة بأمان.'
        : 'If you did not request an email change, you can safely ignore this message.',
      appUrl,
    });
    const textBody = isAr
      ? `مرحباً ${firstName} — لتأكيد تغيير بريدك الإلكتروني إلى ${newEmail} افتح الرابط: ${confirmUrl}`
      : `Hi ${firstName} — Confirm changing your NutriMind email to ${newEmail}: ${confirmUrl}`;
    return { subject, htmlBody, textBody, category };
  }

  if (type === 'welcome') {
    const publicBaseUrl = resolvePublicEmailAppUrl(ctx.appUrl);
    const rendered = renderRegistrationWelcomeEmail({
      lang: ctx.lang,
      displayName: ctx.displayName,
      emailVerified: ctx.emailVerified,
      appUrl: publicBaseUrl,
      unsubscribeUrl,
    });
    return { ...rendered, category, unsubscribeUrl };
  }

  if (type === 'welcome_back') {
    const publicBaseUrl = resolvePublicEmailAppUrl(ctx.appUrl);
    const rendered = renderWelcomeBackEmail({
      lang: ctx.lang,
      displayName: ctx.displayName,
      emailVerified: ctx.emailVerified,
      appUrl: publicBaseUrl,
      unsubscribeUrl,
    });
    return { ...rendered, category, unsubscribeUrl };
  }

  if (type === 'hydration_reminder') {
    const remainingWater = Math.max(0, ctx.waterGoalMl - ctx.waterMl);
    const subject = isAr
      ? 'تذكير لطيف بشرب الماء وتجديد نشاطك — NutriMind'
      : 'Gentle Hydration & Balanced Nutrition Check-in — NutriMind';
    const bodyHtml = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:16px;">
        <tr>
          <td style="padding:18px;text-align:center;">
            <div class="nm-stat-accent" style="font-size:13px;color:#3D7148;font-weight:700;margin-bottom:6px;">
              ${isAr ? 'حالة شرب الماء اليوم' : 'Today’s Hydration Status'}
            </div>
            <div dir="ltr" class="nm-stat-value" style="font-size:26px;font-weight:800;color:#243D2D;">
              ${ctx.waterMl} / ${ctx.waterGoalMl} ml <span class="nm-stat-accent" style="font-size:14px;color:#3D7148;">(${waterPct}%)</span>
            </div>
            <div class="nm-body" style="font-size:13.5px;color:#4D5F53;margin-top:8px;line-height:1.7;">
              ${
                remainingWater > 0
                  ? isAr
                    ? `تبقّى لك ${remainingWater} مل لتحقيق هدفك اليومي. كوب ماء الآن يساعد على التركيز والشبع المتوازن.`
                    : `${remainingWater} ml remaining for today’s goal. A glass of water now supports focus and steady energy.`
                  : isAr
                    ? 'رائع! حققت هدفك اليومي لشرب الماء. استمر بالحفاظ على هذا الإيقاع.'
                    : 'Great job! You reached your daily hydration target.'
              }
            </div>
          </td>
        </tr>
      </table>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'حان وقت كوب ماء منعش' : 'Time for a refreshing glass of water',
      badge: isAr ? 'تذكير شرب الماء' : 'Hydration Reminder',
      heading: isAr ? `مرحباً ${firstName}` : `Hi ${firstName}`,
      headingHtml: isAr ? `مرحباً ${isolateLtrHtml(firstName)}` : `Hi ${safeFirstName}`,
      intro: isAr
        ? 'الترطيب المنتظم طوال اليوم يحافظ على نشاطك ويساعدك على التمييز بين الجوع الحقيقي والعطش.'
        : 'Steady hydration throughout the day supports energy, focus, and mindful eating.',
      bodyHtml,
      ctaLabel: isAr ? 'سجّل كوب ماء الآن' : 'Log Water Intake',
      ctaUrl: `${appUrl}/dashboard`,
      footerNote: isAr ? 'خطوة بسيطة تصنع فرقاً كبيراً.' : 'Small steady steps build lasting health.',
      appUrl,
      unsubscribeUrl,
    });
    const textBody = isAr
      ? `تذكير شرب الماء — NutriMind\nشربت اليوم ${ctx.waterMl} من أصل ${ctx.waterGoalMl} مل (${waterPct}%).`
      : `Hydration Reminder — NutriMind\nToday: ${ctx.waterMl} / ${ctx.waterGoalMl} ml (${waterPct}%).`;
    return { subject, htmlBody, textBody, category, unsubscribeUrl };
  }

  if (type === 'meal_reminder') {
    const subject = isAr
      ? 'تذكير بوجبتك الصحية المتوازنة — NutriMind'
      : 'Healthy Meal & Protein Balance Reminder — NutriMind';
    const bodyHtml = `
      <div class="nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:16px;padding:18px;">
        <div class="nm-panel-title" style="font-size:14px;font-weight:700;color:#243D2D;margin-bottom:8px;">
          ${isAr ? 'ملخصك الغذائي حتى الآن:' : 'Your Nutrition Snapshot Today:'}
        </div>
        <p class="nm-body" style="margin:0;font-size:14px;line-height:1.85;color:#3F5246;">
          ${isAr
            ? `السعرات المسجلة: <strong class="nm-panel-title">${Math.round(ctx.caloriesConsumed)}</strong> من <strong class="nm-panel-title">${ctx.dailyCalorieGoal}</strong> سعرة &nbsp;•&nbsp; البروتين: ${isolateLtrHtml(`${Math.round(ctx.proteinG)}g / ${ctx.proteinGoalG}g`)}`
            : `Logged Calories: <strong class="nm-panel-title">${Math.round(ctx.caloriesConsumed)}</strong> / <strong class="nm-panel-title">${ctx.dailyCalorieGoal}</strong> kcal • Protein: <strong class="nm-panel-title">${Math.round(ctx.proteinG)}g</strong> / ${ctx.proteinGoalG}g`}
        </p>
        <p class="nm-muted" style="margin:10px 0 0;font-size:13px;color:#55685B;line-height:1.65;">
          ${isAr
            ? 'نصيحة الطبق المتوازن: اجمع بين مصدر بروتين مشبع، خضراوات غنية بالألياف، وكربوهيدرات معقدة.'
            : 'Balanced Plate Tip: Combine quality protein, colorful fiber-rich vegetables, and whole-food carbs.'}
        </p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'حافظ على توازن وجبتك القادمة' : 'Keep your next meal balanced',
      badge: isAr ? 'تذكير الوجبات الصحية' : 'Healthy Meal Reminder',
      heading: isAr ? `مرحباً ${firstName}` : `Hi ${firstName}`,
      headingHtml: isAr ? `مرحباً ${isolateLtrHtml(firstName)}` : `Hi ${safeFirstName}`,
      intro: isAr
        ? 'تناول وجباتك بانتظام يساعدك على تجنب الجوع المفاجئ والحفاظ على هدفك.'
        : 'Steady meal timing helps prevent sudden cravings and supports your daily nutrition goal.',
      bodyHtml,
      ctaLabel: isAr ? 'سجّل وجبتك أو اختر وصفة' : 'Log Meal or Browse Recipes',
      ctaUrl: `${appUrl}/meals`,
      footerNote: isAr ? 'الاستمرارية أهم من المثالية.' : 'Consistency matters more than perfection.',
      appUrl,
      unsubscribeUrl,
    });
    const textBody = isAr
      ? `تذكير الوجبات الصحية — NutriMind\nالسعرات: ${Math.round(ctx.caloriesConsumed)} / ${ctx.dailyCalorieGoal} • البروتين: ${Math.round(ctx.proteinG)}g`
      : `Healthy Meal Reminder — NutriMind\nCalories: ${Math.round(ctx.caloriesConsumed)} / ${ctx.dailyCalorieGoal} • Protein: ${Math.round(ctx.proteinG)}g`;
    return { subject, htmlBody, textBody, category, unsubscribeUrl };
  }

  if (type === 'goal_progress') {
    const subject = isAr
      ? `إنجاز رائع يا ${firstName} — تقدمك نحو هدفك الصحي`
      : `Great Momentum, ${firstName} — Your NutriMind Goal Progress`;
    const bodyHtml = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px;">
        <tr>
          <td width="50%" class="nm-stack nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:14px;padding:14px;text-align:center;">
            <div class="nm-stat-label" style="font-size:12px;color:#4D5F53;">${isAr ? 'أيام الاستمرارية' : 'Active Rhythm'}</div>
            <div class="nm-stat-value" style="font-size:22px;font-weight:800;color:#243D2D;margin-top:4px;">${ctx.streakDays} ${isAr ? 'يوم' : 'days'}</div>
          </td>
          <td width="50%" class="nm-stack nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:14px;padding:14px;text-align:center;">
            <div class="nm-stat-label" style="font-size:12px;color:#4D5F53;">${isAr ? 'العادات المكتملة اليوم' : 'Habits Completed'}</div>
            <div dir="ltr" class="nm-stat-accent" style="font-size:22px;font-weight:800;color:#3D7148;margin-top:4px;">${ctx.habitsCompletedToday} / ${ctx.habitsTotal}</div>
          </td>
        </tr>
      </table>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'تابع إنجازاتك وتقدمك نحو هدفك' : 'See your latest goal progress in NutriMind',
      badge: isAr ? 'تحديث الأهداف' : 'Goal Progress',
      heading: isAr ? `تقدم ممتاز يا ${firstName}` : `Keep Going, ${firstName}`,
      headingHtml: isAr ? `تقدم ممتاز يا ${isolateLtrHtml(firstName)}` : `Keep Going, ${safeFirstName}`,
      intro: isAr
        ? 'كل يوم تلتزم فيه بخطوات صغيرة يبني فارقاً كبيراً على المدى الطويل. إليك ملخص زخمك الحالي.'
        : 'Small steady wins compound every week. Here is a quick snapshot of your current momentum.',
      bodyHtml,
      ctaLabel: isAr ? 'عرض رسوم التقدم' : 'View Progress Charts',
      ctaUrl: `${appUrl}/progress`,
      footerNote: isAr ? 'استمر بالوتيرة المريحة لك.' : 'Stay steady at your own sustainable pace.',
      appUrl,
      unsubscribeUrl,
    });
    const textBody = isAr
      ? `تحديث التقدم — NutriMind\nأيام الاستمرارية: ${ctx.streakDays} • العادات اليوم: ${ctx.habitsCompletedToday}/${ctx.habitsTotal}`
      : `Goal Progress — NutriMind\nRhythm: ${ctx.streakDays} days • Habits today: ${ctx.habitsCompletedToday}/${ctx.habitsTotal}`;
    return { subject, htmlBody, textBody, category, unsubscribeUrl };
  }

  if (type === 'platform_update') {
    const titleText = isAr
      ? ctx.eventMeta?.updateTitleAr || 'تحسينات جديدة في التذكيرات والوصفات الذكية'
      : ctx.eventMeta?.updateTitleEn || 'New Smart Reminders & Recipe Tracking Enhancements';
    const summaryText = isAr
      ? ctx.eventMeta?.updateSummaryAr || 'أضفنا إشعارات فورية تعمل في الخلفية عبر المنطقة الزمنية، وتقارير بريدية مخصصة، وتجربة محسّنة على جميع الأجهزة.'
      : ctx.eventMeta?.updateSummaryEn || 'We added timezone-aware background reminders, instant Web Push support, and refined mobile responsiveness across every screen.';
    const subject = `${titleText} — NutriMind`;
    const bodyHtml = `
      <div class="nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:16px;padding:18px;">
        <div class="nm-panel-title" style="font-size:15px;font-weight:800;color:#243D2D;margin-bottom:8px;">${formatEmailCopyHtml(titleText, isAr)}</div>
        <p class="nm-body" style="margin:0;font-size:13.5px;line-height:1.75;color:#3F5246;">${formatEmailCopyHtml(summaryText, isAr)}</p>
      </div>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: summaryText,
      badge: isAr ? 'تحديثات المنصة' : 'Platform Update',
      heading: isAr ? `مرحباً ${firstName}` : `Hi ${firstName}`,
      headingHtml: isAr ? `مرحباً ${isolateLtrHtml(firstName)}` : `Hi ${safeFirstName}`,
      intro: isAr
        ? 'نحرص دائماً على تطوير NutriMind لتكون تجربتك أسرع وأوضح وأكثر إلهاماً.'
        : 'We continuously refine NutriMind to make daily wellness effortless and motivating.',
      bodyHtml,
      ctaLabel: isAr ? 'استكشف المزايا الجديدة' : 'Explore What’s New',
      ctaUrl: `${appUrl}/dashboard`,
      footerNote: isAr ? 'شكراً لكونك جزءاً من مجتمع NutriMind.' : 'Thank you for being part of NutriMind.',
      appUrl,
      unsubscribeUrl,
    });
    const textBody = `${titleText}\n${summaryText}\n${appUrl}/dashboard`;
    return { subject, htmlBody, textBody, category, unsubscribeUrl };
  }

  if (type === 'weekly_summary') {
    const subject = isAr
      ? 'تقريرك الأسبوعي للتغذية والنشاط والعادات — NutriMind'
      : 'Your Weekly Nutrition, Activity & Habits Digest — NutriMind';
    const bodyHtml = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px;">
        <tr>
          <td width="50%" class="nm-stack nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:14px;padding:14px;text-align:center;">
            <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'دقائق النشاط هذا الأسبوع' : 'Weekly Active Minutes'}</div>
            <div class="nm-stat-value" style="font-size:22px;font-weight:800;color:#243D2D;margin-top:4px;">${ctx.activityMinutesWeek} ${isAr ? 'دقيقة' : 'min'}</div>
          </td>
          <td width="50%" class="nm-stack nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:14px;padding:14px;text-align:center;">
            <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'أيام الاستمرارية الإيجابية' : 'Positive Rhythm Days'}</div>
            <div class="nm-stat-accent" style="font-size:22px;font-weight:800;color:#3D7148;margin-top:4px;">${ctx.streakDays} ${isAr ? 'يوم' : 'days'}</div>
          </td>
        </tr>
      </table>`;
    const htmlBody = buildEmailLayout({
      lang: ctx.lang,
      category,
      preheader: isAr ? 'ملخص أسبوعك الصحي في NutriMind' : 'Your weekly wellness digest',
      badge: isAr ? 'التقرير الأسبوعي' : 'Weekly Wellness Digest',
      heading: isAr ? `أحسنت هذا الأسبوع يا ${firstName}` : `Your Weekly Summary, ${firstName}`,
      headingHtml: isAr ? `أحسنت هذا الأسبوع يا ${isolateLtrHtml(firstName)}` : `Your Weekly Summary, ${safeFirstName}`,
      intro: isAr
        ? 'كل يوم تتابع فيه وجباتك وشرب الماء وحركتك يبني عادة صحية مستدامة. إليك خلاصة تقدمك.'
        : 'Every meal logged, glass of water, and movement session builds lasting momentum. Here is your weekly snapshot.',
      bodyHtml,
      ctaLabel: isAr ? 'عرض رسوم التقدم الكاملة' : 'View Full Progress',
      ctaUrl: `${appUrl}/progress`,
      footerNote: isAr ? 'استمر بخطوات هادئة ومستقرة.' : 'Keep going with calm, steady steps.',
      appUrl,
      unsubscribeUrl,
    });
    const textBody = isAr
      ? `ملخصك الأسبوعي — NutriMind\nدقائق النشاط: ${ctx.activityMinutesWeek} دقيقة • أيام الاستمرارية: ${ctx.streakDays}`
      : `Weekly Digest — NutriMind\nActive Minutes: ${ctx.activityMinutesWeek} min • Positive Rhythm: ${ctx.streakDays} days`;
    return { subject, htmlBody, textBody, category, unsubscribeUrl };
  }

  // daily_summary or test_digest
  const isTest = type === 'test_digest';
  const subject = isAr
    ? `${isTest ? '[معاينة] ' : ''}ملخصك اليومي للتغذية والماء والنشاط — NutriMind`
    : `${isTest ? '[Preview] ' : ''}Your Daily Nutrition & Wellness Summary — NutriMind`;

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px;">
      <tr>
        <td width="50%" class="nm-stack nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:14px;padding:14px;text-align:center;">
          <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'السعرات الحرارية' : 'Calories'}</div>
          <div dir="ltr" class="nm-stat-value" style="font-size:20px;font-weight:800;color:#243D2D;margin-top:4px;">${Math.round(ctx.caloriesConsumed)} / ${ctx.dailyCalorieGoal}</div>
          <div class="nm-stat-accent" style="font-size:12px;color:#3D7148;margin-top:2px;">${calPct}% ${isAr ? 'من الهدف' : 'of target'}</div>
        </td>
        <td width="50%" class="nm-stack nm-panel" style="background:#F3F8F4;border:1px solid #D4E6D6;border-radius:14px;padding:14px;text-align:center;">
          <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'شرب الماء' : 'Hydration'}</div>
          <div dir="ltr" class="nm-stat-value" style="font-size:20px;font-weight:800;color:#243D2D;margin-top:4px;">${ctx.waterMl} / ${ctx.waterGoalMl} ml</div>
          <div class="nm-stat-accent" style="font-size:12px;color:#3D7148;margin-top:2px;">${waterPct}% ${isAr ? 'من الهدف' : 'of goal'}</div>
        </td>
      </tr>
      <tr>
        <td width="50%" class="nm-stack nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:14px;padding:14px;text-align:center;">
          <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'النشاط اليومي' : 'Today’s Movement'}</div>
          <div class="nm-stat-value" style="font-size:20px;font-weight:800;color:#243D2D;margin-top:4px;">${ctx.activityMinutesToday} ${isAr ? 'دقيقة' : 'min'}</div>
        </td>
        <td width="50%" class="nm-stack nm-panel" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:14px;padding:14px;text-align:center;">
          <div class="nm-stat-label" style="font-size:12px;color:#627467;">${isAr ? 'العادات الصحية اليوم' : 'Healthy Habits'}</div>
          <div dir="ltr" class="nm-stat-accent" style="font-size:20px;font-weight:800;color:#3D7148;margin-top:4px;">${ctx.habitsCompletedToday} / ${ctx.habitsTotal}</div>
        </td>
      </tr>
    </table>
    <div class="nm-panel nm-body" style="margin-top:10px;padding:12px 14px;border-radius:12px;background:#FAFAF6;border:1px solid #E4E6DC;font-size:13px;color:#4D5F53;text-align:center;">
      ${isAr
        ? `الماكروز اليوم: بروتين ${isolateLtrHtml(`${Math.round(ctx.proteinG)}g`)} • كربوهيدرات ${isolateLtrHtml(`${Math.round(ctx.carbsG)}g`)} • دهون ${isolateLtrHtml(`${Math.round(ctx.fatsG)}g`)}`
        : `Today’s Macros: Protein ${Math.round(ctx.proteinG)}g • Carbs ${Math.round(ctx.carbsG)}g • Fats ${Math.round(ctx.fatsG)}g`}
    </div>`;

  const htmlBody = buildEmailLayout({
    lang: ctx.lang,
    category,
    preheader: isAr ? 'ملخصك اليومي من NutriMind' : 'Your NutriMind daily summary',
    badge: isAr ? 'ملخص العافية اليومي' : 'Daily Wellness Summary',
    heading: isAr ? `ملخص يومك الصحي يا ${firstName}` : `Your Daily Wellness Snapshot, ${firstName}`,
    headingHtml: isAr ? `ملخص يومك الصحي يا ${isolateLtrHtml(firstName)}` : `Your Daily Wellness Snapshot, ${safeFirstName}`,
    intro: isAr
      ? 'إليك نظرة سريعة على تقدمك في السعرات، شرب الماء، الحركة، والعادات الصحية اليوم.'
      : 'Here is a clear look at your calories, hydration, movement, and healthy habits today.',
    bodyHtml,
    ctaLabel: isAr ? 'متابعة اليوم في NutriMind' : 'Continue in NutriMind',
    ctaUrl: `${appUrl}/dashboard`,
    footerNote: isAr ? 'كل خطوة صغيرة تقرّبك من هدفك.' : 'Every small step moves you forward.',
    appUrl,
    unsubscribeUrl,
  });

  const textBody = isAr
    ? `ملخصك اليومي — NutriMind\nالسعرات: ${Math.round(ctx.caloriesConsumed)}/${ctx.dailyCalorieGoal}\nالماء: ${ctx.waterMl}/${ctx.waterGoalMl} مل\nالنشاط: ${ctx.activityMinutesToday} دقيقة\nالعادات: ${ctx.habitsCompletedToday}/${ctx.habitsTotal}`
    : `Daily Summary — NutriMind\nCalories: ${Math.round(ctx.caloriesConsumed)}/${ctx.dailyCalorieGoal}\nWater: ${ctx.waterMl}/${ctx.waterGoalMl} ml\nActivity: ${ctx.activityMinutesToday} min\nHabits: ${ctx.habitsCompletedToday}/${ctx.habitsTotal}`;

  return { subject, htmlBody, textBody, category, unsubscribeUrl };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deliverThroughProvider(params: {
  recipient: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  provider: 'smtp';
  replyToOverride?: string;
  idempotencyKey?: string;
  unsubscribeUrl?: string;
}): Promise<{
  status: 'sent' | 'failed';
  providerMessageId: string | null;
  attempts: number;
  errorMessage: string | null;
}> {
  const smtp = resolveSmtpConfig();
  if (!smtp) {
    return {
      status: 'failed',
      providerMessageId: null,
      attempts: 1,
      errorMessage: 'SMTP is not configured (set SMTP_USER and SMTP_PASS).',
    };
  }

  const maxAttempts = 3;
  const safeOverride = params.replyToOverride?.trim().match(ASCII_EMAIL_RE)?.[0];
  const replyTo = safeOverride || resolveSafeReplyTo();
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const fromAddress = resolveSafeFromAddress() || smtp.user;
  const unsubscribeHeaders =
    params.unsubscribeUrl && params.unsubscribeUrl.startsWith('https://')
      ? {
          'List-Unsubscribe': `<${params.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        }
      : undefined;
  const prepared = prepareEmailHtmlForDelivery(params.htmlBody);
  const logoBuffer = prepared.hasInlineLogo ? loadInlineEmailLogoBuffer() : null;
  let lastError = 'SMTP delivery failed';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
    try {
      transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        requireTLS: smtp.requireTLS,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });
      const smtpAttachments =
        logoBuffer && prepared.hasInlineLogo
          ? [
              {
                filename: 'nutrimind-logo.png',
                content: logoBuffer,
                cid: EMAIL_LOGO_CID,
                contentType: 'image/png',
                contentDisposition: 'inline' as const,
              },
            ]
          : undefined;
      const info = await transporter.sendMail({
        from: fromAddress,
        to: params.recipient,
        ...(replyTo ? { replyTo } : {}),
        ...(unsubscribeHeaders ? { headers: unsubscribeHeaders } : {}),
        ...(smtpAttachments ? { attachments: smtpAttachments } : {}),
        subject: safeSubject,
        html: prepared.html,
        text: params.textBody,
      });
      return {
        status: 'sent',
        providerMessageId: info.messageId ?? null,
        attempts: attempt,
        errorMessage: null,
      };
    } catch (err) {
      lastError = sanitizeProviderErrorMessage(
        err instanceof Error ? err.message : 'Email transport error'
      );
      if (attempt < maxAttempts) {
        await sleep(400 * attempt * attempt);
        continue;
      }
    } finally {
      if (transporter && typeof transporter.close === 'function') {
        try {
          transporter.close();
        } catch {
          // ignore close errors
        }
      }
    }
  }

  return {
    status: 'failed',
    providerMessageId: null,
    attempts: maxAttempts,
    errorMessage: lastError,
  };
}

const inFlightEmailKeys = new Map<string, Promise<unknown>>();

export async function sendOrLogEmail(params: {
  userId: number;
  emailType: EmailTemplateType;
  context: EmailStatsContext;
  idempotencyKey?: string;
  bypassPreferenceCheck?: boolean;
  recipientEmailOverride?: string;
}) {
  const idempotencyKey = (params.idempotencyKey || '').trim();
  const lockKey = idempotencyKey ? `${params.userId}:${idempotencyKey}` : '';

  if (lockKey && inFlightEmailKeys.has(lockKey)) {
    return (await inFlightEmailKeys.get(lockKey)) as ReturnType<typeof executeSendOrLogEmail>;
  }

  const work = executeSendOrLogEmail(params);
  if (lockKey) {
    inFlightEmailKeys.set(lockKey, work);
    work.finally(() => inFlightEmailKeys.delete(lockKey)).catch(() => {});
  }
  return work;
}

async function executeSendOrLogEmail(params: {
  userId: number;
  emailType: EmailTemplateType;
  context: EmailStatsContext;
  idempotencyKey?: string;
  bypassPreferenceCheck?: boolean;
  recipientEmailOverride?: string;
}) {
  const category = getTemplateCategory(params.emailType);
  const idempotencyKey = (params.idempotencyKey || '').trim();

  // Deduplicate if idempotencyKey already succeeded or logged preview
  if (idempotencyKey) {
    const existing = await db
      .select()
      .from(emailLogs)
      .where(
        and(
          eq(emailLogs.userId, params.userId),
          eq(emailLogs.idempotencyKey, idempotencyKey),
          inArray(emailLogs.status, ['sent', 'delivered', 'deferred', 'preview'])
        )
      )
      .orderBy(desc(emailLogs.createdAt))
      .limit(1);

    if (existing.length > 0) {
      return {
        log: existing[0],
        provider: existing[0].provider,
        status: existing[0].status as 'sent' | 'delivered' | 'deferred' | 'preview',
        errorMessage: null,
        deduplicated: true,
        skippedByPreference: false,
      };
    }
  }

  // Pause optional outbound emails cleanly (moving welcome, login, reminders, digests & updates in-app)
  // while keeping security-only password reset and email-change flows available.
  if (isEmailTypePaused(params.emailType)) {
    return {
      log: null,
      provider: getConfiguredEmailProvider(),
      status: 'skipped' as const,
      errorMessage: null,
      deduplicated: false,
      skippedByPreference: true,
    };
  }

  // Enforce user preferences for non-security categories unless explicitly triggered by user preview/manual send
  if (!params.bypassPreferenceCheck && category !== 'security') {
    const prefRows = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, params.userId))
      .limit(1);
    const prefs = prefRows[0];
    if (prefs) {
      const allowed =
        category === 'account'
          ? prefs.emailAccountEnabled
          : category === 'updates'
            ? prefs.emailUpdatesEnabled
            : prefs.emailRemindersEnabled;
      if (!allowed) {
        return {
          log: null,
          provider: getConfiguredEmailProvider(),
          status: 'skipped' as const,
          errorMessage: null,
          deduplicated: false,
          skippedByPreference: true,
        };
      }
    }
  }

  const enrichedContext: EmailStatsContext = { ...params.context, userId: params.userId };
  const { subject, htmlBody, textBody, unsubscribeUrl } = renderEmailTemplate(
    params.emailType,
    enrichedContext
  );
  const provider = getConfiguredEmailProvider();
  const recipient = (params.recipientEmailOverride || params.context.email).trim().toLowerCase();

  // Cross-instance atomic claim via email_idempotency_claims to prevent duplicate sends across Netlify containers
  let claimedKey = '';
  if (idempotencyKey) {
    const candidateKey = `${params.userId}:${idempotencyKey}`;
    try {
      const claimed = await db.execute(sql`
        INSERT INTO email_idempotency_claims (claim_key, user_id, status, created_at, updated_at)
        VALUES (${candidateKey}, ${params.userId}, 'claimed', NOW(), NOW())
        ON CONFLICT (claim_key) DO UPDATE SET
          status = 'claimed',
          updated_at = NOW()
        WHERE email_idempotency_claims.status = 'failed'
           OR (email_idempotency_claims.status = 'claimed' AND email_idempotency_claims.updated_at < NOW() - INTERVAL '5 minutes')
        RETURNING claim_key
      `);
      if (claimed.rows.length === 0) {
        return {
          log: null,
          provider: getConfiguredEmailProvider(),
          status: 'sent' as const,
          errorMessage: null,
          deduplicated: true,
          skippedByPreference: false,
        };
      }
      claimedKey = candidateKey;
    } catch {
      // If claims table is temporarily unavailable, continue with existing emailLogs dedupe check above
    }
  }

  let status: 'sent' | 'preview' | 'failed' = 'preview';
  let errorMessage: string | null = null;
  let usedProvider: 'smtp' | 'outbox_preview' = 'outbox_preview';
  let providerMessageId: string | null = null;
  let attempts = 1;

  if (provider === 'smtp') {
    usedProvider = provider;
    const delivery = await deliverThroughProvider({
      recipient,
      subject,
      htmlBody,
      textBody,
      provider,
      idempotencyKey: idempotencyKey ? `nm:${params.userId}:${idempotencyKey}` : undefined,
      unsubscribeUrl: category !== 'security' ? unsubscribeUrl : undefined,
    });
    status = delivery.status;
    errorMessage = delivery.errorMessage;
    providerMessageId = delivery.providerMessageId;
    attempts = delivery.attempts;
  }

  if (claimedKey) {
    const nextClaimStatus = status === 'failed' ? 'failed' : 'sent';
    await db
      .update(emailIdempotencyClaims)
      .set({ status: nextClaimStatus, updatedAt: new Date() })
      .where(eq(emailIdempotencyClaims.claimKey, claimedKey))
      .catch(() => undefined);
  }

  const inserted = await db
    .insert(emailLogs)
    .values({
      userId: params.userId,
      recipientEmail: recipient,
      emailType: params.emailType,
      category,
      idempotencyKey,
      subject,
      htmlBody,
      textBody,
      status,
      provider: usedProvider,
      providerMessageId,
      attempts,
      errorMessage,
    })
    .returning();

  return {
    log: inserted[0],
    provider: usedProvider,
    status,
    errorMessage,
    deduplicated: false,
    skippedByPreference: false,
  };
}

export async function retryEmailLogById(logId: number, userId: number) {
  const rows = await db
    .select()
    .from(emailLogs)
    .where(and(eq(emailLogs.id, logId), eq(emailLogs.userId, userId)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const provider = getConfiguredEmailProvider();
  if (provider === 'preview_only') {
    return {
      log: row,
      provider: 'outbox_preview' as const,
      status: row.status,
      errorMessage: 'No live SMTP email provider (SMTP_USER and SMTP_PASS) configured on server.',
    };
  }

  const delivery = await deliverThroughProvider({
    recipient: row.recipientEmail,
    subject: row.subject,
    htmlBody: row.htmlBody,
    textBody: row.textBody,
    provider,
  });

  const updated = await db
    .update(emailLogs)
    .set({
      status: delivery.status,
      provider,
      providerMessageId: delivery.providerMessageId,
      attempts: row.attempts + delivery.attempts,
      errorMessage: delivery.errorMessage,
    })
    .where(eq(emailLogs.id, row.id))
    .returning();

  return {
    log: updated[0],
    provider,
    status: delivery.status,
    errorMessage: delivery.errorMessage,
  };
}

export async function sendContactOwnerNotification(params: {
  messageId: number;
  visitorName: string;
  visitorEmail: string;
  subject: string;
  message: string;
  createdAt: Date;
  appUrl?: string;
}): Promise<{
  status: 'sent' | 'preview' | 'failed';
  provider: 'smtp' | 'preview_only';
  errorMessage: string | null;
}> {
  const ownerEmail = resolveContactOwnerEmail();
  const provider = getConfiguredEmailProvider();
  if (!ownerEmail) {
    return {
      status: 'failed',
      provider,
      errorMessage: 'Contact owner email is not configured.',
    };
  }
  if (provider === 'preview_only') {
    return {
      status: 'preview',
      provider,
      errorMessage: null,
    };
  }

  const appUrl = resolvePublicEmailAppUrl(params.appUrl);
  const safeName = escapeHtml(params.visitorName);
  const safeEmail = escapeHtml(params.visitorEmail);
  const safeSubjectText = escapeHtml(params.subject);
  const safeMessageHtml = escapeHtml(params.message).replace(/\r?\n/g, '<br/>');
  const timestamp = params.createdAt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const emailSubject = `[NutriMind Contact #${params.messageId}] ${params.subject.replace(/[\r\n]+/g, ' ').slice(0, 120)}`;

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:16px;padding:16px;margin-bottom:14px;">
      <tr>
        <td style="font-size:13px;line-height:1.85;color:#26342B;">
          <div><strong>Name:</strong> ${safeName}</div>
          <div><strong>Reply-To Email:</strong> <a href="mailto:${safeEmail}" style="color:#3D7148;">${safeEmail}</a></div>
          <div><strong>Subject:</strong> ${safeSubjectText}</div>
          <div><strong>Received:</strong> ${escapeHtml(timestamp)}</div>
          <div><strong>Reference ID:</strong> #${params.messageId}</div>
        </td>
      </tr>
    </table>
    <div class="nm-panel nm-body" style="background:#F8F6EF;border:1px solid #E4E6DC;border-radius:16px;padding:18px;font-size:14px;line-height:1.75;color:#26342B;">
      ${safeMessageHtml}
    </div>`;

  const htmlBody = buildEmailLayout({
    lang: 'en',
    category: 'security',
    preheader: `New contact form message from ${params.visitorName}`,
    badge: 'Contact Support',
    heading: `New Support Message #${params.messageId}`,
    intro: `You received a new Contact Us inquiry on NutriMind from ${params.visitorName}. Hit Reply in your email client to respond directly to the visitor.`,
    bodyHtml,
    ctaLabel: 'Open Admin Messages',
    ctaUrl: `${appUrl}/admin`,
    footerNote: 'Delivered directly from the NutriMind Contact Us form.',
    appUrl,
  });

  const textBody = [
    `New NutriMind Contact Message #${params.messageId}`,
    `Name: ${params.visitorName}`,
    `Email: ${params.visitorEmail}`,
    `Subject: ${params.subject}`,
    `Received: ${timestamp}`,
    '',
    params.message,
  ].join('\n');

  const delivery = await deliverThroughProvider({
    recipient: ownerEmail,
    subject: emailSubject,
    htmlBody,
    textBody,
    provider,
    replyToOverride: params.visitorEmail,
  });

  return {
    status: delivery.status,
    provider,
    errorMessage: delivery.errorMessage,
  };
}

export function getWelcomeBackCooldownHours(): number {
  const parsed = Number(process.env.WELCOME_BACK_COOLDOWN_HOURS);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 720) {
    return parsed;
  }
  return 24;
}

/**
 * Returning-user login email frequency policy:
 * - Sends warm `welcome_back` email at most once per WELCOME_BACK_COOLDOWN_HOURS (default 24h)
 *   and never immediately after account registration.
 * - Sends separate `login_security_alert` only when a genuinely new device (uaHash) signs in
 *   after at least one prior login/welcome record exists.
 */
export async function dispatchReturningLoginEmails(params: {
  userId: number;
  accountCreatedAt: Date;
  context: EmailStatsContext;
  userAgent: string;
}): Promise<{
  welcomeBackStatus: string;
  securityAlertStatus: string;
}> {
  if (!isOptionalEmailEnabled()) {
    return {
      welcomeBackStatus: 'paused_in_app',
      securityAlertStatus: 'paused_in_app',
    };
  }

  const cooldownMs = getWelcomeBackCooldownHours() * 60 * 60 * 1000;
  const now = Date.now();
  const uaClean = String(params.userAgent || 'Web Browser').slice(0, 100);
  const uaHash = crypto.createHash('sha256').update(uaClean).digest('hex').slice(0, 12);
  const windowBucket = Math.floor(now / cooldownMs);
  const accountAgeMs = now - params.accountCreatedAt.getTime();

  let welcomeBackStatus = 'skipped_cooldown';
  let securityAlertStatus = 'skipped_known_device';

  // Fetch recent account/security email timestamps for frequency policy & new-device check
  const recentLogs = await db
    .select({
      emailType: emailLogs.emailType,
      idempotencyKey: emailLogs.idempotencyKey,
      status: emailLogs.status,
      createdAt: emailLogs.createdAt,
    })
    .from(emailLogs)
    .where(
      and(
        eq(emailLogs.userId, params.userId),
        inArray(emailLogs.emailType, ['welcome', 'welcome_back', 'login_security_alert']),
        inArray(emailLogs.status, ['sent', 'delivered', 'deferred', 'preview'])
      )
    )
    .orderBy(desc(emailLogs.createdAt))
    .limit(25);

  const lastWelcome = recentLogs.find((r) => r.emailType === 'welcome');
  const lastWelcomeBack = recentLogs.find((r) => r.emailType === 'welcome_back');
  const tooSoonAfterSignup =
    accountAgeMs < cooldownMs ||
    (lastWelcome ? now - lastWelcome.createdAt.getTime() < cooldownMs : false);
  const tooSoonAfterLastWelcomeBack = lastWelcomeBack
    ? now - lastWelcomeBack.createdAt.getTime() < cooldownMs
    : false;

  if (!tooSoonAfterSignup && !tooSoonAfterLastWelcomeBack) {
    const wbRes = await sendOrLogEmail({
      userId: params.userId,
      emailType: 'welcome_back',
      context: { ...params.context },
      idempotencyKey: `welcome_back:u${params.userId}:b${windowBucket}`,
    });
    welcomeBackStatus = wbRes.skippedByPreference
      ? 'skipped_preference'
      : wbRes.deduplicated
        ? 'deduplicated'
        : wbRes.status;
  }

  // Separate security notification only when a new device hash signs in (not on signup)
  const seenDeviceKeys = new Set(
    recentLogs
      .filter((r) => r.emailType === 'login_security_alert' && r.idempotencyKey)
      .map((r) => r.idempotencyKey)
  );
  const deviceKey = `sec-login:u${params.userId}:${uaHash}`;
  const isReturningAccount = accountAgeMs >= 5 * 60 * 1000;
  if (isReturningAccount && !seenDeviceKeys.has(deviceKey)) {
    const secRes = await sendOrLogEmail({
      userId: params.userId,
      emailType: 'login_security_alert',
      context: {
        ...params.context,
        eventMeta: {
          ...params.context.eventMeta,
          deviceHint: uaClean,
          timestampLabel: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
        },
      },
      idempotencyKey: deviceKey,
    });
    securityAlertStatus = secRes.deduplicated ? 'deduplicated' : secRes.status;
  }

  return { welcomeBackStatus, securityAlertStatus };
}



