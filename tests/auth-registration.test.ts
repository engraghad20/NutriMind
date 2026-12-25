import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function getCookiePair(setCookie: string | null): string {
  if (!setCookie) return '';
  return setCookie.split(';')[0] || '';
}

async function run() {
  const stamp = Date.now();
  const createdTokens: string[] = [];

  try {
    // 1. Valid new account registration (fast, non-blocking email dispatch, HttpOnly cookie, no hash leak)
    const email1 = `reg-e2e-${stamp}@nutrimind-test.invalid`;
    const pw1 = 'StrongPass123!';
    let user1Id = 0;
    let user1Token = '';
    let user1Cookie = '';

    await test('Valid new email/password registration creates account, returns 201 quickly, sets HttpOnly cookie', async () => {
      const t0 = Date.now();
      const res = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          displayName: 'سارة الاختبار',
          email: `  ${email1.toUpperCase()}  `,
          password: pw1,
          preferredLang: 'ar',
        }),
      });
      const elapsedMs = Date.now() - t0;
      assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
      assert.ok(elapsedMs < 4000, `Expected non-blocking registration (<4s), took ${elapsedMs}ms`);

      const setCookie = res.headers.get('set-cookie') || '';
      assert.ok(setCookie.includes('nm_session='), 'Expected nm_session cookie');
      assert.ok(setCookie.toLowerCase().includes('httponly'), 'Expected HttpOnly cookie flag');
      user1Cookie = getCookiePair(setCookie);

      const body = (await res.json()) as {
        authEvent?: string;
        isNewUser?: boolean;
        token: string;
        user: Record<string, unknown>;
        emailDelivery?: { welcomeStatus?: string; verifyStatus?: string };
      };
      assert.equal(body.authEvent, 'signup_success', 'Expected authEvent=signup_success on registration');
      assert.equal(body.isNewUser, true, 'Expected isNewUser=true on registration');
      assert.ok(typeof body.token === 'string' && body.token.startsWith('nm1.'));
      assert.equal(body.user.email, email1);
      assert.equal(body.user.role, 'user');
      assert.equal(body.user.emailVerified, false);
      assert.equal(body.user.hasPassword, true);
      assert.equal('passwordHash' in body.user, false, 'Must never expose passwordHash');
      assert.equal('password' in body.user, false, 'Must never expose password');
      assert.ok(
        body.emailDelivery?.welcomeStatus === 'paused_in_app' ||
          body.emailDelivery?.welcomeStatus === 'queued',
        `Unexpected welcomeStatus: ${body.emailDelivery?.welcomeStatus}`
      );
      assert.ok(
        body.emailDelivery?.verifyStatus === 'optional_paused' ||
          body.emailDelivery?.verifyStatus === 'queued',
        `Unexpected verifyStatus: ${body.emailDelivery?.verifyStatus}`
      );

      user1Id = Number(body.user.id);
      user1Token = body.token;
      createdTokens.push(user1Token);

      // Confirm persisted in PostgreSQL via /api/me
      const meRes = await fetch(`${BASE}/api/me`, {
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.equal(meRes.status, 200);
      const me = (await meRes.json()) as { user: { id: number; email: string } };
      assert.equal(me.user.id, user1Id);
      assert.equal(me.user.email, email1);
    });

    // 2. Duplicate email (case-insensitive & trimmed)
    await test('Duplicate registration returns 409 EMAIL_ALREADY_EXISTS safely', async () => {
      const res = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          displayName: 'Another User',
          email: email1.toUpperCase(),
          password: 'AnotherPassword99!',
          preferredLang: 'ar',
        }),
      });
      assert.equal(res.status, 409);
      const body = (await res.json()) as { code?: string; error?: string };
      assert.equal(body.code, 'EMAIL_ALREADY_EXISTS');
      assert.ok(body.error && body.error.length > 0);
    });

    // 3. Invalid email
    await test('Invalid email rejected with 400 INVALID_INPUT (localized AR & EN)', async () => {
      const arRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ displayName: 'Valid Name', email: 'not-an-email', password: 'ValidPassword1', preferredLang: 'ar' }),
      });
      assert.equal(arRes.status, 400);
      const arBody = (await arRes.json()) as { code?: string; error?: string };
      assert.equal(arBody.code, 'INVALID_INPUT');
      assert.ok(arBody.error?.includes('بريد إلكتروني'));

      const enRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ displayName: 'Valid Name', email: 'not-an-email', password: 'ValidPassword1', preferredLang: 'en' }),
      });
      assert.equal(enRes.status, 400);
      const enBody = (await enRes.json()) as { code?: string; error?: string };
      assert.equal(enBody.code, 'INVALID_INPUT');
      assert.ok(enBody.error?.toLowerCase().includes('email'));
    });

    // 4. Weak & whitespace-only password
    await test('Weak password (<6 chars) and whitespace-only password rejected with 400 INVALID_INPUT', async () => {
      const res = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          displayName: 'Valid Name',
          email: `weak-${stamp}@nutrimind-test.invalid`,
          password: '123',
          preferredLang: 'ar',
        }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { code?: string };
      assert.equal(body.code, 'INVALID_INPUT');

      const wsRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          displayName: 'Valid Name',
          email: `ws-${stamp}@nutrimind-test.invalid`,
          password: '        ',
          preferredLang: 'ar',
        }),
      });
      assert.equal(wsRes.status, 400);
      const wsBody = (await wsRes.json()) as { code?: string };
      assert.equal(wsBody.code, 'INVALID_INPUT');
    });

    // 5. Empty fields & oversized fields
    await test('Empty and oversized fields rejected with 400 INVALID_INPUT', async () => {
      const emptyRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ displayName: '', email: '', password: '', preferredLang: 'ar' }),
      });
      assert.equal(emptyRes.status, 400);

      const longRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          displayName: 'A'.repeat(120),
          email: `long-${stamp}@nutrimind-test.invalid`,
          password: 'B'.repeat(150),
          preferredLang: 'en',
        }),
      });
      assert.equal(longRes.status, 400);
    });

    // 6. Concurrent double-submit race condition (must return exactly one 201 and one 409, never 500)
    await test('Concurrent duplicate registration returns exactly one 201 and one 409 (no 500)', async () => {
      const raceEmail = `race-${stamp}@nutrimind-test.invalid`;
      const payload = JSON.stringify({
        displayName: 'Race User',
        email: raceEmail,
        password: 'RacePassword123!',
        preferredLang: 'ar',
      });
      const [r1, r2] = await Promise.all([
        fetch(`${BASE}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: payload,
        }),
        fetch(`${BASE}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: payload,
        }),
      ]);
      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      const b1 = (await r1.json()) as { token?: string; code?: string };
      const b2 = (await r2.json()) as { token?: string; code?: string };
      if (b1.token) createdTokens.push(b1.token);
      if (b2.token) createdTokens.push(b2.token);

      assert.deepEqual(statuses, [201, 409], `Expected [201, 409], got ${JSON.stringify(statuses)}`);
      const dupBody = r1.status === 409 ? b1 : b2;
      assert.equal(dupBody.code, 'EMAIL_ALREADY_EXISTS');
    });

    // 7. Wrong password / unknown email rejected + Valid login + Session restore + Server-side logout revocation
    await test('Wrong password/unknown email rejected (401), login returns login_success, logout revokes token & cookie server-side', async () => {
      const badLogin = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: email1, password: 'WrongPassword!', preferredLang: 'ar' }),
      });
      assert.equal(badLogin.status, 401);
      const badBody = (await badLogin.json()) as { code?: string; authEvent?: string };
      assert.equal(badBody.code, 'INVALID_CREDENTIALS');
      assert.equal(badBody.authEvent, undefined, 'Failed login must never emit authEvent');

      const unknownLogin = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          email: `missing-${stamp}@nutrimind-test.invalid`,
          password: 'SomePassword123!',
          preferredLang: 'ar',
        }),
      });
      assert.equal(unknownLogin.status, 401);
      const unknownBody = (await unknownLogin.json()) as { code?: string };
      assert.equal(unknownBody.code, 'INVALID_CREDENTIALS');

      const goodLogin = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: email1, password: pw1, preferredLang: 'ar' }),
      });
      assert.equal(goodLogin.status, 200);
      const loginBody = (await goodLogin.json()) as {
        authEvent?: string;
        isNewUser?: boolean;
        token: string;
        user: { id: number };
      };
      assert.equal(loginBody.authEvent, 'login_success', 'Expected authEvent=login_success on login');
      assert.equal(loginBody.isNewUser, false, 'Expected isNewUser=false on login');
      assert.equal(loginBody.user.id, user1Id);
      const loginCookie = getCookiePair(goodLogin.headers.get('set-cookie'));

      // Session bootstrap via HttpOnly cookie
      const sessRes = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { Cookie: loginCookie || user1Cookie, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(sessRes.status, 200);
      const sessBody = (await sessRes.json()) as {
        authenticated: boolean;
        authEvent?: string;
        user?: { id: number };
      };
      assert.equal(sessBody.authenticated, true);
      assert.equal(sessBody.authEvent, 'session_restored');
      assert.equal(sessBody.user?.id, user1Id);

      // Logout revokes token_version server-side and clears cookie
      const logoutRes = await fetch(`${BASE}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${loginBody.token}`,
          Cookie: loginCookie || user1Cookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(logoutRes.status, 200);
      const logoutBody = (await logoutRes.json()) as { ok?: boolean; authEvent?: string };
      assert.equal(logoutBody.ok, true);
      assert.equal(logoutBody.authEvent, 'logout_success');
      const clearedCookie = logoutRes.headers.get('set-cookie') || '';
      assert.ok(clearedCookie.includes('Max-Age=0'), 'Expected logout cookie Max-Age=0');

      // Reusing revoked Bearer token MUST return 401
      const revokedBearerMe = await fetch(`${BASE}/api/me`, {
        headers: { Authorization: `Bearer ${loginBody.token}` },
      });
      assert.equal(revokedBearerMe.status, 401, 'Revoked Bearer token must be rejected after logout');

      // Reusing old cookie on /api/auth/session MUST return authenticated: false
      const revokedSessRes = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { Cookie: loginCookie || user1Cookie, 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(revokedSessRes.status, 200);
      const revokedSessBody = (await revokedSessRes.json()) as { authenticated: boolean };
      assert.equal(revokedSessBody.authenticated, false, 'Revoked cookie must not restore session');

      // Re-login to obtain fresh valid token for cleanup deletion
      const cleanupLogin = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: email1, password: pw1, preferredLang: 'ar' }),
      });
      assert.equal(cleanupLogin.status, 200);
      const cleanupBody = (await cleanupLogin.json()) as { token: string };
      createdTokens.push(cleanupBody.token);

      // Protected endpoint rejects unauthenticated call
      const unauthMe = await fetch(`${BASE}/api/me`);
      assert.equal(unauthMe.status, 401);
    });

    // 8. /api/auth/google-session rejects unauthenticated and local Bearer tokens
    await test('POST /api/auth/google-session rejects unauthenticated (401) and non-Firebase local tokens (400)', async () => {
      const noAuthRes = await fetch(`${BASE}/api/auth/google-session`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(noAuthRes.status, 401);

      const latestToken = createdTokens[createdTokens.length - 1];
      const localRes = await fetch(`${BASE}/api/auth/google-session`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${latestToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(localRes.status, 400);
      const localBody = (await localRes.json()) as { code?: string };
      assert.equal(localBody.code, 'INVALID_AUTH_SOURCE');
    });
  } finally {
    // Clean up strictly synthetic test accounts created by this suite
    for (const token of createdTokens) {
      await fetch(`${BASE}/api/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      }).catch(() => {});
    }
  }

  console.log(`\nAuth Registration Test Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
