import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  EMAIL_LOGO_CID,
  VERIFIED_EMAIL_LOGO_PATH,
  VERIFIED_PUBLIC_APP_URL,
  extractVerifiedFirstName,
  isDirectEmailImageUrl,
  renderRegistrationWelcomeEmail,
  renderWelcomeBackEmail,
  resolveEmailLogoUrl,
  resolvePublicEmailAppUrl,
} from '../src/lib/emailTemplates/authEmails.ts';
import {
  getConfiguredEmailProvider,
  getEmailSenderDomain,
  getWelcomeBackCooldownHours,
  isSandboxEmailSender,
  loadInlineEmailLogoBuffer,
  prepareEmailHtmlForDelivery,
  renderEmailTemplate,
  resolveSafeFromAddress,
  resolveSmtpConfig,
  type EmailStatsContext,
  type EmailTemplateType,
} from '../src/lib/emailService.ts';

function makeContext(overrides: Partial<EmailStatsContext> = {}): EmailStatsContext {
  return {
    userId: 999999,
    displayName: 'رغد الشوافي',
    email: 'test@example.com',
    emailVerified: false,
    lang: 'ar',
    dailyCalorieGoal: 2000,
    caloriesConsumed: 0,
    proteinG: 0,
    proteinGoalG: 140,
    carbsG: 0,
    fatsG: 0,
    waterMl: 0,
    waterGoalMl: 2500,
    activityMinutesToday: 0,
    activityMinutesWeek: 0,
    habitsCompletedToday: 0,
    habitsTotal: 5,
    streakDays: 0,
    appUrl: 'https://ais-dev-example.europe-west3.run.app',
    ...overrides,
  };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

// 1. URL & Logo safety checks
test('resolvePublicEmailAppUrl rejects auth-walled, local, and non-HTTPS hosts', () => {
  const prevPub = process.env.PUBLIC_APP_URL;
  const prevEmailApp = process.env.EMAIL_APP_URL;
  const prevApp = process.env.APP_URL;
  try {
    delete process.env.PUBLIC_APP_URL;
    delete process.env.EMAIL_APP_URL;
    process.env.APP_URL = 'https://ais-dev-foo.europe-west3.run.app';

    assert.equal(resolvePublicEmailAppUrl('http://localhost:3000'), VERIFIED_PUBLIC_APP_URL);
    assert.equal(resolvePublicEmailAppUrl('https://127.0.0.1:3000'), VERIFIED_PUBLIC_APP_URL);
    assert.equal(resolvePublicEmailAppUrl('https://ais-pre-bar.europe-west3.run.app'), VERIFIED_PUBLIC_APP_URL);
    assert.equal(resolvePublicEmailAppUrl('http://nutrimind.example.com'), VERIFIED_PUBLIC_APP_URL);
    assert.equal(resolvePublicEmailAppUrl('https://nutrimind.example.com/'), 'https://nutrimind.example.com');
  } finally {
    if (prevPub !== undefined) process.env.PUBLIC_APP_URL = prevPub; else delete process.env.PUBLIC_APP_URL;
    if (prevEmailApp !== undefined) process.env.EMAIL_APP_URL = prevEmailApp; else delete process.env.EMAIL_APP_URL;
    if (prevApp !== undefined) process.env.APP_URL = prevApp; else delete process.env.APP_URL;
  }
});

test('resolveEmailLogoUrl always returns verified public HTTPS logo path', () => {
  const prevLogo = process.env.EMAIL_LOGO_URL;
  try {
    delete process.env.EMAIL_LOGO_URL;
    const url = resolveEmailLogoUrl('https://ais-dev-foo.europe-west3.run.app');
    assert.equal(url, `${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`);
    assert.ok(url.startsWith('https://'));
    assert.ok(!url.includes('ais-dev-'));
    assert.ok(!url.includes('ais-pre-'));

    process.env.EMAIL_LOGO_URL = 'https://ais-pre-foo.run.app/logo.png';
    assert.equal(
      resolveEmailLogoUrl('http://localhost:3000'),
      `${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`
    );

    process.env.EMAIL_LOGO_URL = 'https://ibb.co/vxKNQVNz';
    assert.equal(isDirectEmailImageUrl('https://ibb.co/vxKNQVNz'), false);
    assert.equal(resolveEmailLogoUrl(), `${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`);

    process.env.EMAIL_LOGO_URL = 'https://drive.google.com/file/d/abc/view';
    assert.equal(resolveEmailLogoUrl(), `${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`);

    process.env.EMAIL_LOGO_URL = 'https://cdn.example.com/nutrimind-logo.png';
    assert.equal(isDirectEmailImageUrl('https://cdn.example.com/nutrimind-logo.png'), true);
    assert.equal(resolveEmailLogoUrl(), 'https://cdn.example.com/nutrimind-logo.png');
  } finally {
    if (prevLogo !== undefined) process.env.EMAIL_LOGO_URL = prevLogo; else delete process.env.EMAIL_LOGO_URL;
  }
});

// 2. Personalization edge cases
test('extractVerifiedFirstName handles valid names and rejects garbage/PII', () => {
  assert.equal(extractVerifiedFirstName('رغد الشوافي'), 'رغد');
  assert.equal(extractVerifiedFirstName('Raghad Alshawafy'), 'Raghad');
  assert.equal(extractVerifiedFirstName('  Sara  '), 'Sara');
  assert.equal(extractVerifiedFirstName(''), null);
  assert.equal(extractVerifiedFirstName(null), null);
  assert.equal(extractVerifiedFirstName(undefined), null);
  assert.equal(extractVerifiedFirstName('null'), null);
  assert.equal(extractVerifiedFirstName('undefined'), null);
  assert.equal(extractVerifiedFirstName('NaN'), null);
  assert.equal(extractVerifiedFirstName('user@example.com'), null);
  assert.equal(extractVerifiedFirstName('NutriMind User'), null);
  assert.equal(extractVerifiedFirstName('مستخدم NutriMind'), null);
  assert.equal(extractVerifiedFirstName('A'), null);
  const longName = extractVerifiedFirstName('SupercalifragilisticexpialidociousName');
  assert.ok(longName && longName.length <= 29 && longName.endsWith('…'));
});

// 3. EMAIL 01 — Welcome (Arabic RTL)
test('renderRegistrationWelcomeEmail renders required Arabic RTL structure & unverified note', () => {
  const unverified = renderRegistrationWelcomeEmail({
    lang: 'ar',
    displayName: 'رغد الشوافي',
    emailVerified: false,
    appUrl: 'https://ais-dev-test.run.app',
  });
  assert.equal(unverified.subject, 'أهلًا بك في NutriMind 🌿');
  assert.ok(unverified.htmlBody.includes('dir="rtl"'));
  assert.ok(unverified.htmlBody.includes('lang="ar"'));
  assert.ok(unverified.htmlBody.includes('color-scheme'));
  assert.ok(unverified.htmlBody.includes('v:roundrect'));
  assert.ok(unverified.htmlBody.includes('يا هلا بك يا'));
  assert.ok(unverified.htmlBody.includes('dir="ltr" style="unicode-bidi:isolate;">رغد</span>'));
  assert.ok(unverified.htmlBody.includes('سعداء بانضمامك إلينا.'));
  assert.ok(unverified.htmlBody.includes('ابدأ رحلتك'));
  assert.ok(unverified.htmlBody.includes('لتأكيد بريدك الإلكتروني'));
  assert.ok(unverified.htmlBody.includes(`${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`));
  assert.ok(!unverified.htmlBody.includes('ais-dev-'));
  assert.ok(!unverified.htmlBody.includes('ais-pre-'));
  assert.ok(!unverified.htmlBody.includes('ibb.co'));
  assert.ok(unverified.textBody.includes('ابدأ رحلتك'));

  // Verified user omits unverified-email reminder
  const verified = renderRegistrationWelcomeEmail({
    lang: 'ar',
    displayName: 'raghad@example.com', // email should be rejected from greeting
    emailVerified: true,
    appUrl: VERIFIED_PUBLIC_APP_URL,
  });
  assert.ok(verified.textBody.includes('يا هلا بك في NutriMind!'));
  assert.ok(!verified.htmlBody.includes('raghad@example.com'));
  assert.ok(!verified.htmlBody.includes('لتأكيد بريدك الإلكتروني'));
});

// 4. EMAIL 01 — Welcome (English LTR) + XSS escaping
test('renderRegistrationWelcomeEmail supports English LTR and escapes HTML/XSS payloads', () => {
  const xss = renderRegistrationWelcomeEmail({
    lang: 'en',
    displayName: '<script>alert(1)</script> Alex',
    emailVerified: false,
    appUrl: VERIFIED_PUBLIC_APP_URL,
  });
  assert.equal(xss.subject, 'Welcome to NutriMind 🌿');
  assert.ok(xss.htmlBody.includes('dir="ltr"'));
  assert.ok(!xss.htmlBody.includes('<script>'));
  assert.ok(xss.htmlBody.includes('Start Your Journey'));
  assert.ok(xss.htmlBody.includes('separate email'));
});

// 5. EMAIL 02 — Welcome Back (Arabic RTL & English LTR)
test('renderWelcomeBackEmail renders required Arabic RTL & English LTR copy', () => {
  const ar = renderWelcomeBackEmail({
    lang: 'ar',
    displayName: 'رغد الشوافي',
    appUrl: 'https://ais-pre-test.run.app',
  });
  assert.equal(ar.subject, 'نورتنا من جديد في NutriMind 🌿');
  assert.ok(ar.htmlBody.includes('dir="rtl"'));
  assert.ok(ar.htmlBody.includes('نورتنا من جديد يا'));
  assert.ok(ar.htmlBody.includes('dir="ltr" style="unicode-bidi:isolate;">رغد</span>'));
  assert.ok(ar.htmlBody.includes('سعداء برجعتك لنا.'));
  assert.ok(ar.htmlBody.includes('مكانك محفوظ'));
  assert.ok(ar.htmlBody.includes('العودة إلى'));
  assert.ok(ar.htmlBody.includes('v:roundrect'));
  assert.ok(ar.htmlBody.includes('prefers-color-scheme: dark'));
  assert.ok(ar.htmlBody.includes(`${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`));
  assert.ok(!ar.htmlBody.includes('ais-pre-'));
  assert.ok(!ar.htmlBody.includes('ibb.co'));
  assert.ok(ar.textBody.includes('العودة إلى NutriMind'));

  const arFallback = renderWelcomeBackEmail({
    lang: 'ar',
    displayName: null,
  });
  assert.ok(arFallback.textBody.includes('نورتنا من جديد!'));
  assert.ok(!arFallback.htmlBody.includes('null'));

  const en = renderWelcomeBackEmail({
    lang: 'en',
    displayName: 'Raghad',
  });
  assert.equal(en.subject, 'Welcome back to NutriMind 🌿');
  assert.ok(en.htmlBody.includes('Welcome back, Raghad!'));
  assert.ok(en.htmlBody.includes('Return to NutriMind'));
});

// 6. Template dispatcher wiring & strict separation from security alerts
test('renderEmailTemplate keeps welcome, welcome_back, and login_security_alert strictly distinct', () => {
  const welcome = renderEmailTemplate('welcome', makeContext());
  const welcomeBack = renderEmailTemplate('welcome_back', makeContext());
  const secAlert = renderEmailTemplate(
    'login_security_alert',
    makeContext({
      eventMeta: { deviceHint: 'Chrome on macOS', timestampLabel: '2026-12-19 14:00 UTC' },
    })
  );

  assert.equal(welcome.category, 'account');
  assert.equal(welcomeBack.category, 'account');
  assert.equal(secAlert.category, 'security');

  assert.notEqual(welcome.subject, welcomeBack.subject);
  assert.notEqual(welcomeBack.subject, secAlert.subject);

  assert.ok(secAlert.htmlBody.includes('Chrome on macOS'));
  assert.ok(secAlert.htmlBody.includes('2026-12-19 14:00 UTC'));
  assert.ok(!secAlert.htmlBody.includes('نورتنا من جديد'));
  assert.ok(!welcomeBack.htmlBody.includes('تسجيل دخول جديد إلى حسابك'));
  assert.ok(!welcomeBack.htmlBody.includes('New sign-in'));
});

// 7. Cooldown env configuration
test('getWelcomeBackCooldownHours returns 24 by default and validates bounds', () => {
  const prev = process.env.WELCOME_BACK_COOLDOWN_HOURS;
  try {
    delete process.env.WELCOME_BACK_COOLDOWN_HOURS;
    assert.equal(getWelcomeBackCooldownHours(), 24);

    process.env.WELCOME_BACK_COOLDOWN_HOURS = '48';
    assert.equal(getWelcomeBackCooldownHours(), 48);

    process.env.WELCOME_BACK_COOLDOWN_HOURS = '0';
    assert.equal(getWelcomeBackCooldownHours(), 24);

    process.env.WELCOME_BACK_COOLDOWN_HOURS = '-10';
    assert.equal(getWelcomeBackCooldownHours(), 24);

    process.env.WELCOME_BACK_COOLDOWN_HOURS = '9999';
    assert.equal(getWelcomeBackCooldownHours(), 24);

    process.env.WELCOME_BACK_COOLDOWN_HOURS = 'invalid';
    assert.equal(getWelcomeBackCooldownHours(), 24);
  } finally {
    if (prev !== undefined) process.env.WELCOME_BACK_COOLDOWN_HOURS = prev;
    else delete process.env.WELCOME_BACK_COOLDOWN_HOURS;
  }
});

// 8. Non-auth templates never leak auth-walled/local hosts & security templates disclose expiry
test('transactional & reminder templates enforce public URLs and expiry notices', () => {
  const verify = renderEmailTemplate(
    'email_verification',
    makeContext({ actionUrl: `${VERIFIED_PUBLIC_APP_URL}/api/auth/verify-email?token=abc` })
  );
  assert.ok(!verify.htmlBody.includes('ais-dev-'));
  assert.ok(!verify.htmlBody.includes('localhost'));
  assert.ok(verify.htmlBody.includes('٢٤ ساعة'));
  assert.ok(verify.textBody.includes('24'));

  const reset = renderEmailTemplate(
    'password_reset',
    makeContext({ lang: 'en', actionUrl: `${VERIFIED_PUBLIC_APP_URL}/auth?resetToken=abc` })
  );
  assert.ok(!reset.htmlBody.includes('ais-dev-'));
  assert.ok(reset.htmlBody.includes('1 hour'));
  assert.ok(reset.textBody.includes('1 hour'));

  const daily = renderEmailTemplate('daily_summary', makeContext());
  assert.ok(!daily.htmlBody.includes('ais-dev-'));
  assert.ok(daily.htmlBody.includes(VERIFIED_PUBLIC_APP_URL));
  assert.ok(daily.unsubscribeUrl && daily.unsubscribeUrl.startsWith(VERIFIED_PUBLIC_APP_URL));
});

// 9. Gmail SMTP sender fallback & zero Resend sandbox dependency
test('sender domain and SMTP config default safely to Gmail SMTP_USER and strip App Password spaces', () => {
  const prev = {
    SMTP_FROM: process.env.SMTP_FROM,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
  };
  try {
    delete process.env.SMTP_FROM;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    process.env.SMTP_USER = 'mailer@gmail.com';
    process.env.SMTP_PASS = 'abcd efgh ijkl mnop';

    assert.equal(getConfiguredEmailProvider(), 'smtp');
    assert.equal(resolveSafeFromAddress(), 'NutriMind Team <mailer@gmail.com>');
    assert.equal(getEmailSenderDomain(), 'gmail.com');
    assert.equal(isSandboxEmailSender(), false);

    const cfg = resolveSmtpConfig();
    assert.ok(cfg);
    assert.equal(cfg.host, 'smtp.gmail.com');
    assert.equal(cfg.port, 465);
    assert.equal(cfg.secure, true);
    assert.equal(cfg.pass, 'abcdefghijklmnop');

    process.env.SMTP_FROM = 'NutriMind <noreply@example.org>';
    assert.equal(getEmailSenderDomain(), 'example.org');
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  }
});

// 10. Provider stays preview_only when SMTP credentials are absent (ignores RESEND_API_KEY)
test('email provider ignores legacy RESEND_API_KEY and requires SMTP_USER + SMTP_PASS', () => {
  const prev = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
  };
  try {
    process.env.RESEND_API_KEY = 're_legacy_token';
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    assert.equal(getConfiguredEmailProvider(), 'preview_only');
    assert.equal(resolveSmtpConfig(), null);
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  }
});

