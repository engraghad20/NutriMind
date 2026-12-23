import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activityLogs,
  habitDefinitions,
  habitLogs,
  mealEntries,
  notificationPreferences,
  notifications,
  nutritionGoals,
  users,
  waterLogs,
} from '../db/schema.ts';
import {
  getConfiguredEmailProvider,
  isOptionalEmailEnabled,
  sendOrLogEmail,
  type EmailStatsContext,
} from './emailService.ts';
import { sendPushToUser, type PushCategory } from './pushService.ts';
import { resolvePublicEmailAppUrl } from './emailTemplates/authEmails.ts';

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function isValidIanaTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getLocalClockForTimezone(tz: string): {
  date: string;
  timeHHMM: string;
  dayKey: string;
  minutesOfDay: number;
} {
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const hour = get('hour') === '24' ? '00' : get('hour');
    const minute = get('minute');
    const date = `${get('year')}-${get('month')}-${get('day')}`;
    const dayMap: Record<string, string> = {
      Sat: 'sat',
      Sun: 'sun',
      Mon: 'mon',
      Tue: 'tue',
      Wed: 'wed',
      Thu: 'thu',
      Fri: 'fri',
    };
    const dayKey = dayMap[get('weekday')] ?? 'mon';
    const minutesOfDay = Number(hour) * 60 + Number(minute);
    return { date, timeHHMM: `${hour}:${minute}`, dayKey, minutesOfDay };
  } catch {
    const now = new Date();
    const hour = String(now.getUTCHours()).padStart(2, '0');
    const minute = String(now.getUTCMinutes()).padStart(2, '0');
    const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    return {
      date: now.toISOString().slice(0, 10),
      timeHHMM: `${hour}:${minute}`,
      dayKey: dayKeys[now.getUTCDay()],
      minutesOfDay: now.getUTCHours() * 60 + now.getUTCMinutes(),
    };
  }
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function isInQuietHours(currentMin: number, quietStart: string, quietEnd: string): boolean {
  const start = toMinutes(quietStart);
  const end = toMinutes(quietEnd);
  if (start === end) return false;
  if (start < end) {
    return currentMin >= start && currentMin < end;
  }
  return currentMin >= start || currentMin < end;
}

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
    ar: 'كوب ماء منعش الآن يمنح جسمك طاقة وتركيزاً أفضل.',
    en: 'A glass of water right now supports steady energy and focus.',
  },
  {
    ar: 'أضف لوناً طبيعياً من الخضراوات لوجبتك القادمة لتغذية أعمق.',
    en: 'Add fresh colorful vegetables to your next meal for extra fiber and micronutrients.',
  },
  {
    ar: 'لا تحتاج أن تكون مثاليًا اليوم — وجبة واحدة متوازنة إنجاز جميل.',
    en: 'No need for perfection today — one balanced meal is a meaningful win.',
  },
  {
    ar: 'جسمك يستحق منك لحظة اهتمام ووجبة تغذّيه بلطف.',
    en: 'Your body deserves a mindful moment and nourishing food.',
  },
  {
    ar: 'مشي ١٥ دقيقة بعد الغداء يدعم الهضم ويصفّي الذهن.',
    en: 'A 15-minute walk after lunch gently supports digestion and clears your mind.',
  },
  {
    ar: 'إنجاز اليوم هو بداية نجاح الغد — استمتع بالرحلة.',
    en: 'Today’s small effort sets up tomorrow’s momentum — enjoy the journey.',
  },
  {
    ar: 'تناول وجبتك بهدوء ومضغ بطيء يساعد على الشعور بالشبع الطبيعي.',
    en: 'Eating calmly helps you tune in to natural fullness cues.',
  },
  {
    ar: 'تضمين مصدر بروتين في وجبتك يدعم الشبع والطاقة لساعات أطول.',
    en: 'Including quality protein in your meal helps steady fullness and energy.',
  },
  {
    ar: 'النوم الجيد والماء الكافي نصف طريق العافية اليومية.',
    en: 'Restful sleep and steady hydration are half of daily wellness.',
  },
  {
    ar: 'يمكنك الاستمتاع بحلوى صحية موزونة دون حرمان أو شعور بالذنب.',
    en: 'Enjoying a portion-balanced healthy dessert fits smoothly into real life.',
  },
  {
    ar: 'كل يوم جديد فرصة لطيفة لتبدأ من جديد بهدوء ووعي.',
    en: 'Every new day is a gentle chance to reset with calm intention.',
  },
  {
    ar: 'تجهيز خطة بسيطة لوجباتك يوفّر وقتك ويقلّل القرارات العشوائية.',
    en: 'A light meal plan saves time and removes last-minute food stress.',
  },
  {
    ar: 'التقدّم الحقيقي لا يُقاس بيوم واحد، بل بما تبنيه على مدى أسابيع.',
    en: 'Real progress is shaped by weeks of kind habits, not a single day.',
  },
  {
    ar: 'فخورون باهتمامك بنفسك اليوم — خطوة واحدة تكفي للاستمرار.',
    en: 'Be proud of showing up for yourself today — one step keeps momentum alive.',
  },
];

