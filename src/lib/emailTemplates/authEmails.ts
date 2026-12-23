export const VERIFIED_PUBLIC_APP_URL = 'https://nutrimind-275658058590.europe-west2.run.app';
export const VERIFIED_EMAIL_LOGO_PATH = '/email-logo.png';
export const EMAIL_LOGO_CID = 'nutrimind-logo';

export function escapeEmailHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Isolates Latin/LTR tokens (names, brands, emails, units) inside Arabic RTL
 * email headings and paragraphs so punctuation and reading order never scramble.
 */
export function isolateLtrHtml(input: string): string {
  return `<span dir="ltr" style="unicode-bidi:isolate;">${escapeEmailHtml(input)}</span>`;
}

/**
 * Escapes copy and wraps brand word "NutriMind" in an LTR isolate when inside Arabic text.
 */
export function formatEmailCopyHtml(input: string, isAr: boolean): string {
  const escaped = escapeEmailHtml(input);
  if (!isAr) return escaped;
  return escaped.replace(/NutriMind/g, '<span dir="ltr" style="unicode-bidi:isolate;">NutriMind</span>');
}

function isAuthWalledOrLocalHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    );
  } catch {
    return true;
  }
}

/**
 * Rejects HTML image-hosting webpage URLs (such as `https://ibb.co/<id>` or
 * album/share pages) that return `text/html` instead of raw image bytes.
 */
export function isDirectEmailImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (isAuthWalledOrLocalHost(rawUrl)) return false;
    const host = u.hostname.toLowerCase();
    const pathname = u.pathname.toLowerCase();
    // Known webpage-only viewer domains (never serve direct image bytes)
    if (host === 'ibb.co' || host === 'www.ibb.co') return false;
    if (host === 'drive.google.com' || host === 'docs.google.com') return false;
    if ((host === 'imgur.com' || host === 'www.imgur.com') && !pathname.match(/\.(png|jpe?g|webp|gif)$/)) {
      return false;
    }
    if (host === 'postimg.cc' || host === 'www.postimg.cc') return false;
    // Allow direct image file extensions (or verified direct CDN endpoints)
    if (pathname.match(/\.(png|jpe?g|webp|gif)$/)) return true;
    return false;
  } catch {
    return false;
  }
}

export function resolvePublicEmailAppUrl(candidateUrl?: string): string {
  const candidates = [
    process.env.PUBLIC_APP_URL,
    process.env.EMAIL_APP_URL,
    candidateUrl,
    process.env.APP_URL,
  ];
  for (const raw of candidates) {
    const trimmed = String(raw || '').trim().replace(/\/+$/, '');
    if (trimmed.startsWith('https://') && !isAuthWalledOrLocalHost(trimmed)) {
      return trimmed;
    }
  }
  return VERIFIED_PUBLIC_APP_URL;
}

export function resolveEmailLogoUrl(appUrl?: string): string {
  const explicit = String(process.env.EMAIL_LOGO_URL || '').trim();
  if (explicit && isDirectEmailImageUrl(explicit)) {
    return explicit;
  }
  const publicBase = resolvePublicEmailAppUrl(appUrl);
  return `${publicBase}${VERIFIED_EMAIL_LOGO_PATH}`;
}

export function extractVerifiedFirstName(displayName: string | null | undefined): string | null {
  const raw = String(displayName ?? '').trim();
  if (!raw) return null;
  const lowered = raw.toLowerCase();
  if (lowered === 'null' || lowered === 'undefined' || lowered === 'nan') return null;
  if (raw.includes('@')) return null;
  if (lowered === 'nutrimind user' || lowered === 'مستخدم nutrimind') return null;

  const cleaned = raw.replace(/[\r\n\t<>]+/g, ' ').trim();
  if (!cleaned) return null;
  const firstToken = cleaned.split(/\s+/)[0] || '';
  if (!firstToken || firstToken.length < 2) return null;
  if (firstToken.length > 28) {
    return `${firstToken.slice(0, 28)}…`;
  }
  return firstToken;
}

