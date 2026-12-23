-- NutriMind — Additive Serverless & RBAC Integrity Migration
-- Safe to run with privileged PostgreSQL migration credentials against an existing database.
-- Replace <PRIMARY_ADMIN_EMAIL_LOWERCASE> before executing manually, OR run `npm run db:apply-rbac`.

-- 1. Shared serverless rate-limit buckets (already pushed via Drizzle UpdateSchema on Cloud SQL)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  window_expires_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_idx ON rate_limit_buckets (window_expires_at);

-- 2. Cross-instance atomic email idempotency claims (already pushed via Drizzle UpdateSchema on Cloud SQL)
CREATE TABLE IF NOT EXISTS email_idempotency_claims (
  claim_key TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'claimed',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_idempotency_claims_user_idx ON email_idempotency_claims (user_id);

-- 3. Optional partial unique index on successful email_logs rows (preserves historical failed retries)
-- Check for duplicates before enabling:
--   SELECT user_id, idempotency_key, COUNT(*) FROM email_logs
--   WHERE idempotency_key <> '' AND status IN ('sent', 'delivered', 'deferred', 'preview')
--   GROUP BY user_id, idempotency_key HAVING COUNT(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS email_logs_user_idempotency_sent_uidx
  ON email_logs (user_id, idempotency_key)
  WHERE idempotency_key <> '' AND status IN ('sent', 'delivered', 'deferred', 'preview');

-- 4. PostgreSQL RBAC Integrity Constraints & Trigger
-- Recommended command (reads PRIMARY_ADMIN_EMAIL safely from env):
--   npm run db:apply-rbac
--
-- Rollback (if ever required):
--   DROP TRIGGER IF EXISTS trg_enforce_users_rbac_integrity ON users;
--   DROP FUNCTION IF EXISTS enforce_users_rbac_integrity();
--   DROP INDEX IF EXISTS email_logs_user_idempotency_sent_uidx;
--   DROP TABLE IF EXISTS email_idempotency_claims;
--   DROP TABLE IF EXISTS rate_limit_buckets;
