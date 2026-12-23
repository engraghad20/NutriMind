import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Footprints,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { formatLocalIso } from '../lib/date';
import { NoticeBanner, PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { ProgressHubNav } from '../components/HubNavigation';

interface ActivityRow {
  id: number;
  logDate: string;
  activityType: string;
  durationMin: number;
  intensity: string;
  steps: number | null;
  note: string;
}

interface HabitDef {
  id: number;
  habitKey: string;
  titleAr: string;
  titleEn: string;
  category: string;
  isDefault: boolean;
}

const ACTIVITY_TYPES = [
  { id: 'walking', ar: 'المشي', en: 'Walking' },
  { id: 'running', ar: 'الجري', en: 'Running' },
  { id: 'cycling', ar: 'ركوب الدراجة', en: 'Cycling' },
  { id: 'swimming', ar: 'السباحة', en: 'Swimming' },
  { id: 'strength', ar: 'تمارين القوة والمقاومة', en: 'Strength Training' },
  { id: 'home_workout', ar: 'تمرين منزلي', en: 'Home Workout' },
  { id: 'yoga', ar: 'يوغا وبيلاتس', en: 'Yoga & Pilates' },
  { id: 'stretching', ar: 'تمارين إطالة واسترخاء', en: 'Stretching' },
  { id: 'other', ar: 'نشاط آخر', en: 'Other Movement' },
];

export function ActivityHabitsPage({
  initialTab = 'activity',
  onNavigate,
}: {
  initialTab?: 'activity' | 'habits';
  onNavigate?: (path: string) => void;
}) {
  const { lang, theme, showToast } = useApp();
  const isAr = lang === 'ar';

  const [tab, setTab] = useState<'activity' | 'habits'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Activity state
  const [logs, setLogs] = useState<ActivityRow[]>([]);
  const [todayMinutes, setTodayMinutes] = useState(0);
  const [weeklyMinutes, setWeeklyMinutes] = useState(0);
  const [weeklySessions, setWeeklySessions] = useState(0);
  const [weeklyActiveDays, setWeeklyActiveDays] = useState(0);

  const [activityType, setActivityType] = useState('walking');
  const [durationMin, setDurationMin] = useState(30);
  const [intensity, setIntensity] = useState<'light' | 'moderate' | 'vigorous'>('moderate');
  const [steps, setSteps] = useState('');
  const [note, setNote] = useState('');
  const [savingActivity, setSavingActivity] = useState(false);

  // Habits state
  const [habits, setHabits] = useState<HabitDef[]>([]);
  const [completedHabitIds, setCompletedHabitIds] = useState<number[]>([]);
  const [weeklyHabitDays, setWeeklyHabitDays] = useState(0);
  const [newHabitTitle, setNewHabitTitle] = useState('');
  const [newHabitCategory, setNewHabitCategory] = useState<'hydration' | 'nutrition' | 'movement' | 'sleep' | 'wellness'>('wellness');
  const [savingHabit, setSavingHabit] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [actRes, habRes] = await Promise.all([
        apiFetch<{
          logs: ActivityRow[];
          todayMinutes: number;
          weeklyMinutes: number;
          weeklySessions: number;
          weeklyActiveDays: number;
        }>('/api/activity?days=14'),
        apiFetch<{
          habits: HabitDef[];
          completedHabitIds: number[];
          weeklyHabitDays: number;
        }>('/api/habits'),
      ]);
      setLogs(actRes.logs);
      setTodayMinutes(actRes.todayMinutes);
      setWeeklyMinutes(actRes.weeklyMinutes);
      setWeeklySessions(actRes.weeklySessions);
      setWeeklyActiveDays(actRes.weeklyActiveDays);

      setHabits(habRes.habits);
      setCompletedHabitIds(habRes.completedHabitIds);
      setWeeklyHabitDays(habRes.weeklyHabitDays);
    } catch {
      showToast(isAr ? 'تعذر تحميل بيانات النشاط والعادات.' : 'Unable to load activity & habits.', 'error');
    }
  }, [isAr, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingActivity(true);
    try {
      await apiFetch('/api/activity', {
        method: 'POST',
        body: JSON.stringify({
          activityType,
          durationMin: Math.max(1, durationMin),
          intensity,
          steps: steps.trim() ? Number(steps) : null,
          note: note.trim(),
        }),
      });
      setSteps('');
      setNote('');
      showToast(isAr ? 'تم تسجيل النشاط الرياضي بنجاح.' : 'Activity session logged.');
      await loadAll();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to log activity', 'error');
    } finally {
      setSavingActivity(false);
    }
  };

  const handleDeleteActivity = async (id: number) => {
    try {
      await apiFetch(`/api/activity/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر حذف السجل.' : 'Unable to delete entry.', 'error');
    }
  };

  const handleToggleHabit = async (habitId: number) => {
    try {
      const res = await apiFetch<{ habitId: number; completed: boolean }>('/api/habits/toggle', {
        method: 'POST',
        body: JSON.stringify({ habitId }),
      });
      setCompletedHabitIds((prev) =>
        res.completed ? [...new Set([...prev, habitId])] : prev.filter((id) => id !== habitId)
      );
      if (res.completed) {
        showToast(isAr ? 'أحسنت! عادة صحية منجزة اليوم.' : 'Great step! Healthy habit checked off.');
      }
    } catch {
      showToast(isAr ? 'تعذر تحديث العادة.' : 'Unable to update habit.', 'error');
    }
  };

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newHabitTitle.trim().length < 2) return;
    setSavingHabit(true);
    try {
      await apiFetch('/api/habits', {
        method: 'POST',
        body: JSON.stringify({
          titleAr: newHabitTitle.trim(),
          titleEn: newHabitTitle.trim(),
          category: newHabitCategory,
        }),
      });
      setNewHabitTitle('');
      showToast(isAr ? 'تمت إضافة العادة بنجاح.' : 'Custom habit added.');
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر إضافة العادة.' : 'Unable to add habit.', 'error');
    } finally {
      setSavingHabit(false);
    }
  };

  const handleDeleteHabit = async (id: number) => {
    try {
      await apiFetch(`/api/habits/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر حذف العادة.' : 'Unable to delete habit.', 'error');
    }
  };

  const weeklyChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      map.set(formatLocalIso(d), 0);
    }
    for (const l of logs) {
      if (map.has(l.logDate)) {
        map.set(l.logDate, (map.get(l.logDate) ?? 0) + l.durationMin);
      }
    }
    return Array.from(map.entries()).map(([date, minutes]) => ({
      day: date.slice(5),
      minutes,
    }));
  }, [logs]);

  const isDark = theme === 'dark';
  const tooltipStyle = {
    borderRadius: '14px',
    border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(28,41,33,0.1)',
    backgroundColor: isDark ? '#15221A' : '#FFFFFF',
    color: isDark ? '#EDF4EF' : '#1C2921',
    fontSize: '12px',
  };

  const completedCount = habits.filter((h) => completedHabitIds.includes(h.id)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'الحركة والعادات اليومية' : 'Movement & Daily Habits'}
        title={isAr ? 'النشاط الرياضي والعادات الصحية' : 'Movement & Healthy Habits'}
        subtitle={
          isAr
            ? 'سجّل حركتك اليومية دون ضغط، وابنِ عادات صحية مرنة ومستمرة على وتيرتك.'
            : 'Log your movement at your own pace and build flexible, positive daily habits.'
        }
        actions={
          !onNavigate ? (
            <SegmentedControl
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { id: 'activity', label: isAr ? 'النشاط والتمارين' : 'Activity & Workouts', icon: Activity },
                { id: 'habits', label: isAr ? 'العادات الصحية' : 'Healthy Habits', icon: Award },
              ]}
            />
          ) : undefined
        }
      />

      <ProgressHubNav
        activePath={tab === 'habits' ? '/habits' : '/activity'}
        onNavigate={onNavigate}
      />

      {/* Unified Summary Strip */}
      <SectionCard elevated className="overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 nm-num">
          <div className="p-4 sm:p-5 border-b lg:border-b-0 border-e border-[#1C2921]/8 dark:border-white/9">
            <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
              {isAr ? 'نشاط اليوم' : 'Today’s Movement'}
            </p>
            <p className="text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-1">
              {todayMinutes} <span className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">{isAr ? 'دقيقة' : 'min'}</span>
            </p>
          </div>
          <div className="p-4 sm:p-5 bg-[#EAF1E8]/60 dark:bg-[#162B1F]/65 border-b lg:border-b-0 lg:border-e border-[#1C2921]/8 dark:border-white/9">
            <p className="text-xs font-medium text-[#243D2D] dark:text-[#8EE0A2]">
              {isAr ? 'إجمالي الأسبوع' : '7-Day Total'}
            </p>
            <p className="text-2xl font-bold text-[#243D2D] dark:text-[#7BC47F] mt-1">
              {weeklyMinutes} <span className="text-xs font-medium">{isAr ? 'دقيقة' : 'min'}</span>
            </p>
          </div>
          <div className="p-4 sm:p-5 border-e border-[#1C2921]/8 dark:border-white/9">
            <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
              {isAr ? 'أيام الحركة بالأسبوع' : 'Active Days (7d)'}
            </p>
            <p className="text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-1">
              {weeklyActiveDays}{' '}
              <span className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
                · {weeklySessions} {isAr ? 'جلسات' : 'sessions'}
              </span>
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799]">
              {isAr ? 'عادات اليوم' : 'Today’s Habits'}
            </p>
            <p className="text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-1">
              {completedCount} / {habits.length}
            </p>
          </div>
        </div>
      </SectionCard>

      {tab === 'activity' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Log Activity Form */}
          <form
            onSubmit={handleLogActivity}
            className="lg:col-span-5 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8.5 dark:border-white/9 p-5 sm:p-6 space-y-4 shadow-[0_12px_32px_-20px_rgba(28,41,33,0.1)] dark:shadow-none"
          >
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {isAr ? 'تسجيل تمرين أو حركة جديدة' : 'Log Workout or Movement'}
            </h2>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'نوع النشاط' : 'Activity Type'}
              </label>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
              >
                {ACTIVITY_TYPES.map((a) => (
                  <option key={a.id} value={a.id}>
                    {isAr ? a.ar : a.en}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'المدة (بالدقائق)' : 'Duration (min)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  required
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value) || 15)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'شدة المجهود' : 'Intensity'}
                </label>
                <select
                  value={intensity}
                  onChange={(e) => setIntensity(e.target.value as typeof intensity)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
                >
                  <option value="light">{isAr ? 'خفيف' : 'Light'}</option>
                  <option value="moderate">{isAr ? 'متوسط' : 'Moderate'}</option>
                  <option value="vigorous">{isAr ? 'مرتفع' : 'Vigorous'}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'عدد الخطوات اليوم (اختياري — من إدخالك)' : 'Daily Steps (Optional — user entered)'}
              </label>
              <div className="relative">
                <Footprints className="w-4 h-4 text-[#5B6B60] dark:text-[#92A799] absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="number"
                  min={0}
                  max={120000}
                  value={steps}
                  onChange={(e) => setSteps(e.target.value)}
                  placeholder={isAr ? 'مثال: 6500' : 'e.g. 6500'}
                  className="w-full min-h-[44px] ps-9 pe-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'ملاحظات الجلسة (اختياري)' : 'Session Notes (Optional)'}
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={240}
                placeholder={isAr ? 'مثال: مشي مسائي هادئ' : 'e.g. Relaxed evening walk'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
              />
            </div>

            <button
              type="submit"
              disabled={savingActivity}
              className="w-full min-h-[46px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] dark:hover:bg-[#387F57] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{savingActivity ? (isAr ? 'جاري التسجيل...' : 'Saving...') : isAr ? 'إضافة النشاط' : 'Log Activity'}</span>
            </button>
          </form>

          {/* Weekly Bar Chart + Recent Sessions */}
          <div className="lg:col-span-7 space-y-6">
            <SectionCard elevated className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                  {isAr ? 'ملخص دقائق الحركة آخر ٧ أيام' : '7-Day Active Minutes'}
                </h2>
                <span className="text-xs text-[#5B6B60] dark:text-[#92A799]">
                  {isAr ? 'أيام الراحة جزء طبيعي من التوازن' : 'Rest days are healthy and normal'}
                </span>
              </div>

              <div className="h-52 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#24352B' : '#E5E2D8'} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: isDark ? '#92A799' : '#5B6B60' }} />
                    <YAxis tick={{ fontSize: 11, fill: isDark ? '#92A799' : '#5B6B60' }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="minutes" name={isAr ? 'دقيقة' : 'min'} fill={isDark ? '#45B874' : '#243D2D'} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>

            <SectionCard className="p-5 sm:p-6 space-y-3">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr ? 'سجل الأنشطة المسجلة' : 'Recent Activity History'}
              </h2>
              <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-72 overflow-y-auto">
                {logs.length === 0 ? (
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799] py-4">
                    {isAr
                      ? 'لم تسجل أي نشاط بعد. أي ١٠–١٥ دقيقة حركة لطيفة تُعد بداية ممتازة.'
                      : 'No sessions logged yet. Even 10–15 minutes of gentle movement is a great start.'}
                  </p>
                ) : (
                  logs.map((item) => {
                    const labelObj = ACTIVITY_TYPES.find((a) => a.id === item.activityType);
                    return (
                      <div
                        key={item.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                            {isAr ? labelObj?.ar : labelObj?.en}
                          </p>
                          <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-num mt-0.5">
                            <Clock className="w-3 h-3 inline me-1" />
                            {item.durationMin} {isAr ? 'دقيقة' : 'min'} · {item.logDate}
                            {item.steps ? ` · ${item.steps.toLocaleString()} ${isAr ? 'خطوة' : 'steps'}` : ''}
                            {item.note ? ` · ${item.note}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteActivity(item.id)}
                          aria-label={isAr ? 'حذف' : 'Delete'}
                          className="min-w-[38px] min-h-[38px] rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </SectionCard>
          </div>
        </div>
      ) : (
        /* Healthy Habits Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <SectionCard elevated className="lg:col-span-7 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr ? 'قائمة العادات الصحية اليومية' : 'Daily Healthy Habits Checklist'}
              </h2>
              <span className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] nm-num">
                {weeklyHabitDays} {isAr ? 'أيام التزام هذا الأسبوع' : 'active habit days this week'}
              </span>
            </div>

            <NoticeBanner icon={Sparkles} tone="info">
              {isAr
                ? 'كل عادة تنجزها تُحسب لصالحك. إذا فاتك يوم، لا تفقد تقدمك — فقط أكمل بهدوء اليوم.'
                : 'Every completed habit counts in your favor. Missing a day never resets your worth — simply pick up gently today.'}
            </NoticeBanner>

            <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8">
              {habits.map((habit) => {
                const done = completedHabitIds.includes(habit.id);
                return (
                  <div
                    key={habit.id}
                    className={`flex items-center justify-between gap-3 py-2.5 px-2.5 rounded-xl transition-colors ${
                      done
                        ? 'bg-[#EAF1E8]/60 dark:bg-[#162B1F]/65'
                        : 'hover:bg-[#FBF9F4] dark:hover:bg-[#15221A]/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleHabit(habit.id)}
                      className="flex-1 flex items-center gap-3 text-start min-h-[40px] cursor-pointer"
                    >
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition-colors ${
                          done
                            ? 'bg-[#243D2D] dark:bg-[#2F6A49] border-transparent text-white'
                            : 'border-[#5B6B60]/40 bg-white dark:bg-[#111B15]'
                        }`}
                      >
                        {done && <Check className="w-4 h-4" />}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          done
                            ? 'text-[#1C2921] dark:text-[#EDF4EF] font-semibold'
                            : 'text-[#415146] dark:text-[#C5D5CA]'
                        }`}
                      >
                        {isAr ? habit.titleAr : habit.titleEn}
                      </span>
                    </button>

                    {!habit.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleDeleteHabit(habit.id)}
                        aria-label={isAr ? 'حذف العادة' : 'Delete habit'}
                        className="min-w-[36px] min-h-[36px] rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          <form
            onSubmit={handleAddHabit}
            className="lg:col-span-5 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8.5 dark:border-white/9 p-5 sm:p-6 space-y-4 shadow-[0_12px_32px_-20px_rgba(28,41,33,0.1)] dark:shadow-none"
          >
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
              <span>{isAr ? 'إضافة عادة صحية مخصصة' : 'Add Custom Healthy Habit'}</span>
            </h2>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'وصف العادة' : 'Habit Title'}
              </label>
              <input
                required
                minLength={2}
                maxLength={120}
                value={newHabitTitle}
                onChange={(e) => setNewHabitTitle(e.target.value)}
                placeholder={isAr ? 'مثال: شرب كوب شاي أخضر بعد الغداء' : 'e.g. 10-min stretching before sleep'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'الفئة' : 'Category'}
              </label>
              <select
                value={newHabitCategory}
                onChange={(e) => setNewHabitCategory(e.target.value as typeof newHabitCategory)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
              >
                <option value="hydration">{isAr ? 'الترطيب والماء' : 'Hydration'}</option>
                <option value="nutrition">{isAr ? 'التغذية المتوازنة' : 'Nutrition'}</option>
                <option value="movement">{isAr ? 'الحركة والنشاط' : 'Movement'}</option>
                <option value="sleep">{isAr ? 'النوم والراحة' : 'Sleep & Recovery'}</option>
                <option value="wellness">{isAr ? 'العافية العامة' : 'General Wellness'}</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={savingHabit}
              className="w-full min-h-[46px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] dark:hover:bg-[#387F57] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{savingHabit ? (isAr ? 'جاري الإضافة...' : 'Adding...') : isAr ? 'إضافة العادة' : 'Add Habit'}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
