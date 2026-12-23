import 'dotenv/config';
import assert from 'node:assert/strict';
import { and, desc, eq, inArray, like } from 'drizzle-orm';
import { closePoolGracefully, db } from '../src/db/index.ts';
import {
  contactMessages,
  emailLogs,
  foods,
  mealEntries,
  recipes,
  users,
} from '../src/db/schema.ts';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

interface ApiResponse<T = any> {
  status: number;
  headers: Headers;
  data: T;
  rawText: string;
  setCookies: string[];
}

async function api<T = any>(
  path: string,
  opts: RequestInit & { token?: string; cookie?: string } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'NutriMind',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (opts.token) {
    headers['Authorization'] = `Bearer ${opts.token}`;
  }
  if (opts.cookie) {
    headers['Cookie'] = opts.cookie;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    ...opts,
    headers,
    redirect: 'manual',
  });
  const rawText = await res.text();
  let data: any = rawText;
  try {
    data = JSON.parse(rawText);
  } catch {
    // non-JSON (e.g. HTML response)
  }
  const setCookies =
    typeof (res.headers as any).getSetCookie === 'function'
      ? ((res.headers as any).getSetCookie() as string[])
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie') as string]
        : [];
  return { status: res.status, headers: res.headers, data, rawText, setCookies };
}

function extractSessionCookie(setCookies: string[]): string | null {
  for (const c of setCookies) {
    const match = c.match(/(nm_session=[^;]+)/);
    if (match) return match[1];
  }
  return null;
}

const results: Array<{ name: string; passed: boolean; detail: string }> = [];

