import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Droplets,
  Flame,
  Plus,
  Ruler,
  Scale,
  Sparkles,
  Trash2,
  Trophy,
  Utensils,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { addDaysLocalIso, localTodayIso } from '../lib/date';
import type { WhtrMetricsResult } from '../lib/nutritionCalc';
import { EmptyState, PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { ProgressHubNav } from '../components/HubNavigation';

interface WeightEntry {
  id: number;
  logDate: string;
  weightKg: number;
  note: string;
}

interface DailyNutritionPoint {
  date: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  mealsCount: number;
}

interface ProgressResponse {
  startDate: string;
  endDate: string;
  goals: {
    dailyCalories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    waterMl: number;
  };
  profile: {
    currentWeightKg: number;
    targetWeightKg: number;
  } | null;
  weightLogs: WeightEntry[];
  dailyNutrition: DailyNutritionPoint[];
  metrics: {
    loggedDays: number;
    totalRangeDays: number;
    trackingConsistencyPct: number;
    calorieConsistencyPct: number;
    macroConsistencyPct: number;
  };
}

interface AchievementBadgeView {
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

interface AchievementsResponse {
  badges: AchievementBadgeView[];
  unlockedCount: number;
  totalCount: number;
  streakDays: number;
  activeDaysCount: number;
  totalMealsLogged: number;
  activitySessionsCount: number;
  dailyMotivation: { ar: string; en: string };
}

function ConsistencyRingCell({
  label,
  pct,
  color,
  trackColor,
}: {
  label: string;
  pct: number;
  color: string;
  trackColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 30;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="p-5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">{label}</p>
        <p className="text-2xl font-bold text-[#16211A] dark:text-[#EDF4EF] nm-num mt-1">
          {clamped}%
        </p>
      </div>
      <div className="relative w-[72px] h-[72px] shrink-0">
        <svg viewBox="0 0 76 76" className="w-full h-full -rotate-90">
          <circle cx="38" cy="38" r={r} fill="none" stroke={trackColor} strokeWidth="6.5" />
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
      </div>
    </div>
  );
}

export function ProgressPage({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const { lang, theme, t, showToast } = useApp();
  const isAr = lang === 'ar';
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1D3328' : '#E9EAE3';
  const tickColor = isDark ? '#9CB0A3' : '#5B655D';
  const trackColor = isDark ? '#1D3328' : '#DCEBDD';
  const primaryChartColor = isDark ? '#66C48C' : '#102D22';
  const tooltipStyle = {
    borderRadius: '14px',
    border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #E9EAE3',
    backgroundColor: isDark ? '#0E1A15' : '#FFFFFF',
    color: isDark ? '#EEF3EF' : '#202923',
    fontSize: '12px',
  };
  const [rangeMode, setRangeMode] = useState<'1' | '7' | '30' | '90' | 'custom'>('30');
  const [customStart, setCustomStart] = useState(() => addDaysLocalIso(localTodayIso(), -29));
  const [customEnd, setCustomEnd] = useState(() => localTodayIso());

  const [data, setData] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [logDate, setLogDate] = useState(() => localTodayIso());
  const [weightKg, setWeightKg] = useState('');
  const [note, setNote] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const weightInputRef = useRef<HTMLInputElement | null>(null);

  const [activitySummary, setActivitySummary] = useState<{
    weeklyMinutes: number;
    weeklySessions: number;
    weeklyActiveDays: number;
  } | null>(null);
  const [bodySummary, setBodySummary] = useState<{
    latestWaistCm: number | null;
    latestWhtr: WhtrMetricsResult | null;
  } | null>(null);
  const [achievements, setAchievements] = useState<AchievementsResponse | null>(null);

  const loadProgress = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const today = localTodayIso();
      const qs =
        rangeMode === '1'
          ? `startDate=${encodeURIComponent(today)}&endDate=${encodeURIComponent(today)}`
          : rangeMode === 'custom'
            ? `startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`
            : `days=${rangeMode}`;
      const [res, actRes, bodyRes, achRes] = await Promise.all([
        apiFetch<ProgressResponse>(`/api/progress?${qs}`),
        apiFetch<{
          weeklyMinutes: number;
          weeklySessions: number;
          weeklyActiveDays: number;
        }>('/api/activity?days=14').catch(() => null),
        apiFetch<{
          measurements: Array<{ waistCm: number }>;
          latestWhtr: WhtrMetricsResult | null;
        }>('/api/body-insights').catch(() => null),
        apiFetch<AchievementsResponse>('/api/achievements').catch(() => null),
      ]);
      setData(res);
      if (actRes) setActivitySummary(actRes);
      if (bodyRes) {
        setBodySummary({
          latestWaistCm: bodyRes.measurements?.[0]?.waistCm ?? null,
          latestWhtr: bodyRes.latestWhtr ?? null,
        });
      }
      if (achRes) setAchievements(achRes);
      if (res.profile?.currentWeightKg && !weightKg) {
        setWeightKg(String(res.profile.currentWeightKg));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load progress metrics.');
    } finally {
      setLoading(false);
    }
  }, [rangeMode, customStart, customEnd]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress]);

  const handleLogWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(weightKg);
    if (!Number.isFinite(numeric) || numeric < 25 || numeric > 350) {
      showToast(
        isAr
          ? 'يرجى إدخال وزن صحيح بين ٢٥ و ٣٥٠ كجم.'
          : 'Please enter a valid weight between 25 and 350 kg.',
        'error'
      );
      return;
    }
    setSavingWeight(true);
    try {
      await apiFetch('/api/progress/weight', {
        method: 'POST',
        body: JSON.stringify({
          logDate,
          weightKg: numeric,
          note: note.trim() || undefined,
        }),
      });
      setNote('');
      showToast(t.profile.savedToast);
      await loadProgress();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save weight', 'error');
    } finally {
      setSavingWeight(false);
    }
  };

  const handleDeleteWeight = async (id: number) => {
    try {
      await apiFetch(`/api/progress/weight/${id}`, { method: 'DELETE' });
      await loadProgress();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete entry', 'error');
    }
  };

  const formatShortDate = (iso: string) => {
    const [, m, d] = iso.split('-');
    return `${d}/${m}`;
  };

  const latestWeight =
    data && data.weightLogs.length > 0
      ? data.weightLogs[data.weightLogs.length - 1].weightKg
      : data?.profile?.currentWeightKg ?? null;

  const weightDelta =
    data && data.weightLogs.length >= 2
      ? Number(
          (
            data.weightLogs[data.weightLogs.length - 1].weightKg -
            data.weightLogs[0].weightKg
          ).toFixed(1)
        )
      : null;

  const avgCalories =
    data && data.dailyNutrition.length > 0
      ? Math.round(
          data.dailyNutrition.reduce((acc, day) => acc + day.calories, 0) /
            data.dailyNutrition.length
        )
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'تحليلات الاستمرارية والوزن' : 'Longitudinal Analytics'}
        title={t.progress.title}
        subtitle={t.progress.subtitle}
        actions={
          <SegmentedControl
            size="sm"
            value={rangeMode}
            onChange={setRangeMode}
            options={[
              { id: '1', label: isAr ? 'اليوم' : 'Today' },
              { id: '7', label: t.progress.range7 },
              { id: '30', label: t.progress.range30 },
              { id: '90', label: t.progress.range90 },
              { id: 'custom', label: isAr ? 'مخصص' : 'Custom' },
            ]}
          />
        }
      />

      <ProgressHubNav activePath="/progress" onNavigate={onNavigate} />

      {rangeMode === 'custom' && (
        <SectionCard className="p-4 flex flex-wrap items-center gap-3">
          <Calendar className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
          <input
            type="date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF] nm-num"
          />
          <ArrowRight className="w-3.5 h-3.5 text-[#5B6B60] dark:text-[#92A799] rtl:rotate-180" />
          <input
            type="date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF] nm-num"
          />
        </SectionCard>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadProgress}
            className="px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Unified Consistency Rings Strip */}
      <SectionCard elevated className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x md:rtl:divide-x-reverse divide-[#E9EAE3] dark:divide-white/9">
          <ConsistencyRingCell
            label={t.progress.trackingConsistency}
            pct={data?.metrics.trackingConsistencyPct ?? 0}
            color={primaryChartColor}
            trackColor={trackColor}
          />
          <ConsistencyRingCell
            label={t.progress.calorieConsistency}
            pct={data?.metrics.calorieConsistencyPct ?? 0}
            color={isDark ? '#A9C98D' : '#245B43'}
            trackColor={trackColor}
          />
          <ConsistencyRingCell
            label={t.progress.macroConsistency}
            pct={data?.metrics.macroConsistencyPct ?? 0}
            color="#88AE6B"
            trackColor={trackColor}
          />
        </div>
      </SectionCard>

      {/* Achievements, Flexible Streak & Daily Motivation */}
      {achievements && (
        <SectionCard elevated className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#1C2921]/8 dark:border-white/10">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#102D22] to-[#245B43] text-white flex items-center justify-center shadow-md shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#202923] dark:text-[#EEF3EF]">
                  {t.progress.achievementsTitle}
                </h2>
                <p className="text-xs text-[#5B655D] dark:text-[#9CB0A3] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#245B43] dark:text-[#A9C98D] shrink-0" />
                  <span>
                    {isAr ? achievements.dailyMotivation.ar : achievements.dailyMotivation.en}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 nm-num shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-[#DCEBDD] dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D] text-xs font-bold inline-flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[#245B43] dark:text-[#A9C98D]" />
                <span>
                  {achievements.streakDays} {t.progress.streakDays}
                </span>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#F8F7F1] dark:bg-[#13231C] border border-[#E9EAE3] dark:border-white/10 text-xs font-semibold text-[#202923] dark:text-[#EEF3EF]">
                {t.progress.unlockedOf} {achievements.unlockedCount} / {achievements.totalCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {achievements.badges.map((badge) => {
              const Icon =
                badge.icon === 'meal'
                  ? Utensils
                  : badge.icon === 'water'
                    ? Droplets
                    : badge.icon === 'streak'
                      ? Flame
                      : badge.icon === 'progress'
                        ? Scale
                        : badge.icon === 'week'
                          ? Calendar
                          : Award;
              const pct = Math.min(
                100,
                Math.round((badge.progressCurrent / Math.max(1, badge.progressTarget)) * 100)
              );

              return (
                <div
                  key={badge.key}
                  className={`rounded-2xl p-4 border transition-colors nm-card-3d flex flex-col justify-between gap-3 ${
                    badge.unlocked
                      ? 'bg-gradient-to-br from-[#DCEBDD]/70 via-white to-[#F8F7F1] dark:from-[#162C22] dark:via-[#0E1A15] dark:to-[#112019] border-[#245B43]/25 dark:border-[#66C48C]/35'
                      : 'bg-[#F8F7F1] dark:bg-[#13231C] border-[#E9EAE3] dark:border-white/8 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${
                          badge.unlocked
                            ? 'bg-gradient-to-br from-[#102D22] to-[#245B43] dark:from-[#66C48C] dark:to-[#245B43] text-white'
                            : 'bg-[#E9EAE3] dark:bg-[#1B2E24] text-[#5B655D] dark:text-[#869B8E]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#202923] dark:text-[#EEF3EF] truncate">
                          {isAr ? badge.titleAr : badge.titleEn}
                        </p>
                        <p className="text-xs text-[#5B655D] dark:text-[#9CB0A3] leading-relaxed mt-0.5">
                          {isAr ? badge.descriptionAr : badge.descriptionEn}
                        </p>
                      </div>
                    </div>
                    {badge.unlocked && (
                      <CheckCircle2 className="w-4 h-4 text-[#245B43] dark:text-[#66C48C] shrink-0 mt-0.5" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#5B655D] dark:text-[#9CB0A3] nm-num">
                      <span>
                        {badge.progressCurrent} / {badge.progressTarget}
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#E9EAE3] dark:bg-[#1D3328] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          badge.unlocked ? 'bg-[#245B43] dark:bg-[#66C48C]' : 'bg-[#8AA090] dark:bg-[#4B6655]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* Body Insights (WHtR) & Weekly Activity Unified Ledger Strip */}
      <SectionCard className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x md:rtl:divide-x-reverse divide-[#1C2921]/8 dark:divide-white/9">
          <div className="p-5 flex items-center justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
                  {isAr ? 'قياسات الجسم (نسبة الخصر للطول)' : 'Body Insights (Waist-to-Height)'}
                </p>
                {bodySummary?.latestWhtr ? (
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] nm-num mt-0.5 truncate">
                    WHtR {bodySummary.latestWhtr.whtr} · {bodySummary.latestWaistCm} cm
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] mt-0.5">
                    {isAr ? 'لم تُسجّل قياسات بشريط القياس بعد' : 'No tape measurements logged yet'}
                  </p>
                )}
                <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] mt-0.5 truncate">
                  {bodySummary?.latestWhtr
                    ? isAr
                      ? bodySummary.latestWhtr.guidanceAr
                      : bodySummary.latestWhtr.guidanceEn
                    : isAr
                      ? 'تتبع محيط الخصر والورك بدقة'
                      : 'Track real tape measurements cleanly'}
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/body-insights')}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
              >
                {isAr ? 'فتح القياسات' : 'Open'}
              </button>
            )}
          </div>

          <div className="p-5 flex items-center justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
                  {isAr ? 'النشاط البدني (آخر ٧ أيام)' : 'Weekly Activity (Last 7 Days)'}
                </p>
                <p className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] nm-num mt-0.5">
                  {activitySummary?.weeklyMinutes ?? 0} {isAr ? 'دقيقة' : 'min'} ·{' '}
                  {activitySummary?.weeklySessions ?? 0} {isAr ? 'جلسات' : 'sessions'}
                </p>
                <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] mt-0.5 nm-num">
                  {isAr
                    ? `أيام نشطة: ${activitySummary?.weeklyActiveDays ?? 0} من ٧`
                    : `Active days: ${activitySummary?.weeklyActiveDays ?? 0} / 7`}
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/activity')}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
              >
                {isAr ? 'تسجيل نشاط' : 'Log'}
              </button>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Weight Trend Chart */}
        <SectionCard elevated className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {t.progress.weightChartTitle}
              </h2>
              {latestWeight !== null && (
                <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-0.5 nm-num">
                  {isAr ? 'الحالي' : 'Current'}: <strong>{latestWeight} kg</strong>
                  {weightDelta !== null
                    ? ` · ${isAr ? 'التغير' : 'Change'}: ${weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg`
                    : ''}
                  {data?.profile?.targetWeightKg
                    ? ` · ${isAr ? 'المستهدف' : 'Target'}: ${data.profile.targetWeightKg} kg`
                    : ''}
                </p>
              )}
            </div>
          </div>

          {loading ? (
            <div className="h-64 rounded-2xl nm-skeleton" />
          ) : !data || data.weightLogs.length === 0 ? (
            <div className="rounded-2xl bg-[#FBF9F4] dark:bg-[#15221A]">
              <EmptyState
                icon={Scale}
                title={isAr ? 'لا توجد قراءات وزن مسجلة' : 'No Weight Readings Logged'}
                description={t.progress.emptyWeight}
                action={
                  <button
                    type="button"
                    onClick={() => weightInputRef.current?.focus()}
                    className="min-h-[38px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#2F6A49] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.progress.logWeightBtn}</span>
                  </button>
                }
              />
            </div>
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data.weightLogs.map((w) => ({
                    date: formatShortDate(w.logDate),
                    weightKg: w.weightKg,
                  }))}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="nmWeightGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A9C98D" stopOpacity={0.42} />
                      <stop offset="95%" stopColor="#245B43" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis
                    domain={['dataMin - 2', 'dataMax + 2']}
                    tick={{ fontSize: 11, fill: tickColor }}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  {data.profile?.targetWeightKg && (
                    <ReferenceLine
                      y={data.profile.targetWeightKg}
                      stroke={primaryChartColor}
                      strokeDasharray="4 4"
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="weightKg"
                    name="kg"
                    stroke={primaryChartColor}
                    strokeWidth={2.5}
                    fill="url(#nmWeightGrad)"
                    dot={{ r: 4, fill: primaryChartColor }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        {/* Daily Calories vs Target Chart */}
        <SectionCard elevated className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {t.progress.caloriesChartTitle}
              </h2>
              {data && (
                <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-0.5 nm-num">
                  {t.dashboard.dailyTarget}: <strong>{data.goals.dailyCalories}</strong> {t.common.kcal}
                  {avgCalories !== null
                    ? ` · ${isAr ? 'المتوسط' : 'Avg'}: ${avgCalories} ${t.common.kcal}`
                    : ''}
                  {' · '}
                  {data.metrics.loggedDays} / {data.metrics.totalRangeDays}{' '}
                  {isAr ? 'أيام مسجلة' : 'logged days'}
                </p>
              )}
            </div>
          </div>

          {loading ? (
            <div className="h-64 rounded-2xl nm-skeleton" />
          ) : !data || data.dailyNutrition.length === 0 ? (
            <div className="rounded-2xl bg-[#FBF9F4] dark:bg-[#15221A]">
              <EmptyState
                icon={Utensils}
                title={isAr ? 'لا توجد وجبات مسجلة في هذا النطاق' : 'No Meals Logged in Range'}
                description={t.progress.emptyNutrition}
                action={
                  onNavigate ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('/meals')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#2F6A49] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تسجيل أول وجبة' : 'Log First Meal'}</span>
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.dailyNutrition.map((d) => ({
                    date: formatShortDate(d.date),
                    calories: d.calories,
                    proteinG: d.proteinG,
                  }))}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <ReferenceLine
                    y={data.goals.dailyCalories}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    dataKey="calories"
                    name={t.common.kcal}
                    fill={primaryChartColor}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Weight Logger + Recent Weight Entries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleLogWeight}
          className="lg:col-span-5 bg-white dark:bg-[#0E1A15] rounded-3xl border border-[#E9EAE3] dark:border-white/9 p-6 space-y-4 shadow-[0_12px_32px_-20px_rgba(16,45,34,0.12)] dark:shadow-none"
        >
          <h2 className="text-base font-bold text-[#202923] dark:text-[#EEF3EF]">
            {t.progress.logWeightTitle}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#5B655D] dark:text-[#9CB0A3] mb-1">
                {isAr ? 'التاريخ' : 'Date'}
              </label>
              <input
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E9EAE3] dark:border-white/12 bg-[#F8F7F1] dark:bg-[#13231C] text-sm text-[#202923] dark:text-[#EEF3EF] nm-num"
              />
            </div>
            <div>
              <label className="block text-xs text-[#5B655D] dark:text-[#9CB0A3] mb-1">
                {t.progress.weightKg}
              </label>
              <input
                ref={weightInputRef}
                type="number"
                step="0.1"
                min={25}
                max={350}
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="66.5"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E9EAE3] dark:border-white/12 bg-[#F8F7F1] dark:bg-[#13231C] text-sm text-[#202923] dark:text-[#EEF3EF] nm-num font-semibold"
              />
            </div>
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.progress.notePlaceholder}
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#E9EAE3] dark:border-white/12 bg-[#F8F7F1] dark:bg-[#13231C] text-sm text-[#202923] dark:text-[#EEF3EF] placeholder:text-[#778078]"
          />

          <button
            type="submit"
            disabled={savingWeight}
            className="w-full min-h-[44px] rounded-xl bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] disabled:opacity-50 text-white dark:text-[#08120E] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{savingWeight ? t.common.saving : t.progress.logWeightBtn}</span>
          </button>
        </form>

        <SectionCard className="lg:col-span-7 p-6 space-y-4">
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
            {isAr ? 'سجل قراءات الوزن' : 'Saved Weight Entries'}
          </h2>
          {!data || data.weightLogs.length === 0 ? (
            <p className="text-sm text-[#5B6B60] dark:text-[#92A799]">{t.common.noData}</p>
          ) : (
            <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-72 overflow-y-auto">
              {[...data.weightLogs].reverse().map((w) => (
                <div key={w.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] nm-num">
                      {w.weightKg} kg
                    </p>
                    <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-num truncate mt-0.5">
                      {w.logDate}
                      {w.note ? ` · ${w.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteWeight(w.id)}
                    aria-label={t.common.delete}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-[#5B6B60] dark:text-[#92A799] hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
