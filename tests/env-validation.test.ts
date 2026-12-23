import assert from 'node:assert/strict';
import { validateRuntimeEnvironment } from '../src/lib/envValidation.ts';

function run() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  };

  check('flags missing database as error in production', () => {
    const res = validateRuntimeEnvironment({ NODE_ENV: 'production' });
    assert.equal(res.ok, false);
    assert.equal(res.databaseConfigured, false);
    assert.ok(res.errors.some((e) => e.includes('DATABASE_URL')));
  });

  check('accepts Gmail SMTP with App Password without Resend keys or webhook secret', () => {
    const res = validateRuntimeEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://user:supersecretpassword@db.internal:5432/nutrimind',
      SMTP_USER: 'owner@gmail.com',
      SMTP_PASS: 'abcd efgh ijkl mnop',
      AUTH_SECRET: 'short',
      APP_URL: 'http://localhost:3000',
      EMAIL_LOGO_URL: 'https://ibb.co/vxKNQVNz',
      VAPID_PUBLIC_KEY: 'only-public',
    });

    assert.equal(res.ok, true);
    assert.equal(res.databaseConfigured, true);
    assert.equal(res.emailProvider, 'smtp');
    assert.equal(res.isSandboxSender, false);
    assert.equal(res.webhookConfigured, false);
    assert.equal(res.pushConfigured, false);
    assert.ok(!res.warnings.some((w) => w.includes('RESEND_API_KEY')));
    assert.ok(!res.warnings.some((w) => w.includes('RESEND_WEBHOOK_SECRET')));
    assert.ok(!res.warnings.some((w) => w.includes('Sandbox')));
    assert.ok(res.warnings.some((w) => w.includes('EMAIL_LOGO_URL')));
    assert.ok(res.warnings.some((w) => w.includes('AUTH_SECRET')));
    assert.ok(res.warnings.some((w) => w.includes('PUBLIC_APP_URL')));
    assert.ok(res.warnings.some((w) => w.includes('VAPID_PRIVATE_KEY')));

    const serialized = JSON.stringify(res);
    assert.ok(!serialized.includes('supersecretpassword'));
    assert.ok(!serialized.includes('abcd efgh ijkl mnop'));
    assert.ok(!serialized.includes('only-public'));
  });

  check('reports clean production configuration with Gmail SMTP and zero Resend vars', () => {
    const res = validateRuntimeEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://app:secret@db.example.com:5432/nutrimind',
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_USER: 'nutrimind.mailer@gmail.com',
      SMTP_PASS: 'abcdefghijklmnop',
      SMTP_FROM: 'NutriMind <nutrimind.mailer@gmail.com>',
      AUTH_SECRET: '0123456789abcdef0123456789abcdef',
      PUBLIC_APP_URL: 'https://app.nutrimind.example',
      VAPID_PUBLIC_KEY: 'pub_key_value',
      VAPID_PRIVATE_KEY: 'priv_key_value',
      GEMINI_API_KEY: 'gem_key_value',
      CRON_SECRET: 'cron_secret_value',
    });

    assert.equal(res.ok, true);
    assert.equal(res.emailProvider, 'smtp');
    assert.equal(res.isSandboxSender, false);
    assert.equal(res.pushConfigured, true);
    assert.equal(res.aiConfigured, true);
    assert.equal(res.errors.length, 0);
    assert.equal(res.warnings.length, 0);
  });

  check('warns if legacy resend.dev sender remains in SMTP_FROM', () => {
    const res = validateRuntimeEnvironment({
      NODE_ENV: 'development',
      SQL_HOST: '127.0.0.1',
      SQL_USER: 'postgres',
      SQL_DB_NAME: 'nutrimind',
      SMTP_USER: 'owner@gmail.com',
      SMTP_PASS: 'smtp_secret_pass',
      SMTP_FROM: 'NutriMind <onboarding@resend.dev>',
    });

    assert.equal(res.ok, true);
    assert.equal(res.emailProvider, 'smtp');
    assert.ok(res.warnings.some((w) => w.includes('resend.dev')));
    assert.ok(!JSON.stringify(res).includes('smtp_secret_pass'));
  });

  check('ignores legacy RESEND_API_KEY and falls back to preview_only when SMTP is unset', () => {
    const res = validateRuntimeEnvironment({
      NODE_ENV: 'development',
      PGHOST: 'localhost',
      PGUSER: 'postgres',
      PGDATABASE: 'nutrimind',
      RESEND_API_KEY: 're_legacy_ignored',
    });

    assert.equal(res.ok, true);
    assert.equal(res.emailProvider, 'preview_only');
    assert.ok(res.warnings.some((w) => w.includes('SMTP_USER and SMTP_PASS')));
  });

  console.log(`\nenv-validation.test.ts: ${passed} passed, 0 failed`);
}

run();
