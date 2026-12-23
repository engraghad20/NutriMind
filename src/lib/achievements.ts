import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activityLogs,
  bodyMeasurements,
  habitLogs,
  mealEntries,
  nutritionGoals,
  userAchievements,
  waterLogs,
  weightLogs,
} from '../db/schema.ts';
import { getUserLocalTodayIso } from './catalogCache.ts';

export interface AchievementBadgeView {
  key: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  icon: 'meal' | 'water' | 'streak' | 'progress' | 'habits' | 'week';
  unlocked: boolean;
  unlockedAt: string | null;
  progressCurrent: number;
  progressTarget: number;
}

const DAILY_QUOTES: Array<{ ar: string; en: string }> = [
  {
    ar: 'كل خطوة صغيرة نحو التوازن تقربك من هدفك بثبات.',
    en: 'Every small balanced choice brings you closer to your goal.',
  },
  {
    ar: 'الاستمرارية الهادئة أهم بكثير من المثالية المؤقتة.',
    en: 'Calm consistency matters far more than short-lived perfection.',
  },
  {
    ar: 'جسمك يستحق منك الاهتمام بالغذاء المتوازن والماء والحركة.',
    en: 'Your body deserves steady nourishment, hydration, and daily movement.',
  },
  {
    ar: 'لا تحتاج أن تكون مثاليًا، فقط استمر بخطوة بسيطة كل يوم.',
    en: 'You do not need perfection—just keep showing up with one steady step today.',
  },
  {
    ar: 'إنجاز اليوم هو بداية نجاح الغد وعادتك الصحية القادمة.',
    en: 'Today’s small win is tomorrow’s effortless healthy habit.',
  },
];

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes flexible, non-punitive consistency streak:
 * Allows a 1-day grace gap without resetting progress if the user was active yesterday or today.
 */