async function runCase(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, passed: true, detail: 'OK' });
    console.log(`PASS: ${name}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, detail });
    console.error(`FAIL: ${name} -> ${detail}`);
  }
}

async function main() {
  const runId = Date.now();
  const userAEmail = `qa_e2e_a_${runId}@nutrimind-qa.local`;
  const userANewEmail = `qa_e2e_a_updated_${runId}@nutrimind-qa.local`;
  const userBEmail = `qa_e2e_b_${runId}@nutrimind-qa.local`;
  const password = 'QaPassword123!';
  const newPassword = 'QaNewPassword456!';

  const createdUserIds: number[] = [];
  const createdContactIds: number[] = [];

  let userAToken = '';
  let userACookie = '';
  let userAId = 0;
  let userBToken = '';
  let userBId = 0;

  try {
    // 1. Health & Catalog sanity
    await runCase('Health & Catalog: 75 recipes + drink mealType on juices', async () => {
      const health = await api('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.data.ok, true);

      const recRes = await api<{ recipes: Array<{ id: string; category: string; diaryMealType: string }> }>(
        '/api/recipes?limit=100'
      );
      assert.equal(recRes.status, 200);
      assert.equal(recRes.data.recipes.length, 75, 'Expected exactly 75 recipes');
      const juices = recRes.data.recipes.filter((r) => r.category === 'juice');
      assert.equal(juices.length, 15, 'Expected 15 juice recipes');
      assert.ok(
        juices.every((j) => j.diaryMealType === 'drink'),
        'Every juice recipe must use diaryMealType="drink"'
      );
    });

    // 2. Auth Registration + Cookie Session + Isolation setup
    await runCase('Auth: Register User A & User B with cookie session & /api/me', async () => {
      const regA = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'QA Runner A',
          email: userAEmail,
          password,
          preferredLang: 'en',
        }),
      });
      assert.equal(regA.status, 201, `Register A failed: ${regA.rawText}`);
      assert.ok(regA.data.token);
      userAToken = regA.data.token;
      userAId = regA.data.user.id;
      createdUserIds.push(userAId);

      const cookie = extractSessionCookie(regA.setCookies);
      assert.ok(cookie, 'Expected HttpOnly session cookie on register');
      userACookie = cookie;

      const meCookie = await api('/api/me', { cookie: userACookie });
      assert.equal(meCookie.status, 200);
      assert.equal(meCookie.data.user.email, userAEmail);

      const regB = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: 'QA Runner B',
          email: userBEmail,
          password,
          preferredLang: 'ar',
        }),
      });
      assert.equal(regB.status, 201);
      userBToken = regB.data.token;
      userBId = regB.data.user.id;
      createdUserIds.push(userBId);
    });

    // 3. Deterministic Server Macro Calculation + Drink Slot + Patch Rescale + Cross-User Isolation
    let userAMealId = 0;
    await runCase('Nutrition Integrity: Server macro calculation, drink slot, rescale & isolation', async () => {
      const foodRows = await db.select().from(foods).where(eq(foods.isPublic, true)).limit(1);
      assert.ok(foodRows.length > 0, 'Need at least 1 public food');
      const food = foodRows[0];

      const today = new Date().toISOString().slice(0, 10);
      // Client attempts to spoof calories (9999) while referencing foodId
      const mealPost = await api('/api/meals', {
        method: 'POST',
        token: userAToken,
        body: JSON.stringify({
          logDate: today,
          mealType: 'drink',
          foodId: food.id,
          titleEn: food.nameEn,
          titleAr: food.nameAr,
          quantityGrams: 150,
          servingsCount: 1,
          calories: 9999,
          proteinG: 999,
          carbsG: 999,
          fatsG: 999,
        }),
      });
      assert.equal(mealPost.status, 201, `Meal post failed: ${mealPost.rawText}`);
      assert.equal(mealPost.data.mealType, 'drink');
      const expectedKcal = Math.round((food.caloriesPer100g * 150) / 100);
      assert.equal(
        mealPost.data.calories,
        expectedKcal,
        `Server must recompute calories from foodId (${expectedKcal}), not spoofed 9999`
      );
      userAMealId = mealPost.data.id;

      // Rescale meal to 300g via PATCH (server rescales deterministically from 100g catalog food)
      const expectedRescaledKcal = Math.round((food.caloriesPer100g * 300) / 100);
      const mealPatch = await api(`/api/meals/${userAMealId}`, {
        method: 'PATCH',
        token: userAToken,
        body: JSON.stringify({ quantityGrams: 300 }),
      });
      assert.equal(mealPatch.status, 200);
      assert.equal(mealPatch.data.calories, expectedRescaledKcal);

      // User B must NOT be able to patch or delete User A's meal
      const crossPatch = await api(`/api/meals/${userAMealId}`, {
        method: 'PATCH',
        token: userBToken,
        body: JSON.stringify({ quantityGrams: 50 }),
      });
      assert.equal(crossPatch.status, 404);

      const crossDel = await api(`/api/meals/${userAMealId}`, {
        method: 'DELETE',
        token: userBToken,
      });
      assert.equal(crossDel.status, 404);

      // User B must get 403 on admin endpoint
      const adminDenied = await api('/api/admin/contact-messages', { token: userBToken });
      assert.equal(adminDenied.status, 403);
    });

    // 4. Atomic Planner Double-Log Concurrency Guard (409)
    await runCase('Concurrency: Planner double-log atomic transaction returns 200 + 409', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const planRes = await api('/api/planner', {
        method: 'POST',
        token: userAToken,
        body: JSON.stringify({
          planDate: today,
          mealType: 'drink',
          titleEn: 'QA Mint Lemonade',
          titleAr: 'ليمون ونعناع اختباري',
          quantityGrams: 250,
          calories: 110,
          proteinG: 0.5,
          carbsG: 26,
          fatsG: 0.2,
        }),
      });
      assert.equal(planRes.status, 201, `Create planner item failed: ${planRes.rawText}`);
      const planId = planRes.data.id;

      const [r1, r2] = await Promise.all([
        api(`/api/planner/${planId}/log`, { method: 'POST', token: userAToken }),
        api(`/api/planner/${planId}/log`, { method: 'POST', token: userAToken }),
      ]);
      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(
        statuses,
        [200, 409],
        `Expected exactly one 200 and one 409 on concurrent planner log, got ${statuses.join(', ')}`
      );

      // Second delete must return 404
      const del1 = await api(`/api/planner/${planId}`, { method: 'DELETE', token: userAToken });
      assert.equal(del1.status, 200);
      const del2 = await api(`/api/planner/${planId}`, { method: 'DELETE', token: userAToken });
      assert.equal(del2.status, 404);
    });

    // 5. Achievements & Flexible Streak
    await runCase('Achievements: Evaluates unlocked first_meal badge & daily motivation', async () => {
      const achRes = await api('/api/achievements', { token: userAToken });
      assert.equal(achRes.status, 200, `Achievements failed: ${achRes.rawText}`);
      assert.ok(Array.isArray(achRes.data.badges) && achRes.data.badges.length === 6);
      const firstMealBadge = (achRes.data.badges as Array<{ key: string; unlocked: boolean }>).find(
        (b) => b.key === 'first_meal'
      );
      assert.ok(firstMealBadge?.unlocked === true, 'User A logged meals so first_meal must be unlocked');
      assert.ok(achRes.data.unlockedCount >= 1);
      assert.ok(achRes.data.streakDays >= 1);
      assert.ok(achRes.data.dailyMotivation?.ar && achRes.data.dailyMotivation?.en);
    });

    // 6. AI History Persistence & Clear
    await runCase('AI Assistant History: GET and DELETE persistence', async () => {
      const histEmpty = await api('/api/ai/history', { token: userAToken });
      assert.equal(histEmpty.status, 200);
      assert.ok(Array.isArray(histEmpty.data.messages));

      const clearRes = await api('/api/ai/history', { method: 'DELETE', token: userAToken });
      assert.equal(clearRes.status, 200);
      assert.equal(clearRes.data.cleared, true);
    });

    // 7. Contact Support Form + Admin Inbox Retrieval
    await runCase('Contact Support: Public POST /api/contact + Admin GET inbox', async () => {
      const subject = `QA Contact Check ${runId}`;
      const postContact = await api('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: 'QA Tester',
          email: userAEmail,
          subject,
          message: 'Automated verification message testing persistent storage in PostgreSQL.',
        }),
      });
      assert.equal(postContact.status, 201, `Contact submit failed: ${postContact.rawText}`);
      assert.equal(postContact.data.ok, true);
      createdContactIds.push(postContact.data.id);

      // Temporarily elevate verified User B to admin to verify admin inbox endpoint
      await db
        .update(users)
        .set({ emailVerified: true, role: 'admin' })
        .where(eq(users.id, userBId));
      const inbox = await api('/api/admin/contact-messages', { token: userBToken });
      assert.equal(inbox.status, 200);
      const found = (inbox.data.messages as Array<{ id: number; subject: string }>).find(
        (m) => m.id === postContact.data.id
      );
      assert.ok(found, 'Submitted contact message must appear in admin inbox');
      assert.equal(found.subject, subject);
    });

    // 8. Session Revocation on Password Change + Tokenized Email Change Flow
    await runCase('Security: Password change revokes old tokens & tokenized email change completes', async () => {
      const oldToken = userAToken;
      const oldCookie = userACookie;

      const changePwRes = await api('/api/auth/change-password', {
        method: 'POST',
        token: oldToken,
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      assert.equal(changePwRes.status, 200, `Change password failed: ${changePwRes.rawText}`);
      assert.ok(changePwRes.data.token && changePwRes.data.token !== oldToken);

      // Old token and old cookie must immediately return 401
      const oldTokenCheck = await api('/api/me', { token: oldToken });
      assert.equal(oldTokenCheck.status, 401, 'Old bearer token must be revoked after password change');
      const oldCookieCheck = await api('/api/me', { cookie: oldCookie });
      assert.equal(oldCookieCheck.status, 401, 'Old session cookie must be revoked after password change');

      userAToken = changePwRes.data.token;

      // Request email change with newPassword
      const reqEmail = await api('/api/auth/change-email/request', {
        method: 'POST',
        token: userAToken,
        body: JSON.stringify({ newEmail: userANewEmail, currentPassword: newPassword }),
      });
      assert.equal(reqEmail.status, 200, `Email change request failed: ${reqEmail.rawText}`);
      assert.equal(reqEmail.data.pendingEmail, userANewEmail);

      // Read generated confirmation link from email_logs for this user
      const logs = await db
        .select()
        .from(emailLogs)
        .where(and(eq(emailLogs.userId, userAId), eq(emailLogs.emailType, 'email_change_verification')))
        .orderBy(desc(emailLogs.id))
        .limit(1);
      assert.ok(logs.length === 1, 'Expected email_change_verification log entry');
      const tokenMatch = logs[0].htmlBody.match(/change-email\/confirm\?token=([A-Za-z0-9_-]+)/);
      assert.ok(tokenMatch && tokenMatch[1], 'Confirmation URL token must be present in email log');

      const confirmRes = await api(
        `/api/auth/change-email/confirm?token=${encodeURIComponent(tokenMatch[1])}`
      );
      assert.equal(confirmRes.status, 200);

      // Confirm email changed and previous tokenVersion was revoked
      const postConfirmCheck = await api('/api/me', { token: userAToken });
      assert.equal(postConfirmCheck.status, 401, 'Token before email change must be revoked');

      // Login with NEW email + NEW password must succeed
      const loginNew = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: userANewEmail, password: newPassword }),
      });
      assert.equal(loginNew.status, 200, `Login with new email failed: ${loginNew.rawText}`);
      assert.equal(loginNew.data.user.email, userANewEmail);
    });
  } finally {
    if (createdContactIds.length > 0) {
      await db.delete(contactMessages).where(inArray(contactMessages.id, createdContactIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await db.delete(users).where(like(users.email, 'qa_e2e_%@nutrimind-qa.local'));
    await closePoolGracefully();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n=== E2E SUMMARY: ${passed}/${results.length} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal E2E runner failure:', err);
  process.exitCode = 1;
});
