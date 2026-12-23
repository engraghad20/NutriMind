import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { localTodayIso } from '../lib/date';
import { FoodImage } from './FoodImage';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';

export interface MealModalDraft {
  mode: 'create' | 'edit' | 'plan';
  entryId?: number;
  mealType: MealType;
  logDate: string;
  foodId?: number | null;
  recipeId?: string;
  productBarcode?: string | null;
  titleEn: string;
  titleAr: string;
  baseGrams: number;
  baseCalories: number;
  baseProteinG: number;
  baseCarbsG: number;
  baseFatsG: number;
  baseFiberG?: number;
  baseSugarG?: number;
  quantityGrams: number;
  imageKey?: string;
  imageUrl?: string;
  sourceType?: 'library' | 'barcode' | 'ai_photo' | 'ai_assistant' | 'manual' | 'planner';
}

export function AddMealModal({
  draft,
  onClose,
  onConfirm,
  onAddToPlan,
  submitting,
}: {
  draft: MealModalDraft | null;
  onClose: () => void;
  onConfirm: (payload: {
    mealType: MealType;
    quantityGrams: number;
    servingsCount: number;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    fiberG: number;
    sugarG: number;
  }) => Promise<void>;
  onAddToPlan?: (payload: {
    planDate: string;
    mealType: MealType;
    quantityGrams: number;
    servingsCount: number;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    fiberG: number;
    sugarG: number;
  }) => Promise<void>;
  submitting: boolean;
}) {
  const { lang, t } = useApp();
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [grams, setGrams] = useState<number>(150);
  const [destination, setDestination] = useState<'log' | 'plan'>('log');
  const [planDate, setPlanDate] = useState<string>(() => localTodayIso());

  useEffect(() => {
    if (draft) {
      setMealType(draft.mealType);
      setGrams(Math.max(1, Math.round(draft.quantityGrams)));
      setDestination(draft.mode === 'plan' ? 'plan' : 'log');
      setPlanDate(draft.logDate || localTodayIso());
    }
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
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
  }, [draft, onClose]);

  if (!draft) return null;

  const ratio = grams / Math.max(1, draft.baseGrams);
  const calcCalories = Math.round(draft.baseCalories * ratio);
  const calcProtein = Math.round(draft.baseProteinG * ratio * 10) / 10;
  const calcCarbs = Math.round(draft.baseCarbsG * ratio * 10) / 10;
  const calcFats = Math.round(draft.baseFatsG * ratio * 10) / 10;
  const calcFiber = Math.round((draft.baseFiberG ?? 0) * ratio * 10) / 10;
  const calcSugar = Math.round((draft.baseSugarG ?? 0) * ratio * 10) / 10;
  const servingsCount = Math.round(ratio * 10) / 10;

  const title = lang === 'ar' ? draft.titleAr : draft.titleEn;

  const mealOptions: Array<{ value: MealType; label: string }> = [
    { value: 'breakfast', label: t.common.breakfast },
    { value: 'lunch', label: t.common.lunch },
    { value: 'dinner', label: t.common.dinner },
    { value: 'snack', label: t.common.snack },
    { value: 'drink', label: t.common.drink },
  ];

  const handleSubmit = async () => {
    const basePayload = {
      mealType,
      quantityGrams: grams,
      servingsCount,
      calories: calcCalories,
      proteinG: calcProtein,
      carbsG: calcCarbs,
      fatsG: calcFats,
      fiberG: calcFiber,
      sugarG: calcSugar,
    };

    if (destination === 'plan' && draft.mode !== 'edit' && onAddToPlan) {
      await onAddToPlan({ ...basePayload, planDate });
      return;
    }
    await onConfirm(basePayload);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.meals.portionModalTitle}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#111B15] rounded-t-3xl sm:rounded-3xl border border-[#1C2921]/10 dark:border-white/10 shadow-xl overflow-hidden nm-safe-bottom">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1C2921]/8 dark:border-white/10">
          <h2 className="text-base font-semibold text-[#1C2921] dark:text-[#EDF4EF]">{t.meals.portionModalTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.cancel}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-[#5A695F] dark:text-[#9EB3A5] hover:bg-[#F2EFE7] dark:hover:bg-[#18251D] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[85vh] overflow-y-auto">
          <div className="flex items-center gap-3.5">
            <FoodImage
              src={draft.imageUrl}
              imageKey={draft.imageKey}
              mealType={mealType}
              alt={title}
              className="w-16 h-16 rounded-2xl shrink-0"
            />
            <div className="min-w-0">
              <p className="font-semibold text-[#18241C] dark:text-[#EEF5F0] truncate">{title}</p>
              <p className="text-xs text-[#5A695F] dark:text-[#9EB3A5] tabular-nums mt-0.5">
                {Math.round(draft.baseCalories)} {t.common.kcal} · {draft.baseGrams} {t.common.grams}
              </p>
            </div>
          </div>

          {draft.mode === 'create' && onAddToPlan && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#5A695F] dark:text-[#9EB3A5]">
                {t.meals.logDestination}
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-[#F2EFE7] dark:bg-[#18251D] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setDestination('log')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    destination === 'log'
                      ? 'bg-[#234E36] dark:bg-[#3EA368] text-white'
                      : 'text-[#5A695F] dark:text-[#9EB3A5]'
                  }`}
                >
                  {t.meals.addToDiaryTab}
                </button>
                <button
                  type="button"
                  onClick={() => setDestination('plan')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    destination === 'plan'
                      ? 'bg-[#234E36] dark:bg-[#3EA368] text-white'
                      : 'text-[#5A695F] dark:text-[#9EB3A5]'
                  }`}
                >
                  {t.meals.addToPlannerTab}
                </button>
              </div>
              {destination === 'plan' && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="plan-target-date" className="text-xs text-[#5A695F] dark:text-[#9EB3A5]">
                    {t.meals.targetDate}
                  </label>
                  <input
                    id="plan-target-date"
                    type="date"
                    value={planDate}
                    onChange={(e) => e.target.value && setPlanDate(e.target.value)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#18241C]/12 dark:border-white/15 bg-[#FAF8F4] dark:bg-[#18251D] text-xs font-semibold text-[#18241C] dark:text-[#EEF5F0] tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#5A695F] dark:text-[#9EB3A5] mb-2">
              {t.meals.mealSlot}
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 bg-[#F2EFE7] dark:bg-[#18251D] p-1 rounded-xl">
              {mealOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMealType(opt.value)}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    mealType === opt.value
                      ? 'bg-[#234E36] dark:bg-[#3EA368] text-white'
                      : 'text-[#5A695F] dark:text-[#9EB3A5] hover:text-[#18241C] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="portion-grams-input" className="text-xs font-medium text-[#5A695F] dark:text-[#9EB3A5]">
                {t.meals.quantityGrams}
              </label>
              <span className="text-xs text-[#5A695F] dark:text-[#9EB3A5] tabular-nums">
                {servingsCount} {t.meals.servings}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGrams((g) => Math.max(10, g - 25))}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#18241C]/12 dark:border-white/15 text-[#18241C] dark:text-[#EEF5F0] font-semibold hover:bg-[#F2EFE7] dark:hover:bg-[#18251D] cursor-pointer"
              >
                -25
              </button>
              <input
                id="portion-grams-input"
                type="number"
                min={1}
                max={5000}
                value={grams}
                onChange={(e) => setGrams(Math.max(1, Number(e.target.value) || 1))}
                className="flex-1 min-h-[44px] text-center font-semibold text-[#18241C] dark:text-[#EEF5F0] bg-[#FAF8F4] dark:bg-[#18251D] border border-[#18241C]/12 dark:border-white/15 rounded-xl px-3 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#234E36] dark:focus:ring-[#3EA368]"
              />
              <button
                type="button"
                onClick={() => setGrams((g) => Math.min(5000, g + 25))}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-[#18241C]/12 dark:border-white/15 text-[#18241C] dark:text-[#EEF5F0] font-semibold hover:bg-[#F2EFE7] dark:hover:bg-[#18251D] cursor-pointer"
              >
                +25
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-[#1C2921]/10 dark:border-white/10 divide-x rtl:divide-x-reverse divide-[#1C2921]/8 dark:divide-white/10 py-3 text-center">
            <div className="px-2">
              <p className="text-[11px] text-[#5A695F] dark:text-[#9EB3A5]">{t.common.calories}</p>
              <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] tabular-nums mt-0.5">{calcCalories}</p>
            </div>
            <div className="px-2">
              <p className="text-[11px] text-[#2563EB] dark:text-blue-400">{t.common.protein}</p>
              <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] tabular-nums mt-0.5">{calcProtein}g</p>
            </div>
            <div className="px-2">
              <p className="text-[11px] text-[#D97706] dark:text-amber-400">{t.common.carbs}</p>
              <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] tabular-nums mt-0.5">{calcCarbs}g</p>
            </div>
            <div className="px-2">
              <p className="text-[11px] text-[#7C3AED] dark:text-violet-400">{t.common.fats}</p>
              <p className="text-base font-bold text-[#1C2921] dark:text-[#EEF5F0] tabular-nums mt-0.5">{calcFats}g</p>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-2xl border border-[#1C2921]/12 dark:border-white/15 text-sm font-medium text-[#1C2921] dark:text-[#EEF5F0] hover:bg-[#F2EFE7] dark:hover:bg-[#18251D] transition-colors cursor-pointer"
            >
              {t.common.cancel}
            </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#243D2D] hover:bg-[#1A2D21] dark:bg-[#45B874] dark:hover:bg-[#56C984] disabled:opacity-60 text-white dark:text-[#07140D] text-sm font-semibold transition-colors cursor-pointer"
              >
              {submitting
                ? t.common.saving
                : draft.mode === 'edit'
                  ? t.meals.confirmUpdate
                  : destination === 'plan'
                    ? t.planner.addPlannedMeal
                    : t.meals.confirmAdd}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
