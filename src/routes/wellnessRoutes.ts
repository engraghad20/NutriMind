import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  activityLogs,
  bodyMeasurements,
  emailLogs,
  favoriteFoods,
  habitDefinitions,
  habitLogs,
  mealEntries,
  mealPlanItems,
  notificationPreferences,
  notifications,
  nutritionGoals,
  pushSubscriptions,
  userProfiles,
  users,
  waterLogs,
} from '../db/schema.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/security.ts';
import { calculateWhtrMetrics } from '../lib/nutritionCalc.ts';
import { resolveRequestOrigin } from '../lib/localAuth.ts';
import { getUserLocalTodayIso } from '../lib/catalogCache.ts';
import {
  dispatchReturningLoginEmails,
  getConfiguredEmailProvider,
  getEmailConfigSummary,
  renderEmailTemplate,
  retryEmailLogById,
  sendOrLogEmail,
  verifyUnsubscribeToken,
  type EmailStatsContext,
  type EmailTemplateType,
} from '../lib/emailService.ts';
import { resolvePublicEmailAppUrl } from '../lib/emailTemplates/authEmails.ts';
import {
  getVapidPublicKey,
  isWebPushConfigured,
  sendPushToUser,
} from '../lib/pushService.ts';
import {
  buildEmailStatsForUserId,
  ensureNotificationPrefs,
  evaluateUserReminders,
  isValidIanaTimezone,
  runReminderSweep,
} from '../lib/reminderScheduler.ts';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

const emailRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'emails',
});

const authEventRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: 'auth_events',
});

const pushTestRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: 'push_test',
});

const DEFAULT_HABITS = [
  {
    habitKey: 'water_goal',
    titleAr: 'شرب كمية الماء الكافية طوال اليوم',
    titleEn: 'Stay hydrated steadily throughout the day',
    category: 'hydration',
  },
  {
    habitKey: 'balanced_meals',
    titleAr: 'تناول وجبات متوازنة تحتوي على بروتين وألياف',
    titleEn: 'Include balanced protein & fiber in main meals',
    category: 'nutrition',
  },
  {
    habitKey: 'fruits_veggies',
    titleAr: 'إضافة حصتين من الخضار أو الفاكهة الطازجة',
    titleEn: 'Add 2+ servings of fresh vegetables or fruit',
    category: 'nutrition',
  },
  {
    habitKey: 'daily_movement',
    titleAr: 'الحركة أو المشي لمدة ٢٠ دقيقة على الأقل',
    titleEn: 'Move or walk for at least 20 minutes',
    category: 'movement',
  },
  {
    habitKey: 'sleep_routine',
    titleAr: 'تجنب الأكل المتأخر والنوم المريح ٧–٨ ساعات',
    titleEn: 'Restful 7–8h sleep routine & lighter late evening',
    category: 'sleep',
  },
];

const DAILY_MOTIVATIONS = [
  {
    ar: 'كل خطوة صغيرة نحو التوازن تصنع فرقاً حقيقياً في صحتك.',
    en: 'Every small balanced choice builds lasting health.',
  },
  {
    ar: 'الاستمرارية الهادئة أهم بكثير من المثالية المؤقتة.',
    en: 'Calm consistency matters far more than short-lived perfection.',
  },
  {
    ar: 'كوب ماء دافئ أو منعش الآن يمنح جسمك طاقة وتركيزاً أفضل.',
    en: 'A glass of water right now supports steady energy and focus.',
  },
  {
    ar: 'أضف لوناً طبيعياً من الخضراوات لوجبتك القادمة لتغذية أعمق.',
    en: 'Add fresh colorful vegetables to your next meal for extra fiber and micronutrients.',
  },
];

async function ensureUserHabitsSeeded(userId: number) {
  const existing = await db
    .select()
    .from(habitDefinitions)
    .where(eq(habitDefinitions.userId, userId));
  if (existing.length > 0) return existing;

  const inserted = await db
    .insert(habitDefinitions)
    .values(
      DEFAULT_HABITS.map((h) => ({
        userId,
        habitKey: h.habitKey,
        titleAr: h.titleAr,
        titleEn: h.titleEn,
        category: h.category,
        isDefault: true,
        active: true,
      }))
    )
    .returning();
  return inserted;
}

async function buildEmailStatsForUser(req: AuthRequest): Promise<EmailStatsContext> {
  const u = req.dbUser!;
  const stats = await buildEmailStatsForUserId(u.id);
  if (stats) return stats;
  return {
    userId: u.id,
    displayName: u.displayName || u.email.split('@')[0],
    email: u.email,
    emailVerified: Boolean(u.emailVerified),
    lang: u.preferredLang === 'en' ? 'en' : 'ar',
    dailyCalorieGoal: 2000,
    caloriesConsumed: 0,
    proteinG: 0,
    proteinGoalG: 140,
    carbsG: 0,
    fatsG: 0,
    waterMl: 0,
    waterGoalMl: 2500,
    activityMinutesToday: 0,
    activityMinutesWeek: 0,
    habitsCompletedToday: 0,
    habitsTotal: 5,
    streakDays: 0,
  };
}

