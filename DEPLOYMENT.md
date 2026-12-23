# NutriMind — Production Deployment Guide

This guide walks through deploying **NutriMind** from GitHub to a production host so **all users** can sign up, verify their emails, reset passwords, receive live notifications, and persist data safely in PostgreSQL.

---

## 1. Choose the Right Hosting Architecture

NutriMind is a **full-stack Node.js + Express + PostgreSQL + Vite** application. For the simplest and most reliable production setup (including persistent scheduler, inline email attachments, Web Push, and crisp static asset serving), deploy the included **`Dockerfile`** to any container host:

- **Railway** / **Render** / **Fly.io** / **Google Cloud Run** (recommended — full Express server + `HEALTHCHECK` + background scheduler).
- **Important Note on Free Subdomains**: Free subdomains like `*.netlify.app` or `*.onrender.com` **cannot** be verified as sending domains in Resend. Purchase a custom domain (e.g. `nutrimind.sa` or `yourdomain.com`) to enable email delivery to **all** users.

---

## 2. Push Cleanly to GitHub

1. Confirm no `.env` files, private keys, or secrets exist in your working tree (`.gitignore` already excludes `.env*`, `*.pem`, `*.key`, `*-service-account*.json`, `.netlify/`, `_qa_inspect/`, `tmp/`).
2. Run a quick local check before pushing:
   ```bash
   npm run build
   npm run lint
   npm run test:env
   npm run test:emails
   ```
3. Push the repository to your GitHub repo and connect it to your chosen host.

---

## 3. Provision PostgreSQL

1. Create a managed PostgreSQL database (Railway Postgres, Neon, Supabase Postgres, Render Postgres, or Cloud SQL).
2. Copy the connection string into `DATABASE_URL` (or set `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`).
3. Apply the RBAC security policies and bootstrap your primary admin account once after the database is reachable:
   ```bash
   npm run db:apply-rbac
   npm run admin:bootstrap
   ```

---

## 4. Configure Production Environment Variables

Set these variables in your hosting provider's dashboard (do **not** commit them to GitHub):

### Required Core Variables
| Variable | Example / Generation | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production serving & strict validation |
| `PORT` | `8080` (or provider default) | HTTP listening port |
| `DATABASE_URL` | `postgresql://...` | PostgreSQL connection string |
| `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | Signs sessions & one-click unsubscribe tokens |
| `PUBLIC_APP_URL` | `https://app.yourdomain.com` | Canonical HTTPS URL for email links, logo fallback & OG tags |
| `APP_URL` | `https://app.yourdomain.com` | Base canonical origin for CORS & redirects |
| `PRIMARY_ADMIN_EMAIL` | `admin@yourdomain.com` | Primary administrator account email |

### Transactional Email (Gmail SMTP with App Password)
| Variable | Example | Purpose |
| :--- | :--- | :--- |
| `SMTP_HOST` | `smtp.gmail.com` | SMTP server (defaults to `smtp.gmail.com` if omitted) |
| `SMTP_PORT` | `465` | SSL port `465` (default for Gmail) or STARTTLS `587` |
| `SMTP_USER` | `your-account@gmail.com` | Your Gmail account email |
| `SMTP_PASS` | *(16-char App Password)* | Google App Password (spaces are stripped automatically) |
| `SMTP_FROM` | `NutriMind <your-account@gmail.com>` | Optional sender header (defaults to `NutriMind Team <SMTP_USER>`) |
| `EMAIL_REPLY_TO` | `your-account@gmail.com` | Optional Reply-To address |
| `EMAIL_LOGO_URL` | *(leave empty)* | Leave empty to use inline CID `public/email-logo.png` (recommended) |
| `CONTACT_OWNER_EMAIL` | `support@yourdomain.com` | Recipient for Contact Us submissions (defaults to `PRIMARY_ADMIN_EMAIL`) |
| `WELCOME_BACK_COOLDOWN_HOURS` | `24` | Minimum hours between returning-login emails |

### Optional Capabilities
| Variable | Purpose |
| :--- | :--- |
| `ALLOWED_ORIGINS` | Comma-separated extra allowed origins (e.g. `https://www.yourdomain.com`) |
| `GEMINI_API_KEY` | Server-side AI meal analysis & nutrition assistant |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Background Web Push (`npx web-push generate-vapid-keys`) |
| `CRON_SECRET` | Protects `POST /api/cron/process-reminders` for external schedulers |
| `ADMIN_BOOTSTRAP_SECRET` | One-time HTTP admin bootstrap (leave empty in steady state) |

> On boot, NutriMind logs a single `[Startup]` summary line plus any `[Startup Error]` or `[Startup Warning]` notices **without ever printing secret values**.

---

## 5. Create a Gmail App Password (No Domain Required)

1. Open your Google Account → **Security**.
2. Enable **2-Step Verification** if it is not already enabled.
3. Search for **App passwords** (كلمات مرور التطبيقات).
4. Create a new app password (e.g. name it `NutriMind`).
5. Copy the generated 16-character password and configure your host environment variables:
   ```env
   SMTP_HOST="smtp.gmail.com"
   SMTP_PORT="465"
   SMTP_USER="your-account@gmail.com"
   SMTP_PASS="xxxx xxxx xxxx xxxx"
   SMTP_FROM="NutriMind <your-account@gmail.com>"
   ```
   *(NutriMind automatically strips spaces from Gmail App Passwords and defaults `SMTP_HOST`/`SMTP_PORT` to Gmail SSL.)*
6. **Do NOT** set `EMAIL_LOGO_URL` to a webpage URL like `ibb.co` — leave it empty so `public/email-logo.png` is attached cleanly via inline CID (`cid:nutrimind-logo`) in every email.

---

## 7. Firebase Authorized Domains (If Using Google Sign-In)

Add your production hostname (e.g. `app.yourdomain.com`) inside:
**Firebase Console → Authentication → Settings → Authorized Domains**.

---

## 8. Background Reminders & Scale-to-Zero Hosting

The Express server runs a timezone-aware reminder scheduler every 60 seconds. If your host scales containers down to zero when idle, configure an external scheduler (Cloud Scheduler, cron-job.org, GitHub Actions cron) every 1–5 minutes:

- **Method**: `POST`
- **URL**: `https://app.yourdomain.com/api/cron/process-reminders`
- **Header**: `Authorization: Bearer <CRON_SECRET>`

---

## 9. Post-Deployment Verification Checklist

Run these checks right after your production deploy completes:

1. **Health endpoint**: `curl -s https://app.yourdomain.com/api/health`
   - Confirm `ok: true`, `database: "ok"`, `emailConfigured: true`, `emailProvider: "smtp"`.
2. **Email logo endpoint**: `curl -I https://app.yourdomain.com/email-logo.png`
   - Confirm HTTP `200`, `content-type: image/png`, `cross-origin-resource-policy: cross-origin`, `access-control-allow-origin: *`.
3. **Public email delivery test**: Register with a **brand-new email address** and confirm:
   - Verification email arrives in Inbox (check Spam on first send if needed).
   - Official NutriMind triple-leaf logo renders cleanly in Light Mode and Dark Mode (no broken icon).
   - Verification link opens your live domain and activates the account.
4. **Password reset test**: Request a reset for that account and verify the link works.
5. **Startup logs check**: Confirm `[Startup]` prints `db=configured email=smtp` with zero `[Startup Error]` lines.
