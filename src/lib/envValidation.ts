import { isDirectEmailImageUrl } from './emailTemplates/authEmails.ts';

export interface EnvValidationResult {
  ok: boolean;
  nodeEnv: string;
  isProduction: boolean;
  databaseConfigured: boolean;
  emailProvider: 'smtp' | 'preview_only';
  isSandboxSender: boolean;
  webhookConfigured: boolean;
  pushConfigured: boolean;
  aiConfigured: boolean;
  errors: string[];
  warnings: string[];
}

const ASCII_EMAIL_RE = /[a-zA-Z0-9._%+-]+@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

function extractSenderDomain(rawFrom: string): string {
  const cleaned = rawFrom.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  if (!cleaned) return '';
  const match = cleaned.match(ASCII_EMAIL_RE);
  return match ? match[1].toLowerCase() : '';
}

function isPlaceholderOrLocalUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.local') ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    );
  } catch {
    return true;
  }
}

/**
 * Validates runtime environment configuration without ever logging or returning
 * secret values. Safe to call on server boot and inside automated tests.
 */
export function validateRuntimeEnvironment(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const nodeEnv = (env.NODE_ENV || 'development').trim() || 'development';
  const isProduction = nodeEnv === 'production';
  const errors: string[] = [];
  const warnings: string[] = [];

  const hasDatabaseUrl = Boolean(env.DATABASE_URL?.trim());
  const hasSqlHost = Boolean(
    env.SQL_HOST?.trim() && env.SQL_DB_NAME?.trim() && env.SQL_USER?.trim()
  );
  const hasPgHost = Boolean(
    env.PGHOST?.trim() && env.PGDATABASE?.trim() && env.PGUSER?.trim()
  );
  const databaseConfigured = hasDatabaseUrl || hasSqlHost || hasPgHost;

  if (!databaseConfigured) {
    const msg =
      'Database configuration is missing. Set DATABASE_URL (or SQL_HOST/SQL_USER/SQL_PASSWORD/SQL_DB_NAME, or PGHOST/PGUSER/PGPASSWORD/PGDATABASE).';
    if (isProduction) {
      errors.push(msg);
    } else {
      warnings.push(msg);
    }
  }

  const hasSmtp = Boolean(env.SMTP_USER?.trim() && env.SMTP_PASS?.trim());
  const emailProvider: 'smtp' | 'preview_only' = hasSmtp ? 'smtp' : 'preview_only';

  const smtpHost = (env.SMTP_HOST || '').trim().toLowerCase();
  const smtpUser = (env.SMTP_USER || '').trim().toLowerCase();
  const senderDomain = extractSenderDomain(env.SMTP_FROM || env.SMTP_USER || '');
  const isSandboxSender =
    smtpHost.includes('resend.com') || smtpUser === 'resend' || senderDomain === 'resend.dev';
  const webhookConfigured = false;

  if (emailProvider === 'preview_only') {
    warnings.push(
      'Email provider is not configured (preview_only mode). Set SMTP_USER and SMTP_PASS (Gmail App Password) to deliver live emails.'
    );
  } else if (isSandboxSender) {
    warnings.push(
      'Legacy Resend SMTP sandbox configuration detected (smtp.resend.com / resend / resend.dev). Replace SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM with real Gmail SMTP credentials outside chat.'
    );
  }

  const rawLogoUrl = (env.EMAIL_LOGO_URL || '').trim();
  if (rawLogoUrl && !isDirectEmailImageUrl(rawLogoUrl)) {
    warnings.push(
      'EMAIL_LOGO_URL does not point to a direct HTTPS image file and will be ignored in favor of inline CID /email-logo.png.'
    );
  }

  const isServerless = Boolean(
    env.VERCEL || env.NETLIFY || env.AWS_LAMBDA_FUNCTION_NAME || env.LAMBDA_TASK_ROOT
  );
  const authSecret = (env.AUTH_SECRET || '').trim();
  if (isProduction && authSecret.length < 16) {
    const msg =
      'AUTH_SECRET is missing or shorter than 16 characters in production; configure a stable random secret (>=32 chars).';
    if (isServerless) {
      errors.push(msg);
    } else {
      warnings.push(msg);
    }
  } else if (isProduction && authSecret.length < 32) {
    warnings.push(
      'AUTH_SECRET is shorter than 32 characters; a >=32 character random secret is recommended for production.'
    );
  }

  const primaryAppUrl = (env.PUBLIC_APP_URL || env.APP_URL || '').trim();
  if (isProduction) {
    if (!primaryAppUrl) {
      warnings.push(
        'Neither PUBLIC_APP_URL nor APP_URL is configured; set your live HTTPS domain so email links, canonical tags, and CORS match your host.'
      );
    } else if (!primaryAppUrl.startsWith('https://') || isPlaceholderOrLocalUrl(primaryAppUrl)) {
      warnings.push(
        'PUBLIC_APP_URL / APP_URL should be a public HTTPS origin (not localhost or preview hostnames) in production.'
      );
    }
  }

  const vapidPublic = Boolean(env.VAPID_PUBLIC_KEY?.trim());
  const vapidPrivate = Boolean(env.VAPID_PRIVATE_KEY?.trim());
  const pushConfigured = vapidPublic && vapidPrivate;
  if (vapidPublic !== vapidPrivate) {
    warnings.push(
      'Incomplete Web Push configuration: both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together.'
    );
  } else if (isProduction && !pushConfigured) {
    warnings.push(
      'Web Push VAPID keys are not set; background browser reminders are disabled.'
    );
  }

  const aiConfigured = Boolean(env.GEMINI_API_KEY?.trim());
  if (isProduction && !aiConfigured) {
    warnings.push(
      'GEMINI_API_KEY is not set; AI assistant and meal photo analysis routes will be unavailable.'
    );
  }

  if (isProduction && !env.CRON_SECRET?.trim()) {
    warnings.push(
      'CRON_SECRET is not set; external scheduler calls to POST /api/cron/process-reminders will be rejected.'
    );
  }

  return {
    ok: errors.length === 0,
    nodeEnv,
    isProduction,
    databaseConfigured,
    emailProvider,
    isSandboxSender,
    webhookConfigured,
    pushConfigured,
    aiConfigured,
    errors,
    warnings,
  };
}

export function logStartupEnvironmentReport(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const result = validateRuntimeEnvironment(env);
  console.log(
    `[Startup] env=${result.nodeEnv} db=${result.databaseConfigured ? 'configured' : 'missing'} email=${result.emailProvider} emailSandbox=${result.isSandboxSender} push=${result.pushConfigured ? 'configured' : 'unset'} ai=${result.aiConfigured ? 'configured' : 'unset'}`
  );
  for (const err of result.errors) {
    console.error(`[Startup Error] ${err}`);
  }
  for (const warn of result.warnings) {
    console.warn(`[Startup Warning] ${warn}`);
  }
  return result;
}