export function createWellnessRouter() {
  const router = Router();

  // -------------------------------------------------------------------------
  // Recipe Favorites (using favoriteFoods.recipeId)
  // -------------------------------------------------------------------------
  router.get('/recipes/favorites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const rows = await db
        .select({ recipeId: favoriteFoods.recipeId })
        .from(favoriteFoods)
        .where(eq(favoriteFoods.userId, uid));
      const recipeIds = rows
        .map((r) => r.recipeId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      res.json({ recipeIds });
    } catch (err) {
      console.error('GET /api/recipes/favorites failed:', err);
      res.status(500).json({ error: 'Unable to load favorite recipes.' });
    }
  });

  router.post('/recipes/favorites/toggle', requireAuth, async (req: AuthRequest, res) => {
    const recipeId = typeof req.body?.recipeId === 'string' ? req.body.recipeId.trim() : '';
    if (!recipeId || recipeId.length > 40) {
      return res.status(400).json({ error: 'Valid recipeId required.' });
    }
    try {
      const uid = req.dbUser!.id;
      const existing = await db
        .select()
        .from(favoriteFoods)
        .where(and(eq(favoriteFoods.userId, uid), eq(favoriteFoods.recipeId, recipeId)))
        .limit(1);

      if (existing.length > 0) {
        await db.delete(favoriteFoods).where(eq(favoriteFoods.id, existing[0].id));
        return res.json({ isFavorite: false, recipeId });
      }

      await db
        .insert(favoriteFoods)
        .values({ userId: uid, recipeId })
        .onConflictDoNothing();
      res.json({ isFavorite: true, recipeId });
    } catch (err) {
      console.error('POST /api/recipes/favorites/toggle failed:', err);
      res.status(500).json({ error: 'Unable to update recipe favorite.' });
    }
  });

  // -------------------------------------------------------------------------
  // Activity & Fitness Tracker
  // -------------------------------------------------------------------------
  router.get('/activity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
      const today = await getUserLocalTodayIso(uid);
      const startDate = addDaysIso(today, -(days - 1));
      const weekStart = addDaysIso(today, -6);

      const logs = await db
        .select()
        .from(activityLogs)
        .where(and(eq(activityLogs.userId, uid), gte(activityLogs.logDate, startDate)))
        .orderBy(desc(activityLogs.logDate), desc(activityLogs.createdAt));

      const todayLogs = logs.filter((l) => l.logDate === today);
      const weekLogs = logs.filter((l) => l.logDate >= weekStart);

      res.json({
        logs,
        todayMinutes: todayLogs.reduce((s, l) => s + l.durationMin, 0),
        todaySteps: todayLogs.reduce((s, l) => s + (l.steps || 0), 0),
        weeklyMinutes: weekLogs.reduce((s, l) => s + l.durationMin, 0),
        weeklySessions: weekLogs.length,
        weeklyActiveDays: new Set(weekLogs.map((l) => l.logDate)).size,
      });
    } catch (err) {
      console.error('GET /api/activity failed:', err);
      res.status(500).json({ error: 'Unable to load activity logs.' });
    }
  });

  const createActivitySchema = z.object({
    logDate: z.string().regex(DATE_REGEX).optional(),
    activityType: z.enum([
      'walking',
      'running',
      'cycling',
      'swimming',
      'strength',
      'yoga',
      'stretching',
      'home_workout',
      'other',
    ]),
    durationMin: z.number().int().min(1).max(600),
    intensity: z.enum(['light', 'moderate', 'vigorous']).default('moderate'),
    steps: z.number().int().min(0).max(120000).nullable().optional(),
    note: z.string().max(240).optional(),
  });

  router.post('/activity', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createActivitySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid activity entry.' });
    }
    try {
      const uid = req.dbUser!.id;
      const resolvedDate = parsed.data.logDate || (await getUserLocalTodayIso(uid));
      const inserted = await db
        .insert(activityLogs)
        .values({
          userId: uid,
          logDate: resolvedDate,
          activityType: parsed.data.activityType,
          durationMin: parsed.data.durationMin,
          intensity: parsed.data.intensity,
          steps: parsed.data.steps ?? null,
          note: parsed.data.note ?? '',
        })
        .returning();
      res.status(201).json(inserted[0]);
    } catch (err) {
      console.error('POST /api/activity failed:', err);
      res.status(500).json({ error: 'Unable to log activity.' });
    }
  });

  router.delete('/activity/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid activity ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const deleted = await db
        .delete(activityLogs)
        .where(and(eq(activityLogs.id, id), eq(activityLogs.userId, uid)))
        .returning();
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Activity record not found.' });
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('DELETE /api/activity/:id failed:', err);
      res.status(500).json({ error: 'Unable to delete activity entry.' });
    }
  });

  // -------------------------------------------------------------------------
  // Body Insights (No-Scale Tracking + NICE WHtR)
  // -------------------------------------------------------------------------
  router.get('/body-insights', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const [rows, profileRows] = await Promise.all([
        db
          .select()
          .from(bodyMeasurements)
          .where(eq(bodyMeasurements.userId, uid))
          .orderBy(desc(bodyMeasurements.logDate), desc(bodyMeasurements.createdAt)),
        db.select().from(userProfiles).where(eq(userProfiles.userId, uid)).limit(1),
      ]);

      const age = profileRows[0]?.age ?? 28;
      const latest = rows[0] ?? null;
      const latestWhtr = latest
        ? calculateWhtrMetrics(latest.heightCm, latest.waistCm, age)
        : null;

      res.json({
        measurements: rows,
        latestWhtr,
        profileAge: age,
        profileHeightCm: profileRows[0]?.heightCm ?? 170,
      });
    } catch (err) {
      console.error('GET /api/body-insights failed:', err);
      res.status(500).json({ error: 'Unable to load body measurements.' });
    }
  });

  const createBodyMeasurementSchema = z.object({
    logDate: z.string().regex(DATE_REGEX).optional(),
    heightCm: z.number().min(100).max(250),
    waistCm: z.number().min(40).max(220),
    hipCm: z.number().min(45).max(240).nullable().optional(),
    chestCm: z.number().min(50).max(220).nullable().optional(),
    armCm: z.number().min(15).max(90).nullable().optional(),
    thighCm: z.number().min(25).max(130).nullable().optional(),
    note: z.string().max(240).optional(),
  });

  router.post('/body-insights', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createBodyMeasurementSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid measurement values.' });
    }
    try {
      const uid = req.dbUser!.id;
      const profileRows = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, uid))
        .limit(1);
      const age = profileRows[0]?.age ?? 28;
      const metrics = calculateWhtrMetrics(parsed.data.heightCm, parsed.data.waistCm, age);
      const resolvedDate = parsed.data.logDate || (await getUserLocalTodayIso(uid));

      const inserted = await db
        .insert(bodyMeasurements)
        .values({
          userId: uid,
          logDate: resolvedDate,
          heightCm: parsed.data.heightCm,
          waistCm: parsed.data.waistCm,
          hipCm: parsed.data.hipCm ?? null,
          chestCm: parsed.data.chestCm ?? null,
          armCm: parsed.data.armCm ?? null,
          thighCm: parsed.data.thighCm ?? null,
          whtr: metrics.whtr,
          note: parsed.data.note ?? '',
        })
        .returning();

      res.status(201).json({ measurement: inserted[0], whtrResult: metrics });
    } catch (err) {
      console.error('POST /api/body-insights failed:', err);
      res.status(500).json({ error: 'Unable to save body measurement.' });
    }
  });

  router.delete('/body-insights/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid measurement ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const deleted = await db
        .delete(bodyMeasurements)
        .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, uid)))
        .returning();
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Measurement not found.' });
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('DELETE /api/body-insights/:id failed:', err);
      res.status(500).json({ error: 'Unable to delete measurement.' });
    }
  });

  // -------------------------------------------------------------------------
  // Healthy Habits Tracker
  // -------------------------------------------------------------------------
  router.get('/habits', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const date =
        typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
          ? req.query.date
          : await getUserLocalTodayIso(uid);

      const habits = await ensureUserHabitsSeeded(uid);
      const weekStart = addDaysIso(date, -6);

      const logs = await db
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.userId, uid), gte(habitLogs.logDate, weekStart)));

      const todayCompletedIds = logs
        .filter((l) => l.logDate === date && l.completed)
        .map((l) => l.habitId);

      const daysWithAnyHabit = new Set(logs.filter((l) => l.completed).map((l) => l.logDate)).size;

      res.json({
        date,
        habits: habits.filter((h) => h.active),
        completedHabitIds: todayCompletedIds,
        weeklyHabitDays: daysWithAnyHabit,
      });
    } catch (err) {
      console.error('GET /api/habits failed:', err);
      res.status(500).json({ error: 'Unable to load healthy habits.' });
    }
  });

  const createHabitSchema = z.object({
    titleAr: z.string().min(2).max(120),
    titleEn: z.string().min(2).max(120),
    category: z.enum(['hydration', 'nutrition', 'movement', 'sleep', 'wellness']).default('wellness'),
  });

  router.post('/habits', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid habit fields.' });
    }
    try {
      const uid = req.dbUser!.id;
      const inserted = await db
        .insert(habitDefinitions)
        .values({
          userId: uid,
          habitKey: `custom_${Date.now()}`,
          titleAr: parsed.data.titleAr,
          titleEn: parsed.data.titleEn,
          category: parsed.data.category,
          isDefault: false,
          active: true,
        })
        .returning();
      res.status(201).json(inserted[0]);
    } catch (err) {
      console.error('POST /api/habits failed:', err);
      res.status(500).json({ error: 'Unable to create habit.' });
    }
  });

  router.post('/habits/toggle', requireAuth, async (req: AuthRequest, res) => {
    const habitId = Number(req.body?.habitId);
    const requestedLogDate =
      typeof req.body?.logDate === 'string' && DATE_REGEX.test(req.body.logDate)
        ? req.body.logDate
        : null;

    if (!Number.isInteger(habitId) || habitId <= 0) {
      return res.status(400).json({ error: 'Valid habitId required.' });
    }
    try {
      const uid = req.dbUser!.id;
      const logDate = requestedLogDate ?? (await getUserLocalTodayIso(uid));
      const owned = await db
        .select()
        .from(habitDefinitions)
        .where(and(eq(habitDefinitions.id, habitId), eq(habitDefinitions.userId, uid)))
        .limit(1);
      if (owned.length === 0) {
        return res.status(404).json({ error: 'Habit not found.' });
      }

      const upserted = await db
        .insert(habitLogs)
        .values({
          userId: uid,
          habitId,
          logDate,
          completed: true,
        })
        .onConflictDoUpdate({
          target: [habitLogs.userId, habitLogs.habitId, habitLogs.logDate],
          set: {
            completed: sql`NOT ${habitLogs.completed}`,
          },
        })
        .returning({ completed: habitLogs.completed });

      res.json({ habitId, logDate, completed: upserted[0]?.completed ?? true });
    } catch (err) {
      console.error('POST /api/habits/toggle failed:', err);
      res.status(500).json({ error: 'Unable to toggle habit.' });
    }
  });

  router.delete('/habits/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid habit ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const deleted = await db
        .delete(habitDefinitions)
        .where(and(eq(habitDefinitions.id, id), eq(habitDefinitions.userId, uid)))
        .returning();
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Habit not found.' });
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('DELETE /api/habits/:id failed:', err);
      res.status(500).json({ error: 'Unable to delete habit.' });
    }
  });

  // -------------------------------------------------------------------------
  // Smart Notifications, Web Push & Preferences
  // -------------------------------------------------------------------------
  router.get('/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [prefs, activeSubs] = await Promise.all([
        ensureNotificationPrefs(req.dbUser!.id),
        db
          .select({ id: pushSubscriptions.id })
          .from(pushSubscriptions)
          .where(and(eq(pushSubscriptions.userId, req.dbUser!.id), eq(pushSubscriptions.active, true))),
      ]);
      res.json({
        preferences: prefs,
        webPushConfigured: isWebPushConfigured(),
        activePushSubscriptions: activeSubs.length,
      });
    } catch (err) {
      console.error('GET /api/notifications/preferences failed:', err);
      res.status(500).json({ error: 'Unable to load notification preferences.' });
    }
  });

  const patchNotifPrefsSchema = z.object({
    timezone: z
      .string()
      .min(2)
      .max(80)
      .refine((tz) => isValidIanaTimezone(tz), 'Invalid IANA timezone')
      .optional(),
    quietStart: z.string().regex(TIME_REGEX).optional(),
    quietEnd: z.string().regex(TIME_REGEX).optional(),
    browserPushEnabled: z.boolean().optional(),
    pushRemindersEnabled: z.boolean().optional(),
    pushActivityEnabled: z.boolean().optional(),
    pushImportantEnabled: z.boolean().optional(),
    emailDigestEnabled: z.boolean().optional(),
    emailDigestFreq: z.enum(['daily', 'weekly', 'off']).optional(),
    emailAccountEnabled: z.boolean().optional(),
    emailRemindersEnabled: z.boolean().optional(),
    emailUpdatesEnabled: z.boolean().optional(),
    waterEnabled: z.boolean().optional(),
    waterIntervalMin: z.number().int().min(30).max(360).optional(),
    waterStart: z.string().regex(TIME_REGEX).optional(),
    waterEnd: z.string().regex(TIME_REGEX).optional(),
    mealRemindersEnabled: z.boolean().optional(),
    breakfastTime: z.string().regex(TIME_REGEX).optional(),
    lunchTime: z.string().regex(TIME_REGEX).optional(),
    dinnerTime: z.string().regex(TIME_REGEX).optional(),
    snackTime: z.string().regex(TIME_REGEX).optional(),
    activityReminderEnabled: z.boolean().optional(),
    activityTime: z.string().regex(TIME_REGEX).optional(),
    habitReminderEnabled: z.boolean().optional(),
    habitTime: z.string().regex(TIME_REGEX).optional(),
    motivationalEnabled: z.boolean().optional(),
    activeDays: z.array(z.enum(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'])).max(7).optional(),
  });

  router.patch('/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
    const parsed = patchNotifPrefsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid notification preferences.' });
    }
    try {
      const uid = req.dbUser!.id;
      await ensureNotificationPrefs(uid);
      const updated = await db
        .update(notificationPreferences)
        .set({
          ...parsed.data,
          emailSecurityEnabled: true, // Always locked ON for account safety
          updatedAt: new Date(),
        })
        .where(eq(notificationPreferences.userId, uid))
        .returning();
      res.json({ preferences: updated[0] });
    } catch (err) {
      console.error('PATCH /api/notifications/preferences failed:', err);
      res.status(500).json({ error: 'Unable to update notification preferences.' });
    }
  });

  router.get('/push/public-key', (_req, res) => {
    const configured = isWebPushConfigured();
    res.json({
      configured,
      publicKey: configured ? getVapidPublicKey() : null,
    });
  });

  const pushSubscribeSchema = z.object({
    endpoint: z.string().url().max(1500),
    keys: z.object({
      p256dh: z.string().min(10).max(500),
      auth: z.string().min(6).max(200),
    }),
  });

  router.post('/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
    const parsed = pushSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid push subscription payload.' });
    }
    try {
      const uid = req.dbUser!.id;
      const ua = String(req.headers['user-agent'] || '').slice(0, 220);
      await db
        .insert(pushSubscriptions)
        .values({
          userId: uid,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent: ua,
          active: true,
        })
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId: uid,
            p256dh: parsed.data.keys.p256dh,
            auth: parsed.data.keys.auth,
            userAgent: ua,
            active: true,
          },
        });

      await ensureNotificationPrefs(uid);
      await db
        .update(notificationPreferences)
        .set({ browserPushEnabled: true, updatedAt: new Date() })
        .where(eq(notificationPreferences.userId, uid));

      res.status(201).json({ subscribed: true });
    } catch (err) {
      console.error('POST /api/push/subscribe failed:', err);
      res.status(500).json({ error: 'Unable to save push subscription.' });
    }
  });

  router.post('/push/unsubscribe', requireAuth, async (req: AuthRequest, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    try {
      const uid = req.dbUser!.id;
      if (endpoint) {
        await db
          .update(pushSubscriptions)
          .set({ active: false })
          .where(and(eq(pushSubscriptions.userId, uid), eq(pushSubscriptions.endpoint, endpoint)));
      } else {
        await db
          .update(pushSubscriptions)
          .set({ active: false })
          .where(eq(pushSubscriptions.userId, uid));
      }
      res.json({ unsubscribed: true });
    } catch (err) {
      console.error('POST /api/push/unsubscribe failed:', err);
      res.status(500).json({ error: 'Unable to unsubscribe push alerts.' });
    }
  });

  router.post('/push/test', requireAuth, pushTestRateLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const isAr = req.dbUser!.preferredLang !== 'en';
      const result = await sendPushToUser({
        userId: uid,
        category: 'reminders',
        ignorePreference: true,
        payload: {
          title: isAr ? 'اختبار إشعارات الخلفية — NutriMind' : 'Background Push Test — NutriMind',
          body: isAr
            ? 'يعمل نظام الإشعارات الفورية بنجاح حتى عند إغلاق الموقع.'
            : 'Background Web Push is active and ready to deliver your reminders.',
          url: '/notifications',
          tag: 'nutrimind-push-test',
        },
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/push/test failed:', err);
      res.status(500).json({ error: 'Unable to send test push notification.' });
    }
  });

  router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const list = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, uid))
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      const unreadCount = list.filter((n) => !n.isRead).length;
      res.json({ notifications: list, unreadCount });
    } catch (err) {
      console.error('GET /api/notifications failed:', err);
      res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  router.post('/notifications/tick', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await evaluateUserReminders(req.dbUser!.id, {
        sendPush: true,
        sendScheduledEmails: false,
      });
      res.json({
        newlyCreated: result.newlyCreated,
        unreadCount: result.unreadCount,
        quietOrInactive: result.quietOrInactive,
      });
    } catch (err) {
      console.error('POST /api/notifications/tick failed:', err);
      res.status(500).json({ error: 'Unable to evaluate reminders.' });
    }
  });

  router.post('/notifications/test', requireAuth, pushTestRateLimiter, async (req: AuthRequest, res) => {
    const kind = typeof req.body?.type === 'string' ? req.body.type : 'water';
    try {
      const uid = req.dbUser!.id;
      const isAr = req.dbUser!.preferredLang !== 'en';
      const samples: Record<string, { titleAr: string; titleEn: string; bodyAr: string; bodyEn: string; actionRoute: string }> = {
        water: {
          titleAr: 'تذكير تجريبي: شرب الماء',
          titleEn: 'Test Reminder: Hydration',
          bodyAr: 'حان وقت كوب ماء منعش للحفاظ على نشاطك وترطيب جسمك.',
          bodyEn: 'Time for a refreshing glass of water to stay energized and hydrated.',
          actionRoute: '/dashboard',
        },
        meal: {
          titleAr: 'تذكير تجريبي: وجبة صحية متوازنة',
          titleEn: 'Test Reminder: Balanced Meal',
          bodyAr: 'تذكّر إدراج البروتين والألياف والخضار في وجبتك القادمة.',
          bodyEn: 'Remember to include quality protein, fiber, and fresh vegetables in your next meal.',
          actionRoute: '/meals',
        },
        activity: {
          titleAr: 'تذكير تجريبي: الحركة اليومية',
          titleEn: 'Test Reminder: Daily Movement',
          bodyAr: '٢٠ دقيقة من المشي الخفيف تنعش جسمك وتدعم استمراريتك.',
          bodyEn: 'A 20-minute brisk walk refreshes your energy and supports daily consistency.',
          actionRoute: '/activity',
        },
      };
      const sample = samples[kind] ?? samples.water;
      const inserted = await db
        .insert(notifications)
        .values({
          userId: uid,
          type: kind,
          dedupeKey: `test:${Date.now()}`,
          ...sample,
          scheduledFor: new Date().toTimeString().slice(0, 5),
          channel: 'in_app',
        })
        .returning();

      await sendPushToUser({
        userId: uid,
        category: kind === 'activity' ? 'activity' : 'reminders',
        payload: {
          title: isAr ? sample.titleAr : sample.titleEn,
          body: isAr ? sample.bodyAr : sample.bodyEn,
          url: sample.actionRoute,
          tag: `test-${kind}`,
        },
      }).catch(() => {});

      res.status(201).json(inserted[0]);
    } catch (err) {
      console.error('POST /api/notifications/test failed:', err);
      res.status(500).json({ error: 'Unable to send test notification.' });
    }
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const updated = await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, uid)))
        .returning({ id: notifications.id });
      if (updated.length === 0) {
        return res.status(404).json({ error: 'Notification not found.' });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('PATCH /api/notifications/:id/read failed:', err);
      res.status(500).json({ error: 'Unable to mark notification read.' });
    }
  });

  router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/notifications/read-all failed:', err);
      res.status(500).json({ error: 'Unable to mark all notifications read.' });
    }
  });

  router.delete('/notifications/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    try {
      const deleted = await db
        .delete(notifications)
        .where(and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id)))
        .returning({ id: notifications.id });
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Notification not found.' });
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('DELETE /api/notifications/:id failed:', err);
      res.status(500).json({ error: 'Unable to delete notification.' });
    }
  });

  // Protected External Cron Endpoint (Cloud Scheduler / Serverless Trigger)
  router.post('/cron/process-reminders', async (req, res) => {
    const configuredSecret = (process.env.CRON_SECRET || '').trim();
    if (!configuredSecret) {
      return res.status(503).json({ error: 'Cron secret not configured.' });
    }
    const authHeader = String(req.headers.authorization || '');
    const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const expectedBuf = Buffer.from(configuredSecret);
    const providedBuf = Buffer.from(provided);
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return res.status(401).json({ error: 'Unauthorized cron trigger.' });
    }
    try {
      const summary = await runReminderSweep();
      res.json({ ok: true, ...summary });
    } catch (err) {
      console.error('POST /api/cron/process-reminders failed:', err);
      res.status(500).json({ error: 'Reminder sweep failed.' });
    }
  });

  // -------------------------------------------------------------------------
  // Professional Transactional Email System (Resend / SMTP / Preview + Unsubscribe)
  // -------------------------------------------------------------------------
  router.get('/emails', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const isAdmin = req.dbUser!.role === 'admin';
      const summary = getEmailConfigSummary();
      const logs = isAdmin
        ? await db
            .select()
            .from(emailLogs)
            .where(eq(emailLogs.userId, uid))
            .orderBy(desc(emailLogs.createdAt))
            .limit(30)
        : [];
      let deliveryStats: Record<string, number> | undefined;
      if (isAdmin) {
        const grouped = await db
          .select({
            status: emailLogs.status,
            count: sql<number>`count(*)::int`,
          })
          .from(emailLogs)
          .groupBy(emailLogs.status);
        deliveryStats = {
          sent: 0,
          delivered: 0,
          deferred: 0,
          bounced: 0,
          complained: 0,
          failed: 0,
          preview: 0,
        };
        for (const row of grouped) {
          deliveryStats[row.status] = Number(row.count || 0);
        }
      }
      res.json({
        configuredProvider: summary.provider,
        ...(isAdmin ? { configSummary: summary, deliveryStats } : {}),
        recipientEmail: req.dbUser!.email,
        logs,
      });
    } catch (err) {
      console.error('GET /api/emails failed:', err);
      res.status(500).json({ error: 'Unable to load email settings.' });
    }
  });

  const emailTypeSchema = z.object({
    emailType: z.enum([
      'welcome',
      'welcome_back',
      'email_verification',
      'password_reset',
      'password_changed',
      'login_security_alert',
      'email_changed',
      'email_change_verification',
      'daily_summary',
      'weekly_summary',
      'hydration_reminder',
      'meal_reminder',
      'goal_progress',
      'platform_update',
      'test_digest',
    ]),
    lang: z.enum(['ar', 'en']).optional(),
  });

  router.post('/emails/preview', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const parsed = emailTypeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid email template type.' });
    }
    try {
      const ctx = await buildEmailStatsForUser(req);
      if (parsed.data.lang) ctx.lang = parsed.data.lang;
      const rendered = renderEmailTemplate(parsed.data.emailType as EmailTemplateType, ctx);
      res.json({
        configuredProvider: getConfiguredEmailProvider(),
        recipientEmail: ctx.email,
        ...rendered,
      });
    } catch (err) {
      console.error('POST /api/emails/preview failed:', err);
      res.status(500).json({ error: 'Unable to generate email preview.' });
    }
  });

  router.post('/emails/send', requireAuth, requireAdmin, emailRateLimiter, async (req: AuthRequest, res) => {
    const parsed = emailTypeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid email template type.' });
    }
    try {
      const ctx = await buildEmailStatsForUser(req);
      if (parsed.data.lang) ctx.lang = parsed.data.lang;
      const result = await sendOrLogEmail({
        userId: req.dbUser!.id,
        emailType: parsed.data.emailType as EmailTemplateType,
        context: ctx,
        bypassPreferenceCheck: true,
      });
      res.status(201).json(result);
    } catch (err) {
      console.error('POST /api/emails/send failed:', err);
      res.status(500).json({ error: 'Unable to process email request.' });
    }
  });

  router.post('/emails/:id/retry', requireAuth, requireAdmin, emailRateLimiter, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid email log ID.' });
    }
    try {
      const retried = await retryEmailLogById(id, req.dbUser!.id);
      if (!retried) {
        return res.status(404).json({ error: 'Email log not found.' });
      }
      res.json(retried);
    } catch (err) {
      console.error('POST /api/emails/:id/retry failed:', err);
      res.status(500).json({ error: 'Unable to retry email delivery.' });
    }
  });

  // RFC 8058 One-Click Unsubscribe (POST)
  router.post('/emails/unsubscribe', async (req, res) => {
    const token =
      typeof req.query.token === 'string'
        ? req.query.token
        : typeof req.body?.token === 'string'
          ? req.body.token
          : '';
    const verified = verifyUnsubscribeToken(token);
    if (!verified) {
      return res.status(400).json({ error: 'Invalid or expired unsubscribe token.' });
    }
    try {
      await ensureNotificationPrefs(verified.userId);
      const patch =
        verified.category === 'account'
          ? { emailAccountEnabled: false }
          : verified.category === 'updates'
            ? { emailUpdatesEnabled: false }
            : { emailRemindersEnabled: false, emailDigestEnabled: false };
      await db
        .update(notificationPreferences)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(notificationPreferences.userId, verified.userId));
      return res.json({ ok: true, category: verified.category });
    } catch (err) {
      console.error('POST /api/emails/unsubscribe failed:', err);
      return res.status(500).json({ error: 'Unable to update preference right now.' });
    }
  });

  router.get('/emails/unsubscribe', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const verified = verifyUnsubscribeToken(token);
    const appUrl = resolvePublicEmailAppUrl();

    const safeAppUrl = appUrl.replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch
    );

    if (!verified) {
      res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invalid Link — NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:460px;background:#fff;border:1px solid #E4E6DC;border-radius:20px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:20px;">Invalid or Expired Link</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.6;">This unsubscribe link is invalid or expired. You can manage all email settings directly inside NutriMind.</p>
    <a href="${safeAppUrl}/notifications" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">Open Notification Preferences</a>
  </div>
</body></html>`);
    }

    try {
      await ensureNotificationPrefs(verified.userId);
      const patch =
        verified.category === 'account'
          ? { emailAccountEnabled: false }
          : verified.category === 'updates'
            ? { emailUpdatesEnabled: false }
            : { emailRemindersEnabled: false, emailDigestEnabled: false };

      await db
        .update(notificationPreferences)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(notificationPreferences.userId, verified.userId));

      const isAr = verified.lang === 'ar';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!DOCTYPE html>
<html lang="${verified.lang}" dir="${isAr ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NutriMind</title></head>
<body style="margin:0;background:#F8F6EF;font-family:system-ui,-apple-system,sans-serif;color:#243D2D;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;">
  <div style="max-width:480px;background:#fff;border:1px solid #E4E6DC;border-radius:20px;padding:30px;text-align:center;">
    <h1 style="margin:0 0 10px;font-size:21px;">${isAr ? 'تم تحديث تفضيلات البريد بنجاح' : 'Email Preferences Updated'}</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4D5F53;line-height:1.7;">
      ${
        isAr
          ? 'تم إيقاف هذه الفئة من رسائل البريد الإلكتروني. تبقى رسائل الأمان المهمة مفعلة لحماية حسابك.'
          : 'You have been unsubscribed from this email category. Essential account security emails remain active.'
      }
    </p>
    <a href="${safeAppUrl}/notifications" style="display:inline-block;background:#3D7148;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700;font-size:14px;">
      ${isAr ? 'إدارة كل التفضيلات في NutriMind' : 'Manage All Preferences in NutriMind'}
    </a>
  </div>
</body></html>`);
    } catch (err) {
      console.error('GET /api/emails/unsubscribe failed:', err);
      res.status(500).send('Unable to update preference right now.');
    }
  });

  // Auth & Security Transactional Email Events
  router.post('/auth/events/welcome', requireAuth, authEventRateLimiter, async (req: AuthRequest, res) => {
    try {
      const accountAgeMs = Date.now() - req.dbUser!.createdAt.getTime();
      if (accountAgeMs > 24 * 60 * 60 * 1000) {
        return res.json({ status: 'skipped_not_new_account', deduplicated: false });
      }
      const ctx = await buildEmailStatsForUser(req);
      ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const result = await sendOrLogEmail({
        userId: req.dbUser!.id,
        emailType: 'welcome',
        context: ctx,
        idempotencyKey: `welcome:user:${req.dbUser!.id}`,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/auth/events/welcome failed:', err);
      res.status(500).json({ error: 'Unable to trigger welcome email.' });
    }
  });

  router.post('/auth/events/welcome-back', requireAuth, authEventRateLimiter, async (req: AuthRequest, res) => {
    try {
      const ctx = await buildEmailStatsForUser(req);
      ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 100);
      const result = await dispatchReturningLoginEmails({
        userId: req.dbUser!.id,
        accountCreatedAt: req.dbUser!.createdAt,
        context: ctx,
        userAgent: ua,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/auth/events/welcome-back failed:', err);
      res.status(500).json({ error: 'Unable to trigger returning login email.' });
    }
  });

  router.post('/auth/events/login-alert', requireAuth, authEventRateLimiter, async (req: AuthRequest, res) => {
    try {
      const ctx = await buildEmailStatsForUser(req);
      ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 80);
      const uaHash = crypto.createHash('sha256').update(ua).digest('hex').slice(0, 12);
      const minuteBucket = Math.floor(Date.now() / 60_000);
      ctx.eventMeta = {
        deviceHint: ua,
        timestampLabel: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
      };
      const result = await sendOrLogEmail({
        userId: req.dbUser!.id,
        emailType: 'login_security_alert',
        context: ctx,
        idempotencyKey: `login:${minuteBucket}:${uaHash}`,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/auth/events/login-alert failed:', err);
      res.status(500).json({ error: 'Unable to log security login alert.' });
    }
  });

  router.post('/auth/events/password-changed', requireAuth, authEventRateLimiter, async (req: AuthRequest, res) => {
    try {
      const ctx = await buildEmailStatsForUser(req);
      ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      ctx.eventMeta = {
        timestampLabel: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
      };
      const result = await sendOrLogEmail({
        userId: req.dbUser!.id,
        emailType: 'password_changed',
        context: ctx,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/auth/events/password-changed failed:', err);
      res.status(500).json({ error: 'Unable to send password change alert.' });
    }
  });

  router.post('/auth/events/email-changed', requireAuth, authEventRateLimiter, async (req: AuthRequest, res) => {
    try {
      const userRows = await db
        .select({ email: users.email, pendingEmail: users.pendingEmail })
        .from(users)
        .where(eq(users.id, req.dbUser!.id))
        .limit(1);
      const dbRow = userRows[0];
      const newEmail = (dbRow?.pendingEmail || dbRow?.email || req.dbUser!.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return res.status(400).json({ error: 'Invalid email address.' });
      }
      const ctx = await buildEmailStatsForUser(req);
      ctx.appUrl = resolvePublicEmailAppUrl(resolveRequestOrigin(req));
      ctx.eventMeta = { newEmail };
      const result = await sendOrLogEmail({
        userId: req.dbUser!.id,
        emailType: 'email_changed',
        context: ctx,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/auth/events/email-changed failed:', err);
      res.status(500).json({ error: 'Unable to send email change alert.' });
    }
  });

  // -------------------------------------------------------------------------
  // Meal Planner Copy-Day Action
  // -------------------------------------------------------------------------
  const copyDaySchema = z.object({
    sourceDate: z.string().regex(DATE_REGEX),
    targetDate: z.string().regex(DATE_REGEX),
  });

  router.post('/planner/copy-day', requireAuth, async (req: AuthRequest, res) => {
    const parsed = copyDaySchema.safeParse(req.body);
    if (!parsed.success || parsed.data.sourceDate === parsed.data.targetDate) {
      return res.status(400).json({ error: 'Valid distinct sourceDate and targetDate required.' });
    }
    try {
      const uid = req.dbUser!.id;
      const sourceItems = await db
        .select()
        .from(mealPlanItems)
        .where(
          and(
            eq(mealPlanItems.userId, uid),
            eq(mealPlanItems.planDate, parsed.data.sourceDate)
          )
        );
      if (sourceItems.length === 0) {
        return res.status(400).json({ error: 'Source day has no planned meals to copy.' });
      }

      const inserted = await db
        .insert(mealPlanItems)
        .values(
          sourceItems.map((item) => ({
            userId: uid,
            planDate: parsed.data.targetDate,
            mealType: item.mealType,
            foodId: item.foodId,
            productBarcode: item.productBarcode,
            titleEn: item.titleEn,
            titleAr: item.titleAr,
            quantityGrams: item.quantityGrams,
            calories: item.calories,
            proteinG: item.proteinG,
            carbsG: item.carbsG,
            fatsG: item.fatsG,
            imageKey: item.imageKey,
            recipeId: item.recipeId,
            imageUrl: item.imageUrl,
            isLogged: false,
          }))
        )
        .returning();

      res.status(201).json({ copiedCount: inserted.length, items: inserted });
    } catch (err) {
      console.error('POST /api/planner/copy-day failed:', err);
      res.status(500).json({ error: 'Unable to copy day plan.' });
    }
  });

  return router;
}