// 11. Inline CID attachment rewriting heals current & legacy broken logo URLs
test('prepareEmailHtmlForDelivery attaches inline CID logo and heals legacy ibb.co webpage URLs', () => {
  const logoBuf = loadInlineEmailLogoBuffer();
  assert.ok(logoBuf && logoBuf.length > 1000, 'Expected real PNG logo bytes in public/email-logo.png');
  assert.equal(logoBuf.subarray(0, 4).toString('hex'), '89504e47', 'Expected valid PNG magic header');

  const modern = renderWelcomeBackEmail({ lang: 'ar', displayName: 'Sara' });
  const prepModern = prepareEmailHtmlForDelivery(modern.htmlBody);
  assert.equal(prepModern.hasInlineLogo, true);
  assert.ok(prepModern.html.includes(`src="cid:${EMAIL_LOGO_CID}"`));
  assert.ok(!prepModern.html.includes('ibb.co'));

  const legacyHtml =
    '<img src="https://ibb.co/vxKNQVNz" width="52" height="52" alt="NutriMind" style="display:block;" />';
  const prepLegacy = prepareEmailHtmlForDelivery(legacyHtml);
  assert.equal(prepLegacy.hasInlineLogo, true);
  assert.ok(prepLegacy.html.includes(`src="cid:${EMAIL_LOGO_CID}"`));
});

