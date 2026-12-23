import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { closePoolGracefully, db } from '../src/db/index.ts';
import { rbacAuditLogs, users } from '../src/db/schema.ts';
import { getPrimaryAdminEmail } from '../src/lib/rbac.ts';

/**
 * Authorized, fail-closed primary administrator bootstrap script.
 *
 * Usage:
 *   ADMIN_BOOTSTRAP_SECRET="<secret >= 16 chars>" npm run admin:bootstrap
 *
 * Guarantees:
 * - Never grants admin automatically on signup or to the first user.
 * - Requires ADMIN_BOOTSTRAP_SECRET to be explicitly supplied (>= 16 chars).
 * - Only promotes the predefined PRIMARY_ADMIN_EMAIL (default: raghad.alshawafy2@gmail.com).
 * - Requires that account to already exist AND have verified its email address (email_verified = true).
 * - Uses a PostgreSQL advisory transaction lock to prevent race conditions.
 * - Records an immutable audit entry in `rbac_audit_logs`.
 * - Idempotent: running again when already admin logs no-op and exits 0.
 */
async function main() {
  const secret = (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim();
  if (!secret || secret.length < 16) {
    console.error(
      'Refusing to bootstrap admin: ADMIN_BOOTSTRAP_SECRET must be set (minimum 16 characters).'
    );
    process.exitCode = 1;
    return;
  }

  const targetEmail = getPrimaryAdminEmail();

  const outcome = await db.transaction(async (tx) => {
    // Serialize concurrent bootstrap attempts across instances
    await tx.execute(sql`SELECT pg_advisory_xact_lock(781234561)`);

    const rows = await tx
      .select()
      .from(users)
      .where(eq(users.email, targetEmail))
      .limit(1);

    if (rows.length === 0) {
      await tx.insert(rbacAuditLogs).values({
        actorEmail: 'cli:bootstrap-admin',
        targetEmail,
        action: 'primary_admin_bootstrap',
        outcome: 'denied',
        reason: 'PRIMARY_ADMIN_ACCOUNT_NOT_FOUND',
        metadata: { source: 'cli' },
      });
      return { ok: false as const, message: `Account not found for ${targetEmail}. Sign in and verify email first.` };
    }

    const user = rows[0];
    if (!user.emailVerified) {
      await tx.insert(rbacAuditLogs).values({
        actorEmail: 'cli:bootstrap-admin',
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'primary_admin_bootstrap',
        previousRole: user.role,
        newRole: user.role,
        outcome: 'denied',
        reason: 'EMAIL_NOT_VERIFIED',
        metadata: { source: 'cli' },
      });
      return {
        ok: false as const,
        message: `Refusing to grant admin: ${targetEmail} has not verified its email address yet.`,
      };
    }

    if (user.role === 'admin') {
      return {
        ok: true as const,
        alreadyAdmin: true,
        message: `${targetEmail} is already configured as verified admin (no changes made).`,
      };
    }

    await tx
      .update(users)
      .set({
        role: 'admin',
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, user.id));

    await tx.insert(rbacAuditLogs).values({
      actorEmail: 'cli:bootstrap-admin',
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'primary_admin_bootstrap',
      previousRole: user.role,
      newRole: 'admin',
      outcome: 'allowed',
      reason: 'AUTHORIZED_BOOTSTRAP',
      metadata: { source: 'cli' },
    });

    return {
      ok: true as const,
      alreadyAdmin: false,
      message: `Successfully bootstrapped primary admin role for ${targetEmail} (previous sessions revoked).`,
    };
  });

  if (!outcome.ok) {
    console.error(outcome.message);
    process.exitCode = 1;
  } else {
    console.log(outcome.message);
  }
}

main()
  .catch((err) => {
    console.error('Admin bootstrap failed:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePoolGracefully();
  });
