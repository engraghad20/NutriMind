import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Bell, Check, Droplets, Flame, Sparkles } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { clearCalcDraft, loadCalcDraft } from '../lib/calcDraft';
import { calculateNutritionMetrics } from '../lib/nutritionCalc';
import { BrandLogo } from '../components/BrandLogo';

const PREF_OPTIONS = [
  { id: 'high_protein', ar: 'عالي البروتين', en: 'High Protein' },
  { id: 'balanced', ar: 'متوازن', en: 'Balanced' },
  { id: 'low_carb', ar: 'قليل الكربوهيدرات', en: 'Low Carb' },
  { id: 'vegetarian', ar: 'نباتي', en: 'Vegetarian' },
  { id: 'mediterranean', ar: 'متوسطي', en: 'Mediterranean' },
];

const ALLERGY_OPTIONS = [
  { id: 'dairy', ar: 'الألبان', en: 'Dairy' },
  { id: 'nuts', ar: 'المكسرات', en: 'Nuts' },
  { id: 'gluten', ar: 'الجلوتين', en: 'Gluten' },
  { id: 'seafood', ar: 'المأكولات البحرية', en: 'Seafood' },
  { id: 'eggs', ar: 'البيض', en: 'Eggs' },
];

export function OnboardingPage({ onComplete }: { onComplete: () => void }) {
  const { lang, t, applyAccountSnapshot, showToast } = useApp();
  const isAr = lang === 'ar';
  const [initialDraft] = useState(() => loadCalcDraft());
  const [step, setStep] = useState(1);
  const [goalType, setGoalType] = useState<'lose' | 'maintain' | 'gain'>(
    initialDraft?.goalType ?? 'lose'
  );
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(
    initialDraft?.gender === 'female' ? 'female' : 'male'
  );
  const [unitSystem, setUnitSystem] = useState<'metric' | 'imperial'>('metric');
  const [age, setAge] = useState(initialDraft?.age ?? 28);
  const [heightCm, setHeightCm] = useState(initialDraft?.heightCm ?? 172);
  const [currentWeightKg, setCurrentWeightKg] = useState(initialDraft?.currentWeightKg ?? 74);
  const [targetWeightKg, setTargetWeightKg] = useState(() => {
    if (initialDraft?.targetWeightKg) return initialDraft.targetWeightKg;
    if (initialDraft) {
      if (initialDraft.goalType === 'lose') return Math.max(40, initialDraft.currentWeightKg - 5);
      if (initialDraft.goalType === 'gain') return initialDraft.currentWeightKg + 4;
      return initialDraft.currentWeightKg;
    }
    return 69;
  });
  const [activityLevel, setActivityLevel] = useState<
    'sedentary' | 'light' | 'moderate' | 'active' | 'athlete'
  >(initialDraft?.activityLevel ?? 'moderate');
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>(['balanced']);
  const [allergies, setAllergies] = useState<string[]>([]);

  const [waterReminders, setWaterReminders] = useState(true);
  const [mealReminders, setMealReminders] = useState(true);
  const [activityReminders, setActivityReminders] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveMetrics = useMemo(
    () =>
      calculateNutritionMetrics({
        gender,
        age,
        heightCm,
        currentWeightKg,
        targetWeightKg,
        activityLevel,
        goalType,
      }),
    [gender, age, heightCm, currentWeightKg, targetWeightKg, activityLevel, goalType]
  );

  const toggleItem = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleFinish = async (skipOptional = false) => {
    setError(null);
    setSubmitting(true);
    try {
      const saved = await apiFetch<{
        user: import('../contexts/AppContext').DbUser;
        profile: import('../contexts/AppContext').UserProfile | null;
        goals: import('../contexts/AppContext').NutritionGoals | null;
      }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          onboarded: true,
          recalculateGoals: true,
          profile: {
            goalType,
            gender,
            unitSystem,
            age,
            heightCm,
            currentWeightKg,
            targetWeightKg,
            activityLevel,
            dietaryPreferences: skipOptional ? ['balanced'] : dietaryPreferences,
            allergies: skipOptional ? [] : allergies,
          },
        }),
      });

      const browserTz =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh'
          : 'Asia/Riyadh';

      await apiFetch('/api/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          timezone: browserTz,
          waterEnabled: waterReminders,
          mealRemindersEnabled: mealReminders,
          activityReminderEnabled: activityReminders,
        }),
      }).catch(() => {});

      clearCalcDraft();
      applyAccountSnapshot(saved);
      showToast(t.profile.savedToast);
      onComplete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const goalLabel =
    goalType === 'lose'
      ? t.onboarding.lose
      : goalType === 'gain'
        ? t.onboarding.gain
        : t.onboarding.maintain;

  return (
    <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col justify-center p-4 sm:p-8 lg:p-12 transition-colors duration-300">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
      >
        {/* Left/Main Guided Setup Canvas */}
        <div className="lg:col-span-7 bg-white dark:bg-[#111B15] rounded-3xl border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-9 shadow-[0_24px_60px_-28px_rgba(36,61,45,0.14)] flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <BrandLogo />
              <span className="nm-num text-xs font-semibold text-[#5D6E63] dark:text-[#869B8E]">
                0{step} / 04
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-colors duration-300 ${
                    idx <= step
                      ? 'bg-[#243D2D] dark:bg-[#45B874]'
                      : 'bg-[#ECE9DF] dark:bg-[#1B2B21]'
                  }`}
                />
              ))}
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                {t.onboarding.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#526257] dark:text-[#A4B7AA] mt-1">
                {t.onboarding.subtitle}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200">
                {error}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                  {t.onboarding.step1}
                </h2>
                <div className="grid grid-cols-1 gap-3">
                  {(
                    [
                      { id: 'lose', label: t.onboarding.lose },
                      { id: 'maintain', label: t.onboarding.maintain },
                      { id: 'gain', label: t.onboarding.gain },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGoalType(opt.id)}
                      className={`min-h-[52px] px-4 py-3 rounded-2xl border text-start flex items-center justify-between transition-colors cursor-pointer nm-card-3d ${
                        goalType === opt.id
                          ? 'border-[#243D2D] dark:border-[#45B874] bg-[#EEF4EC] dark:bg-[#18291E] text-[#1C2921] dark:text-white font-semibold'
                          : 'border-[#243D2D]/12 dark:border-white/12 hover:bg-[#FBF9F4] dark:hover:bg-[#16241B]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {goalType === opt.id && (
                        <Check className="w-5 h-5 text-[#243D2D] dark:text-[#7BC47F]" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-2">
                  {(['male', 'female', 'other'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      className={`min-h-[46px] px-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        gender === g
                          ? 'bg-[#243D2D] dark:bg-[#45B874] border-[#243D2D] dark:border-[#45B874] text-white dark:text-[#07140D]'
                          : 'border-[#243D2D]/12 dark:border-white/12 text-[#526257] dark:text-[#A4B7AA]'
                      }`}
                    >
                      {g === 'other'
                        ? isAr
                          ? 'يفضل عدم التحديد'
                          : 'Prefer not to say'
                        : t.onboarding[g]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                    {t.onboarding.step2}
                  </h2>
                  <div className="inline-flex bg-[#ECE9DF] dark:bg-[#16241B] p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setUnitSystem('metric')}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        unitSystem === 'metric'
                          ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                          : 'text-[#526257] dark:text-[#A4B7AA]'
                      }`}
                    >
                      {isAr ? 'متري (kg/cm)' : 'Metric (kg/cm)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnitSystem('imperial')}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        unitSystem === 'imperial'
                          ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                          : 'text-[#526257] dark:text-[#A4B7AA]'
                      }`}
                    >
                      {isAr ? 'إمبريالي (lb/cm)' : 'Imperial (lb/cm)'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#526257] dark:text-[#A4B7AA] mb-1">
                      {t.onboarding.age}
                    </label>
                    <input
                      type="number"
                      min={13}
                      max={100}
                      value={age}
                      onChange={(e) => setAge(Number(e.target.value) || 25)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#526257] dark:text-[#A4B7AA] mb-1">
                      {t.onboarding.height}
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={240}
                      value={heightCm}
                      onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#526257] dark:text-[#A4B7AA] mb-1">
                      {unitSystem === 'imperial'
                        ? isAr
                          ? 'الوزن الحالي (رطل lb)'
                          : 'Current Weight (lb)'
                        : t.onboarding.weight}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={unitSystem === 'imperial' ? 66 : 30}
                      max={unitSystem === 'imperial' ? 660 : 300}
                      value={
                        unitSystem === 'imperial'
                          ? Math.round(currentWeightKg * 2.20462 * 10) / 10
                          : currentWeightKg
                      }
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setCurrentWeightKg(
                          unitSystem === 'imperial'
                            ? Math.max(30, Math.round((val / 2.20462) * 10) / 10)
                            : val || 70
                        );
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#526257] dark:text-[#A4B7AA] mb-1">
                      {unitSystem === 'imperial'
                        ? isAr
                          ? 'الوزن المستهدف (رطل lb)'
                          : 'Target Weight (lb)'
                        : t.onboarding.targetWeight}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={unitSystem === 'imperial' ? 66 : 30}
                      max={unitSystem === 'imperial' ? 660 : 300}
                      value={
                        unitSystem === 'imperial'
                          ? Math.round(targetWeightKg * 2.20462 * 10) / 10
                          : targetWeightKg
                      }
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setTargetWeightKg(
                          unitSystem === 'imperial'
                            ? Math.max(30, Math.round((val / 2.20462) * 10) / 10)
                            : val || 68
                        );
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] nm-num"
                    />
                  </div>
                </div>

                {liveMetrics.adultOnlyNotice && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {isAr
                        ? 'حماية الفئة العمرية (دون ١٨ سنة): لا نطبّق أهداف عجز السعرات أو تصنيفات البالغين. تم ضبط السعرات التقديرية على مستوى المحافظة والتوازن، وننصح باستشارة مختص تغذية أو طبيب.'
                        : 'Under-18 Safety Notice: Adult calorie-deficit targets and adult BMI cutoffs are disabled. Daily guidance defaults to balanced maintenance, and clinical guidance is recommended.'}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                    {t.onboarding.activity}
                  </label>
                  <select
                    value={activityLevel}
                    onChange={(e) => setActivityLevel(e.target.value as typeof activityLevel)}
                    className="w-full min-h-[46px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm"
                  >
                    {Object.entries(t.onboarding.activities).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                    {t.onboarding.preferencesLabel}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline cursor-pointer"
                  >
                    {isAr ? 'تخطي الخطوة الاختيارية' : 'Skip optional step'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {PREF_OPTIONS.map((p) => {
                    const selected = dietaryPreferences.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleItem(dietaryPreferences, setDietaryPreferences, p.id)}
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#243D2D] dark:bg-[#45B874] border-[#243D2D] dark:border-[#45B874] text-white dark:text-[#07140D]'
                            : 'bg-[#FBF9F4] dark:bg-[#16241B] border-[#243D2D]/12 dark:border-white/12 text-[#526257] dark:text-[#A4B7AA]'
                        }`}
                      >
                        {isAr ? p.ar : p.en}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] mb-2">
                    {t.onboarding.allergiesLabel}
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGY_OPTIONS.map((a) => {
                      const selected = allergies.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleItem(allergies, setAllergies, a.id)}
                          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#243D2D] dark:bg-[#45B874] border-[#243D2D] dark:border-[#45B874] text-white dark:text-[#07140D]'
                              : 'bg-[#FBF9F4] dark:bg-[#16241B] border-[#243D2D]/12 dark:border-white/12 text-[#526257] dark:text-[#A4B7AA]'
                          }`}
                        >
                          {isAr ? a.ar : a.en}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#243D2D]/8 dark:border-white/10 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    <Bell className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                    <span>{isAr ? 'التذكيرات الذكية الاختيارية' : 'Optional Smart Reminders'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    {[
                      {
                        checked: waterReminders,
                        set: setWaterReminders,
                        label: isAr ? 'تذكير شرب الماء' : 'Water alerts',
                      },
                      {
                        checked: mealReminders,
                        set: setMealReminders,
                        label: isAr ? 'تذكير الوجبات' : 'Meal reminders',
                      },
                      {
                        checked: activityReminders,
                        set: setActivityReminders,
                        label: isAr ? 'تذكير الحركة' : 'Movement alerts',
                      },
                    ].map((opt) => (
                      <label
                        key={opt.label}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#FBF9F4] dark:bg-[#16241B] border border-[#243D2D]/8 dark:border-white/8 cursor-pointer min-h-[42px]"
                      >
                        <input
                          type="checkbox"
                          checked={opt.checked}
                          onChange={(e) => opt.set(e.target.checked)}
                          className="w-4 h-4 accent-[#243D2D]"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                  {isAr ? 'مراجعة خطتك التقديرية' : 'Review Your Estimated Plan'}
                </h2>
                <div className="rounded-2xl bg-[#EEF4EC] dark:bg-[#18291E] p-5 space-y-3 nm-num">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#526257] dark:text-[#A4B7AA]">
                      {isAr ? 'الهدف اليومي للسعرات' : 'Daily Calorie Target'}
                    </span>
                    <span className="text-xl font-bold text-[#243D2D] dark:text-[#7BC47F]">
                      {liveMetrics.dailyCalories} {t.common.kcal}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#243D2D]/10 dark:border-white/10 text-center">
                    <div>
                      <p className="text-[11px] text-[#526257] dark:text-[#A4B7AA]">
                        {t.common.protein}
                      </p>
                      <p className="text-sm font-bold">{liveMetrics.proteinG}g</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#526257] dark:text-[#A4B7AA]">
                        {t.common.carbs}
                      </p>
                      <p className="text-sm font-bold">{liveMetrics.carbsG}g</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#526257] dark:text-[#A4B7AA]">
                        {t.common.fats}
                      </p>
                      <p className="text-sm font-bold">{liveMetrics.fatsG}g</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FBF9F4] dark:bg-[#16241B] border border-[#243D2D]/8 dark:border-white/10 p-4 flex items-start gap-2.5 text-xs text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
                  <Sparkles className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F] shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'الأرقام أعلاه تقديرية للتوجيه اليومي باستخدام معادلة Mifflin-St Jeor وليست بديلاً عن التقييم الطبي. يمكنك تعديل أي رقم لاحقاً من الملف الشخصي.'
                      : 'All values are educational estimates based on Mifflin-St Jeor and not medical advice. You can adjust any target anytime in Profile Settings.'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#243D2D]/8 dark:border-white/10">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="min-h-[46px] px-5 rounded-xl border border-[#243D2D]/12 dark:border-white/12 text-sm font-medium cursor-pointer"
              >
                {t.common.back}
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="min-h-[46px] px-6 rounded-xl bg-[#243D2D] hover:bg-[#1B3022] dark:bg-[#45B874] dark:hover:bg-[#3EA368] text-white dark:text-[#07140D] text-sm font-semibold cursor-pointer"
              >
                {t.common.continue}
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleFinish(false)}
                className="min-h-[46px] px-6 rounded-xl bg-[#243D2D] hover:bg-[#1B3022] dark:bg-[#45B874] dark:hover:bg-[#3EA368] disabled:opacity-60 text-white dark:text-[#07140D] text-sm font-semibold cursor-pointer"
              >
                {submitting ? t.common.saving : t.onboarding.finishBtn}
              </button>
            )}
          </div>
        </div>

        {/* Right Live Blueprint Preview Studio (Eliminates "Desert Island" Card Effect) */}
        <aside className="lg:col-span-5 rounded-3xl bg-[#162D1F] dark:bg-[#0D1A12] text-white p-6 sm:p-8 flex flex-col justify-between gap-6 border border-[#243D2D]/15 dark:border-white/10">
          <div className="space-y-5">
            <div className="flex items-center justify-between text-xs text-[#A8C98C]">
              <span className="font-semibold inline-flex items-center gap-1.5">
                <Flame className="w-4 h-4" />
                <span>{isAr ? 'مخططك الأيضي المباشر' : 'Live Metabolic Blueprint'}</span>
              </span>
              <span className="nm-mono">Mifflin-St Jeor</span>
            </div>

            <div>
              <p className="text-xs text-white/65">{goalLabel}</p>
              <p className="text-4xl font-bold text-white nm-num mt-1">
                {liveMetrics.dailyCalories.toLocaleString()}{' '}
                <span className="text-sm font-medium text-[#A8C98C]">{t.common.kcal}</span>
              </p>
            </div>

            <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-white/12 py-3.5 border-y border-white/12 text-center nm-num">
              <div>
                <p className="text-[11px] text-sky-300">{t.common.protein}</p>
                <p className="text-base font-bold mt-0.5">{liveMetrics.proteinG}g</p>
              </div>
              <div>
                <p className="text-[11px] text-amber-300">{t.common.carbs}</p>
                <p className="text-base font-bold mt-0.5">{liveMetrics.carbsG}g</p>
              </div>
              <div>
                <p className="text-[11px] text-purple-300">{t.common.fats}</p>
                <p className="text-base font-bold mt-0.5">{liveMetrics.fatsG}g</p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-white/80 nm-num">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-sky-300" />
                  <span>{isAr ? 'احتياج الماء اليومي' : 'Daily Hydration'}</span>
                </span>
                <span className="font-semibold text-white">
                  {(liveMetrics.waterMl / 1000).toFixed(1)} {t.common.liters}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{isAr ? 'الوزن الحالي ← المستهدف' : 'Weight Path'}</span>
                <span dir="ltr" className="font-semibold text-white">
                  {currentWeightKg} kg → {targetWeightKg} kg
                </span>
              </div>
              {liveMetrics.isAdult && (
                <div className="flex items-center justify-between">
                  <span>{isAr ? 'الأيض والكتلة' : 'BMR · TDEE · BMI'}</span>
                  <span dir="ltr" className="font-semibold text-white">
                    {liveMetrics.bmr} · {liveMetrics.tdee} · {liveMetrics.bmi}
                  </span>
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-white/60 leading-relaxed pt-4 border-t border-white/10">
            {isAr
              ? 'يتحدث هذا المخطط تلقائيًا مع كل تعديل تقوم به ويمكنك ضبطه لاحقًا في أي وقت.'
              : 'This blueprint recalculates live as you step through and stays editable anytime in Profile Settings.'}
          </p>
        </aside>
      </motion.div>
    </div>
  );
}
