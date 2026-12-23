import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  Beef,
  Bell,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Flame,
  Plus,
  RotateCcw,
  Sparkles,
  Wheat,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { addDaysLocalIso, localTodayIso } from '../lib/date';
import { calculateNutritionMetrics } from '../lib/nutritionCalc';
import { FoodImage } from '../components/FoodImage';
import { WaterGlassVisual } from '../components/WaterGlassVisual';
import { PageHeader, ProgressBar, SectionCard } from '../components/ui/WorkspacePrimitives';
import type { MealType } from '../components/AddMealModal';

interface MealEntry {
  id: number;
  mealType: MealType;
  titleEn: string;
  titleAr: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  quantityGrams: number;
  imageKey: string;
  imageUrl?: string | null;
}

interface WaterLog {
  id: number;
  amountMl: number;
}

interface DashboardResponse {
  date: string;
  goals: {
    dailyCalories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    waterMl: number;
  };
  consumed: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    waterMl: number;
  };
  entries: MealEntry[];
  waterLogs: WaterLog[];
}

export function DashboardPage({
  onNavigate,
}: {
  onNavigate: (path: string, state?: Record<string, string>) => void;
}) {
  const { lang, t, dbUser, profile, showToast } = useApp();
  const isAr = lang === 'ar';
  const [date, setDate] = useState(() => localTodayIso());
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waterBusy, setWaterBusy] = useState(false);
  const [activitySummary, setActivitySummary] = useState<{
    todayMinutes: number;
    weeklyMinutes: number;
  }>({
    todayMinutes: 0,
    weeklyMinutes: 0,
  });
  const [habitSummary, setHabitSummary] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [achievementSnapshot, setAchievementSnapshot] = useState<{
    streakDays: number;
    unlockedCount: number;
    totalCount: number;
    dailyMotivation: { ar: string; en: string };
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, actRes, habRes, achRes] = await Promise.all([
        apiFetch<DashboardResponse>(`/api/dashboard?date=${date}`),
        apiFetch<{ todayMinutes: number; weeklyMinutes: number }>('/api/activity?days=7').catch(
          () => ({
            todayMinutes: 0,
            weeklyMinutes: 0,
          })
        ),
        apiFetch<{ habits: Array<{ id: number }>; completedHabitIds: number[] }>(
          `/api/habits?date=${date}`
        ).catch(() => ({ habits: [], completedHabitIds: [] })),
        apiFetch<{
          streakDays: number;
          unlockedCount: number;
          totalCount: number;
          dailyMotivation: { ar: string; en: string };
        }>('/api/achievements').catch(() => null),
      ]);
      setData(res);
      setActivitySummary({
        todayMinutes: actRes.todayMinutes,
        weeklyMinutes: actRes.weeklyMinutes,
      });
      setHabitSummary({
        completed: habRes.completedHabitIds.length,
        total: habRes.habits.length,
      });
      if (achRes) {
        setAchievementSnapshot(achRes);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const addWater = async (amountMl: number) => {
    setWaterBusy(true);
    try {
      await apiFetch('/api/water', {
        method: 'POST',
        body: JSON.stringify({ logDate: date, amountMl }),
      });
      await loadDashboard();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to log water', 'error');
    } finally {
      setWaterBusy(false);
    }
  };

  const undoLastWater = async () => {
    if (!data?.waterLogs?.length) return;
    setWaterBusy(true);
    try {
      await apiFetch(`/api/water/${data.waterLogs[0].id}`, { method: 'DELETE' });
      await loadDashboard();
    } catch {
      showToast('Failed to undo water entry', 'error');
    } finally {
      setWaterBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-12 w-72 rounded-xl nm-skeleton" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-72 rounded-2xl nm-skeleton" />
          <div className="lg:col-span-4 h-72 rounded-2xl nm-skeleton" />
        </div>
        <div className="h-24 rounded-2xl nm-skeleton" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#111B15] rounded-2xl border border-red-200 dark:border-red-900 p-8 text-center space-y-4">
        <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="min-h-[44px] px-5 rounded-xl bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D] text-sm font-semibold cursor-pointer"
        >
          {t.common.retry}
        </button>
      </div>
    );
  }

  const goals = data!.goals;
  const consumed = data!.consumed;
  const remaining = Math.max(0, goals.dailyCalories - consumed.calories);
  const isOver = consumed.calories > goals.dailyCalories;
  const calPct = Math.min(
    100,
    Math.round((consumed.calories / Math.max(1, goals.dailyCalories)) * 100)
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (calPct / 100) * circumference;

  const firstName =
    (dbUser?.displayName || '').split(' ')[0] || (isAr ? 'صديقي' : 'Friend');

  const bodyMetrics = profile
    ? calculateNutritionMetrics({
        gender: profile.gender,
        age: profile.age,
        heightCm: profile.heightCm,
        currentWeightKg: profile.currentWeightKg,
        targetWeightKg: profile.targetWeightKg,
        activityLevel: profile.activityLevel,
        goalType: profile.goalType,
      })
    : null;

  const mealSlots: Array<{ key: MealType; label: string }> = [
    { key: 'breakfast', label: t.common.breakfast },
    { key: 'lunch', label: t.common.lunch },
    { key: 'snack', label: t.common.snack },
    { key: 'dinner', label: t.common.dinner },
    { key: 'drink', label: t.common.drink },
  ];

  const macroBars = [
    {
      label: t.common.protein,
      current: consumed.proteinG,
      target: goals.proteinG,
      color: '#102D22',
      bgClass: 'bg-[#DCEBDD] dark:bg-[#163024] text-[#102D22] dark:text-[#A9C98D]',
      icon: Beef,
    },
    {
      label: t.common.carbs,
      current: consumed.carbsG,
      target: goals.carbsG,
      color: '#245B43',
      bgClass: 'bg-[#E8EFE7] dark:bg-[#183024] text-[#245B43] dark:text-[#86D1A1]',
      icon: Wheat,
    },
    {
      label: t.common.fats,
      current: consumed.fatsG,
      target: goals.fatsG,
      color: '#88AE6B',
      bgClass: 'bg-[#F0F4EB] dark:bg-[#1C2A1F] text-[#4E6B38] dark:text-[#A9C98D]',
      icon: Flame,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'لوحة التغذية اليومية' : 'Daily Nutrition Studio'}
        title={`${t.dashboard.greeting} ${firstName}`}
        subtitle={
          data!.entries.length === 0
            ? t.dashboard.emptyDayHint
            : isOver
              ? t.dashboard.overTarget
              : t.dashboard.onTrack
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1 bg-white dark:bg-[#111B15] border border-[#1C2921]/10 dark:border-white/12 rounded-2xl p-1">
              <button
                type="button"
                onClick={() => setDate((d) => addDaysLocalIso(d, -1))}
                aria-label="Previous day"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                aria-label="Selected date"
                className="text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF] bg-transparent px-2 py-1.5 nm-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setDate((d) => addDaysLocalIso(d, 1))}
                aria-label="Next day"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/meals', { date })}
              className="min-h-[42px] px-4 rounded-2xl bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] dark:hover:bg-[#7DD19F] text-white dark:text-[#08120E] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t.meals.addFoodBtn}</span>
            </button>
          </div>
        }
      />

      {/* Primary Telemetry: Deep Forest Energy Hero + Crisp White Macros + Hydration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Unified Energy & Macros Surface */}
        <SectionCard elevated className="lg:col-span-8 flex flex-col justify-between overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-12 flex-1">
            {/* Deep Forest Calorie Ring Anchor */}
            <div className="md:col-span-5 p-6 sm:p-7 bg-[#102D22] text-white flex flex-col items-center justify-between">
              <div className="w-full flex items-center justify-between text-xs text-[#DCEBDD]/85">
                <span>{t.dashboard.dailyTarget}</span>
                <span className="font-semibold text-white nm-num">
                  {goals.dailyCalories} {t.common.kcal}
                </span>
              </div>

              <div className="relative w-40 h-40 flex items-center justify-center my-4">
                <svg className="w-40 h-40 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="rgba(220,235,221,0.16)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={isOver ? '#F0A742' : '#A9C98D'}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-3xl font-bold text-white nm-num">
                    {consumed.calories}
                  </span>
                  <span className="text-xs text-[#A9C98D] nm-num mt-0.5 font-medium">
                    {calPct}% · {t.common.kcal}
                  </span>
                </div>
              </div>

              <div className="w-full grid grid-cols-2 gap-3 pt-3 border-t border-white/12 text-center">
                <div>
                  <p className="text-[11px] text-[#DCEBDD]/70">
                    {t.dashboard.consumed}
                  </p>
                  <p className="text-sm font-bold text-white nm-num mt-0.5">
                    {consumed.calories} {t.common.kcal}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#DCEBDD]/70">
                    {t.dashboard.remaining}
                  </p>
                  <p
                    className={`text-sm font-bold nm-num mt-0.5 ${
                      isOver ? 'text-[#F0A742]' : 'text-[#A9C98D]'
                    }`}
                  >
                    {remaining} {t.common.kcal}
                  </p>
                </div>
              </div>
            </div>

            {/* Clean Hairline-Separated Macros Panel */}
            <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#202923] dark:text-[#EEF3EF]">
                  {isAr ? 'توزيع المغذيات الكبرى' : 'Macronutrient Balance'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/scan')}
                  className="text-xs font-semibold text-[#245B43] dark:text-[#A9C98D] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{t.nav.scan}</span>
                </button>
              </div>

              <div className="space-y-4 my-auto">
                {macroBars.map((m) => {
                  const Icon = m.icon;
                  const pct = Math.min(
                    100,
                    Math.round((m.current / Math.max(1, m.target)) * 100)
                  );
                  return (
                    <div key={m.label} className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${m.bgClass}`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-[#202923] dark:text-[#EEF3EF] truncate">
                            {m.label}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-[#5B655D] dark:text-[#9CB0A3] nm-num shrink-0">
                          <strong className="text-[#202923] dark:text-white text-sm">
                            {m.current}g
                          </strong>{' '}
                          / {m.target}g · {pct}%
                        </span>
                      </div>
                      <ProgressBar pct={pct} color={m.color} heightClass="h-2.5" />
                    </div>
                  );
                })}
              </div>

              {data!.entries.length === 0 && (
                <div className="pt-2 border-t border-[#E9EAE3] dark:border-white/9 flex items-center justify-between gap-2 text-xs text-[#5B655D] dark:text-[#9CB0A3]">
                  <span>
                    {isAr
                      ? 'أضف وجبة من الـ ٩٠ وصفة أو امسح باركود منتج.'
                      : 'Log from 90 curated recipes or scan a barcode.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/meals', { date })}
                    className="font-semibold text-[#102D22] dark:text-[#A9C98D] hover:underline shrink-0 cursor-pointer"
                  >
                    {isAr ? 'تصفح الوجبات' : 'Browse Meals'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Slim Metabolic Context Footer */}
          {bodyMetrics && profile && (
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              className="w-full text-start bg-[#F8F7F1] dark:bg-[#13231C] border-t border-[#E9EAE3] dark:border-white/9 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#DCEBDD]/40 dark:hover:bg-[#162C22] transition-colors cursor-pointer"
            >
              <p className="text-xs text-[#4E5951] dark:text-[#A9BBB0] nm-num flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#102D22] dark:text-[#A9C98D]">
                  {isAr ? 'الهدف الأيضي:' : 'Metabolic Plan:'}
                </span>
                <span>
                  {profile.currentWeightKg} kg → {profile.targetWeightKg} kg
                </span>
                {bodyMetrics.isAdult && <span>· BMI {bodyMetrics.bmi}</span>}
                <span>· TDEE {bodyMetrics.tdee} {t.common.kcal}</span>
                <span>· {isAr ? `ألياف ~${bodyMetrics.fiberG}g` : `Fiber ~${bodyMetrics.fiberG}g`}</span>
              </p>
              <span className="text-xs font-semibold text-[#102D22] dark:text-[#A9C98D] inline-flex items-center gap-1">
                <span>{isAr ? 'ضبط الأهداف' : 'Tune Targets'}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </span>
            </button>
          )}
        </SectionCard>

        {/* Hydration Card */}
        <SectionCard elevated className="lg:col-span-4 p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF]">
              <Droplets className="w-4 h-4 text-[#0284C7] dark:text-sky-400" />
              <span>{t.common.water}</span>
            </span>
            {data!.waterLogs.length > 0 && (
              <button
                type="button"
                disabled={waterBusy}
                onClick={undoLastWater}
                className="text-xs text-[#4F5F54] dark:text-[#A4B7AA] hover:text-[#16211A] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.dashboard.undoWater}</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 my-4">
            <div>
              <p className="text-2xl font-bold text-[#16211A] dark:text-white nm-num">
                {(consumed.waterMl / 1000).toFixed(2)} {t.common.liters}
              </p>
              <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num mt-0.5">
                / {(goals.waterMl / 1000).toFixed(1)} {t.common.liters}
              </p>
            </div>
            <WaterGlassVisual currentMl={consumed.waterMl} targetMl={goals.waterMl} />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              disabled={waterBusy}
              onClick={() => addWater(250)}
              className="min-h-[42px] rounded-xl bg-[#EBF6FD] dark:bg-sky-950/60 hover:bg-[#D9EEFC] dark:hover:bg-sky-900/70 text-[#0369A1] dark:text-sky-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              {t.dashboard.quickWater}
            </button>
            <button
              type="button"
              disabled={waterBusy}
              onClick={() => addWater(500)}
              className="min-h-[42px] rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {t.dashboard.bigWater}
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Unified Momentum Strip (Hairline-separated single surface) */}
      <SectionCard className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x md:rtl:divide-x-reverse divide-[#E9EAE3] dark:divide-white/9 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('/activity')}
          className="p-4 sm:p-5 flex items-center justify-between gap-3 text-start hover:bg-[#F8F7F1] dark:hover:bg-[#13231C] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DCEBDD] dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5B655D] dark:text-[#9CB0A3] truncate">
                {isAr ? 'النشاط اليومي والأسبوعي' : 'Daily & Weekly Movement'}
              </p>
              <p className="text-sm font-bold text-[#202923] dark:text-white nm-num mt-0.5 truncate">
                {activitySummary.todayMinutes} {isAr ? 'د اليوم' : 'min today'} ·{' '}
                {activitySummary.weeklyMinutes} {isAr ? 'د / ٧ أيام' : 'min / 7d'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#778078] rtl:rotate-180 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/habits')}
          className="p-4 sm:p-5 flex items-center justify-between gap-3 text-start hover:bg-[#F8F7F1] dark:hover:bg-[#13231C] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DCEBDD]/70 dark:bg-[#162C22] text-[#245B43] dark:text-[#A9C98D] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5B655D] dark:text-[#9CB0A3] truncate">
                {isAr ? 'العادات الصحية اليوم' : 'Healthy Habits Today'}
              </p>
              <p className="text-sm font-bold text-[#202923] dark:text-white nm-num mt-0.5 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#245B43] dark:text-[#66C48C] shrink-0" />
                <span>
                  {habitSummary.completed} / {habitSummary.total || 5}{' '}
                  {isAr ? 'منجزة' : 'completed'}
                </span>
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#778078] rtl:rotate-180 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/notifications')}
          className="p-4 sm:p-5 flex items-center justify-between gap-3 text-start hover:bg-[#F8F7F1] dark:hover:bg-[#13231C] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#DCEBDD]/50 dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5B655D] dark:text-[#9CB0A3] truncate">
                {isAr ? 'التذكيرات الذكية' : 'Smart Reminders'}
              </p>
              <p className="text-xs font-semibold text-[#102D22] dark:text-[#A9C98D] mt-0.5 truncate">
                {isAr ? 'الماء والوجبات · ضبط الجدول' : 'Hydration & meals · Tune schedule'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#778078] rtl:rotate-180 shrink-0" />
        </button>
      </SectionCard>

      {/* Daily Motivation & Flexible Streak Strip */}
      {achievementSnapshot && (
        <SectionCard className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8F7F1] dark:bg-[#112019]">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#DCEBDD] dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#245B43] dark:text-[#A9C98D]">
                {t.progress.dailyMotivation}
              </p>
              <p className="text-xs sm:text-sm font-medium text-[#202923] dark:text-[#EEF3EF] leading-relaxed">
                {isAr
                  ? achievementSnapshot.dailyMotivation.ar
                  : achievementSnapshot.dailyMotivation.en}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/progress')}
            className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 text-xs font-semibold text-[#102D22] dark:text-[#A9C98D] inline-flex items-center gap-2 shrink-0 self-start sm:self-center cursor-pointer hover:bg-[#DCEBDD]/50 dark:hover:bg-[#162C22]"
          >
            <span className="nm-num">
              {achievementSnapshot.streakDays}{' '}
              {isAr ? 'يوم استمرارية' : 'day streak'} · {achievementSnapshot.unlockedCount}/
              {achievementSnapshot.totalCount}
            </span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </SectionCard>
      )}

      {/* Today's Meals Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#16211A] dark:text-[#EDF4EF]">
            {t.dashboard.todaysMeals}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/assistant')}
              className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-[#1F4731] dark:text-[#7BC47F] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.nav.assistant}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/meals', { date })}
              className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-[#4F5F54] dark:text-[#A4B7AA] hover:text-[#16211A] dark:hover:text-white inline-flex items-center cursor-pointer"
            >
              {t.dashboard.viewAll}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {mealSlots.map((slot) => {
            const slotItems = data!.entries.filter((e) => e.mealType === slot.key);
            const slotKcal = Math.round(slotItems.reduce((s, e) => s + e.calories, 0));
            const leadImageKey = slotItems[0]?.imageKey || `meal_${slot.key}`;

            return (
              <div
                key={slot.key}
                className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/9 dark:border-white/10 overflow-hidden flex flex-col justify-between hover:border-[#3D7148]/40 dark:hover:border-[#45B874]/40 nm-card-3d"
              >
                <div className="h-36 bg-[#EFECE3] dark:bg-[#16241B] overflow-hidden">
                  <FoodImage
                    src={slotItems[0]?.imageUrl}
                    imageKey={leadImageKey}
                    mealType={slot.key}
                    alt={slot.label}
                    eager
                    className="w-full h-full"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                      {slot.label}
                    </h3>
                    <p className="text-xs text-[#4F5F54] dark:text-[#A4B7AA] nm-num mt-0.5 truncate">
                      {slotItems.length > 0
                        ? `${slotKcal} ${t.common.kcal} · ${slotItems.length} ${t.dashboard.itemsCount}`
                        : t.dashboard.noItemsLogged}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('/meals', { date, mealType: slot.key })}
                    aria-label={`${t.dashboard.addFoodTo} ${slot.label}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#DCEBDD] dark:bg-[#163024] hover:bg-[#102D22] dark:hover:bg-[#66C48C] text-[#102D22] dark:text-[#A9C98D] hover:text-white dark:hover:text-[#08120E] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
