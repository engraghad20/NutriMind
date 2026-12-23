import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpenCheck,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  Flame,
  Heart,
  ListChecks,
  Plus,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { CURATED_CATEGORY_META, type CuratedMeal } from '../data/curatedMeals';
import { localTodayIso } from '../lib/date';
import { FoodImage } from './FoodImage';
import type { MealType } from './AddMealModal';

const SERVING_SCALES = [0.5, 1, 1.5, 2] as const;

function scaleVal(val: number, mult: number, decimals = 1): number {
  const scaled = val * mult;
  const factor = Math.pow(10, decimals);
  return Math.round(scaled * factor) / factor;
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function formatScaledNum(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
}

function scaleIngredientText(text: string, mult: number): string {
  if (mult === 1) return text;
  const normalized = text.replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d] ?? d);
  return normalized.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)/g, (m, num, den, plain) => {
    if (num && den) {
      const n = Number(num);
      const d = Number(den);
      if (d > 0) return formatScaledNum((n / d) * mult);
      return m;
    }
    const v = Number(plain);
    return Number.isFinite(v) ? formatScaledNum(v * mult) : m;
  });
}

export function RecipeDetailModal({
  meal,
  onClose,
  onAddToLog,
  onAddToPlan,
  isFavorite = false,
  onToggleFavorite,
  adding = false,
}: {
  meal: CuratedMeal | null;
  onClose: () => void;
  onAddToLog?: (meal: CuratedMeal) => void;
  onAddToPlan?: (meal: CuratedMeal, planDate: string, mealType: MealType) => Promise<void> | void;
  isFavorite?: boolean;
  onToggleFavorite?: (recipeId: string) => void;
  adding?: boolean;
}) {
  const { lang, t } = useApp();
  const isAr = lang === 'ar';
  const [scale, setScale] = useState<number>(1);
  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [planDate, setPlanDate] = useState(() => localTodayIso());
  const [planSlot, setPlanSlot] = useState<MealType>('lunch');

  useEffect(() => {
    setScale(1);
    setPlanDrawerOpen(false);
    setPlanDate(localTodayIso());
    if (meal) {
      setPlanSlot(meal.diaryMealType);
    }
  }, [meal?.id]);

  useEffect(() => {
    if (!meal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [meal, onClose]);

  if (!meal) return null;

  const categoryMeta = CURATED_CATEGORY_META.find((c) => c.id === meal.category);
  const title = isAr ? meal.titleAr : meal.titleEn;
  const tagline = isAr ? meal.taglineAr : meal.taglineEn;
  const benefit = isAr ? meal.benefitAr : meal.benefitEn;
  const serving = isAr ? meal.servingAr : meal.servingEn;
  const calcNote = isAr ? meal.calculationNoteAr : meal.calculationNoteEn;
  const ingredients = isAr ? meal.ingredientsAr : meal.ingredientsEn;
  const steps = isAr ? meal.stepsAr : meal.stepsEn;

  const drinkKindLabel =
    meal.drinkKind === 'juice'
      ? isAr
        ? 'عصير فاكهة طبيعي'
        : '100% Pure Fruit Juice'
      : meal.drinkKind === 'smoothie'
        ? isAr
          ? 'سموذي بالزبادي/الفاكهة'
          : 'Whole Fruit & Yogurt Smoothie'
        : meal.drinkKind === 'milk_drink'
          ? isAr
            ? 'مشروب بالحليب'
            : 'Milk-Based Drink'
          : null;

  const scaledCalories = Math.round(meal.calories * scale);
  const scaledGrams = Math.round(meal.servingGrams * scale);
  const scaledProtein = scaleVal(meal.proteinG, scale);
  const scaledCarbs = scaleVal(meal.carbsG, scale);
  const scaledFats = scaleVal(meal.fatsG, scale);
  const scaledSatFat = scaleVal(meal.saturatedFatG, scale);
  const scaledUnsatFat =
    meal.unsaturatedFatG !== undefined ? scaleVal(meal.unsaturatedFatG, scale) : undefined;
  const scaledFiber = scaleVal(meal.fiberG, scale);
  const scaledSugar = scaleVal(meal.sugarG, scale);
  const scaledAddedSugar = scaleVal(meal.addedSugarG, scale);
  const scaledSodium = Math.round(meal.sodiumMg * scale);
  const scaledCholesterol = Math.round(meal.cholesterolMg * scale);

  const buildScaledMeal = (): CuratedMeal => ({
    ...meal,
    servingGrams: scaledGrams,
    calories: scaledCalories,
    proteinG: scaledProtein,
    carbsG: scaledCarbs,
    fatsG: scaledFats,
    saturatedFatG: scaledSatFat,
    unsaturatedFatG: scaledUnsatFat,
    fiberG: scaledFiber,
    sugarG: scaledSugar,
    addedSugarG: scaledAddedSugar,
    sodiumMg: scaledSodium,
    cholesterolMg: scaledCholesterol,
  });

  const handleConfirmLog = () => {
    if (!onAddToLog) return;
    onAddToLog(buildScaledMeal());
  };

  const handleConfirmPlan = async () => {
    if (!onAddToPlan) return;
    await onAddToPlan(buildScaledMeal(), planDate, planSlot);
    setPlanDrawerOpen(false);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed inset-0 z-50 bg-[#18241C]/65 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#F8F6EF] dark:bg-[#111B15] rounded-3xl max-w-3xl w-full overflow-hidden border border-[#1C2921]/10 dark:border-white/10 shadow-[0_32px_90px_-20px_rgba(28,41,33,0.45)] my-auto max-h-[92vh] flex flex-col"
        >
          {/* Top Hero Image Header */}
          <div className="relative h-56 sm:h-64 bg-[#EFECE3] dark:bg-[#18251D] shrink-0 overflow-hidden">
            <FoodImage
              src={meal.imageUrl}
              thumbSrc={meal.imageThumbUrl}
              imageKey={meal.imageKey}
              imageStatus={meal.imageStatus}
              category={meal.category}
              width={meal.imageWidth}
              height={meal.imageHeight}
              alt={title}
              eager
              className="w-full h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#18241C]/90 via-[#18241C]/25 to-transparent" />

            <div className="absolute top-4 end-4 flex items-center gap-2">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(meal.id)}
                  aria-label={isAr ? 'حفظ بالمفضلة' : 'Save recipe'}
                  className="min-h-[42px] min-w-[42px] rounded-2xl bg-white/85 dark:bg-[#121C16]/85 backdrop-blur-md text-[#18241C] dark:text-[#EEF5F0] hover:bg-white dark:hover:bg-[#1A2920] flex items-center justify-center shadow-md cursor-pointer"
                >
                  <Heart className={`w-5 h-5 ${isFavorite ? 'text-rose-500 fill-rose-500' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t.common.cancel}
                className="min-h-[42px] min-w-[42px] rounded-2xl bg-white/85 dark:bg-[#121C16]/85 backdrop-blur-md text-[#18241C] dark:text-[#EEF5F0] hover:bg-white dark:hover:bg-[#1A2920] flex items-center justify-center shadow-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="absolute bottom-4 inset-x-5 sm:inset-x-7 text-white space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/90 font-medium">
                <span>{isAr ? categoryMeta?.labelAr : categoryMeta?.labelEn}</span>
                {drinkKindLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{drinkKindLabel}</span>
                  </>
                )}
                {meal.isModifiedLighter && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{isAr ? 'وصفة منزلية مخففة الدهون/السكر' : 'Lighter Home Adaptation'}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {meal.prepMinutes + meal.cookMinutes} {isAr ? 'د' : 'min'}
                  {meal.cookMinutes > 0
                    ? isAr
                      ? ` (تحضير ${meal.prepMinutes} + طهي ${meal.cookMinutes})`
                      : ` (${meal.prepMinutes} prep + ${meal.cookMinutes} cook)`
                    : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {meal.prepMinutes + meal.cookMinutes <= 15 && steps.length <= 4
                    ? isAr
                      ? 'سهل التحضير'
                      : 'Easy'
                    : isAr
                      ? 'متوسط'
                      : 'Medium'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold leading-snug">{title}</h2>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 sm:p-7 space-y-5 overflow-y-auto flex-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#46564B] dark:text-[#B4C6BA] leading-relaxed flex-1">
                {tagline}
              </p>

              {/* Dynamic Serving Multiplier */}
              <div className="flex items-center gap-1 bg-[#EDEAE0] dark:bg-[#18251D] p-1 rounded-xl shrink-0 self-start">
                <span className="text-[11px] font-medium text-[#5A695F] dark:text-[#9EB3A5] px-2">
                  {isAr ? 'الحصة:' : 'Serving:'}
                </span>
                {SERVING_SCALES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScale(s)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      scale === s
                        ? 'bg-[#234E36] dark:bg-[#3EA368] text-white'
                        : 'text-[#46564B] dark:text-[#B4C6BA] hover:text-[#18241C] dark:hover:text-white'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <div className="text-xs text-[#5A695F] dark:text-[#9EB3A5] tabular-nums">
              {isAr ? 'حجم الحصة المختار:' : 'Selected portion:'} <strong className="text-[#18241C] dark:text-[#EEF5F0]">{scaledGrams} {isAr ? 'جم' : 'g'}</strong> · {serving}
            </div>

            {/* Primary Nutritional Facts Ledger — Hairline Divided */}
            <div className="border-y border-[#1C2921]/10 dark:border-white/10 py-4 space-y-4">
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center tabular-nums">
                <div className="p-2 rounded-xl bg-[#EEF4EC] dark:bg-[#243D2D]/50">
                  <p className="text-[11px] font-medium text-[#243D2D] dark:text-[#A8C98C] flex items-center justify-center gap-1">
                    <Flame className="w-3 h-3" />
                    <span>{t.common.calories}</span>
                  </p>
                  <p className="text-lg font-bold text-[#1C2921] dark:text-white mt-0.5">
                    {scaledCalories}
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-[#2563EB] dark:text-blue-400">
                    {t.common.protein}
                  </p>
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] mt-0.5">
                    {scaledProtein}g
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-[#D97706] dark:text-amber-400">
                    {t.common.carbs}
                  </p>
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] mt-0.5">
                    {scaledCarbs}g
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-[#7C3AED] dark:text-violet-400">
                    {t.common.fats}
                  </p>
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] mt-0.5">
                    {scaledFats}g
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-[#16A34A] dark:text-emerald-400">
                    {t.common.fiber}
                  </p>
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] mt-0.5">
                    {scaledFiber}g
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-[#5A695F] dark:text-[#9EB3A5]">
                    {t.common.sugar}
                  </p>
                  <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] mt-0.5">
                    {scaledSugar}g
                  </p>
                </div>
              </div>

              {/* Extended Clinical Facts Row */}
              <div className="pt-3 border-t border-[#1C2921]/8 dark:border-white/10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-[#5A695F] dark:text-[#9EB3A5]">
                    {isAr ? 'الدهون المشبعة:' : 'Sat. Fat:'}{' '}
                  </span>
                  <strong className="text-[#18241C] dark:text-[#EEF5F0]">{scaledSatFat}g</strong>
                </div>
                {scaledUnsatFat !== undefined && (
                  <div>
                    <span className="text-[#5A695F] dark:text-[#9EB3A5]">
                      {isAr ? 'الدهون غير المشبعة:' : 'Unsat. Fat:'}{' '}
                    </span>
                    <strong className="text-[#18241C] dark:text-[#EEF5F0]">{scaledUnsatFat}g</strong>
                  </div>
                )}
                <div>
                  <span className="text-[#5A695F] dark:text-[#9EB3A5]">
                    {isAr ? 'السكر المضاف:' : 'Added Sugar:'}{' '}
                  </span>
                  <strong className="text-[#18241C] dark:text-[#EEF5F0]">{scaledAddedSugar}g</strong>
                </div>
                <div>
                  <span className="text-[#5A695F] dark:text-[#9EB3A5]">
                    {isAr ? 'الصوديوم:' : 'Sodium:'}{' '}
                  </span>
                  <strong className="text-[#18241C] dark:text-[#EEF5F0]">{scaledSodium}mg</strong>
                </div>
                <div>
                  <span className="text-[#5A695F] dark:text-[#9EB3A5]">
                    {isAr ? 'الكوليسترول:' : 'Cholesterol:'}{' '}
                  </span>
                  <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                    {scaledCholesterol}mg
                  </strong>
                </div>
              </div>

              {(meal.calciumMg !== undefined ||
                meal.ironMg !== undefined ||
                meal.potassiumMg !== undefined ||
                meal.magnesiumMg !== undefined ||
                meal.vitaminAMcg !== undefined ||
                meal.vitaminCMg !== undefined ||
                meal.vitaminDMcg !== undefined) && (
                <div className="pt-2.5 border-t border-[#18241C]/6 dark:border-white/8 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#5A695F] dark:text-[#9EB3A5] tabular-nums">
                  {meal.calciumMg !== undefined && (
                    <span>
                      {isAr ? 'الكالسيوم:' : 'Calcium:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {Math.round(meal.calciumMg * scale)}mg
                      </strong>
                    </span>
                  )}
                  {meal.ironMg !== undefined && (
                    <span>
                      {isAr ? 'الحديد:' : 'Iron:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {scaleVal(meal.ironMg, scale)}mg
                      </strong>
                    </span>
                  )}
                  {meal.potassiumMg !== undefined && (
                    <span>
                      {isAr ? 'البوتاسيوم:' : 'Potassium:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {Math.round(meal.potassiumMg * scale)}mg
                      </strong>
                    </span>
                  )}
                  {meal.magnesiumMg !== undefined && (
                    <span>
                      {isAr ? 'المغنيسيوم:' : 'Magnesium:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {Math.round(meal.magnesiumMg * scale)}mg
                      </strong>
                    </span>
                  )}
                  {meal.vitaminAMcg !== undefined && (
                    <span>
                      {isAr ? 'فيتامين A:' : 'Vitamin A:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {Math.round(meal.vitaminAMcg * scale)}mcg
                      </strong>
                    </span>
                  )}
                  {meal.vitaminCMg !== undefined && (
                    <span>
                      {isAr ? 'فيتامين C:' : 'Vitamin C:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {Math.round(meal.vitaminCMg * scale)}mg
                      </strong>
                    </span>
                  )}
                  {meal.vitaminDMcg !== undefined && (
                    <span>
                      {isAr ? 'فيتامين D:' : 'Vitamin D:'}{' '}
                      <strong className="text-[#18241C] dark:text-[#EEF5F0]">
                        {scaleVal(meal.vitaminDMcg, scale)}mcg
                      </strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Health Benefit Callout — Clean Editorial Line */}
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#243D2D] dark:text-[#D1E8D5] leading-relaxed py-1">
              <Sparkles className="w-4 h-4 text-[#3D7148] dark:text-[#A8C98C] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">
                  {isAr ? 'القيمة الصحية: ' : 'Nutritional Benefit: '}
                </span>
                <span>{benefit}</span>
              </div>
            </div>

            {/* Ingredients & Concise Prep Steps — Clean Hairline Two-Column Layout */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-[#1C2921]/10 dark:border-white/10">
              <div className="space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1C2921] dark:text-[#EEF5F0]">
                  <UtensilsCrossed className="w-4 h-4 text-[#3D7148] dark:text-[#A8C98C]" />
                  <h3>
                    {scale === 1
                      ? isAr
                        ? 'المكونات الدقيقة (لحصة واحدة)'
                        : 'Exact Ingredients (1 Serving)'
                      : isAr
                        ? `المكونات الدقيقة (${scale}× حصة)`
                        : `Exact Ingredients (${scale}× Serving)`}
                  </h3>
                </div>
                <ul className="space-y-2.5">
                  {ingredients.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-[#46564B] dark:text-[#C5D5CA] leading-relaxed"
                    >
                      <span className="w-5 h-5 rounded-full bg-[#EEF4EC] dark:bg-[#243D2D]/60 text-[#243D2D] dark:text-[#A8C98C] flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3" />
                      </span>
                      <span>{scaleIngredientText(item, scale)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3.5 md:border-s md:border-[#1C2921]/8 md:dark:border-white/10 md:ps-6">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1C2921] dark:text-[#EEF5F0]">
                  <ListChecks className="w-4 h-4 text-[#3D7148] dark:text-[#A8C98C]" />
                  <h3>{isAr ? 'طريقة التحضير الصحية' : 'Healthy Preparation'}</h3>
                </div>
                <ol className="space-y-3">
                  {steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 text-xs sm:text-sm text-[#46564B] dark:text-[#C5D5CA] leading-relaxed"
                    >
                      <span className="w-6 h-6 rounded-lg bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Scientific Source & Calculation Transparency */}
            <div className="pt-3 border-t border-[#1C2921]/10 dark:border-white/10 space-y-1.5 text-xs text-[#5A695F] dark:text-[#9EB3A5]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C2921] dark:text-[#EEF5F0]">
                  <BookOpenCheck className="w-3.5 h-3.5 text-[#3D7148] dark:text-[#A8C98C]" />
                  {isAr ? 'المرجع العلمي ومنهجية الحساب' : 'Scientific Reference & Calculation Basis'}
                </span>
                <a
                  href={meal.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#243D2D] dark:text-[#A8C98C] hover:underline"
                >
                  <span>{meal.sourceName}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="leading-relaxed">
                {calcNote} ·{' '}
                {isAr
                  ? 'القيم الغذائية تقديرية تعليمية تختلف نسبيًا حسب العلامة التجارية وطريقة الطهي.'
                  : 'Values are educational estimates that may vary slightly by brand and preparation.'}
              </p>
            </div>
          </div>

          {/* Sticky Action Footer */}
          <div className="px-5 sm:px-7 py-4 bg-white dark:bg-[#18251D] border-t border-[#18241C]/8 dark:border-white/10 space-y-3 shrink-0">
            {planDrawerOpen && onAddToPlan && (
              <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-[#FAF7F0] dark:bg-[#121C16] border border-[#18241C]/10 dark:border-white/10">
                <input
                  type="date"
                  value={planDate}
                  onChange={(e) => e.target.value && setPlanDate(e.target.value)}
                  className="min-h-[38px] px-3 rounded-xl border border-[#18241C]/12 dark:border-white/12 bg-white dark:bg-[#18251D] text-xs font-semibold tabular-nums"
                />
                <select
                  value={planSlot}
                  onChange={(e) => setPlanSlot(e.target.value as MealType)}
                  className="min-h-[38px] px-3 rounded-xl border border-[#18241C]/12 dark:border-white/12 bg-white dark:bg-[#18251D] text-xs font-semibold"
                >
                  <option value="breakfast">{t.common.breakfast}</option>
                  <option value="lunch">{t.common.lunch}</option>
                  <option value="dinner">{t.common.dinner}</option>
                  <option value="snack">{t.common.snack}</option>
                  <option value="drink">{t.common.drink}</option>
                </select>
                <button
                  type="button"
                  disabled={adding}
                  onClick={handleConfirmPlan}
                  className="min-h-[38px] px-4 rounded-xl bg-[#234E36] dark:bg-[#3EA368] text-white text-xs font-semibold cursor-pointer ms-auto"
                >
                  {adding ? t.common.saving : t.planner.addPlannedMeal}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 rounded-xl border border-[#18241C]/12 dark:border-white/15 text-xs font-semibold text-[#46564B] dark:text-[#C5D5CA] hover:bg-[#FAF7F0] dark:hover:bg-[#1F3026] cursor-pointer"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                {onAddToPlan && (
                  <button
                    type="button"
                    disabled={adding}
                    onClick={() => setPlanDrawerOpen((v) => !v)}
                    className="min-h-[44px] px-4 rounded-xl border border-[#234E36]/25 dark:border-[#7BC47F]/30 bg-[#EDF3EC] dark:bg-[#1D3526] text-[#234E36] dark:text-[#7BC47F] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    <span>{t.assistant.addSuggestedPlan}</span>
                  </button>
                )}

                {onAddToLog && (
                  <button
                    type="button"
                    disabled={adding}
                    onClick={handleConfirmLog}
                    className="min-h-[44px] px-5 rounded-xl bg-[#1F4731] hover:bg-[#173625] dark:bg-[#45B874] dark:hover:bg-[#56C984] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {adding
                        ? t.common.saving
                        : isAr
                          ? `إضافة لسجلي (${scaledCalories} سعرة)`
                          : `Log This Meal (${scaledCalories} kcal)`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
