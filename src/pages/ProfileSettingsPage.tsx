import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Download,
  Flame,
  Globe,
  Heart,
  KeyRound,
  MailCheck,
  Moon,
  RefreshCw,
  Ruler,
  Save,
  ShieldCheck,
  Sun,
  Target,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { localTodayIso } from '../lib/date';
import { calculateNutritionMetrics } from '../lib/nutritionCalc';
import { ModalShell, NoticeBanner, PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { AccountHubNav } from '../components/HubNavigation';
import { SubscriptionPlansCard } from '../components/SubscriptionPlansCard';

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

interface RecipeSummary {
  id: string;
  titleAr: string;
  titleEn: string;
  calories: number;
  imageUrl: string;
}

export function ProfileSettingsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const {
    lang,
    setLang,
    theme,
    setTheme,
    t,
    firebaseUser,
    dbUser,
    profile,
    goals,
    applyAccountSnapshot,
    resendVerificationEmail,
    requestEmailChange,
    cancelEmailChange,
    sendResetEmail,
    changePassword,
    logout,
    showToast,
  } = useApp();

  const isAr = lang === 'ar';

  const [displayName, setDisplayName] = useState(dbUser?.displayName || '');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(
    profile?.gender === 'female' ? 'female' : profile?.gender === 'other' ? 'other' : 'male'
  );
  const [age, setAge] = useState(profile?.age || 28);
  const [heightCm, setHeightCm] = useState(profile?.heightCm || 172);
  const [currentWeightKg, setCurrentWeightKg] = useState(profile?.currentWeightKg || 74);
  const [targetWeightKg, setTargetWeightKg] = useState(profile?.targetWeightKg || 70);
  const [activityLevel, setActivityLevel] = useState<
    'sedentary' | 'light' | 'moderate' | 'active' | 'athlete'
  >((profile?.activityLevel as 'moderate') || 'moderate');
  const [goalType, setGoalType] = useState<'lose' | 'maintain' | 'gain'>(
    (profile?.goalType as 'lose') || 'lose'
  );
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>(
    profile?.dietaryPreferences || ['balanced']
  );
  const [allergies, setAllergies] = useState<string[]>(profile?.allergies || []);
  const [unitSystem, setUnitSystem] = useState<'metric' | 'imperial'>(
    profile?.unitSystem === 'imperial' ? 'imperial' : 'metric'
  );
  const [notes, setNotes] = useState(profile?.notes || '');
  const [healthNote, setHealthNote] = useState(profile?.healthNote || '');

  const [dailyCalories, setDailyCalories] = useState(goals?.dailyCalories || 2000);
  const [proteinG, setProteinG] = useState(goals?.proteinG || 140);
  const [carbsG, setCarbsG] = useState(goals?.carbsG || 210);
  const [fatsG, setFatsG] = useState(goals?.fatsG || 65);
  const [waterMl, setWaterMl] = useState(goals?.waterMl || 2500);

  const [favoriteRecipes, setFavoriteRecipes] = useState<RecipeSummary[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingGoals, setSavingGoals] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [currentPwForEmail, setCurrentPwForEmail] = useState('');
  const [requestingEmailChange, setRequestingEmailChange] = useState(false);
  const [cancellingEmailChange, setCancellingEmailChange] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'preferences' | 'security'>('personal');

  useEffect(() => {
    if (dbUser) setDisplayName(dbUser.displayName);
    if (profile) {
      setGender(
        profile.gender === 'female' ? 'female' : profile.gender === 'other' ? 'other' : 'male'
      );
      setAge(profile.age);
      setHeightCm(profile.heightCm);
      setCurrentWeightKg(profile.currentWeightKg);
      setTargetWeightKg(profile.targetWeightKg);
      setActivityLevel(profile.activityLevel as typeof activityLevel);
      setGoalType(profile.goalType as typeof goalType);
      setDietaryPreferences(profile.dietaryPreferences || []);
      setAllergies(profile.allergies || []);
      setUnitSystem(profile.unitSystem === 'imperial' ? 'imperial' : 'metric');
      setNotes(profile.notes || '');
      setHealthNote(profile.healthNote || '');
    }
    if (goals) {
      setDailyCalories(goals.dailyCalories);
      setProteinG(goals.proteinG);
      setCarbsG(goals.carbsG);
      setFatsG(goals.fatsG);
      setWaterMl(goals.waterMl);
    }
  }, [dbUser, profile, goals]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ recipeIds: string[] }>('/api/recipes/favorites').catch(() => ({ recipeIds: [] })),
      apiFetch<{ recipes: RecipeSummary[] }>('/api/recipes?limit=100').catch(() => ({ recipes: [] })),
    ]).then(([favRes, recRes]) => {
      if (!active) return;
      const favSet = new Set(favRes.recipeIds);
      setFavoriteRecipes(recRes.recipes.filter((r) => favSet.has(r.id)).slice(0, 6));
    });
    return () => {
      active = false;
    };
  }, []);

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

  const profileCompletion = useMemo(() => {
    let score = 0;
    if (displayName.trim()) score += 20;
    if (heightCm > 0 && currentWeightKg > 0) score += 25;
    if (targetWeightKg > 0) score += 15;
    if (dietaryPreferences.length > 0) score += 20;
    if (notes.trim() || healthNote.trim()) score += 20;
    return Math.min(100, score);
  }, [displayName, heightCm, currentWeightKg, targetWeightKg, dietaryPreferences, notes, healthNote]);

  const manualMacroCalories = Math.round(proteinG * 4 + carbsG * 4 + fatsG * 9);

  const bmiLabel = !liveMetrics.isAdult
    ? isAr
      ? 'للبالغين فقط (+١٨)'
      : 'Adults 18+ Only'
    : liveMetrics.bmiCategory === 'underweight'
      ? t.profile.bmiUnder
      : liveMetrics.bmiCategory === 'healthy'
        ? t.profile.bmiHealthy
        : liveMetrics.bmiCategory === 'overweight'
          ? t.profile.bmiOver
          : t.profile.bmiObese;

  const bmiPosPct = Math.min(96, Math.max(4, ((liveMetrics.bmi - 15) / (36 - 15)) * 100));

  const formatWeightDisplay = (kg: number) =>
    unitSystem === 'imperial' ? `${(kg * 2.20462).toFixed(1)} lb` : `${kg} kg`;

  const toggleItem = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSaveAndRecalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const saved = await apiFetch<{
        user: import('../contexts/AppContext').DbUser;
        profile: import('../contexts/AppContext').UserProfile | null;
        goals: import('../contexts/AppContext').NutritionGoals | null;
      }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim() || undefined,
          recalculateGoals: true,
          profile: {
            gender,
            age,
            heightCm,
            currentWeightKg,
            targetWeightKg,
            activityLevel,
            goalType,
            dietaryPreferences,
            allergies,
            unitSystem,
            notes: notes.trim(),
            healthNote: healthNote.trim(),
          },
        }),
      });
      applyAccountSnapshot(saved);
      showToast(t.profile.savedToast);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveManualGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGoals(true);
    try {
      const saved = await apiFetch<{
        user: import('../contexts/AppContext').DbUser;
        profile: import('../contexts/AppContext').UserProfile | null;
        goals: import('../contexts/AppContext').NutritionGoals | null;
      }>('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          goals: {
            dailyCalories,
            proteinG,
            carbsG,
            fatsG,
            waterMl,
          },
        }),
      });
      applyAccountSnapshot(saved);
      showToast(t.profile.savedToast);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save nutrition targets', 'error');
    } finally {
      setSavingGoals(false);
    }
  };

  const handleResendVerification = async () => {
    setSendingVerify(true);
    try {
      const res = await resendVerificationEmail();
      if (res.sent) {
        showToast(t.profile.resendSuccessToast, 'success');
      } else {
        showToast(res.errorMessage || t.profile.resendFailedToast, 'info');
      }
    } catch {
      showToast(
        isAr ? 'تعذر إرسال رسالة التأكيد حالياً.' : 'Unable to send verification email right now.',
        'error'
      );
    } finally {
      setSendingVerify(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmailInput.trim()) return;
    setRequestingEmailChange(true);
    try {
      const res = await requestEmailChange(newEmailInput.trim(), currentPwForEmail || undefined);
      setNewEmailInput('');
      setCurrentPwForEmail('');
      if (res.emailDelivery.status === 'sent') {
        showToast(t.profile.emailChangeRequestedToast, 'success');
      } else {
        showToast(res.emailDelivery.errorMessage || t.profile.resendFailedToast, 'info');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر طلب تغيير البريد الإلكتروني.'
            : 'Unable to request email change.',
        'error'
      );
    } finally {
      setRequestingEmailChange(false);
    }
  };

  const handleCancelEmailChange = async () => {
    setCancellingEmailChange(true);
    try {
      await cancelEmailChange();
      showToast(t.profile.emailChangeCancelledToast, 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر إلغاء طلب تغيير البريد.'
            : 'Unable to cancel email change.',
        'error'
      );
    } finally {
      setCancellingEmailChange(false);
    }
  };

  const isEmailVerified = Boolean(dbUser?.emailVerified || firebaseUser?.emailVerified);

  const isPasswordProvider = Boolean(
    dbUser?.hasPassword ||
      firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      showToast(
        isAr ? 'كلمة المرور الجديدة يجب أن تكون ٦ أحرف على الأقل.' : 'New password must be at least 6 characters.',
        'error'
      );
      return;
    }
    setChangingPw(true);
    try {
      await changePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      showToast(
        isAr
          ? 'تم تحديث كلمة المرور بنجاح وإرسال إشعار أمني.'
          : 'Password updated and security notice recorded.'
      );
    } catch {
      showToast(
        isAr
          ? 'تعذر تغيير كلمة المرور. تأكد من كلمة المرور الحالية.'
          : 'Unable to update password. Please verify your current password.',
        'error'
      );
    } finally {
      setChangingPw(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!dbUser?.email) return;
    setSendingReset(true);
    try {
      await sendResetEmail(dbUser.email);
      showToast(
        isAr
          ? 'تم إرسال رابط تعيين كلمة المرور إلى بريدك الإلكتروني.'
          : 'Password reset link sent to your email.'
      );
    } catch {
      showToast(
        isAr ? 'تعذر إرسال رابط التعيين حالياً.' : 'Unable to send password reset email.',
        'error'
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/me/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nutrimind-export-${localTodayIso()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(isAr ? 'تم تنزيل ملف بياناتك بنجاح.' : 'Your data export has been downloaded.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await apiFetch('/api/me', { method: 'DELETE' });
      await logout({ silent: true });
      setDeleteModalOpen(false);
      onNavigate('/');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete account', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const memberSince = dbUser?.createdAt
    ? new Date(dbUser.createdAt).toLocaleDateString(isAr ? 'ar-SA' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'الهوية والأهداف والأمان' : 'Metabolic Profile & Account Controls'}
        title={t.profile.title}
        subtitle={t.profile.subtitle}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('/body-insights')}
            className="min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#111B15] border border-[#1C2921]/10 dark:border-white/10 text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] inline-flex items-center gap-2 hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] cursor-pointer transition-colors"
          >
            <Ruler className="w-4 h-4" />
            <span>{isAr ? 'قياسات الجسم' : 'Body Insights'}</span>
          </button>
        }
      />

      <AccountHubNav activePath="/profile" onNavigate={onNavigate} />

      {/* Calm Metabolic Summary Card */}
      <SectionCard elevated className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {dbUser?.photoUrl ? (
              <img
                src={dbUser.photoUrl}
                alt={displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-2xl object-cover shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center text-lg font-bold shrink-0">
                {(displayName || dbUser?.email || 'N').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] font-medium">
                {t.profile.metabolicTitle}
              </p>
              <h2 className="text-lg sm:text-xl font-bold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                {displayName || dbUser?.email}
              </h2>
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 nm-num">
                {dbUser?.email && <span className="truncate">{dbUser.email}</span>}
                {memberSince && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {isAr ? 'تاريخ الانضمام:' : 'Member since:'} {memberSince}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            <div className="inline-flex items-center gap-2 bg-[#FBF9F4] dark:bg-[#15221A] rounded-xl px-3.5 py-2 text-xs text-[#1C2921] dark:text-[#EDF4EF] nm-num self-start sm:self-end">
              <Target className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
              <span>
                {formatWeightDisplay(currentWeightKg)} → <strong>{formatWeightDisplay(targetWeightKg)}</strong>
              </span>
              {liveMetrics.estimatedWeeksToGoal && (
                <>
                  <span className="text-[#5B6B60] dark:text-[#92A799]">·</span>
                  <span className="text-[#243D2D] dark:text-[#7BC47F] font-semibold">
                    ~{liveMetrics.estimatedWeeksToGoal} {t.profile.weeksUnit}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-[#5B6B60] dark:text-[#92A799] nm-num">
              <span>{isAr ? 'اكتمال الملف:' : 'Profile completion:'}</span>
              <div className="w-24 h-1.5 rounded-full bg-[#EFECE3] dark:bg-[#24372B] overflow-hidden">
                <div className="h-full bg-[#243D2D] dark:bg-[#45B874] rounded-full" style={{ width: `${profileCompletion}%` }} />
              </div>
              <strong className="text-[#1C2921] dark:text-[#EDF4EF]">{profileCompletion}%</strong>
            </div>
          </div>
        </div>

        {/* 5 Precision Metabolic Metrics — clean hairline-divided strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-[#1C2921]/8 dark:bg-white/8 border-y border-[#1C2921]/8 dark:border-white/8 nm-num">
          <div className="bg-white dark:bg-[#111B15] p-3.5 space-y-1">
            <p className="text-xs font-sans text-[#5B6B60] dark:text-[#92A799]">{t.profile.bmrLabel}</p>
            <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {liveMetrics.bmr} <span className="text-xs font-normal text-[#5B6B60] dark:text-[#92A799]">{t.common.kcal}</span>
            </p>
          </div>
          <div className="bg-white dark:bg-[#111B15] p-3.5 space-y-1">
            <p className="text-xs font-sans text-[#5B6B60] dark:text-[#92A799]">{t.profile.tdeeLabel}</p>
            <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {liveMetrics.tdee} <span className="text-xs font-normal text-[#5B6B60] dark:text-[#92A799]">{t.common.kcal}</span>
            </p>
          </div>
          <div className="bg-white dark:bg-[#111B15] p-3.5 space-y-1">
            <p className="text-xs font-sans text-[#5B6B60] dark:text-[#92A799]">{t.profile.bmiLabel}</p>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">{liveMetrics.isAdult ? liveMetrics.bmi : '—'}</p>
              <span className="text-xs font-sans text-[#243D2D] dark:text-[#7BC47F] font-semibold">{bmiLabel}</span>
            </div>
          </div>
          <div className="bg-[#EAF1E8] dark:bg-[#162B1F] p-3.5 space-y-1">
            <p className="text-xs font-sans text-[#243D2D] dark:text-[#9DE3A2] flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              <span>{isAr ? 'الهدف التقديري' : 'Daily Target'}</span>
            </p>
            <p className="text-lg font-bold text-[#243D2D] dark:text-[#7BC47F]">
              {liveMetrics.dailyCalories} <span className="text-xs font-normal">{t.common.kcal}</span>
            </p>
          </div>
          <div className="bg-white dark:bg-[#111B15] p-3.5 space-y-1 col-span-2 sm:col-span-2 lg:col-span-1">
            <p className="text-xs font-sans text-[#5B6B60] dark:text-[#92A799]">{isAr ? 'الألياف الموصى بها' : 'Recommended Fiber'}</p>
            <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              ~{liveMetrics.fiberG} <span className="text-xs font-normal text-[#5B6B60] dark:text-[#92A799]">{t.common.grams}</span>
            </p>
          </div>
        </div>

        {/* Interactive BMI Scale Bar (Adults 18+) */}
        {liveMetrics.isAdult ? (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6B60] dark:text-[#92A799] nm-num">
              <span>{t.profile.bmiLabel}: <strong className="nm-num">{liveMetrics.bmi}</strong> ({bmiLabel})</span>
              <span>
                P {liveMetrics.proteinG}g · C {liveMetrics.carbsG}g · F {liveMetrics.fatsG}g = {liveMetrics.macroCaloriesTotal} {t.common.kcal}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full overflow-hidden flex bg-[#EFECE3] dark:bg-[#24372B]">
              <div className="w-[17%] bg-sky-400/80" />
              <div className="w-[31%] bg-emerald-500/85" />
              <div className="w-[24%] bg-amber-400/85" />
              <div className="w-[28%] bg-rose-400/85" />
              <span
                className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-sm ring-2 ring-[#243D2D] transition-all duration-300"
                style={{ insetInlineStart: `calc(${bmiPosPct}% - 7px)` }}
              />
            </div>
          </div>
        ) : (
          <NoticeBanner icon={AlertCircle} tone="warning">
            {isAr
              ? 'تنبيه الفئة العمرية (دون ١٨ سنة): يتم تعطيل عجز السعرات للبالغين وحدود BMI القياسية لضمان السلامة. استشر مختصاً صحياً للتوجيه المخصص.'
              : 'Under-18 Notice: Adult calorie deficits and adult BMI classifications are disabled for safety. Please consult a healthcare professional.'}
          </NoticeBanner>
        )}
      </SectionCard>

      {/* Email verification notice if applicable */}
      {dbUser && !isEmailVerified && (
        <NoticeBanner icon={MailCheck} tone="warning">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>
              {isAr
                ? `بريدك الإلكتروني (${dbUser.email}) بانتظار التأكيد.`
                : `Your email (${dbUser.email}) is pending verification.`}
            </span>
            <button
              type="button"
              disabled={sendingVerify}
              onClick={handleResendVerification}
              className="min-h-[36px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer self-start sm:self-auto shrink-0"
            >
              {sendingVerify
                ? t.common.loading
                : isAr
                  ? 'إرسال رابط التأكيد'
                  : 'Resend Verification Email'}
            </button>
          </div>
        </NoticeBanner>
      )}

      {/* 3 Focused Workspace Tabs */}
      <SegmentedControl
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { id: 'personal', label: isAr ? 'البيانات والأهداف' : 'Personal & Targets' },
          { id: 'preferences', label: isAr ? 'التفضيلات والمفضلة' : 'Preferences & Favorites' },
          { id: 'security', label: isAr ? 'الأمان والبيانات' : 'Security & Data' },
        ]}
      />

      {activeTab === 'preferences' && (
        <div className="space-y-6">
          {/* Language + Theme + Unit Switchers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Language Card */}
            <SectionCard className="p-5 flex flex-col justify-between gap-4 nm-card-3d">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">{t.profile.languageLabel}</h2>
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799] truncate">{dbUser?.email}</p>
                </div>
              </div>

              <div className="inline-flex bg-[#EFECE3] dark:bg-[#15221A] p-1 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setLang('ar')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    lang === 'ar'
                      ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  العربية
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    lang === 'en'
                      ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  English
                </button>
              </div>
            </SectionCard>

            {/* Light / Dark Mode Card */}
            <SectionCard className="p-5 flex flex-col justify-between gap-4 nm-card-3d">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
                  {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">{t.profile.themeLabel}</h2>
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">
                    {theme === 'dark' ? t.common.darkMode : t.common.lightMode}
                  </p>
                </div>
              </div>

              <div className="inline-flex bg-[#EFECE3] dark:bg-[#15221A] p-1 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'bg-[#243D2D] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t.common.lightMode}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-[#2F6A49] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t.common.darkMode}</span>
                </button>
              </div>
            </SectionCard>

            {/* Units Preference Card */}
            <SectionCard className="p-5 flex flex-col justify-between gap-4 nm-card-3d">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
                  <Ruler className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {isAr ? 'وحدات العرض' : 'Display Units'}
                  </h2>
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-mono">
                    {unitSystem === 'metric' ? 'kg / cm / ml' : 'lb / cm / ml'}
                  </p>
                </div>
              </div>

              <div className="inline-flex bg-[#EFECE3] dark:bg-[#15221A] p-1 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setUnitSystem('metric')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    unitSystem === 'metric'
                      ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  {isAr ? 'متري (kg/cm)' : 'Metric'}
                </button>
                <button
                  type="button"
                  onClick={() => setUnitSystem('imperial')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    unitSystem === 'imperial'
                      ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                      : 'text-[#5B6B60] dark:text-[#92A799]'
                  }`}
                >
                  {isAr ? 'رطل (lb)' : 'Imperial (lb)'}
                </button>
              </div>
            </SectionCard>
          </div>

          {/* Saved Favorite Recipes Collection */}
          <SectionCard className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                <span>{isAr ? 'وصفاتك المفضلة المحفوظة' : 'Saved Favorite Recipes'}</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/library')}
                className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline cursor-pointer"
              >
                {isAr ? 'تصفح المكتبة' : 'Browse Library'}
              </button>
            </div>

            {favoriteRecipes.length === 0 ? (
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">
                {isAr
                  ? 'لم تحفظ أي وصفة مفضلة بعد. يمكنك تمييز أي وصفة من مكتبة الأطعمة للرجوع إليها بسرعة.'
                  : 'No favorite recipes saved yet. Bookmark recipes in the Food Library for quick access.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {favoriteRecipes.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onNavigate('/library')}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#FBF9F4] dark:bg-[#15221A] hover:bg-[#EAF1E8]/60 dark:hover:bg-[#192B20] text-start transition-colors cursor-pointer"
                  >
                    <img
                      src={rec.imageUrl}
                      alt={isAr ? rec.titleAr : rec.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                        {isAr ? rec.titleAr : rec.titleEn}
                      </p>
                      <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] nm-num">
                        {Math.round(rec.calories)} {t.common.kcal}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {activeTab === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Body Measurements, Goal, Activity & Preferences */}
          <form
            onSubmit={handleSaveAndRecalculate}
            className="lg:col-span-7 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/9 p-6 space-y-5 shadow-[0_12px_32px_-20px_rgba(28,41,33,0.1)] dark:shadow-none"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                <span>{isAr ? 'البيانات الشخصية والأهداف' : 'Personal Profile & Goal'}</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'الاسم المعروض' : 'Display Name'}
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.step1}</label>
                <select
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as typeof goalType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                >
                  <option value="lose">{t.onboarding.lose}</option>
                  <option value="maintain">{t.onboarding.maintain}</option>
                  <option value="gain">{t.onboarding.gain}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'الجنس' : 'Gender'}
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as typeof gender)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                >
                  <option value="male">{t.onboarding.male}</option>
                  <option value="female">{t.onboarding.female}</option>
                  <option value="other">{isAr ? 'يفضل عدم التحديد' : 'Prefer not to say'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.age}</label>
                <input
                  type="number"
                  min={13}
                  max={105}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value) || 25)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm nm-num text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.height}</label>
                <input
                  type="number"
                  min={100}
                  max={240}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm nm-num text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.weight}</label>
                <input
                  type="number"
                  step="0.5"
                  min={25}
                  max={350}
                  value={currentWeightKg}
                  onChange={(e) => setCurrentWeightKg(Number(e.target.value) || 70)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm nm-num text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.targetWeight}</label>
                <input
                  type="number"
                  step="0.5"
                  min={25}
                  max={350}
                  value={targetWeightKg}
                  onChange={(e) => setTargetWeightKg(Number(e.target.value) || 68)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm nm-num text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">{t.onboarding.activity}</label>
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as typeof activityLevel)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                >
                  {Object.entries(t.onboarding.activities).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'ملاحظات غذائية شخصية (اختياري)' : 'Personal Nutrition Notes (Optional)'}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isAr ? 'مثال: أفضل وجبات الإفطار السريعة أو تقليل السكر المضاف...' : 'e.g. Prefer quick breakfasts or lower added sugar...'}
                  className="w-full p-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                  {isAr ? 'ملاحظة صحية للرجوع إليها (لا تشمل تشخيصاً)' : 'General Health Reminder Note (Optional)'}
                </label>
                <input
                  maxLength={500}
                  value={healthNote}
                  onChange={(e) => setHealthNote(e.target.value)}
                  placeholder={isAr ? 'مثال: التركيز على الألياف وشرب ٢.٥ لتر ماء' : 'e.g. Focus on fiber & 2.5L daily hydration'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                {t.onboarding.preferencesLabel}
              </label>
              <div className="flex flex-wrap gap-2">
                {PREF_OPTIONS.map((p) => {
                  const active = dietaryPreferences.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleItem(dietaryPreferences, setDietaryPreferences, p.id)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#243D2D] dark:bg-[#2F6A49] border-transparent text-white'
                          : 'bg-[#FBF9F4] dark:bg-[#15221A] border-[#1C2921]/10 dark:border-white/12 text-[#5B6B60] dark:text-[#92A799]'
                      }`}
                    >
                      {isAr ? p.ar : p.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                {t.onboarding.allergiesLabel}
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGY_OPTIONS.map((a) => {
                  const active = allergies.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleItem(allergies, setAllergies, a.id)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#243D2D] dark:bg-[#2F6A49] border-transparent text-white'
                          : 'bg-[#FBF9F4] dark:bg-[#15221A] border-[#1C2921]/10 dark:border-white/12 text-[#5B6B60] dark:text-[#92A799]'
                      }`}
                    >
                      {isAr ? a.ar : a.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-[46px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] dark:hover:bg-[#387F57] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{savingProfile ? t.common.saving : t.profile.recalcBtn}</span>
            </button>
          </form>

          {/* Manual Nutrition Targets */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleSaveManualGoals}
              className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/9 p-6 space-y-4 shadow-[0_12px_32px_-20px_rgba(28,41,33,0.1)] dark:shadow-none"
            >
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">{t.profile.goalsSection}</h2>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                    {t.common.calories} ({t.common.kcal})
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={8000}
                    value={dailyCalories}
                    onChange={(e) => setDailyCalories(Number(e.target.value) || 2000)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm font-bold nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-blue-700 dark:text-blue-400 mb-1">
                    {t.common.protein} ({t.common.grams})
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={500}
                    value={proteinG}
                    onChange={(e) => setProteinG(Number(e.target.value) || 120)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-amber-700 dark:text-amber-400 mb-1">
                    {t.common.carbs} ({t.common.grams})
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={900}
                    value={carbsG}
                    onChange={(e) => setCarbsG(Number(e.target.value) || 200)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-violet-700 dark:text-violet-400 mb-1">
                    {t.common.fats} ({t.common.grams})
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    value={fatsG}
                    onChange={(e) => setFatsG(Number(e.target.value) || 65)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-sky-700 dark:text-sky-400 mb-1">
                    {t.common.water} ({t.common.ml})
                  </label>
                  <input
                    type="number"
                    min={500}
                    max={8000}
                    step={100}
                    value={waterMl}
                    onChange={(e) => setWaterMl(Number(e.target.value) || 2500)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#EAF1E8] dark:bg-[#162B1F] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#243D2D] dark:text-[#9DE3A2] nm-num">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {Math.abs(manualMacroCalories - dailyCalories) <= 15
                    ? t.profile.macroSplitOk
                    : isAr
                      ? `مجموع الماكروز الحالي = ${manualMacroCalories} سعرة (السعرات المحددة: ${dailyCalories})`
                      : `Macro energy sum = ${manualMacroCalories} kcal (Target: ${dailyCalories} kcal)`}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingGoals}
                className="w-full min-h-[44px] rounded-xl bg-[#FBF9F4] dark:bg-[#15221A] border border-[#243D2D]/25 dark:border-[#45B874]/35 hover:bg-[#EAF1E8] dark:hover:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{savingGoals ? t.common.saving : t.profile.saveManualGoalsBtn}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Account Security & Preferences */}
          <SectionCard className="lg:col-span-7 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                <span>{isAr ? 'أمان الحساب والبريد' : 'Account Security'}</span>
              </h2>
              <span
                className={`text-xs font-semibold ${
                  isEmailVerified
                    ? 'text-[#243D2D] dark:text-[#7BC47F]'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {isEmailVerified
                  ? isAr
                    ? 'البريد مؤكد'
                    : 'Email Verified'
                  : isAr
                    ? 'بانتظار التأكيد'
                    : 'Pending Verification'}
              </span>
            </div>

            {isPasswordProvider ? (
              <form onSubmit={handleChangePassword} className="space-y-2.5">
                <input
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder={isAr ? 'كلمة المرور الحالية' : 'Current password'}
                  dir="ltr"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder={isAr ? 'كلمة المرور الجديدة (٦+ أحرف)' : 'New password (6+ characters)'}
                  dir="ltr"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
                />
                <button
                  type="submit"
                  disabled={changingPw}
                  className="w-full min-h-[42px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {changingPw
                      ? isAr
                        ? 'جاري التحديث...'
                        : 'Updating...'
                      : isAr
                        ? 'تحديث كلمة المرور'
                        : 'Update Password'}
                  </span>
                </button>
              </form>
            ) : (
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] leading-relaxed">
                {isAr
                  ? 'حسابك مرتبط بتسجيل الدخول الآمن عبر Google.'
                  : 'Your account is protected via Google Sign-In.'}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sendingReset}
                onClick={handleSendPasswordReset}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF] cursor-pointer transition-colors"
              >
                {sendingReset
                  ? t.common.loading
                  : isAr
                    ? 'إرسال رابط استعادة'
                    : 'Send Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/notifications')}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] cursor-pointer transition-colors"
              >
                {isAr ? 'تفضيلات التنبيهات' : 'Alert Preferences'}
              </button>
            </div>

            <div className="pt-4 border-t border-[#1C2921]/10 dark:border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {t.profile.emailChangeTitle}
              </h3>

              {dbUser?.pendingEmail && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100">
                  <span className="truncate">
                    {t.profile.pendingEmailNotice}{' '}
                    <strong dir="ltr" className="nm-mono">{dbUser.pendingEmail}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={cancellingEmailChange}
                    onClick={handleCancelEmailChange}
                    className="min-h-[32px] px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {cancellingEmailChange ? t.common.loading : t.profile.cancelEmailChangeBtn}
                  </button>
                </div>
              )}

              <form onSubmit={handleRequestEmailChange} className="space-y-2.5">
                <input
                  type="email"
                  required
                  value={newEmailInput}
                  onChange={(e) => setNewEmailInput(e.target.value)}
                  placeholder={t.profile.newEmailPlaceholder}
                  dir="ltr"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
                />
                {isPasswordProvider && (
                  <input
                    type="password"
                    required
                    value={currentPwForEmail}
                    onChange={(e) => setCurrentPwForEmail(e.target.value)}
                    placeholder={t.profile.currentPasswordForEmail}
                    dir="ltr"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                )}
                <button
                  type="submit"
                  disabled={requestingEmailChange}
                  className="w-full min-h-[40px] rounded-xl border border-[#243D2D]/20 dark:border-[#45B874]/30 hover:bg-[#EEF4EC] dark:hover:bg-[#18291E] text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {requestingEmailChange ? t.common.loading : t.profile.requestEmailChangeBtn}
                </button>
              </form>
            </div>
          </SectionCard>

          {/* Privacy & Data Controls */}
          <SectionCard className="lg:col-span-5 p-6 space-y-4">
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">{t.profile.privacySection}</h2>

            <button
              type="button"
              disabled={exporting}
              onClick={handleExportJson}
              className="w-full min-h-[44px] rounded-xl border border-[#1C2921]/12 dark:border-white/12 hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? t.common.loading : t.profile.exportBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="w-full min-h-[44px] rounded-xl bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t.profile.deleteAccountBtn}</span>
            </button>
          </SectionCard>

          <div className="lg:col-span-12">
            <SubscriptionPlansCard />
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      <ModalShell
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">{t.profile.deleteAccountBtn}</h3>
            <p className="text-sm text-[#5B6B60] dark:text-[#92A799] mt-1 leading-relaxed">
              {t.profile.deleteConfirmMsg}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setDeleteModalOpen(false)}
            className="min-h-[44px] px-4 rounded-xl border border-[#16211A]/12 dark:border-white/15 text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeleteAccount}
            className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
          >
            {deleting ? t.common.saving : t.common.delete}
          </button>
        </div>
      </ModalShell>
    </div>
  );
}