export async function ensureNotificationPrefs(userId: number) {
  const existing = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  if (existing.length > 0) return existing[0];

  const inserted = await db
    .insert(notificationPreferences)
    .values({ userId })
    .onConflictDoNothing()
    .returning();
  if (inserted.length > 0) return inserted[0];

  const refetched = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  return refetched[0];
}

export async function buildEmailStatsForUserId(userId: number, localDate?: string): Promise<EmailStatsContext | null> {
  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const u = userRows[0];
  if (!u) return null;

  let resolvedDate = localDate;
  if (!resolvedDate) {
    const prefRows = await db
      .select({ timezone: notificationPreferences.timezone })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    resolvedDate = getLocalClockForTimezone(prefRows[0]?.timezone || 'Asia/Riyadh').date;
  }
  const today = resolvedDate;
  const weekStart = addDaysIso(today, -6);

  const [goalRows, todayMeals, todayWater, todayActs, weekActs, habits, todayHabitLogs, recentMealDates] =
    await Promise.all([
      db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, u.id)).limit(1),
      db
        .select()
        .from(mealEntries)
        .where(and(eq(mealEntries.userId, u.id), eq(mealEntries.logDate, today))),
      db
        .select()
        .from(waterLogs)
        .where(and(eq(waterLogs.userId, u.id), eq(waterLogs.logDate, today))),
      db
        .select()
        .from(activityLogs)
        .where(and(eq(activityLogs.userId, u.id), eq(activityLogs.logDate, today))),
      db
        .select()
        .from(activityLogs)
        .where(and(eq(activityLogs.userId, u.id), gte(activityLogs.logDate, weekStart))),
      db.select().from(habitDefinitions).where(eq(habitDefinitions.userId, u.id)),
      db
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.userId, u.id), eq(habitLogs.logDate, today))),
      db
        .select({ logDate: mealEntries.logDate })
        .from(mealEntries)
        .where(and(eq(mealEntries.userId, u.id), gte(mealEntries.logDate, weekStart))),
    ]);

  const g = goalRows[0] ?? {
    dailyCalories: 2000,
    proteinG: 140,
    carbsG: 210,
    fatsG: 65,
    waterMl: 2500,
  };

  const uniqueActiveDays = new Set([
    ...recentMealDates.map((r) => r.logDate),
    ...weekActs.map((a) => a.logDate),
  ]).size;

  return {
    userId: u.id,
    displayName: u.displayName || u.email.split('@')[0],
    email: u.email,
    emailVerified: Boolean(u.emailVerified),
    lang: u.preferredLang === 'en' ? 'en' : 'ar',
    dailyCalorieGoal: g.dailyCalories,
    caloriesConsumed: todayMeals.reduce((s, m) => s + m.calories, 0),
    proteinG: todayMeals.reduce((s, m) => s + m.proteinG, 0),
    proteinGoalG: g.proteinG,
    carbsG: todayMeals.reduce((s, m) => s + m.carbsG, 0),
    fatsG: todayMeals.reduce((s, m) => s + m.fatsG, 0),
    waterMl: todayWater.reduce((s, w) => s + w.amountMl, 0),
    waterGoalMl: g.waterMl,
    activityMinutesToday: todayActs.reduce((s, a) => s + a.durationMin, 0),
    activityMinutesWeek: weekActs.reduce((s, a) => s + a.durationMin, 0),
    habitsCompletedToday: todayHabitLogs.filter((h) => h.completed).length,
    habitsTotal: habits.filter((h) => h.active).length || 5,
    streakDays: uniqueActiveDays,
  };
}

