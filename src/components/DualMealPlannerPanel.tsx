import { useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { CURATED_CATEGORY_META, type CuratedCategory } from '../data/encyclopediaTypes';

interface PlanValidationReport {
  valid: boolean;
  daysPlanned: number;
  totalMeals: number;
  averageDailyCalories: number;
  targetDailyCalories: number;
  calorieDeltaPct: number;
  uniqueRecipesUsed: number;
  proteinSourcesRotated: string[];
  carbSourcesRotated: string[];
  allergiesEnforced: string[];
  warningsAr: string[];
  warningsEn: string[];
}

interface GeneratedIngredientBreakdown {
  nameAr: string;
  nameEn: string;
  grams: number;
  matchedFoodId: number | null;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  dataStatus: 'db_verified' | 'user_entered' | 'missing_estimate';
}

interface GeneratedRecipeCandidate {
  id: string;
  category: CuratedCategory;
  diaryMealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';
  titleAr: string;
  titleEn: string;
  taglineAr: string;
  taglineEn: string;
  prepMinutes: number;
  cookMinutes: number;
  servingsCount: number;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  ingredientsAr: string[];
  ingredientsEn: string[];
  stepsAr: string[];
  stepsEn: string[];
  allergens: string[];
  verificationStatus: 'db_calculated' | 'partially_estimated' | 'user_entered';
  sourceName: string;
  calculationNoteAr: string;
  calculationNoteEn: string;
  ingredientsBreakdown: GeneratedIngredientBreakdown[];
}

interface DualMealPlannerPanelProps {
  mode: 'manual' | 'smart';
  onModeChange: (mode: 'manual' | 'smart') => void;
  startDate: string;
  onPlanGenerated: () => Promise<void>;
  onRecipeSaved?: () => Promise<void>;
  allergies: string[];
}

export function DualMealPlannerPanel({
  mode,
  onModeChange,
  startDate,
  onPlanGenerated,
  onRecipeSaved,
  allergies,
}: DualMealPlannerPanelProps) {
  const { lang, showToast } = useApp();
  const isAr = lang === 'ar';

  // Smart Auto-Plan State
  const [durationDays, setDurationDays] = useState<1 | 7 | 30>(7);
  const [mealsPerDay, setMealsPerDay] = useState<3 | 4 | 5>(4);
  const [includeDessert, setIncludeDessert] = useState(true);
  const [includeDrink, setIncludeDrink] = useState(false);
  const [maxPrepMinutes, setMaxPrepMinutes] = useState<string>('');
  const [dislikedRaw, setDislikedRaw] = useState('');
  const [proteinRotation, setProteinRotation] = useState(true);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [validation, setValidation] = useState<PlanValidationReport | null>(null);
  const [preservedLocked, setPreservedLocked] = useState<number>(0);

  // AI Recipe Generator Modal
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiCategory, setAiCategory] = useState<CuratedCategory>('dessert');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiTargetKcal, setAiTargetKcal] = useState<string>('350');
  const [aiHighProtein, setAiHighProtein] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCandidate, setAiCandidate] = useState<GeneratedRecipeCandidate | null>(null);
  const [aiSaving, setAiSaving] = useState(false);

  // Custom Recipe Creator Modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customTitleAr, setCustomTitleAr] = useState('');
  const [customTitleEn, setCustomTitleEn] = useState('');
  const [customCategory, setCustomCategory] = useState<CuratedCategory>('lunch');
  const [customServings, setCustomServings] = useState(1);
  const [customPrep, setCustomPrep] = useState(15);
  const [customSteps, setCustomSteps] = useState('');
  const [customIngredients, setCustomIngredients] = useState<
    Array<{ nameAr: string; grams: number; manualCalories?: string }>
  >([
    { nameAr: 'صدر دجاج مشوي', grams: 150 },
    { nameAr: 'أرز أبيض مطبوخ', grams: 150 },
  ]);
  const [customSaving, setCustomSaving] = useState(false);

  const handleGeneratePlan = async () => {
    setGeneratingPlan(true);
    setValidation(null);
    try {
      const dislikedIngredients = dislikedRaw
        .split(/[,،\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{
        createdCount: number;
        preservedLockedCount: number;
        validation: PlanValidationReport;
      }>('/api/planner/auto-generate', {
        method: 'POST',
        body: JSON.stringify({
          startDate,
          durationDays,
          mealsPerDay,
          includeDessert,
          includeDrink,
          maxPrepMinutes: maxPrepMinutes ? Number(maxPrepMinutes) : undefined,
          dislikedIngredients,
          preferredProteinRotation: proteinRotation,
        }),
      });
      setValidation(res.validation);
      setPreservedLocked(res.preservedLockedCount);
      showToast({
        title: isAr ? 'خطتك الغذائية جاهزة! 🥗' : 'Your meal plan is ready! 🥗',
        message: isAr
          ? `جهزنا لك ${res.createdCount} وجبة متنوعة لمدة ${durationDays === 1 ? 'يوم واحد' : durationDays === 7 ? 'أسبوع' : '٣٠ يومًا'}${res.preservedLockedCount > 0 ? ` مع الحفاظ على ${res.preservedLockedCount} وجبة مثبتة` : ''}.`
          : `Generated ${res.createdCount} balanced meals for ${durationDays} day(s)!`,
        tone: 'success',
        sound: 'success',
      });
      await onPlanGenerated();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isAr ? 'تعذر إنشاء الخطة الذكية' : 'Unable to generate plan',
        'error'
      );
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleGenerateAiRecipe = async () => {
    setAiLoading(true);
    setAiCandidate(null);
    try {
      const res = await apiFetch<{ recipe: GeneratedRecipeCandidate }>('/api/recipes/generate', {
        method: 'POST',
        body: JSON.stringify({
          category: aiCategory,
          prompt: aiPrompt.trim() || undefined,
          targetCalories: aiTargetKcal ? Number(aiTargetKcal) : undefined,
          highProtein: aiHighProtein,
        }),
      });
      setAiCandidate(res.recipe);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isAr ? 'تعذر توليد الوصفة الآن' : 'Unable to generate recipe',
        'error'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiCandidate = async (alsoAddToDay = false) => {
    if (!aiCandidate) return;
    setAiSaving(true);
    try {
      const savedRes = await apiFetch<{
        recipe: { id: string; titleAr: string; titleEn: string; servingGrams: number; calories: number; proteinG: number; carbsG: number; fatsG: number; diaryMealType: string };
        duplicateMatches?: Array<{ id: string; titleAr: string; titleEn: string }>;
      }>('/api/recipes/custom', {
        method: 'POST',
        body: JSON.stringify({
          category: aiCandidate.category,
          titleAr: aiCandidate.titleAr,
          titleEn: aiCandidate.titleEn,
          taglineAr: aiCandidate.taglineAr,
          taglineEn: aiCandidate.taglineEn,
          prepMinutes: aiCandidate.prepMinutes,
          cookMinutes: aiCandidate.cookMinutes,
          servingsCount: aiCandidate.servingsCount,
          recipeOrigin: 'ai_generated',
          ingredients: aiCandidate.ingredientsBreakdown.map((i) => ({
            nameAr: i.nameAr,
            nameEn: i.nameEn,
            grams: i.grams,
          })),
          stepsAr: aiCandidate.stepsAr,
          stepsEn: aiCandidate.stepsEn,
        }),
      });

      if (alsoAddToDay && savedRes.recipe) {
        const mealSlot =
          savedRes.recipe.diaryMealType === 'breakfast' ||
          savedRes.recipe.diaryMealType === 'lunch' ||
          savedRes.recipe.diaryMealType === 'dinner' ||
          savedRes.recipe.diaryMealType === 'drink'
            ? savedRes.recipe.diaryMealType
            : 'snack';
        await apiFetch('/api/planner', {
          method: 'POST',
          body: JSON.stringify({
            planDate: startDate,
            mealType: mealSlot,
            recipeId: savedRes.recipe.id,
            titleAr: savedRes.recipe.titleAr,
            titleEn: savedRes.recipe.titleEn,
            quantityGrams: savedRes.recipe.servingGrams,
            calories: savedRes.recipe.calories,
            proteinG: savedRes.recipe.proteinG,
            carbsG: savedRes.recipe.carbsG,
            fatsG: savedRes.recipe.fatsG,
            imageKey: `meal_${mealSlot}`,
          }),
        });
        await onPlanGenerated();
      }

      const dupNote =
        savedRes.duplicateMatches && savedRes.duplicateMatches.length > 0
          ? isAr
            ? ` (توجد وصفة مشابهة: ${savedRes.duplicateMatches[0].titleAr})`
            : ` (Similar recipe exists: ${savedRes.duplicateMatches[0].titleEn})`
          : '';

      showToast({
        title: isAr
          ? alsoAddToDay
            ? 'تم الحفظ والإضافة ليومك! 💚'
            : 'تمت إضافة الوصفة لمكتبتك! ✨'
          : alsoAddToDay
            ? 'Saved & Added to Your Day! 💚'
            : 'Recipe Saved to Library! ✨',
        message: isAr
          ? `${aiCandidate.titleAr} محفوظة في وصفاتك الخاصة${dupNote}`
          : `${aiCandidate.titleEn} saved to your personal collection${dupNote}`,
        tone: 'success',
        sound: 'success',
      });
      setAiModalOpen(false);
      setAiCandidate(null);
      await onRecipeSaved?.();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isAr ? 'تعذر حفظ الوصفة' : 'Unable to save recipe',
        'error'
      );
    } finally {
      setAiSaving(false);
    }
  };

  const handleSaveCustomRecipe = async () => {
    const cleanIngredients = customIngredients
      .filter((i) => i.nameAr.trim() && i.grams > 0)
      .map((i) => ({
        nameAr: i.nameAr.trim(),
        nameEn: i.nameAr.trim(),
        grams: Number(i.grams),
        manualCalories: i.manualCalories !== undefined && i.manualCalories !== '' ? Number(i.manualCalories) : undefined,
      }));
    if (!customTitleAr.trim() || cleanIngredients.length === 0) {
      showToast(
        isAr ? 'أدخل اسم الوجبة ومكونًا واحدًا على الأقل.' : 'Enter a meal name and at least one ingredient.',
        'error'
      );
      return;
    }
    setCustomSaving(true);
    try {
      const res = await apiFetch<{
        duplicateMatches?: Array<{ id: string; titleAr: string; titleEn: string }>;
      }>('/api/recipes/custom', {
        method: 'POST',
        body: JSON.stringify({
          category: customCategory,
          titleAr: customTitleAr.trim(),
          titleEn: customTitleEn.trim() || customTitleAr.trim(),
          servingsCount: customServings,
          prepMinutes: customPrep,
          recipeOrigin: 'user_custom',
          ingredients: cleanIngredients,
          stepsAr: customSteps
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const dupNote =
        res.duplicateMatches && res.duplicateMatches.length > 0
          ? isAr
            ? ` (توجد وصفة مشابهة: ${res.duplicateMatches[0].titleAr})`
            : ` (Similar recipe: ${res.duplicateMatches[0].titleEn})`
          : '';
      showToast({
        title: isAr ? 'تم حفظ وجبتك الخاصة! 💚' : 'Custom meal saved! 💚',
        message: isAr
          ? `حُسبت القيم الغذائية من قاعدة البيانات وأضيفت لمكتبتك${dupNote}`
          : `Nutrition calculated from our database and saved${dupNote}`,
        tone: 'success',
        sound: 'success',
      });
      setCustomModalOpen(false);
      setCustomTitleAr('');
      setCustomTitleEn('');
      setCustomSteps('');
      await onRecipeSaved?.();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isAr ? 'تعذر حفظ الوجبة الخاصة' : 'Unable to save custom meal',
        'error'
      );
    } finally {
      setCustomSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Dual Mode Header */}
      <section className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {isAr ? 'كيف تحب ترتب وجباتك؟' : 'How would you like to plan your meals?'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5A695F] dark:text-[#9EB3A5]">
              {isAr
                ? 'اختر الطريقة اللي تناسبك، وخلّنا نساعدك تحقق أهدافك الغذائية.'
                : 'Choose the planning style that fits your routine and let NutriMind handle the math.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="min-h-[42px] px-4 rounded-2xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#A8F0AC] hover:text-white dark:hover:text-[#07140D] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isAr ? 'ابتكر لي وجبة جديدة' : 'Create a New Meal'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCustomModalOpen(true)}
              className="min-h-[42px] px-4 rounded-2xl border border-[#1C2921]/15 dark:border-white/15 hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] text-[#1C2921] dark:text-[#EDF4EF] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <ChefHat className="w-4 h-4 text-[#3D7148] dark:text-[#7BC47F]" />
              <span>{isAr ? 'أضف وجبتي الخاصة' : 'Add Custom Meal'}</span>
            </button>
          </div>
        </div>

        {/* Option A vs Option B Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => onModeChange('manual')}
            className={`text-start p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
              mode === 'manual'
                ? 'bg-[#243D2D] dark:bg-[#193524] border-[#243D2D] dark:border-[#45B874] text-white'
                : 'bg-[#FBF9F4] dark:bg-[#0D1610] border-[#1C2921]/10 dark:border-white/10 text-[#1C2921] dark:text-[#EDF4EF] hover:border-[#3D7148]/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm sm:text-base font-bold inline-flex items-center gap-2">
                  <Utensils className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'وجباتي على اختياري' : 'I Choose My Meals'}</span>
                </p>
                <p
                  className={`text-xs leading-relaxed ${
                    mode === 'manual' ? 'text-white/80' : 'text-[#5A695F] dark:text-[#9EB3A5]'
                  }`}
                >
                  {isAr
                    ? 'أختار وجباتي بنفسي من المكتبة أو وصفاتي الخاصة، وخلّ NutriMind يحسب لك السعرات والماكروز.'
                    : 'Pick meals freely from the library or your own recipes while NutriMind tracks every macro.'}
                </p>
              </div>
              {mode === 'manual' && <CheckCircle2 className="w-5 h-5 text-[#A8F0AC] shrink-0" />}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onModeChange('smart')}
            className={`text-start p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer ${
              mode === 'smart'
                ? 'bg-[#243D2D] dark:bg-[#193524] border-[#243D2D] dark:border-[#45B874] text-white'
                : 'bg-[#FBF9F4] dark:bg-[#0D1610] border-[#1C2921]/10 dark:border-white/10 text-[#1C2921] dark:text-[#EDF4EF] hover:border-[#3D7148]/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm sm:text-base font-bold inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'خطّط وجباتي بذكاء' : 'Plan My Meals Smartly'}</span>
                </p>
                <p
                  className={`text-xs leading-relaxed ${
                    mode === 'smart' ? 'text-white/80' : 'text-[#5A695F] dark:text-[#9EB3A5]'
                  }`}
                >
                  {isAr
                    ? 'خلّ NutriMind يختار لك وجبات متنوعة تناسب سعراتك وذوقك لمدة يوم أو أسبوع أو ٣٠ يومًا.'
                    : 'Let NutriMind build a varied 1-day, weekly, or 30-day plan matched to your targets and allergies.'}
                </p>
              </div>
              {mode === 'smart' && <CheckCircle2 className="w-5 h-5 text-[#A8F0AC] shrink-0" />}
            </div>
          </button>
        </div>

        {/* Option B Controls */}
        {mode === 'smart' && (
          <div className="pt-4 border-t border-[#1C2921]/8 dark:border-white/10 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1.5 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                <span>{isAr ? 'مدة الخطة' : 'Plan duration'}</span>
                <select
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value) as 1 | 7 | 30)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                >
                  <option value={1}>{isAr ? 'يوم واحد' : '1 Day'}</option>
                  <option value={7}>{isAr ? 'أسبوع كامل (موصى به)' : '7 Days (Recommended)'}</option>
                  <option value={30}>{isAr ? 'خطة شهرية (٣٠ يومًا)' : '30 Days (Monthly)'}</option>
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                <span>{isAr ? 'عدد الوجبات يوميًا' : 'Meals per day'}</span>
                <select
                  value={mealsPerDay}
                  onChange={(e) => setMealsPerDay(Number(e.target.value) as 3 | 4 | 5)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                >
                  <option value={3}>{isAr ? '٣ وجبات رئيسية' : '3 Main meals'}</option>
                  <option value={4}>{isAr ? '٤ وجبات (مع سناك/حلوى)' : '4 Meals (+ snack/dessert)'}</option>
                  <option value={5}>{isAr ? '٥ وجبات (مع سناك ومشروب)' : '5 Meals (+ snack & drink)'}</option>
                </select>
              </label>

              <label className="block space-y-1.5 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                <span>{isAr ? 'أقصى وقت تحضير (دقيقة)' : 'Max prep time (min)'}</span>
                <input
                  type="number"
                  min={5}
                  max={180}
                  placeholder={isAr ? 'بدون حد' : 'No limit'}
                  value={maxPrepMinutes}
                  onChange={(e) => setMaxPrepMinutes(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>

              <label className="block space-y-1.5 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                <span>{isAr ? 'مكونات ما تفضّلها (مفصولة بفاصلة)' : 'Disliked ingredients'}</span>
                <input
                  type="text"
                  placeholder={isAr ? 'مثال: تونة، باذنجان' : 'e.g. tuna, eggplant'}
                  value={dislikedRaw}
                  onChange={(e) => setDislikedRaw(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#1C2921] dark:text-[#EDF4EF]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDessert}
                    onChange={(e) => setIncludeDessert(e.target.checked)}
                    className="rounded accent-[#3D7148]"
                  />
                  <span>{isAr ? 'تضمين حلويات صحية' : 'Include healthy desserts'}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDrink}
                    onChange={(e) => setIncludeDrink(e.target.checked)}
                    className="rounded accent-[#3D7148]"
                  />
                  <span>{isAr ? 'تضمين مشروب طبيعي' : 'Include natural drink'}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proteinRotation}
                    onChange={(e) => setProteinRotation(e.target.checked)}
                    className="rounded accent-[#3D7148]"
                  />
                  <span>{isAr ? 'تدوير مصادر البروتين' : 'Rotate protein sources'}</span>
                </label>
              </div>

              <button
                type="button"
                onClick={handleGeneratePlan}
                disabled={generatingPlan}
                className="min-h-[44px] px-5 rounded-2xl bg-[#243D2D] dark:bg-[#45B874] hover:opacity-95 disabled:opacity-60 text-white dark:text-[#07140D] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${generatingPlan ? 'animate-spin' : ''}`} />
                <span>
                  {generatingPlan
                    ? isAr
                      ? 'جاري تجهيز الخطة...'
                      : 'Generating plan...'
                    : isAr
                      ? 'رتّب خطتي الآن'
                      : 'Generate My Plan'}
                </span>
              </button>
            </div>

            {allergies.length > 0 && (
              <p className="text-xs text-[#243D2D] dark:text-[#A8F0AC] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? `يتم استبعاد قيود الحساسية تلقائيًا: ${allergies.join('، ')}`
                    : `Hard allergy filter active: ${allergies.join(', ')}`}
                </span>
              </p>
            )}

            {validation && (
              <div className="p-4 rounded-2xl bg-[#EEF4EC] dark:bg-[#16271C] border border-[#3D7148]/20 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#1F4731] dark:text-[#A8F0AC]">
                  <span>
                    {isAr
                      ? `تقرير التحقق من الخطة: ${validation.daysPlanned} يوم · ${validation.totalMeals} وجبة · ${validation.uniqueRecipesUsed} وصفة مختلفة`
                      : `Plan Validation: ${validation.daysPlanned} day(s) · ${validation.totalMeals} meals · ${validation.uniqueRecipesUsed} unique recipes`}
                  </span>
                  <span className="nm-num">
                    {validation.averageDailyCalories} / {validation.targetDailyCalories}{' '}
                    {isAr ? 'سعرة' : 'kcal'} ({validation.calorieDeltaPct >= 0 ? '+' : ''}
                    {validation.calorieDeltaPct}%)
                  </span>
                </div>
                {preservedLocked > 0 && (
                  <p className="text-[#3D7148] dark:text-[#8EE0A2]">
                    {isAr
                      ? `تم الحفاظ على ${preservedLocked} وجبة مقفلة أو مسجلة مسبقًا دون تعديل.`
                      : `Preserved ${preservedLocked} locked or already-logged meal(s).`}
                  </p>
                )}
                {(isAr ? validation.warningsAr : validation.warningsEn).map((w, idx) => (
                  <p key={idx} className="text-amber-800 dark:text-amber-300">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Recipe Generator Modal */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                  {isAr ? 'ابتكر لي وجبة جديدة' : 'Create a New Meal with AI'}
                </h3>
                <p className="text-xs text-[#5A695F] dark:text-[#9EB3A5]">
                  {isAr
                    ? 'يقترح الذكاء الاصطناعي الفكرة والمقادير، ويحسب NutriMind القيم الغذائية من قاعدة البيانات الموثقة.'
                    : 'AI drafts the concept and weights; NutriMind calculates nutrition deterministically from its foods table.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] inline-flex items-center justify-center cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'التصنيف' : 'Category'}</span>
                <select
                  value={aiCategory}
                  onChange={(e) => setAiCategory(e.target.value as CuratedCategory)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                >
                  {CURATED_CATEGORY_META.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {isAr ? cat.labelAr : cat.labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'سعرات تقريبية للحصة' : 'Target calories / serving'}</span>
                <input
                  type="number"
                  min={80}
                  max={1500}
                  value={aiTargetKcal}
                  onChange={(e) => setAiTargetKcal(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              <span>{isAr ? 'صف اللي تبيه ببساطة' : 'Describe what you want'}</span>
              <textarea
                rows={2}
                placeholder={
                  isAr
                    ? 'مثال: أبغى حلوى صحية بالشوفان والزبادي اليوناني أقل من ٢٥٠ سعرة وسريعة.'
                    : 'e.g. High-protein quick breakfast under 400 kcal using eggs and oats.'
                }
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiHighProtein}
                  onChange={(e) => setAiHighProtein(e.target.checked)}
                  className="accent-[#3D7148]"
                />
                <span>{isAr ? 'تركيز على البروتين العالي' : 'High protein priority'}</span>
              </label>
              <button
                type="button"
                onClick={handleGenerateAiRecipe}
                disabled={aiLoading}
                className="min-h-[42px] px-5 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className={`w-4 h-4 ${aiLoading ? 'animate-pulse' : ''}`} />
                <span>{aiLoading ? (isAr ? 'جاري التحضير...' : 'Generating...') : isAr ? 'اقترح لي وصفة' : 'Generate Recipe'}</span>
              </button>
            </div>

            {aiCandidate && (
              <div className="p-4 rounded-2xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/10 dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                      {isAr ? aiCandidate.titleAr : aiCandidate.titleEn}
                    </h4>
                    <p className="text-xs text-[#5A695F] dark:text-[#9EB3A5]">
                      {isAr ? aiCandidate.taglineAr : aiCandidate.taglineEn}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EEF4EC] dark:bg-[#18291E] text-[#243D2D] dark:text-[#A8F0AC]">
                    {aiCandidate.verificationStatus === 'db_calculated'
                      ? isAr
                        ? 'محسوبة من قاعدة البيانات'
                        : 'DB Calculated'
                      : isAr
                        ? 'تقديرية جزئيًا'
                        : 'Partially Estimated'}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center text-xs nm-num">
                  <div className="p-2 rounded-xl bg-white dark:bg-[#111B15]">
                    <p className="font-bold text-sm">{aiCandidate.calories}</p>
                    <p className="text-[#6B7A70]">{isAr ? 'سعرة' : 'kcal'}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-[#111B15]">
                    <p className="font-bold text-sm">{aiCandidate.proteinG}g</p>
                    <p className="text-[#6B7A70]">{isAr ? 'بروتين' : 'Protein'}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-[#111B15]">
                    <p className="font-bold text-sm">{aiCandidate.carbsG}g</p>
                    <p className="text-[#6B7A70]">{isAr ? 'كارب' : 'Carbs'}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-[#111B15]">
                    <p className="font-bold text-sm">{aiCandidate.fatsG}g</p>
                    <p className="text-[#6B7A70]">{isAr ? 'دهون' : 'Fat'}</p>
                  </div>
                </div>

                <p className="text-[11px] text-[#5A695F] dark:text-[#9EB3A5]">
                  {isAr ? aiCandidate.calculationNoteAr : aiCandidate.calculationNoteEn}
                </p>

                <div className="space-y-1">
                  <p className="text-xs font-bold">{isAr ? 'المكونات' : 'Ingredients'}</p>
                  <ul className="text-xs space-y-1 text-[#3A4A40] dark:text-[#C5D5CA]">
                    {aiCandidate.ingredientsBreakdown.map((ing, i) => (
                      <li key={i} className="flex items-center justify-between gap-2">
                        <span>
                          {isAr ? ing.nameAr : ing.nameEn} ({ing.grams}g)
                        </span>
                        <span className="text-[11px] nm-num">
                          {ing.dataStatus === 'db_verified'
                            ? `${ing.calories} ${isAr ? 'سعرة' : 'kcal'} ✓`
                            : isAr
                              ? 'غير مطابق بالقاعدة'
                              : 'Unmatched'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleGenerateAiRecipe}
                    disabled={aiLoading || aiSaving}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[#1C2921]/15 dark:border-white/15 hover:bg-white dark:hover:bg-[#16241B] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                    <span>{isAr ? 'إعادة التوليد' : 'Regenerate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveAiCandidate(false)}
                    disabled={aiSaving}
                    className="min-h-[40px] px-4 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] text-[#243D2D] dark:text-[#A8F0AC] text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {aiSaving
                      ? isAr
                        ? 'جاري الحفظ...'
                        : 'Saving...'
                      : isAr
                        ? 'حفظ في مكتبتي'
                        : 'Save to Library'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveAiCandidate(true)}
                    disabled={aiSaving}
                    className="min-h-[40px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {aiSaving
                      ? isAr
                        ? 'جاري الإضافة...'
                        : 'Adding...'
                      : isAr
                        ? 'حفظ وإضافة ليومي'
                        : 'Save & Add to Day'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Meal Creator Modal */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr ? 'أضف وجبتي الخاصة' : 'Add Custom Meal'}
              </h3>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] inline-flex items-center justify-center cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'اسم الوجبة (عربي)' : 'Meal name (Arabic)'}</span>
                <input
                  type="text"
                  value={customTitleAr}
                  onChange={(e) => setCustomTitleAr(e.target.value)}
                  placeholder={isAr ? 'مثال: كبسة دجاج منزلية خفيفة' : 'e.g. Homemade Light Kabsa'}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'التصنيف' : 'Category'}</span>
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value as CuratedCategory)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                >
                  {CURATED_CATEGORY_META.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {isAr ? cat.labelAr : cat.labelEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'عدد الحصص' : 'Servings'}</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={customServings}
                  onChange={(e) => setCustomServings(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold">
                <span>{isAr ? 'وقت التحضير (دقيقة)' : 'Prep min'}</span>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={customPrep}
                  onChange={(e) => setCustomPrep(Math.max(1, Number(e.target.value) || 15))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">
                  {isAr ? 'المكونات (نحسب سعراتها من القاعدة تلقائيًا)' : 'Ingredients (auto-matched to DB)'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCustomIngredients((prev) => [...prev, { nameAr: '', grams: 100 }])
                  }
                  className="text-xs font-bold text-[#3D7148] dark:text-[#7BC47F] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'مكون' : 'Ingredient'}</span>
                </button>
              </div>
              {customIngredients.map((ing, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={isAr ? 'اسم المكون' : 'Ingredient'}
                    value={ing.nameAr}
                    onChange={(e) =>
                      setCustomIngredients((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, nameAr: e.target.value } : row))
                      )
                    }
                    className="col-span-6 min-h-[38px] px-2.5 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="g"
                    value={ing.grams}
                    onChange={(e) =>
                      setCustomIngredients((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, grams: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    className="col-span-3 min-h-[38px] px-2.5 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-xs nm-num"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder={isAr ? 'سعرة (اختياري)' : 'kcal (opt)'}
                    value={ing.manualCalories ?? ''}
                    onChange={(e) =>
                      setCustomIngredients((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, manualCalories: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-2 min-h-[38px] px-2 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-[11px] nm-num"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCustomIngredients((prev) => prev.filter((_, i) => i !== idx))
                    }
                    disabled={customIngredients.length <= 1}
                    className="col-span-1 min-h-[36px] inline-flex items-center justify-center text-[#6B7A70] hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    aria-label={isAr ? 'حذف' : 'Remove'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <label className="block space-y-1 text-xs font-semibold">
              <span>{isAr ? 'خطوات التحضير (سطر لكل خطوة - اختياري)' : 'Steps (one per line)'}</span>
              <textarea
                rows={3}
                value={customSteps}
                onChange={(e) => setCustomSteps(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleSaveCustomRecipe}
                disabled={customSaving}
                className="min-h-[42px] px-5 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {customSaving
                  ? isAr
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : isAr
                    ? 'حفظ وحساب السعرات'
                    : 'Save & Calculate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
