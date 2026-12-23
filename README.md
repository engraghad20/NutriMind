# NutriMind

<img width="1280" height="1600" alt="WhatsApp Image 2026-12-18 at 5 58 17 PM (2)" src="https://github.com/user-attachments/assets/b53bedd2-25a2-46c1-93d5-8fe90cc964b2" />
<img width="1280" height="1600" alt="WhatsApp Image 2026-12-18 at 5 58 17 PM (1)" src="https://github.com/user-attachments/assets/4e6e8085-10f2-4db5-b5e8-4f0afc523e5a" />


**A Smarter Way to Nutrition.**

NutriMind is an Arabic-first (RTL) and English (LTR) nutrition, fitness, meal planning, barcode scanning, and wellness platform built with React, Vite, Express, TypeScript, and PostgreSQL.

## Key Features

- **75-Recipe Food Library**: 5 structured categories (Breakfast, Lunch, Dinner, Snacks, Juices & Smoothies) with per-serving macro scaling.
- **Science-Based Nutrition Calculator**: BMR, TDEE, daily calorie goal, protein, carbs, fat, and fiber targets (Mifflin-St Jeor).
- **Food Diary & Meal Planner**: Daily logging across meal slots, history calendar, weekly Saturday–Friday planner, and smart grocery lists.
- **Fitness, Hydration & Habits**: Steps, workouts, water intake, streaks, and achievement badges.
- **Barcode Scanner & AI Meal Analysis**: Live camera barcode lookup (Open Food Facts) and server-side AI food image analysis & nutrition guidance.
- **Authentication & Role-Based Security**: First-party email/password authentication (`scrypt` hashing + HMAC sessions), Google Sign-In, email verification, password reset, email change verification, and PostgreSQL-enforced RBAC policies.
- **Production Email Infrastructure**: 15 unified Arabic/English transactional email templates plus Contact Support owner alerts, Resend HTTPS API and SMTP fallback, inline CID brand logo (`public/email-logo.png`), dark-mode-safe HTML, retry/backoff, idempotency, delivery logs (`email_logs`), and Svix-verified Resend webhooks.
- **Smart Reminders & Web Push**: Timezone-aware scheduler with background browser push notifications (`public/sw.js`) and optional external cron endpoint.

## Tech Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS 4, TypeScript, Lucide icons, Recharts, Motion
- **Backend**: Node.js 20, Express 4, TypeScript (`tsx`), Drizzle ORM, PostgreSQL (`pg`), Zod
- **Email & Notifications**: Resend API / Nodemailer SMTP, inline CID logo, Web Push (`web-push`)
- **AI**: `@google/genai` (server-side only via `/api/*`)
- **Deployment**: Docker (`Dockerfile` + `HEALTHCHECK`), Cloud Run / Railway / Render / Fly.io, or Netlify static + serverless config (`netlify.toml`)

## Requirements

- Node.js **20+**
- PostgreSQL **14+**
- A verified custom domain + Resend account (or SMTP credentials) for sending live emails to all users

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in your `DATABASE_URL` (or `PG*` / `SQL_*` vars), `AUTH_SECRET`, and optional email / AI / Web Push keys. Never commit `.env` to GitHub.

3. **Apply PostgreSQL RBAC policies & bootstrap primary admin (optional)**
   ```bash
   npm run db:apply-rbac
   npm run admin:bootstrap
   ```

4. **Run in development**
   ```bash
   npm run dev
   ```
   The app and API start on `http://localhost:3000`. At startup, `src/lib/envValidation.ts` prints a safe summary of configured services (never logging secret values).

## Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Express + Vite dev server on port 3000 |
| `npm run build` | Build production frontend bundle to `dist/` |
| `npm run start` | Run production Express server serving `dist/` and `/api/*` |
| `npm run lint` | Type-check TypeScript (`tsc --noEmit`) |
| `npm run test:env` | Test startup environment validator & secret redaction |
| `npm run test:emails` | Test all email templates, logo validation & bidi isolation |
| `npm run test:auth` | Test registration & auth flows |
| `npm run test:rbac` | Verify RBAC authorization & security checks |
| `npm run test:e2e` | Run platform end-to-end tests |
| `npm run test:ai` | Run AI assistant checks |
| `npm run db:apply-rbac` | Apply PostgreSQL RBAC constraints & triggers |
| `npm run admin:bootstrap` | Bootstrap primary administrator account |

## Email & Brand Logo Architecture

- **Official Email Logo**: `public/email-logo.png` (160×160 RGBA PNG with transparent squircle corners for crisp rendering in both Light Mode and Dark Mode).
- **Inline CID Delivery**: Transactional emails attach `public/email-logo.png` inline (`cid:nutrimind-logo`) via SMTP, eliminating broken third-party viewer links (such as `ibb.co`).
- **Public Fallback Endpoints**: `GET /email-logo.png` and `GET /api/public/email-logo.png` serve the PNG with immutable cache headers and cross-origin access.
- **Gmail SMTP Configuration**: Configure `SMTP_USER` and `SMTP_PASS` (16-character Google App Password). `SMTP_HOST` defaults to `smtp.gmail.com` and `SMTP_PORT` defaults to `465` (SSL).

## Deployment

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the complete step-by-step production deployment guide covering GitHub, Docker hosting (Railway, Render, Fly.io, Google Cloud Run), PostgreSQL setup, Gmail SMTP App Password configuration, VAPID push keys, and post-deploy checks.

## Security Notes

- Zero secrets or API keys are hardcoded or committed to the repository.
- `.gitignore` excludes `.env*` (except `.env.example`), private keys (`*.pem`, `*.key`), service account JSON files, and local inspection artifacts.
- All privileged operations and AI API calls execute server-side behind auth and RBAC middleware.
- Startup environment validation checks production readiness and never prints secret values.