export function computeFlexibleStreak(activeDates: Set<string>, todayIso: string): number {
  if (activeDates.size === 0) return 0;
  let cursor = activeDates.has(todayIso) ? todayIso : addDaysIso(todayIso, -1);
  if (!activeDates.has(cursor)) {
    // Allow 1-day grace if active 2 days ago
    const twoDaysAgo = addDaysIso(todayIso, -2);
    if (!activeDates.has(twoDaysAgo)) return 0;
    cursor = twoDaysAgo;
  }

  let streak = 0;
  let missedUsed = false;
  for (let i = 0; i < 365; i++) {
    if (activeDates.has(cursor)) {
      streak += 1;
      missedUsed = false;
      cursor = addDaysIso(cursor, -1);
    } else if (!missedUsed && activeDates.has(addDaysIso(cursor, -1))) {
      // Flexible single-day pause without erasing momentum
      missedUsed = true;
      cursor = addDaysIso(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export async function evaluateUserAchievements(userId: number) {
  const todayIso = await getUserLocalTodayIso(userId);

  const [
    mealsRows,
    waterRows,
    goalRows,
    weightRows,
    measurementRows,
    habitRows,
    activityRows,
    existingUnlocked,
  ] = await Promise.all([
    db.select({ logDate: mealEntries.logDate }).from(mealEntries).where(eq(mealEntries.userId, userId)),
    db.select({ logDate: waterLogs.logDate, amountMl: waterLogs.amountMl }).from(waterLogs).where(eq(waterLogs.userId, userId)),
    db.select({ waterMl: nutritionGoals.waterMl }).from(nutritionGoals).where(eq(nutritionGoals.userId, userId)).limit(1),
    db.select({ id: weightLogs.id }).from(weightLogs).where(eq(weightLogs.userId, userId)),
    db.select({ id: bodyMeasurements.id }).from(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)),
    db
      .select({ logDate: habitLogs.logDate, completed: habitLogs.completed })
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), eq(habitLogs.completed, true))),
    db.select({ logDate: activityLogs.logDate }).from(activityLogs).where(eq(activityLogs.userId, userId)),
    db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
  ]);

  const waterTarget = goalRows[0]?.waterMl ?? 2500;
  const waterByDay = new Map<string, number>();
  for (const w of waterRows) {
    waterByDay.set(w.logDate, (waterByDay.get(w.logDate) ?? 0) + w.amountMl);
  }
  const hydrationGoalDays = Array.from(waterByDay.values()).filter((ml) => ml >= waterTarget).length;

  const mealDaysSet = new Set(mealsRows.map((m) => m.logDate));
  const activeDaysSet = new Set([
    ...mealsRows.map((m) => m.logDate),
    ...waterRows.map((w) => w.logDate),
    ...activityRows.map((a) => a.logDate),
    ...habitRows.map((h) => h.logDate),
  ]);

  const flexibleStreak = computeFlexibleStreak(activeDaysSet, todayIso);
  const completedHabitsCount = habitRows.length;
  const progressEntriesCount = weightRows.length + measurementRows.length;
  const totalMealsCount = mealsRows.length;
  const activeDaysCount = activeDaysSet.size;

  const definitions: Array<{
    key: string;
    titleAr: string;
    titleEn: string;
    descriptionAr: string;
    descriptionEn: string;
    icon: AchievementBadgeView['icon'];
    met: boolean;
    current: number;
    target: number;
  }> = [
    {
      key: 'first_meal',
      titleAr: 'أول وجبة مسجّلة',
      titleEn: 'First Meal Logged',
      descriptionAr: 'سجّلت أول وجبة لك في سجل الطعام اليومي.',
      descriptionEn: 'Logged your very first meal in your daily food diary.',
      icon: 'meal',
      met: totalMealsCount >= 1,
      current: Math.min(1, totalMealsCount),
      target: 1,
    },
    {
      key: 'hydration_goal',
      titleAr: 'تحقيق هدف الترطيب',
      titleEn: 'Hydration Goal Reached',
      descriptionAr: 'أتممت هدف شرب الماء اليومي بالكامل.',
      descriptionEn: 'Reached your full daily water intake target.',
      icon: 'water',
      met: hydrationGoalDays >= 1,
      current: Math.min(1, hydrationGoalDays),
      target: 1,
    },
    {
      key: 'first_progress',
      titleAr: 'أول تحديث للتقدم',
      titleEn: 'First Progress Update',
      descriptionAr: 'سجّلت وزنك أو قياس جسمك لمتابعة تطورك.',
      descriptionEn: 'Recorded your first weight or body measurement entry.',
      icon: 'progress',
      met: progressEntriesCount >= 1,
      current: Math.min(1, progressEntriesCount),
      target: 1,
    },
    {
      key: 'first_week',
      titleAr: 'إتمام الأسبوع الأول',
      titleEn: 'First Week Active',
      descriptionAr: 'تفاعلت مع المنصة في ٧ أيام مختلفة.',
      descriptionEn: 'Tracked meals, water, habits, or workouts across 7 days.',
      icon: 'week',
      met: activeDaysCount >= 7,
      current: Math.min(7, activeDaysCount),
      target: 7,
    },
    {
      key: 'streak_7',
      titleAr: '٧ أيام من الاستمرارية',
      titleEn: '7 Days of Consistency',
      descriptionAr: 'حافظت على إيقاع متواصل لمدة ٧ أيام (مع مرونة ليوم راحة).',
      descriptionEn: 'Maintained a 7-day consistent rhythm (with flexible 1-day grace).',
      icon: 'streak',
      met: flexibleStreak >= 7,
      current: Math.min(7, flexibleStreak),
      target: 7,
    },
    {
      key: 'habits_champion',
      titleAr: 'بطل العادات الصحية',
      titleEn: 'Healthy Habits Champion',
      descriptionAr: 'أنجزت ١٥ عادة صحية يومية في سجلك.',
      descriptionEn: 'Completed 15 healthy habit check-ins.',
      icon: 'habits',
      met: completedHabitsCount >= 15,
      current: Math.min(15, completedHabitsCount),
      target: 15,
    },
  ];

  const unlockedMap = new Map(existingUnlocked.map((row) => [row.badgeKey, row.unlockedAt]));
  const newlyUnlockedKeys = definitions
    .filter((d) => d.met && !unlockedMap.has(d.key))
    .map((d) => d.key);

  if (newlyUnlockedKeys.length > 0) {
    const inserted = await db
      .insert(userAchievements)
      .values(newlyUnlockedKeys.map((badgeKey) => ({ userId, badgeKey })))
      .onConflictDoNothing()
      .returning();
    for (const row of inserted) {
      unlockedMap.set(row.badgeKey, row.unlockedAt);
    }
  }

  const badges: AchievementBadgeView[] = definitions.map((d) => {
    const unlockedAtDate = unlockedMap.get(d.key) ?? null;
    return {
      key: d.key,
      titleAr: d.titleAr,
      titleEn: d.titleEn,
      descriptionAr: d.descriptionAr,
      descriptionEn: d.descriptionEn,
      icon: d.icon,
      unlocked: Boolean(unlockedAtDate || d.met),
      unlockedAt: unlockedAtDate ? unlockedAtDate.toISOString() : null,
      progressCurrent: d.current,
      progressTarget: d.target,
    };
  });

  const daySeed = Number(todayIso.replace(/-/g, '')) || 1;
  const dailyMotivation = DAILY_QUOTES[daySeed % DAILY_QUOTES.length];

  return {
    badges,
    unlockedCount: badges.filter((b) => b.unlocked).length,
    totalCount: badges.length,
    streakDays: flexibleStreak,
    activeDaysCount,
    totalMealsLogged: totalMealsCount,
    mealDaysCount: mealDaysSet.size,
    activitySessionsCount: activityRows.length,
    dailyMotivation,
  };
}