function mapNotifTypeToPushCategory(type: string): PushCategory {
  if (type === 'activity') return 'activity';
  if (type === 'system' || type === 'security') return 'important';
  return 'reminders';
}

export async function evaluateUserReminders(
  userId: number,
  options: { sendPush?: boolean; sendScheduledEmails?: boolean } = {}
) {
  const prefs = await ensureNotificationPrefs(userId);
  const clock = getLocalClockForTimezone(prefs.timezone);

  if (
    !prefs.activeDays.includes(clock.dayKey) ||
    isInQuietHours(clock.minutesOfDay, prefs.quietStart, prefs.quietEnd)
  ) {
    const [unreadAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
    return {
      newlyCreated: [],
      unreadCount: Number(unreadAgg?.count ?? 0),
      quietOrInactive: true,
      pushDelivered: 0,
      emailsSent: 0,
    };
  }

  // Load today's logged meals, water, and latest meal date so reminders stay smart & skip already-logged items
  const [todayMealRows, todayWaterRows, latestMealRows] = await Promise.all([
    db
      .select({
        mealType: mealEntries.mealType,
        calories: mealEntries.calories,
      })
      .from(mealEntries)
      .where(and(eq(mealEntries.userId, userId), eq(mealEntries.logDate, clock.date))),
    db
      .select({ amountMl: waterLogs.amountMl })
      .from(waterLogs)
      .where(and(eq(waterLogs.userId, userId), eq(waterLogs.logDate, clock.date))),
    db
      .select({ logDate: mealEntries.logDate })
      .from(mealEntries)
      .where(eq(mealEntries.userId, userId))
      .orderBy(desc(mealEntries.logDate))
      .limit(1),
  ]);

  const loggedMealTypes = new Set(todayMealRows.map((m) => m.mealType));
  const loggedCaloriesToday = Math.round(todayMealRows.reduce((s, m) => s + m.calories, 0));
  const loggedWaterTodayMl = Math.round(todayWaterRows.reduce((s, w) => s + w.amountMl, 0));
  const lastMealDate = latestMealRows[0]?.logDate ?? null;

  const candidates: Array<{
    type: string;
    dedupeKey: string;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    bodyEn: string;
    actionRoute: string;
    scheduledFor: string;
  }> = [];

  if (prefs.waterEnabled) {
    const wStart = toMinutes(prefs.waterStart);
    const wEnd = toMinutes(prefs.waterEnd);
    if (clock.minutesOfDay >= wStart && clock.minutesOfDay <= wEnd) {
      const interval = Math.max(30, prefs.waterIntervalMin);
      const slotIndex = Math.floor((clock.minutesOfDay - wStart) / interval);
      const slotStart = wStart + slotIndex * interval;
      if (clock.minutesOfDay - slotStart <= 35) {
        candidates.push({
          type: 'water',
          dedupeKey: `water:${clock.date}:slot-${slotIndex}`,
          titleAr: 'وقت شرب الماء المنعش',
          titleEn: 'Hydration Check-In',
          bodyAr: 'اشرب كوب ماء الآن للحفاظ على نشاطك وتركيزك وترطيب جسمك.',
          bodyEn: 'Drink a glass of water now to support focus and steady energy.',
          actionRoute: '/dashboard',
          scheduledFor: clock.timeHHMM,
        });
      }
    }
  }

  if (prefs.mealRemindersEnabled) {
    const mealSlots = [
      {
        key: 'breakfast',
        time: prefs.breakfastTime,
        titleAr: 'تذكير فطور متوازن',
        titleEn: 'Balanced Breakfast Reminder',
        bodyAr: 'ابدأ صباحك بوجبة فطور غنية بالبروتين والألياف لتنشيط يومك.',
        bodyEn: 'Start your morning with balanced protein and fiber for steady energy.',
      },
      {
        key: 'lunch',
        time: prefs.lunchTime,
        titleAr: 'تذكير وجبة الغداء الصحية',
        titleEn: 'Healthy Lunch Reminder',
        bodyAr: 'اختر طبقاً متوازناً يجمع البروتين والخضار وسجّله في يومياتك.',
        bodyEn: 'Enjoy a balanced lunch with protein and vegetables and log it cleanly.',
      },
      {
        key: 'snack',
        time: prefs.snackTime,
        titleAr: 'تذكير سناك صحي خفيف',
        titleEn: 'Smart Snack Check-In',
        bodyAr: 'سناك طبيعي مثل التمر مع اللوز أو الزبادي اليوناني يحافظ على توازن طاقتك.',
        bodyEn: 'A light whole-food snack like Greek yogurt or dates with almonds keeps energy steady.',
      },
      {
        key: 'dinner',
        time: prefs.dinnerTime,
        titleAr: 'تذكير عشاء خفيف ومغذٍ',
        titleEn: 'Nourishing Dinner Reminder',
        bodyAr: 'اجعل عشاءك خفيفاً ومتوازناً مع سلطة طازجة وبروتين سهل الهضم.',
        bodyEn: 'Keep dinner light and nourishing with crisp vegetables and clean protein.',
      },
    ];
    for (const slot of mealSlots) {
      // Skip meal reminder if the user has already logged this meal slot today!
      if (loggedMealTypes.has(slot.key)) continue;
      const mMin = toMinutes(slot.time);
      if (clock.minutesOfDay >= mMin && clock.minutesOfDay - mMin <= 45) {
        candidates.push({
          type: 'meal',
          dedupeKey: `meal:${clock.date}:${slot.key}`,
          titleAr: slot.titleAr,
          titleEn: slot.titleEn,
          bodyAr: slot.bodyAr,
          bodyEn: slot.bodyEn,
          actionRoute: '/meals',
          scheduledFor: slot.time,
        });
      }
    }

    // Gentle daily meal-plan review reminder (late morning)
    if (clock.minutesOfDay >= toMinutes('10:00') && clock.minutesOfDay <= toMinutes('11:00')) {
      candidates.push({
        type: 'plan_review',
        dedupeKey: `plan_review:${clock.date}`,
        titleAr: 'مراجعة خطة وجبات اليوم',
        titleEn: 'Review Today’s Meal Plan',
        bodyAr: 'خذ نظرة سريعة على وجباتك المخططة اليوم أو بدّل أي وجبة بما يناسب مزاجك.',
        bodyEn: 'Take a quick peek at today’s planned meals or swap any dish to fit your day.',
        actionRoute: '/planner',
        scheduledFor: '10:00',
      });
    }

    // Remaining meals gentle check-in (early evening, only if fewer than 2 meals logged today)
    if (
      todayMealRows.length < 2 &&
      clock.minutesOfDay >= toMinutes('18:00') &&
      clock.minutesOfDay <= toMinutes('18:45')
    ) {
      candidates.push({
        type: 'remaining_meals',
        dedupeKey: `remaining_meals:${clock.date}`,
        titleAr: 'تذكير لطيف لتسجيل وجباتك المتبقية',
        titleEn: 'Gentle Meal Log Check-In',
        bodyAr:
          todayMealRows.length === 0
            ? 'لم تُسجّل أي وجبة اليوم بعد — أضف وجبتك بضغطة واحدة وقت ما يناسبك.'
            : 'تبقى تسجيل وجباتك المتبقية اليوم لمتابعة سعراتك بدقة وراحة.',
        bodyEn:
          todayMealRows.length === 0
            ? 'No meals logged yet today — add a quick meal whenever you are ready.'
            : 'Log your remaining meals today to keep your daily nutrition picture complete.',
        actionRoute: '/meals',
        scheduledFor: '18:00',
      });
    }
  }

  if (prefs.activityReminderEnabled) {
    const aMin = toMinutes(prefs.activityTime);
    if (clock.minutesOfDay >= aMin && clock.minutesOfDay - aMin <= 45) {
      candidates.push({
        type: 'activity',
        dedupeKey: `activity:${clock.date}`,
        titleAr: 'تذكير الحركة والنشاط البدني',
        titleEn: 'Daily Movement Reminder',
        bodyAr: '١٥ إلى ٣٠ دقيقة من المشي أو التمدد تصنع فرقاً رائعاً في مزاجك وصحتك.',
        bodyEn: '15–30 minutes of walking or stretching boosts mood, digestion, and daily wellness.',
        actionRoute: '/activity',
        scheduledFor: prefs.activityTime,
      });
    }
  }

  if (prefs.habitReminderEnabled) {
    const hMin = toMinutes(prefs.habitTime);
    if (clock.minutesOfDay >= hMin && clock.minutesOfDay - hMin <= 60) {
      candidates.push({
        type: 'habit',
        dedupeKey: `habit:${clock.date}`,
        titleAr: 'مراجعة العادات الصحية اليوم',
        titleEn: 'Evening Healthy Habits Review',
        bodyAr: 'سجّل عاداتك اليومية واحتفل بكل خطوة إيجابية أنجزتها اليوم.',
        bodyEn: 'Check off your healthy habits today and celebrate every positive step.',
        actionRoute: '/habits',
        scheduledFor: prefs.habitTime,
      });
    }
  }

  // Evening daily progress summary (in-app, calm and encouraging)
  if (clock.minutesOfDay >= toMinutes('20:30') && clock.minutesOfDay <= toMinutes('21:30')) {
    candidates.push({
      type: 'progress_summary',
      dedupeKey: `progress_summary:${clock.date}`,
      titleAr: 'ملخص تقدمك اليوم',
      titleEn: 'Today’s Progress Snapshot',
      bodyAr: `سجّلت اليوم ${todayMealRows.length} وجبة (${loggedCaloriesToday} سعرة) و${loggedWaterTodayMl} مل من الماء. أحسنت باهتمامك بنفسك!`,
      bodyEn: `You logged ${todayMealRows.length} meal(s) (${loggedCaloriesToday} kcal) and ${loggedWaterTodayMl} ml of water today. Nice work showing up!`,
      actionRoute: '/progress',
      scheduledFor: '20:30',
    });
  }

  // Optional gentle return check-in if user hasn't logged a meal for 2+ days (no guilt!)
  if (
    prefs.motivationalEnabled &&
    lastMealDate &&
    lastMealDate <= addDaysIso(clock.date, -2) &&
    clock.minutesOfDay >= toMinutes('11:00') &&
    clock.minutesOfDay <= toMinutes('12:00')
  ) {
    candidates.push({
      type: 'return_reminder',
      dedupeKey: `return_reminder:${clock.date}`,
      titleAr: 'اشتقنا لك في NutriMind 💚',
      titleEn: 'Ready Whenever You Are 💚',
      bodyAr: 'لا تقلق أبدًا من أي انقطاع — خطوة بسيطة اليوم تكفي للعودة لإيقاعك الصحي.',
      bodyEn: 'No worries about taking a breather — one gentle step today restarts your rhythm.',
      actionRoute: '/dashboard',
      scheduledFor: '11:00',
    });
  }

  if (prefs.motivationalEnabled && clock.minutesOfDay >= toMinutes('09:00')) {
    const dayIndex = (Math.floor(Date.now() / 86400000) + userId) % DAILY_MOTIVATIONS.length;
    const msg = DAILY_MOTIVATIONS[dayIndex];
    candidates.push({
      type: 'motivation',
      dedupeKey: `motivation:${clock.date}`,
      titleAr: 'رسالة تحفيزية لليوم',
      titleEn: 'Daily Wellness Note',
      bodyAr: msg.ar,
      bodyEn: msg.en,
      actionRoute: '/dashboard',
      scheduledFor: '09:00',
    });
  }

  let newlyCreated: typeof notifications.$inferSelect[] = [];
  if (candidates.length > 0) {
    const candidateKeys = candidates.map((c) => c.dedupeKey);
    const existing = await db
      .select({ dedupeKey: notifications.dedupeKey })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), inArray(notifications.dedupeKey, candidateKeys))
      );
    const existingSet = new Set(existing.map((e) => e.dedupeKey));
    const toInsert = candidates.filter((c) => !existingSet.has(c.dedupeKey));

    if (toInsert.length > 0) {
      newlyCreated = await db
        .insert(notifications)
        .values(
          toInsert.map((c) => ({
            userId,
            type: c.type,
            dedupeKey: c.dedupeKey,
            titleAr: c.titleAr,
            titleEn: c.titleEn,
            bodyAr: c.bodyAr,
            bodyEn: c.bodyEn,
            actionRoute: c.actionRoute,
            scheduledFor: c.scheduledFor,
            channel: prefs.browserPushEnabled ? 'browser' : 'in_app',
          }))
        )
        .returning();
    }
  }

  let pushDelivered = 0;
  let emailsSent = 0;

  // Dispatch real Web Push notifications for newly generated alerts
  if (options.sendPush && newlyCreated.length > 0 && prefs.browserPushEnabled) {
    const userRow = await db
      .select({ preferredLang: users.preferredLang })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const isAr = userRow[0]?.preferredLang !== 'en';
    // Deliver top 2 newest reminders in a tick to avoid noisy bursts
    for (const item of newlyCreated.slice(0, 2)) {
      const res = await sendPushToUser({
        userId,
        category: mapNotifTypeToPushCategory(item.type),
        payload: {
          title: isAr ? item.titleAr : item.titleEn,
          body: isAr ? item.bodyAr : item.bodyEn,
          url: item.actionRoute || '/notifications',
          tag: item.dedupeKey || `notif-${item.id}`,
        },
      });
      pushDelivered += res.delivered;
    }
  }

  // Dispatch scheduled digest emails only when optional emails are explicitly enabled
  if (
    options.sendScheduledEmails &&
    isOptionalEmailEnabled() &&
    getConfiguredEmailProvider() !== 'preview_only' &&
    prefs.emailDigestEnabled &&
    prefs.emailRemindersEnabled &&
    prefs.emailDigestFreq !== 'off'
  ) {
    const isDailyWindow = clock.minutesOfDay >= toMinutes('20:30') && clock.minutesOfDay <= toMinutes('21:15');
    const isWeeklyWindow =
      clock.dayKey === 'fri' &&
      clock.minutesOfDay >= toMinutes('19:00') &&
      clock.minutesOfDay <= toMinutes('19:45');

    if (prefs.emailDigestFreq === 'daily' && isDailyWindow) {
      const ctx = await buildEmailStatsForUserId(userId, clock.date);
      if (ctx) {
        ctx.appUrl = resolvePublicEmailAppUrl();
        const res = await sendOrLogEmail({
          userId,
          emailType: 'daily_summary',
          context: ctx,
          idempotencyKey: `scheduled:daily_summary:${clock.date}`,
        });
        if (!res.deduplicated && !res.skippedByPreference && res.status === 'sent') {
          emailsSent += 1;
        }
      }
    } else if (prefs.emailDigestFreq === 'weekly' && isWeeklyWindow) {
      const ctx = await buildEmailStatsForUserId(userId, clock.date);
      if (ctx) {
        ctx.appUrl = resolvePublicEmailAppUrl();
        const res = await sendOrLogEmail({
          userId,
          emailType: 'weekly_summary',
          context: ctx,
          idempotencyKey: `scheduled:weekly_summary:${clock.date}`,
        });
        if (!res.deduplicated && !res.skippedByPreference && res.status === 'sent') {
          emailsSent += 1;
        }
      }
    }
  }

  const [unreadAgg] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));

  return {
    newlyCreated,
    unreadCount: Number(unreadAgg?.count ?? 0),
    quietOrInactive: false,
    pushDelivered,
    emailsSent,
  };
}