export interface UnifiedEmailShellParams {
  lang: 'ar' | 'en';
  preheader: string;
  eyebrow: string;
  headingHtml: string;
  plainTitle: string;
  supportingLead?: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  closingLead?: string;
  closingSignature?: string;
  footerTagline: string;
  footerNoticeHtml?: string;
  logoUrl: string;
  prefsUrl: string;
  unsubscribeUrl?: string;
  unsubscribeLabel?: string;
  noteHtml?: string;
  contentAlign?: 'center' | 'right' | 'left';
  maxWidthPx?: number;
}

/**
 * Single unified NutriMind editorial email layout shared by ALL transactional,
 * authentication, security, reminder, digest, and support emails.
 * Compatible with Light Mode, Dark Mode, RTL Arabic, LTR English, mobile, and Outlook.
 */
export function buildUnifiedEmailShell(params: UnifiedEmailShellParams): string {
  const isAr = params.lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const defaultAlign = isAr ? 'right' : 'left';
  const contentAlign = params.contentAlign ?? 'center';
  const maxWidth = params.maxWidthPx ?? 580;
  const fontFamily = isAr
    ? "'Tajawal', 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif";
  const safeCtaUrl = escapeEmailHtml(params.ctaUrl);
  const safeLogoUrl = escapeEmailHtml(params.logoUrl);
  const safePrefsUrl = escapeEmailHtml(params.prefsUrl);
  const safeUnsubUrl = params.unsubscribeUrl ? escapeEmailHtml(params.unsubscribeUrl) : '';
  const unsubText =
    params.unsubscribeLabel ||
    (isAr ? 'إلغاء الاشتراك من هذه الفئة' : 'Unsubscribe from this category');

  return `<!DOCTYPE html>
<html lang="${params.lang}" dir="${dir}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeEmailHtml(params.plainTitle)}</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:AllowPNG/>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body, table, td { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    img { border: 0; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }
    @media only screen and (max-width: 600px) {
      .nm-outer { padding: 18px 10px !important; }
      .nm-card { width: 100% !important; border-radius: 20px !important; }
      .nm-pad { padding: 26px 20px 24px !important; }
      .nm-footer-pad { padding: 18px 20px !important; }
      .nm-h1 { font-size: 22px !important; line-height: 1.4 !important; }
      .nm-lead { font-size: 15.5px !important; }
      .nm-body { font-size: 14.5px !important; line-height: 1.85 !important; }
      .nm-stack { display: block !important; width: 100% !important; box-sizing: border-box !important; margin-bottom: 8px !important; }
      .nm-btn { display: block !important; width: 100% !important; box-sizing: border-box !important; text-align: center !important; padding: 14px 20px !important; }
    }
    @media (prefers-color-scheme: dark) {
      body, .nm-outer { background-color: #0F1712 !important; }
      .nm-card { background-color: #16221B !important; border-color: #24382C !important; }
      .nm-accent { background-color: #4B8B59 !important; }
      .nm-wordmark-dark { color: #F4F7F2 !important; }
      .nm-wordmark-accent { color: #A8C98C !important; }
      .nm-eyebrow { color: #A8C98C !important; }
      .nm-eyebrow-pill { background-color: #1E3125 !important; border-color: #2F4B39 !important; color: #BFE0A6 !important; }
      .nm-h1 { color: #F4F7F2 !important; }
      .nm-lead { color: #D7E5D1 !important; }
      .nm-body { color: #C5D2C8 !important; }
      .nm-divider { border-color: #263B2E !important; }
      .nm-panel, .nm-note { background-color: #1D2D23 !important; border-color: #2D4536 !important; color: #D2DFD5 !important; }
      .nm-panel-warm { background-color: #25261D !important; border-color: #46432F !important; color: #E7DFC5 !important; }
      .nm-panel-title, .nm-stat-value { color: #F4F7F2 !important; }
      .nm-stat-accent { color: #A8C98C !important; }
      .nm-muted, .nm-stat-label { color: #A3B4A7 !important; }
      .nm-closing { color: #B4C3B8 !important; }
      .nm-sig { color: #F4F7F2 !important; }
      .nm-footer { background-color: #121D16 !important; border-color: #24382C !important; }
      .nm-footer-text { color: #96A79A !important; }
      .nm-footer-link { color: #A8C98C !important; }
      .nm-btn { background-color: #4B8B59 !important; color: #FFFFFF !important; }
    }
  </style>
</head>
<body class="nm-outer" style="margin:0;padding:0;background-color:#F8F6EF;font-family:${fontFamily};color:#26342B;-webkit-font-smoothing:antialiased;">
  <div style="display:none;font-size:1px;color:#F8F6EF;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    ${escapeEmailHtml(params.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="nm-outer" style="background-color:#F8F6EF;padding:36px 14px;">
    <tr>
      <td align="center" valign="top">
        <!--[if mso]><table role="presentation" width="${maxWidth}" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" dir="${dir}" class="nm-card" style="max-width:${maxWidth}px;width:100%;background-color:#FFFFFF;border:1px solid #E4E8DF;border-radius:24px;overflow:hidden;">
          <!-- Subtle Brand Top Accent -->
          <tr>
            <td class="nm-accent" style="height:4px;line-height:4px;font-size:0;background-color:#243D2D;background-image:linear-gradient(90deg,#243D2D 0%,#3D7148 58%,#A8C98C 100%);">&nbsp;</td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td class="nm-pad" style="padding:36px 38px 32px;text-align:${defaultAlign};">
              <!-- Unified Official Logo + Wordmark (transparent squircle PNG renders cleanly on both Light & Dark Mode) -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto 24px;">
                <tr>
                  <td align="center">
                    <img src="${safeLogoUrl}" width="58" height="58" alt="NutriMind" style="display:block;width:58px;height:58px;border:0;outline:none;text-decoration:none;margin:0 auto;" />
                    <div dir="ltr" style="margin-top:10px;font-size:20px;font-weight:800;letter-spacing:-0.4px;line-height:1.2;text-align:center;">
                      <span class="nm-wordmark-dark" style="color:#243D2D;">Nutri</span><span class="nm-wordmark-accent" style="color:#3D7148;">Mind</span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Hairline Botanical Divider -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
                <tr>
                  <td class="nm-divider" style="border-top:1px solid #E8ECE6;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>

              <!-- Eyebrow -->
              <p style="margin:0 0 12px;text-align:center;">
                <span class="nm-eyebrow-pill" style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:#F1F6EE;border:1px solid #DCE7D6;color:#2E5D3A;font-size:11.5px;font-weight:700;letter-spacing:${isAr ? '0px' : '0.4px'};">
                  ${escapeEmailHtml(params.eyebrow)}
                </span>
              </p>

              <!-- Primary Heading -->
              <h1 class="nm-h1" style="margin:0 0 10px;font-size:24px;line-height:1.4;font-weight:800;color:#243D2D;text-align:center;">
                ${params.headingHtml}
              </h1>

              ${
                params.supportingLead
                  ? `<p class="nm-lead" style="margin:0 0 20px;font-size:16px;line-height:1.65;font-weight:600;color:#3D7148;text-align:center;">${formatEmailCopyHtml(params.supportingLead, isAr)}</p>`
                  : ''
              }

              <!-- Body Content -->
              <div class="nm-body" style="font-size:15px;line-height:1.9;color:#3F5246;text-align:${contentAlign};margin:0 0 24px;">
                ${params.bodyHtml}
              </div>

              ${params.noteHtml ?? ''}

              <!-- Bulletproof Primary CTA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 28px;">
                <tr>
                  <td align="center">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${safeCtaUrl}" style="height:48px;v-text-anchor:middle;width:248px;" arcsize="25%" stroke="f" fillcolor="#3D7148">
                      <w:anchorlock/>
                      <center style="color:#FFFFFF;font-family:Tahoma,Arial,sans-serif;font-size:15px;font-weight:bold;">${escapeEmailHtml(params.ctaLabel)}</center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-->
                    <a href="${safeCtaUrl}" class="nm-btn" style="display:inline-block;background-color:#3D7148;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;line-height:1.25;padding:14px 34px;border-radius:14px;text-align:center;mso-padding-alt:0;">
                      ${formatEmailCopyHtml(params.ctaLabel, isAr)}
                    </a>
                    <!--<![endif]-->
                  </td>
                </tr>
              </table>

              <!-- Minimal Closing -->
              ${
                params.closingLead || params.closingSignature
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td class="nm-divider" style="border-top:1px solid #EEF1EC;padding-top:18px;text-align:center;">
                          ${params.closingLead ? `<p class="nm-closing" style="margin:0;font-size:13.5px;line-height:1.7;color:#5A6B5F;">${formatEmailCopyHtml(params.closingLead, isAr)}</p>` : ''}
                          ${params.closingSignature ? `<p class="nm-sig" style="margin:3px 0 0;font-size:13.5px;line-height:1.6;font-weight:800;color:#243D2D;">${formatEmailCopyHtml(params.closingSignature, isAr)}</p>` : ''}
                        </td>
                      </tr>
                    </table>`
                  : ''
              }
            </td>
          </tr>

          <!-- Unified Brand Footer -->
          <tr>
            <td class="nm-footer nm-footer-pad" style="background-color:#F5F3EC;border-top:1px solid #E8EAE1;padding:20px 32px;text-align:center;">
              <p class="nm-footer-text" style="margin:0;font-size:12px;line-height:1.65;color:#4D5F53;font-weight:600;">
                ${formatEmailCopyHtml(params.footerTagline, isAr)}
              </p>
              ${
                params.footerNoticeHtml
                  ? `<p class="nm-footer-text" style="margin:7px 0 0;font-size:11px;line-height:1.65;color:#627467;">${params.footerNoticeHtml}</p>`
                  : ''
              }
              <p class="nm-footer-text" style="margin:10px 0 0;font-size:11.5px;line-height:1.65;color:#627467;">
                <a href="${safePrefsUrl}" class="nm-footer-link" style="color:#243D2D;font-weight:700;text-decoration:underline;">
                  ${isAr ? 'إعدادات الحساب والتنبيهات' : 'Account & Notification Settings'}
                </a>${
                  safeUnsubUrl
                    ? ` &nbsp;·&nbsp; <a href="${safeUnsubUrl}" class="nm-footer-link" style="color:#627467;text-decoration:underline;">${escapeEmailHtml(unsubText)}</a>`
                    : ''
                }
              </p>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface AuthEmailRenderInput {
  lang: 'ar' | 'en';
  displayName?: string | null;
  emailVerified?: boolean;
  appUrl?: string;
  unsubscribeUrl?: string;
}

