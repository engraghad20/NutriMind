import assert from 'node:assert/strict';
import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  notifications,
  notificationPreferences,
  nutritionGoals,
  userProfiles,
  users,
} from '../src/db/schema.ts';
import { getOrCreateUserWithMeta } from '../src/db/seed.ts';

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

async function deleteTestUserById(userId: number) {
  if (!userId || userId <= 0) return;
  await db.delete(users).where(eq(users.id, userId));
}

async function run() {
  const stamp = Date.now();
  const createdUserIds: number[] = [];

  const emailA = `persist-a-${stamp}@nutrimind-test.invalid`;
  const emailB = `persist-b-${stamp}@nutrimind-test.invalid`;
  const googleEmail = `persist-google-${stamp}@nutrimind-test.invalid`;
  const googleUid = `test-google-uid-${stamp}`;
  const password = 'SafeTestPassword123!';

  let userAId = 0;
  let userBId = 0;
  let googleUserId = 0;
  let tokenA = '';
  let cookieA = '';
  let tokenB = '';

  try {
    // 1. Signup creates unique user + satellite rows + exact Arabic welcome notification
    await test('New signup creates unique profile, goals, notification prefs, and exact green welcome notification', async () => {
      const res = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          displayName: 'نورة الاختبار',
          email: emailA,
          password,
          preferredLang: 'ar',
        }),
      });
      assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
      cookieA = getCookiePair(res.headers.get('set-cookie'));
      const body = (await res.json()) as {
        authEvent: string;
        isNewUser: boolean;
        token: string;
        user: { id: number; uid: string; email: string; displayName: string; role: string };
      };
      assert.equal(body.authEvent, 'signup_success');
      assert.equal(body.isNewUser, true);
      userAId = body.user.id;
      tokenA = body.token;
      createdUserIds.push(userAId);

      const [profRows, goalRows, prefRows, notifRows] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, userAId)),
        db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, userAId)),
        db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userAId)),
        db.select().from(notifications).where(eq(notifications.userId, userAId)),
      ]);
      assert.equal(profRows.length, 1, 'Expected exactly 1 userProfiles row');
      assert.equal(goalRows.length, 1, 'Expected exactly 1 nutritionGoals row');
      assert.equal(prefRows.length, 1, 'Expected exactly 1 notificationPreferences row');
      assert.ok(
        notifRows.some((n) => n.titleAr === 'يا هلا والله! نوّرت NutriMind 💚'),
        `Expected exact welcome notification titleAr, got: ${JSON.stringify(notifRows.map((n) => n.titleAr))}`
      );
    });

    // 2. PATCH /api/me rejects invalid whitespace-only displayName and ignores spoofed fields
    await test('PATCH /api/me rejects whitespace-only displayName (400 INVALID_INPUT) and blocks role/uid spoofing', async () => {
      const badRes = await fetch(`${BASE}/api/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ displayName: '    ' }),
      });
      assert.equal(badRes.status, 400);
      const badBody = (await badRes.json()) as { code?: string };
      assert.equal(badBody.code, 'INVALID_INPUT');

      // Attempt to spoof role/uid/userId alongside valid update
      const spoofRes = await fetch(`${BASE}/api/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          displayName: 'نورة المحدثة',
          role: 'admin',
          userId: 1,
          uid: 'spoofed-uid-123',
          email: 'spoofed@evil.invalid',
          onboarded: true,
          profile: {
            gender: 'female',
            age: 29,
            heightCm: 165,
            currentWeightKg: 64.5,
            targetWeightKg: 58,
            activityLevel: 'moderate',
            goalType: 'lose',
            dietaryPreferences: ['high_protein', 'mediterranean'],
            allergies: ['peanuts'],
            notes: 'أفضل الفطور الخفيف',
            healthNote: 'لا توجد ملاحظات طبية',
          },
          goals: {
            dailyCalories: 1750,
            proteinG: 125,
            carbsG: 180,
            fatsG: 55,
            waterMl: 2500,
          },
        }),
      });
      assert.equal(spoofRes.status, 200);
      const saved = (await spoofRes.json()) as {
        user: { id: number; email: string; displayName: string; role: string; onboarded: boolean };
        profile: {
          age: number;
          heightCm: number;
          currentWeightKg: number;
          targetWeightKg: number;
          dietaryPreferences: string[];
          allergies: string[];
          notes: string;
        };
        goals: {
          dailyCalories: number;
          proteinG: number;
          carbsG: number;
          fatsG: number;
          waterMl: number;
        };
      };
      assert.equal(saved.user.id, userAId);
      assert.equal(saved.user.email, emailA);
      assert.equal(saved.user.role, 'user', 'Role spoofing must be ignored');
      assert.equal(saved.user.displayName, 'نورة المحدثة');
      assert.equal(saved.user.onboarded, true);
      assert.equal(saved.profile.age, 29);
      assert.equal(saved.profile.heightCm, 165);
      assert.equal(saved.profile.currentWeightKg, 64.5);
      assert.equal(saved.profile.targetWeightKg, 58);
      assert.deepEqual(saved.profile.dietaryPreferences, ['high_protein', 'mediterranean']);
      assert.deepEqual(saved.profile.allergies, ['peanuts']);
      assert.equal(saved.profile.notes, 'أفضل الفطور الخفيف');
      assert.equal(saved.goals.dailyCalories, 1750);
      assert.equal(saved.goals.proteinG, 125);
      assert.equal(saved.goals.carbsG, 180);
      assert.equal(saved.goals.fatsG, 55);
      assert.equal(saved.goals.waterMl, 2500);
    });

    // 3. Logout invalidates token; re-login (case/whitespace variant) restores all data & emits returning greeting
    await test('Logout invalidates old session; re-login restores all profile & nutrition goals with returning notification', async () => {
      const logoutRes = await fetch(`${BASE}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${tokenA}`,
          Cookie: cookieA,
        },
      });
      assert.equal(logoutRes.status, 200);

      const staleRes = await fetch(`${BASE}/api/me`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(staleRes.status, 401, 'Old token must be rejected after logout');

      // Re-login with uppercase & padded email
      const loginRes = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          email: `  ${emailA.toUpperCase()}  `,
          password,
          preferredLang: 'ar',
        }),
      });
      assert.equal(loginRes.status, 200);
      const loginBody = (await loginRes.json()) as {
        authEvent: string;
        token: string;
        user: { id: number; displayName: string; onboarded: boolean };
        profile: { age: number; currentWeightKg: number; notes: string };
        goals: { dailyCalories: number; proteinG: number; waterMl: number };
      };
      assert.equal(loginBody.authEvent, 'login_success');
      assert.equal(loginBody.user.id, userAId);
      assert.equal(loginBody.user.displayName, 'نورة المحدثة');
      assert.equal(loginBody.user.onboarded, true);
      assert.equal(loginBody.profile.age, 29);
      assert.equal(loginBody.profile.currentWeightKg, 64.5);
      assert.equal(loginBody.profile.notes, 'أفضل الفطور الخفيف');
      assert.equal(loginBody.goals.dailyCalories, 1750);
      assert.equal(loginBody.goals.proteinG, 125);
      assert.equal(loginBody.goals.waterMl, 2500);
      tokenA = loginBody.token;

      // Verify exact returning notification saved
      const notifRows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userAId));
      assert.ok(
        notifRows.some((n) => n.titleAr === 'نورتينا من جديد، يا هلا بك! 💚'),
        `Expected exact returning notification titleAr, got: ${JSON.stringify(notifRows.map((n) => n.titleAr))}`
      );
    });

    // 4. Google user sync lifecycle: unique creation, concurrent duplicate prevention, NEVER overwrite custom name/photo
    await test('Google user sync prevents duplicates and preserves customized displayName & photoUrl on re-login', async () => {
      const [first, second] = await Promise.all([
        getOrCreateUserWithMeta(googleUid, googleEmail, 'Google Default Name', 'https://example.invalid/default-a.png', true),
        getOrCreateUserWithMeta(googleUid, `  ${googleEmail.toUpperCase()}  `, 'Google Default Name', 'https://example.invalid/default-b.png', true),
      ]);
      googleUserId = first.user.id;
      createdUserIds.push(googleUserId);
      assert.equal(first.user.id, second.user.id, 'Concurrent Google sync must return identical user id');
      assert.equal(first.user.uid, second.user.uid, 'Concurrent Google sync must return identical uid');

      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(sql`lower(btrim(${users.email})) = ${googleEmail}`);
      assert.equal(countRows[0]?.count, 1, 'Must create exactly 1 user record');

      // Simulate user customizing profile name & avatar
      await db
        .update(users)
        .set({
          displayName: 'اسمي المخصص',
          photoUrl: 'https://example.invalid/custom-avatar.png',
        })
        .where(eq(users.id, googleUserId));

      // Returning Google login with different Google defaults must NOT overwrite custom values
      const returning = await getOrCreateUserWithMeta(
        googleUid,
        googleEmail,
        'Overwriting Google Name',
        'https://example.invalid/new-google-avatar.png',
        true
      );
      assert.equal(returning.isNewUser, false);
      assert.equal(returning.user.id, googleUserId);
      assert.equal(returning.user.displayName, 'اسمي المخصص', 'Customized displayName must NOT be overwritten');
      assert.equal(
        returning.user.photoUrl,
        'https://example.invalid/custom-avatar.png',
        'Customized photoUrl must NOT be overwritten'
      );
    });

    // 5. Strict User A vs User B isolation
    await test('User B is completely isolated from User A profile, goals, and data', async () => {
      const regB = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          displayName: 'خالد المعزول',
          email: emailB,
          password,
          preferredLang: 'ar',
        }),
      });
      assert.equal(regB.status, 201);
      const bodyB = (await regB.json()) as { token: string; user: { id: number } };
      userBId = bodyB.user.id;
      tokenB = bodyB.token;
      createdUserIds.push(userBId);
      assert.notEqual(userAId, userBId);

      // User B requests /api/me (even with spoofed query param userId=userAId)
      const meBRes = await fetch(`${BASE}/api/me?userId=${userAId}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(meBRes.status, 200);
      const meB = (await meBRes.json()) as {
        user: { id: number; email: string; displayName: string };
        goals: { dailyCalories: number };
      };
      assert.equal(meB.user.id, userBId, 'Must never leak User A when querying with ?userId=');
      assert.equal(meB.user.email, emailB);
      assert.equal(meB.user.displayName, 'خالد المعزول');
      assert.notEqual(meB.goals.dailyCalories, 1750, 'User B must not see User A custom calorie goal');

      // User B attempts to PATCH with User A's userId -> must only affect User B
      const patchBRes = await fetch(`${BASE}/api/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({ userId: userAId, displayName: 'خالد بعد التعديل' }),
      });
      assert.equal(patchBRes.status, 200);

      // Verify User A's displayName is untouched
      const meARes = await fetch(`${BASE}/api/me`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(meARes.status, 200);
      const meA = (await meARes.json()) as { user: { displayName: string } };
      assert.equal(meA.user.displayName, 'نورة المحدثة');
    });

    // 6. Invalid / unauthenticated requests fail closed with 401
    await test('Unauthenticated and malformed Bearer tokens fail closed with 401', async () => {
      const noAuth = await fetch(`${BASE}/api/me`);
      assert.equal(noAuth.status, 401);

      const badBearer = await fetch(`${BASE}/api/me`, {
        headers: { Authorization: 'Bearer not-a-real-token' },
      });
      assert.equal(badBearer.status, 401);
    });
  } finally {
    for (const id of [...new Set(createdUserIds)]) {
      await deleteTestUserById(id).catch((err) => {
        console.error(`Cleanup failed for user ${id}:`, err);
      });
    }
  }

  console.log(`\nProfile persistence suite: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('Unhandled test error:', err);
  process.exit(1);
});
