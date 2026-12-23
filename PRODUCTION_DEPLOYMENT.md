# NutriMind — Production Deployment & Operations Reference

> For the complete step-by-step GitHub & external hosting launch checklist (including Gmail SMTP App Password setup, Docker healthchecks, and post-deploy checks), see **[DEPLOYMENT.md](./DEPLOYMENT.md)**.

## Quick Reference Summary

### 1. Core Environment Variables
See **`.env.example`** for the full documented list (zero secrets are committed). At startup, `src/lib/envValidation.ts` validates configuration and logs `[Startup Error]` / `[Startup Warning]` notices without ever printing secret values.

Key highlights:
- `DATABASE_URL` (or `PG*` / `SQL_*`) — PostgreSQL connection (**required** in production).
- `PUBLIC_APP_URL` & `APP_URL` — canonical public HTTPS domain used for CORS, canonical/OG tags, email CTAs, and unsubscribe links.
- `AUTH_SECRET` — strong random 32+ byte secret for sessions and unsubscribe HMAC tokens.
- `SMTP_USER` + `SMTP_PASS` — Gmail address and 16-character Google App Password (`SMTP_HOST` defaults to `smtp.gmail.com`, `SMTP_PORT` defaults to `465`).
- `SMTP_FROM` — optional sender header (defaults to `NutriMind Team <SMTP_USER>`).
- `EMAIL_LOGO_URL` — leave empty to attach `public/email-logo.png` cleanly via inline CID (`cid:nutrimind-logo`). Avoid HTML viewer links like `ibb.co`.
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` — Web Push keys (`npx web-push generate-vapid-keys`).
- `CRON_SECRET` — protects `POST /api/cron/process-reminders`.

### 2. Email Templates & Verification
- **15 unified bilingual (Arabic RTL / English LTR) templates + Contact Support owner alert**, all sharing `buildUnifiedEmailShell()` with inline CID logo and dark-mode-safe panels.
- Public unauthenticated image endpoints: `GET /email-logo.png` and `GET /api/public/email-logo.png` (`image/png`, immutable cache, `Cross-Origin-Resource-Policy: cross-origin`, `Access-Control-Allow-Origin: *`).
- Run `npm run test:emails`, `npm run test:auth`, `npm run test:env`, `npm run test:rbac`, and `npm run test:e2e` before deploying.

### 3. Container Runtime (`Dockerfile`)
- Multi-stage Alpine Node 20 build with production `HEALTHCHECK` polling `GET /api/health`.
- Serves `dist/` and Express `/api/*` on `PORT` (default `8080` in Docker, `3000` locally).