export interface AuthEmailRenderOutput {
  subject: string;
  htmlBody: string;
  textBody: string;
}

/**
 * EMAIL 01 — New User Registration Welcome Email
 * Minimal, warm, editorial Arabic-first design using official NutriMind identity.
 */
export function renderRegistrationWelcomeEmail(input: AuthEmailRenderInput): AuthEmailRenderOutput {
  const isAr = input.lang === 'ar';
  const firstName = extractVerifiedFirstName(input.displayName);
  const publicUrl = resolvePublicEmailAppUrl(input.appUrl);
  const logoUrl = resolveEmailLogoUrl(input.appUrl);
  const ctaUrl = `${publicUrl}/dashboard`;
  const prefsUrl = `${publicUrl}/notifications`;
  const needsVerificationNote = input.emailVerified === false;

  const subject = isAr
    ? 'أهلًا بك في NutriMind 🌿'
    : 'Welcome to NutriMind 🌿';

  const headingPlain = isAr
    ? firstName
      ? `يا هلا بك يا ${firstName}!`
      : 'يا هلا بك في NutriMind!'
    : firstName
      ? `Welcome to NutriMind, ${firstName}!`
      : 'Welcome to NutriMind!';

  const headingHtml = isAr
    ? firstName
      ? `يا هلا بك يا ${isolateLtrHtml(firstName)}&rlm;!`
      : `يا هلا بك في ${isolateLtrHtml('NutriMind')}&rlm;!`
    : firstName
      ? `Welcome to NutriMind, ${escapeEmailHtml(firstName)}!`
      : 'Welcome to NutriMind!';

  const supportingLead = isAr
    ? 'سعداء بانضمامك إلينا.'
    : 'We are glad you are here.';

  const bodyText = isAr
    ? 'من اليوم، صار عندك مكان هادئ يساعدك تخطط وجباتك، وتفهم خياراتك الغذائية، وتتابع رحلتك نحو نمط حياة أكثر وعيًا.'
    : 'Starting today, you have a calm space to plan your meals, understand your food choices, and follow your journey toward more mindful living.';

  const noteText = needsVerificationNote
    ? isAr
      ? 'أرسلنا لك رسالة منفصلة لتأكيد بريدك الإلكتروني وحماية حسابك.'
      : 'We sent a separate email with a link to verify your email address and keep your account secure.'
    : '';

  const noteHtml = noteText
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 6px;">
        <tr>
          <td class="nm-note" style="background-color:#F4F7F3;border:1px solid #DCE6DA;border-radius:14px;padding:12px 16px;font-size:13px;line-height:1.7;color:#415548;text-align:center;">
            ${formatEmailCopyHtml(noteText, isAr)}
          </td>
        </tr>
      </table>`
    : '';

  const ctaLabel = isAr ? 'ابدأ رحلتك' : 'Start Your Journey';
  const closingLead = isAr ? 'سعداء بوجودك معنا،' : 'Glad to have you with us,';
  const closingSignature = isAr ? 'فريق NutriMind' : 'The NutriMind Team';
  const footerTagline = isAr
    ? 'NutriMind — طريقة أذكى للتغذية والعافية اليومية.'
    : 'NutriMind — A Smarter Way to Nutrition & Daily Wellness.';

  const htmlBody = buildUnifiedEmailShell({
    lang: input.lang,
    preheader: isAr
      ? 'سعداء بانضمامك إلينا — رحلتك مع NutriMind تبدأ الآن.'
      : 'Glad you joined us — your NutriMind journey starts now.',
    eyebrow: isAr ? 'حساب جديد' : 'WELCOME ABOARD',
    plainTitle: headingPlain,
    headingHtml,
    supportingLead,
    bodyHtml: `<p style="margin:0;">${formatEmailCopyHtml(bodyText, isAr)}</p>`,
    noteHtml,
    ctaLabel,
    ctaUrl,
    closingLead,
    closingSignature,
    footerTagline,
    footerNoticeHtml: isAr
      ? 'هذه الرسالة تدعم تنظيم التغذية والعافية ولا تُعد استشارة طبية.'
      : 'This email supports daily nutrition & wellness tracking and is not medical advice.',
    logoUrl,
    prefsUrl,
    unsubscribeUrl: input.unsubscribeUrl,
    unsubscribeLabel: isAr ? 'إيقاف رسائل الترحيب والحساب' : 'Unsubscribe from account emails',
    contentAlign: 'center',
    maxWidthPx: 560,
  });

  const textBody = [
    headingPlain,
    supportingLead,
    '',
    bodyText,
    ...(noteText ? ['', noteText] : []),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    closingLead,
    closingSignature,
  ].join('\n');

  return { subject, htmlBody, textBody };
}

/**
 * EMAIL 02 — Returning User Welcome Back Email
 * Warm, human, concise, strictly separate from security alerts.
 */
export function renderWelcomeBackEmail(input: AuthEmailRenderInput): AuthEmailRenderOutput {
  const isAr = input.lang === 'ar';
  const firstName = extractVerifiedFirstName(input.displayName);
  const publicUrl = resolvePublicEmailAppUrl(input.appUrl);
  const logoUrl = resolveEmailLogoUrl(input.appUrl);
  const ctaUrl = `${publicUrl}/dashboard`;
  const prefsUrl = `${publicUrl}/notifications`;

  const subject = isAr
    ? 'نورتنا من جديد في NutriMind 🌿'
    : 'Welcome back to NutriMind 🌿';

  const headingPlain = isAr
    ? firstName
      ? `نورتنا من جديد يا ${firstName}!`
      : 'نورتنا من جديد!'
    : firstName
      ? `Welcome back, ${firstName}!`
      : 'Welcome back!';

  const headingHtml = isAr
    ? firstName
      ? `نورتنا من جديد يا ${isolateLtrHtml(firstName)}&rlm;!`
      : 'نورتنا من جديد&rlm;!'
    : firstName
      ? `Welcome back, ${escapeEmailHtml(firstName)}!`
      : 'Welcome back!';

  const supportingLead = isAr
    ? 'سعداء برجعتك لنا.'
    : 'So glad to see you again.';

  const line1 = isAr
    ? 'مكانك محفوظ، ورحلتك معنا مستمرة بكل سهولة.'
    : 'Your space is right where you left it, and your NutriMind journey continues.';
  const line2 = isAr
    ? 'نتمنى لك تجربة مريحة وخيارات غذائية متوازنة كل يوم.'
    : 'Wishing you an enjoyable experience and more mindful food choices every day.';

  const ctaLabel = isAr ? 'العودة إلى NutriMind' : 'Return to NutriMind';
  const closingLead = isAr ? 'بانتظار إنجازاتك القادمة،' : 'Looking forward to your next milestone,';
  const closingSignature = isAr ? 'فريق NutriMind' : 'The NutriMind Team';
  const footerTagline = isAr
    ? 'NutriMind — طريقة أذكى للتغذية والعافية اليومية.'
    : 'NutriMind — A Smarter Way to Nutrition & Daily Wellness.';

  const htmlBody = buildUnifiedEmailShell({
    lang: input.lang,
    preheader: isAr
      ? 'مكانك محفوظ، ورحلتك مع NutriMind مستمرة.'
      : 'Your space is ready and your NutriMind journey continues.',
    eyebrow: isAr ? 'عودة موفقة' : 'WELCOME BACK',
    plainTitle: headingPlain,
    headingHtml,
    supportingLead,
    bodyHtml: `<p style="margin:0 0 8px;">${formatEmailCopyHtml(line1, isAr)}</p><p style="margin:0;">${formatEmailCopyHtml(line2, isAr)}</p>`,
    ctaLabel,
    ctaUrl,
    closingLead,
    closingSignature,
    footerTagline,
    footerNoticeHtml: isAr
      ? 'هذه الرسالة تدعم تنظيم التغذية والعافية ولا تُعد استشارة طبية.'
      : 'This email supports daily nutrition & wellness tracking and is not medical advice.',
    logoUrl,
    prefsUrl,
    unsubscribeUrl: input.unsubscribeUrl,
    unsubscribeLabel: isAr ? 'إيقاف رسائل الترحيب والحساب' : 'Unsubscribe from account emails',
    contentAlign: 'center',
    maxWidthPx: 560,
  });

  const textBody = [
    headingPlain,
    supportingLead,
    '',
    line1,
    line2,
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    closingLead,
    closingSignature,
  ].join('\n');

  return { subject, htmlBody, textBody };
}