let schedulerRunning = false;
let schedulerInterval: ReturnType<typeof setInterval> | null = null;

export async function runReminderSweep(): Promise<{
  usersProcessed: number;
  notificationsCreated: number;
  pushDelivered: number;
  emailsSent: number;
}> {
  if (schedulerRunning) {
    return { usersProcessed: 0, notificationsCreated: 0, pushDelivered: 0, emailsSent: 0 };
  }
  schedulerRunning = true;
  let usersProcessed = 0;
  let notificationsCreated = 0;
  let pushDelivered = 0;
  let emailsSent = 0;

  try {
    const allUsers = await db.select({ id: users.id }).from(users);
    for (const u of allUsers) {
      try {
        const res = await evaluateUserReminders(u.id, {
          sendPush: true,
          sendScheduledEmails: true,
        });
        usersProcessed += 1;
        notificationsCreated += res.newlyCreated.length;
        pushDelivered += res.pushDelivered;
        emailsSent += res.emailsSent;
      } catch (err) {
        console.error(`Reminder sweep failed for user ${u.id}:`, err);
      }
    }
  } finally {
    schedulerRunning = false;
  }

  return { usersProcessed, notificationsCreated, pushDelivered, emailsSent };
}

export function startReminderScheduler() {
  if (schedulerInterval) return;
  // Initial gentle sweep 15s after server boot, then every 60 seconds
  setTimeout(() => {
    runReminderSweep().catch((err) => console.error('Initial reminder sweep failed:', err));
  }, 15_000);
  schedulerInterval = setInterval(() => {
    runReminderSweep().catch((err) => console.error('Scheduled reminder sweep failed:', err));
  }, 60_000);
  console.log('NutriMind background reminder scheduler active (60s interval, timezone-aware)');
}

export function stopReminderScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
}

export function isReminderSchedulerActive(): boolean {
  return schedulerInterval !== null;
}
