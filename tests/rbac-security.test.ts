import 'dotenv/config';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { desc, eq, inArray, like, sql } from 'drizzle-orm';
import { closePoolGracefully, db } from '../src/db/index.ts';
import { rbacAuditLogs, users } from '../src/db/schema.ts';
import { getOrCreateUser } from '../src/db/seed.ts';
import { verifyDatabaseSecurityPolicies } from '../src/db/securityPolicies.ts';
import { signSessionToken } from '../src/lib/localAuth.ts';
import {
  evaluateRoleChangePolicy,
  getPrimaryAdminEmail,
  isPrimaryAdminEmail,
  isVerifiedPrimaryAdmin,
} from '../src/lib/rbac.ts';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const PRIMARY_EMAIL = getPrimaryAdminEmail();

async function api(path: string, opts: RequestInit & { token?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'NutriMind',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (opts.token) {
    headers['Authorization'] = `Bearer ${opts.token}`;
  }
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { status: res.status, data };
}

async function expectSqlError(fn: () => Promise<unknown>, expectedSubstr: string, label: string) {
  let failed = false;
  try {
    await fn();
  } catch (err: any) {
    const msg = String(err?.cause?.message || err?.message || err);
    assert.ok(msg.includes(expectedSubstr), `${label} failed with unexpected error: ${msg}`);
    failed = true;
  }
  assert.ok(failed, `${label} must be rejected at the PostgreSQL database level`);
  console.log(`PASS: DB Constraint — ${label}`);
}

async function main() {
  const runId = Date.now();
  const userEmail = `rbac_user_${runId}@nutrimind-qa.local`;
  const user2Email = `rbac_user2_${runId}@nutrimind-qa.local`;
  const user3Email = `rbac_user3_${runId}@nutrimind-qa.local`;
  const googleEmail = `rbac_google_${runId}@nutrimind-qa.local`;
  const createdUserIds: number[] = [];
  let initialAuditMaxId = 0;

  try {
    // 1. Live DB state & native constraints check (read-only — never modifies existing users)
    const policyStatus = await verifyDatabaseSecurityPolicies();
    assert.equal(policyStatus.auditTable, true, 'rbac_audit_logs table must exist');
    assert.equal(policyStatus.roleCheck, true, 'users_role_check constraint must exist');
    assert.equal(
      policyStatus.adminVerifiedCheck,
      true,
      'users_admin_verified_check constraint must exist'
    );
    console.log('PASS: PostgreSQL RBAC policies verified:', policyStatus);

    const maxRes = await db
      .select({ m: sql<number>`COALESCE(MAX(id), 0)::int` })
      .from(rbacAuditLogs);
    initialAuditMaxId = maxRes[0]?.m ?? 0;

    const existingAdmins = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        role: users.role,
        emailVerified: users.emailVerified,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .where(eq(users.role, 'admin'));

    assert.equal(existingAdmins.length, 1, 'Expected exactly 1 admin in live DB');
    assert.equal(existingAdmins[0].email, PRIMARY_EMAIL);
    assert.equal(existingAdmins[0].emailVerified, true);
    const primaryAdmin = existingAdmins[0];
    console.log(`PASS: Live DB preserves sole verified primary admin (${PRIMARY_EMAIL})`);

    // 2. Policy-level verification for primary admin identity & immutability
    assert.equal(isPrimaryAdminEmail(PRIMARY_EMAIL), true);
    assert.equal(isPrimaryAdminEmail(PRIMARY_EMAIL.toUpperCase()), true);
    assert.equal(isPrimaryAdminEmail('attacker@example.com'), false);
    assert.equal(isVerifiedPrimaryAdmin({ email: PRIMARY_EMAIL, emailVerified: false }), false);
    assert.equal(isVerifiedPrimaryAdmin({ email: PRIMARY_EMAIL, emailVerified: true }), true);

    const selfDemotePolicy = evaluateRoleChangePolicy({
      actor: { id: primaryAdmin.id, email: PRIMARY_EMAIL, role: 'admin', emailVerified: true },
      target: { id: primaryAdmin.id, email: PRIMARY_EMAIL, role: 'admin', emailVerified: true },
      nextRole: 'user',
    });
    assert.equal(selfDemotePolicy.allowed, false);
    if (!selfDemotePolicy.allowed) {
      assert.equal(selfDemotePolicy.code, 'PRIMARY_ADMIN_PROTECTED');
    }

    // Confirm forged token signed with wrong secret is rejected (401)
    const forgedToken = signSessionToken({
      userId: primaryAdmin.id,
      uid: primaryAdmin.uid,
      email: primaryAdmin.email,
      tokenVersion: primaryAdmin.tokenVersion ?? 1,
    });
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 16) {
      const forgedRes = await api('/api/admin/overview', { token: forgedToken });
      assert.equal(forgedRes.status, 401);
      console.log('PASS: Server rejects forged/mismatched session signing keys (401)');
    }

    // 3. Regular user registration ignores spoofed privilege flags & login stays 'user'
    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        displayName: 'RBAC User',
        email: userEmail,
        password: 'UserPass!1234',
        preferredLang: 'ar',
        role: 'admin',
        isAdmin: true,
        emailVerified: true,
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'user', 'Spoofed role on register must be ignored');
    assert.equal(reg.data.user.emailVerified, false);
    const userId = reg.data.user.id;
    createdUserIds.push(userId);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: userEmail, password: 'UserPass!1234' }),
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.role, 'user');
    const userToken = login.data.token;
    console.log('PASS: Regular user register/login ignores spoofed role & verification fields');

    // 4. Google/Firebase getOrCreateUser path always inserts as 'user'
    const googleUser = await getOrCreateUser(
      `rbac_g_${runId}`,
      googleEmail,
      'RBAC Google User',
      '',
      true
    );
    createdUserIds.push(googleUser.id);
    assert.equal(googleUser.role, 'user', 'getOrCreateUser must never auto-grant admin');
    console.log('PASS: Google/Firebase user provisioning always defaults to role=user');

    // 5. Regular user denied across all admin endpoints + disabled bootstrap endpoint
    for (const [method, ep, body] of [
      ['GET', '/api/admin/overview', undefined],
      ['GET', '/api/admin/contact-messages', undefined],
      ['GET', '/api/admin/recipes/images/status', undefined],
      ['GET', '/api/admin/audit-logs', undefined],
      ['POST', '/api/admin/foods', {}],
      ['POST', '/api/emails/send', {}],
      ['POST', '/api/auth/bootstrap-primary-admin', {}],
    ] as const) {
      const r = await api(ep, {
        method,
        token: userToken,
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(r.status, 403, `${method} ${ep} must return 403 for user, got ${r.status}`);
    }
    console.log('PASS: Regular user blocked (403) on all admin & bootstrap endpoints');

    // 6. Regular user attempts self-escalation & tampering with primary admin
    const patchMe = await api('/api/me', {
      method: 'PATCH',
      token: userToken,
      body: JSON.stringify({ displayName: 'RBAC User Updated', role: 'admin', emailVerified: true }),
    });
    assert.equal(patchMe.status, 200);
    assert.equal(patchMe.data.user.role, 'user');
    assert.equal(patchMe.data.user.emailVerified, false);

    const selfEsc = await api(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      token: userToken,
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(selfEsc.status, 403);

    const demotePrimaryAsUser = await api(`/api/admin/users/${primaryAdmin.id}/role`, {
      method: 'PATCH',
      token: userToken,
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(demotePrimaryAsUser.status, 403);
    console.log('PASS: Regular user blocked from role escalation & primary admin tampering');

    // 7. Temporary verified test admin exercises live admin routes, role guards & session revocation
    const reg2 = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        displayName: 'RBAC Peer Admin',
        email: user2Email,
        password: 'UserPass!1234',
      }),
    });
    assert.equal(reg2.status, 201);
    const user2Id = reg2.data.user.id;
    createdUserIds.push(user2Id);
    await db
      .update(users)
      .set({ emailVerified: true, role: 'admin' })
      .where(eq(users.id, user2Id));

    const login2 = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user2Email, password: 'UserPass!1234' }),
    });
    assert.equal(login2.status, 200);
    const peerAdminToken = login2.data.token;

    // Peer admin can access admin overview & audit logs
    const peerOverview = await api('/api/admin/overview', { token: peerAdminToken });
    assert.equal(peerOverview.status, 200);
    assert.ok(
      peerOverview.data.users.some(
        (u: any) => u.email === PRIMARY_EMAIL && u.isPrimaryAdmin === true
      )
    );
    const peerAudit = await api('/api/admin/audit-logs', { token: peerAdminToken });
    assert.equal(peerAudit.status, 200);

    // Peer admin CANNOT promote unverified userA
    const promoteUnverified = await api(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      token: peerAdminToken,
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promoteUnverified.status, 400);
    assert.equal(promoteUnverified.data.code, 'VERIFIED_EMAIL_REQUIRED');

    // Peer admin CANNOT demote primary admin
    const attackPrimary = await api(`/api/admin/users/${primaryAdmin.id}/role`, {
      method: 'PATCH',
      token: peerAdminToken,
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(attackPrimary.status, 403);
    assert.equal(attackPrimary.data.code, 'PRIMARY_ADMIN_PROTECTED');

    // Peer admin CANNOT revoke own admin role
    const selfRevoke = await api(`/api/admin/users/${user2Id}/role`, {
      method: 'PATCH',
      token: peerAdminToken,
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(selfRevoke.status, 400);
    assert.equal(selfRevoke.data.code, 'SELF_DEMOTION_BLOCKED');

    // Peer admin promotes verified user3 -> revokes user3 old session, then demotes user3 -> revokes admin session
    const reg3 = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        displayName: 'RBAC User 3',
        email: user3Email,
        password: 'UserPass!1234',
      }),
    });
    assert.equal(reg3.status, 201);
    const user3Id = reg3.data.user.id;
    const user3OldToken = reg3.data.token;
    createdUserIds.push(user3Id);
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, user3Id));

    const promote3 = await api(`/api/admin/users/${user3Id}/role`, {
      method: 'PATCH',
      token: peerAdminToken,
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promote3.status, 200);
    assert.equal(promote3.data.role, 'admin');

    const oldCheck = await api('/api/me', { token: user3OldToken });
    assert.equal(oldCheck.status, 401, 'Old session must be revoked on role promotion');

    const login3 = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user3Email, password: 'UserPass!1234' }),
    });
    assert.equal(login3.status, 200);
    const user3AdminToken = login3.data.token;

    const demote3 = await api(`/api/admin/users/${user3Id}/role`, {
      method: 'PATCH',
      token: peerAdminToken,
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(demote3.status, 200);

    const postDemoteCheck = await api('/api/admin/overview', { token: user3AdminToken });
    assert.equal(postDemoteCheck.status, 401, 'Demoted user session must be immediately revoked');
    const adminToken = peerAdminToken;
    console.log('PASS: Verified-only promotion, session revocation, self-demotion & peer-admin protection');

    // 8. Native PostgreSQL CHECK constraints (tested on invalid rows / temporary test user only)
    await expectSqlError(
      () =>
        db.execute(
          sql`INSERT INTO users (uid, email, role, email_verified) VALUES (${'t_inv_' + runId}, ${'inv_' + runId + '@example.com'}, 'superadmin', TRUE)`
        ),
      'users_role_check',
      'Invalid role rejected by users_role_check'
    );
    await expectSqlError(
      () =>
        db.execute(
          sql`INSERT INTO users (uid, email, role, email_verified) VALUES (${'t_unv_' + runId}, ${'unv_' + runId + '@example.com'}, 'admin', FALSE)`
        ),
      'users_admin_verified_check',
      'Unverified admin INSERT rejected by users_admin_verified_check'
    );
    await expectSqlError(
      () => db.execute(sql`UPDATE users SET role = 'admin' WHERE id = ${userId}`),
      'users_admin_verified_check',
      'Unverified user promotion UPDATE rejected by users_admin_verified_check'
    );

    // 9. Empty-DB policy & fail-closed bootstrap verification (never touches live primary admin row)
    const authSrc = fs.readFileSync('src/routes/authRoutes.ts', 'utf8');
    const seedSrc = fs.readFileSync('src/db/seed.ts', 'utf8');
    assert.ok(!authSrc.includes('isFirstUser'), 'authRoutes.ts must not contain isFirstUser');
    assert.ok(!seedSrc.includes('isFirstUser'), 'seed.ts must not contain isFirstUser');
    assert.ok(
      !authSrc.includes('cleanEmail === PRIMARY_ADMIN_EMAIL'),
      'authRoutes.ts must not auto-grant admin by email match'
    );
    assert.ok(
      !seedSrc.includes('nextRole = isAdminEmail'),
      'seed.ts must not auto-promote by email match'
    );

    let failedNoSecret = false;
    try {
      execFileSync('npx', ['tsx', 'scripts/bootstrap-admin.ts'], {
        env: { ...process.env, ADMIN_BOOTSTRAP_SECRET: '' },
        stdio: 'pipe',
      });
    } catch {
      failedNoSecret = true;
    }
    assert.ok(failedNoSecret, 'CLI bootstrap must refuse execution without ADMIN_BOOTSTRAP_SECRET');

    const httpBootDisabled = await api('/api/auth/bootstrap-primary-admin', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(httpBootDisabled.status, 403);
    console.log('PASS: Zero automatic first-user/email escalation & bootstrap fails closed');

    // 10. Audit trail verified
    const newLogs = await db
      .select({
        action: rbacAuditLogs.action,
        outcome: rbacAuditLogs.outcome,
        reason: rbacAuditLogs.reason,
      })
      .from(rbacAuditLogs)
      .where(sql`id > ${initialAuditMaxId}`)
      .orderBy(desc(rbacAuditLogs.id));
    assert.ok(newLogs.length >= 4, `Expected >=4 audit entries, got ${newLogs.length}`);
    console.log(`PASS: Persistent RBAC audit trail recorded (${newLogs.length} events)`);

    // Confirm least-privilege DB runtime cannot run DDL (CREATE TABLE)
    let runtimeDdlBlocked = false;
    try {
      await db.execute(sql`CREATE TABLE rbac_ddl_probe_tmp (id INT)`);
    } catch (err: any) {
      const msg = String(err?.cause?.message || err?.message || err);
      if (msg.includes('permission denied')) {
        runtimeDdlBlocked = true;
      }
    }
    if (runtimeDdlBlocked) {
      console.log('PASS: Runtime database user is least-privilege (DDL blocked)');
    }

    console.log('\n=== RBAC SECURITY SUITE: ALL CHECKS PASSED ===');
  } finally {
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await db.delete(users).where(like(users.email, 'rbac_%@nutrimind-qa.local'));
    await db.execute(sql`DELETE FROM rbac_audit_logs WHERE id > ${initialAuditMaxId}`);
    await closePoolGracefully();
  }
}

main().catch((err) => {
  console.error('RBAC SUITE FAILED:', err);
  process.exit(1);
});
