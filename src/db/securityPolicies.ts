import { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { getPrimaryAdminEmail } from '../lib/rbac.ts';

function buildAdminPool(): Pool {
  if (process.env.SQL_HOST && process.env.SQL_ADMIN_USER && process.env.SQL_ADMIN_PASSWORD) {
    return new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_ADMIN_USER,
      password: process.env.SQL_ADMIN_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: false,
      max: 2,
    });
  }
  if (process.env.DATABASE_URL) {
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
    });
  }
  return new Pool({
    host: process.env.PGHOST,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE,
    max: 2,
  });
}

/**
 * Installs PostgreSQL RBAC integrity trigger & audit table using privileged migration credentials.
 * Intended to be run during deployment/migration (`npm run db:apply-rbac`), NOT by the
 * least-privilege runtime server user.
 */
export async function applyDatabaseSecurityPolicies(): Promise<void> {
  const rawEmail = getPrimaryAdminEmail();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(rawEmail)) {
    throw new Error('Invalid PRIMARY_ADMIN_EMAIL format for database RBAC policy.');
  }

  const adminPool = buildAdminPool();
  const client = await adminPool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS rbac_audit_logs (
        id SERIAL PRIMARY KEY,
        actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT,
        target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        target_email TEXT,
        action TEXT NOT NULL,
        previous_role TEXT,
        new_role TEXT,
        outcome TEXT NOT NULL,
        reason TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS rbac_audit_logs_created_idx ON rbac_audit_logs (created_at);
      CREATE INDEX IF NOT EXISTS rbac_audit_logs_action_idx ON rbac_audit_logs (action);
    `);

    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'users_role_check' AND conrelid = 'users'::regclass
        ) THEN
          ALTER TABLE users
            ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'users_admin_verified_check' AND conrelid = 'users'::regclass
        ) THEN
          ALTER TABLE users
            ADD CONSTRAINT users_admin_verified_check
            CHECK (role <> 'admin' OR email_verified = TRUE);
        END IF;
      END
      $$;
    `);

    await client.query(`
      CREATE OR REPLACE FUNCTION enforce_users_rbac_integrity()
      RETURNS TRIGGER AS $$
      DECLARE
        primary_email CONSTANT TEXT := '${rawEmail}';
      BEGIN
        IF TG_OP = 'INSERT' THEN
          IF NEW.role = 'admin' AND COALESCE(NEW.email_verified, FALSE) = FALSE THEN
            RAISE EXCEPTION 'ADMIN_REQUIRES_VERIFIED_EMAIL: Cannot insert unverified account as admin.';
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
          IF NEW.role = 'admin' AND COALESCE(NEW.email_verified, FALSE) = FALSE THEN
            RAISE EXCEPTION 'ADMIN_REQUIRES_VERIFIED_EMAIL: Cannot grant admin role to an unverified account.';
          END IF;

          IF LOWER(TRIM(OLD.email)) = primary_email
             AND OLD.role = 'admin'
             AND NEW.role <> 'admin' THEN
            RAISE EXCEPTION 'PRIMARY_ADMIN_PROTECTED: Cannot demote the primary administrator account.';
          END IF;

          IF LOWER(TRIM(OLD.email)) = primary_email
             AND OLD.role = 'admin'
             AND LOWER(TRIM(NEW.email)) <> primary_email THEN
            RAISE EXCEPTION 'PRIMARY_ADMIN_PROTECTED: Cannot reassign the primary administrator email.';
          END IF;

          IF LOWER(TRIM(OLD.email)) = primary_email
             AND OLD.role = 'admin'
             AND COALESCE(NEW.email_verified, FALSE) = FALSE THEN
            RAISE EXCEPTION 'PRIMARY_ADMIN_PROTECTED: Primary administrator email verification cannot be cleared.';
          END IF;

          RETURN NEW;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await client.query(`DROP TRIGGER IF EXISTS trg_enforce_users_rbac_integrity ON users;`);
    await client.query(`
      CREATE TRIGGER trg_enforce_users_rbac_integrity
      BEFORE INSERT OR UPDATE ON users
      FOR EACH ROW
      EXECUTE FUNCTION enforce_users_rbac_integrity();
    `);
  } finally {
    client.release();
    await adminPool.end();
  }
}

/**
 * Read-only verification safe to call on startup with a least-privilege database user.
 */
export async function verifyDatabaseSecurityPolicies(): Promise<{
  auditTable: boolean;
  roleCheck: boolean;
  adminVerifiedCheck: boolean;
  trigger: boolean;
}> {
  const [auditRes, constraintsRes, triggerRes] = await Promise.all([
    db.execute(sql`SELECT to_regclass('public.rbac_audit_logs') IS NOT NULL AS ok`),
    db.execute(sql`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'users'::regclass
        AND conname IN ('users_role_check', 'users_admin_verified_check')
    `),
    db.execute(sql`
      SELECT tgname FROM pg_trigger
      WHERE tgrelid = 'users'::regclass
        AND tgname = 'trg_enforce_users_rbac_integrity'
    `),
  ]);

  const constraintNames = new Set(constraintsRes.rows.map((r: any) => r.conname));
  return {
    auditTable: Boolean((auditRes.rows[0] as any)?.ok),
    roleCheck: constraintNames.has('users_role_check'),
    adminVerifiedCheck: constraintNames.has('users_admin_verified_check'),
    trigger: triggerRes.rows.length > 0,
  };
}