// 12. All 15 templates share unified NutriMind identity, dark mode, RTL/LTR, and zero personal/dev leaks
test('all 15 email templates share unified identity with dynamic non-owner recipients', () => {
  const allTypes: EmailTemplateType[] = [
    'welcome',
    'welcome_back',
    'email_verification',
    'password_reset',
    'password_changed',
    'login_security_alert',
    'email_changed',
    'email_change_verification',
    'daily_summary',
    'weekly_summary',
    'hydration_reminder',
    'meal_reminder',
    'goal_progress',
    'platform_update',
    'test_digest',
  ];

  for (const lang of ['ar', 'en'] as const) {
    for (const type of allTypes) {
      const rendered = renderEmailTemplate(
        type,
        makeContext({
          displayName: 'Sara Al-Harbi',
          email: 'sara.member@domain.test',
          lang,
          actionUrl: `${VERIFIED_PUBLIC_APP_URL}/verify?token=unit-test`,
          eventMeta: { newEmail: 'sara.new@domain.test', deviceHint: 'Safari iOS', timestampLabel: '2026-12-19 16:00 UTC' },
        })
      );
      assert.ok(rendered.htmlBody.includes('class="nm-card"'), `${type}/${lang} missing unified nm-card`);
      assert.ok(rendered.htmlBody.includes('prefers-color-scheme: dark'), `${type}/${lang} missing dark mode CSS`);
      assert.ok(rendered.htmlBody.includes('nm-wordmark-dark'), `${type}/${lang} missing unified wordmark`);
      assert.ok(rendered.htmlBody.includes(`dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`), `${type}/${lang} wrong direction`);
      assert.ok(rendered.htmlBody.includes(`${VERIFIED_PUBLIC_APP_URL}${VERIFIED_EMAIL_LOGO_PATH}`), `${type}/${lang} missing official logo URL`);
      assert.ok(!rendered.htmlBody.includes('ibb.co'), `${type}/${lang} leaked broken ibb.co URL`);
      assert.ok(!rendered.htmlBody.includes('ais-dev-'), `${type}/${lang} leaked ais-dev host`);
      assert.ok(!rendered.htmlBody.includes('ais-pre-'), `${type}/${lang} leaked ais-pre host`);
      assert.ok(!rendered.htmlBody.includes('localhost'), `${type}/${lang} leaked localhost`);
      assert.ok(!rendered.htmlBody.includes('raghad.alshawafy2@gmail.com'), `${type}/${lang} leaked owner personal email`);
      assert.ok(rendered.htmlBody.includes('nm-footer'), `${type}/${lang} missing unified footer`);
      assert.ok(rendered.textBody.trim().length > 10, `${type}/${lang} empty plain text fallback`);
    }
  }
});

console.log(`\nAuth Emails Test Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}

