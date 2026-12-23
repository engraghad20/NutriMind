import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Clock,
  Edit3,
  Heart,
  Plus,
  Search,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { localTodayIso } from '../lib/date';
import {
  CURATED_CATEGORY_META,
  type CuratedCategory,
  type CuratedMeal,
} from '../data/curatedMeals';
import { useCuratedRecipes } from '../lib/recipesApi';
import { FoodImage } from '../components/FoodImage';
import { AddMealModal, type MealModalDraft, type MealType } from '../components/AddMealModal';
import { RecipeDetailModal } from '../components/RecipeDetailModal';
import { EncyclopediaTableModal } from '../components/EncyclopediaTableModal';
import { PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { NutritionHubNav } from '../components/HubNavigation';

interface MealEntry {
  id: number;
  logDate: string;
  mealType: MealType;
  foodId: number | null;
  productBarcode: string | null;
  titleEn: string;
  titleAr: string;
  quantityGrams: number;
  servingsCount: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
  imageUrl?: string | null;
  imageKey: string;
  sourceType: string;
}

interface FoodRecord {
  id: number;
  nameEn: string;
  nameAr: string;
  servingGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g: number;
  sugarPer100g: number;
  imageKey: string;
}

export function MealsPage({
  initialDate,
  initialMealType,
  onNavigate,
}: {
  initialDate?: string;
  initialMealType?: MealType;
  onNavigate?: (path: string) => void;
}) {
  const { lang, t, showToast } = useApp();
  const curatedCoreMeals = useCuratedRecipes();
  const [extendedRecipes, setExtendedRecipes] = useState<CuratedMeal[]>([]);
  const curatedMeals = useMemo(() => {
    const map = new Map<string, CuratedMeal>();
    for (const m of curatedCoreMeals) map.set(m.id, m);
    for (const m of extendedRecipes) map.set(m.id, m);
    return Array.from(map.values());
  }, [curatedCoreMeals, extendedRecipes]);
  const [date, setDate] = useState(initialDate || localTodayIso());
  const [workspaceTab, setWorkspaceTab] = useState<'diary' | 'recipes'>('diary');
  const [activeSlot, setActiveSlot] = useState<MealType>(initialMealType || 'breakfast');
  const [entries, setEntries] = useState<MealEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [curatedCategory, setCuratedCategory] = useState<CuratedCategory>(
    initialMealType === 'drink' ? 'juice' : initialMealType || 'breakfast'
  );
  const [curatedSearch, setCuratedSearch] = useState('');
  const [curatedFilter, setCuratedFilter] = useState<
    'all' | 'favorites' | 'high_protein' | 'high_fiber' | 'light' | 'quick'
  >('all');
  const [favoriteRecipeIds, setFavoriteRecipeIds] = useState<string[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<CuratedMeal | null>(null);
  const [encyclopediaOpen, setEncyclopediaOpen] = useState(false);
  const [loggingRecipe, setLoggingRecipe] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'search' | 'favorites' | 'recent' | 'manual'>(
    'search'
  );
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [recentItems, setRecentItems] = useState<MealEntry[]>([]);
  const [searching, setSearching] = useState(false);

  const [modalDraft, setModalDraft] = useState<MealModalDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [manualName, setManualName] = useState('');
  const [manualGrams, setManualGrams] = useState(150);
  const [manualKcal, setManualKcal] = useState(250);
  const [manualProt, setManualProt] = useState(15);
  const [manualCarbs, setManualCarbs] = useState(25);
  const [manualFats, setManualFats] = useState(8);

  const loadMeals = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<{ entries: MealEntry[] }>(`/api/meals?date=${date}`);
      setEntries(res.entries);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load meals';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [date, showToast]);

  useEffect(() => {
    loadMeals();
  }, [loadMeals]);

  useEffect(() => {
    apiFetch<{ recipeIds: string[] }>('/api/recipes/favorites')
      .then((res) => setFavoriteRecipeIds(res.recipeIds))
      .catch(() => {});
    apiFetch<{ recipes: CuratedMeal[] }>('/api/recipes/catalog-extended')
      .then((res) => {
        if (Array.isArray(res.recipes)) {
          setExtendedRecipes(
            res.recipes.map((r) => ({
              ...r,
              imageUrl: r.imageUrl ?? '',
              imageThumbUrl: r.imageThumbUrl ?? r.imageUrl ?? '',
              imageStatus:
                r.imageUrl && (r.imageStatus === 'ready' || (r.imageStatus as string) === 'completed')
                  ? 'ready'
                  : 'pending',
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const toggleRecipeFavorite = async (recipeId: string) => {
    try {
      const res = await apiFetch<{ isFavorite: boolean; recipeId: string }>(
        '/api/recipes/favorites/toggle',
        {
          method: 'POST',
          body: JSON.stringify({ recipeId }),
        }
      );
      setFavoriteRecipeIds((prev) =>
        res.isFavorite ? [...new Set([...prev, recipeId])] : prev.filter((id) => id !== recipeId)
      );
    } catch {
      showToast(lang === 'ar' ? 'تعذر تحديث المفضلة.' : 'Unable to update favorite.', 'error');
    }
  };

  useEffect(() => {
    if (!pickerOpen) return;
    let active = true;
    setSearching(true);
    (async () => {
      try {
        if (pickerTab === 'recent') {
          const r = await apiFetch<{ recent: MealEntry[] }>('/api/foods/recent');
          if (active) setRecentItems(r.recent);
        } else if (pickerTab === 'search' || pickerTab === 'favorites') {
          const fav = pickerTab === 'favorites' ? '&favoritesOnly=true' : '';
          const f = await apiFetch<{ foods: FoodRecord[] }>(
            `/api/foods?q=${encodeURIComponent(query)}${fav}`
          );
          if (active) setFoods(f.foods);
        }
      } catch {
        // handled silently
      } finally {
        if (active) setSearching(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [pickerOpen, pickerTab, query]);

  const filteredCuratedMeals = useMemo(() => {
    const q = curatedSearch.trim().toLowerCase();
    return curatedMeals.filter((m) => {
      if (m.category !== curatedCategory) return false;
      if (curatedFilter === 'favorites' && !favoriteRecipeIds.includes(m.id)) return false;
      if (curatedFilter === 'high_protein' && m.proteinG < 25) return false;
      if (curatedFilter === 'high_fiber' && m.fiberG < 5) return false;
      if (curatedFilter === 'light' && m.calories > 400) return false;
      if (curatedFilter === 'quick' && m.prepMinutes + m.cookMinutes > 15) return false;
      if (!q) return true;
      return (
        m.titleAr.toLowerCase().includes(q) ||
        m.titleEn.toLowerCase().includes(q) ||
        m.ingredientsAr.some((i) => i.toLowerCase().includes(q)) ||
        m.ingredientsEn.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [curatedMeals, curatedCategory, curatedFilter, favoriteRecipeIds, curatedSearch]);

  const activeCategoryMeta = CURATED_CATEGORY_META.find((c) => c.id === curatedCategory)!;

  const handleLogCuratedMeal = async (meal: CuratedMeal) => {
    setLoggingRecipe(true);
    try {
      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          logDate: date,
          mealType: meal.diaryMealType,
          recipeId: meal.id,
          titleEn: meal.titleEn,
          titleAr: meal.titleAr,
          quantityGrams: meal.servingGrams,
          servingsCount: 1,
          calories: meal.calories,
          proteinG: meal.proteinG,
          carbsG: meal.carbsG,
          fatsG: meal.fatsG,
          fiberG: meal.fiberG,
          sugarG: meal.sugarG,
          imageUrl: meal.imageUrl || undefined,
          imageKey: meal.imageKey ?? undefined,
          sourceType: 'library',
        }),
      });
      setSelectedRecipe(null);
      showToast(t.meals.addedSuccess);
      await loadMeals();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to log meal', 'error');
    } finally {
      setLoggingRecipe(false);
    }
  };

  const handlePlanCuratedMeal = async (meal: CuratedMeal, planDate: string, mealType: MealType) => {
    setLoggingRecipe(true);
    try {
      await apiFetch('/api/planner', {
        method: 'POST',
        body: JSON.stringify({
          planDate,
          mealType,
          recipeId: meal.id,
          titleEn: meal.titleEn,
          titleAr: meal.titleAr,
          quantityGrams: meal.servingGrams,
          calories: meal.calories,
          proteinG: meal.proteinG,
          carbsG: meal.carbsG,
          fatsG: meal.fatsG,
          imageUrl: meal.imageUrl || undefined,
          imageKey: meal.imageKey ?? undefined,
        }),
      });
      setSelectedRecipe(null);
      showToast(t.meals.addedToPlanSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add to planner', 'error');
    } finally {
      setLoggingRecipe(false);
    }
  };

  const openFoodDraft = (food: FoodRecord) => {
    setModalDraft({
      mode: 'create',
      mealType: activeSlot,
      logDate: date,
      foodId: food.id,
      titleEn: food.nameEn,
      titleAr: food.nameAr,
      baseGrams: 100,
      baseCalories: food.caloriesPer100g,
      baseProteinG: food.proteinPer100g,
      baseCarbsG: food.carbsPer100g,
      baseFatsG: food.fatsPer100g,
      baseFiberG: food.fiberPer100g,
      baseSugarG: food.sugarPer100g,
      quantityGrams: food.servingGrams || 100,
      imageKey: food.imageKey,
      sourceType: 'library',
    });
  };

  const openEditDraft = (entry: MealEntry) => {
    setModalDraft({
      mode: 'edit',
      entryId: entry.id,
      mealType: entry.mealType,
      logDate: entry.logDate,
      foodId: entry.foodId,
      productBarcode: entry.productBarcode,
      titleEn: entry.titleEn,
      titleAr: entry.titleAr,
      baseGrams: entry.quantityGrams || 100,
      baseCalories: entry.calories,
      baseProteinG: entry.proteinG,
      baseCarbsG: entry.carbsG,
      baseFatsG: entry.fatsG,
      baseFiberG: entry.fiberG,
      baseSugarG: entry.sugarG,
      quantityGrams: entry.quantityGrams || 100,
      imageUrl: entry.imageUrl ?? undefined,
      imageKey: entry.imageKey,
    });
  };

  const handleConfirmModal = async (payload: {
    mealType: MealType;
    quantityGrams: number;
    servingsCount: number;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    fiberG: number;
    sugarG: number;
  }) => {
    if (!modalDraft) return;
    setSubmitting(true);
    try {
      if (modalDraft.mode === 'edit' && modalDraft.entryId) {
        await apiFetch(`/api/meals/${modalDraft.entryId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/meals', {
          method: 'POST',
          body: JSON.stringify({
            logDate: modalDraft.logDate,
            mealType: payload.mealType,
            foodId: modalDraft.foodId ?? null,
            productBarcode: modalDraft.productBarcode ?? null,
            titleEn: modalDraft.titleEn,
            titleAr: modalDraft.titleAr,
            quantityGrams: payload.quantityGrams,
            servingsCount: payload.servingsCount,
            calories: payload.calories,
            proteinG: payload.proteinG,
            carbsG: payload.carbsG,
            fatsG: payload.fatsG,
            fiberG: payload.fiberG,
            sugarG: payload.sugarG,
            recipeId: modalDraft.recipeId ?? undefined,
            imageUrl: modalDraft.imageUrl ?? undefined,
            imageKey: modalDraft.imageKey || `meal_${payload.mealType}`,
            sourceType: modalDraft.sourceType || 'library',
          }),
        });
      }
      setModalDraft(null);
      setPickerOpen(false);
      showToast(t.meals.addedSuccess);
      await loadMeals();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save meal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToPlanModal = async (payload: {
    planDate: string;
    mealType: MealType;
    quantityGrams: number;
    servingsCount: number;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  }) => {
    if (!modalDraft) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/planner', {
        method: 'POST',
        body: JSON.stringify({
          planDate: payload.planDate,
          mealType: payload.mealType,
          foodId: modalDraft.foodId ?? null,
          recipeId: modalDraft.recipeId ?? undefined,
          titleEn: modalDraft.titleEn,
          titleAr: modalDraft.titleAr,
          quantityGrams: payload.quantityGrams,
          calories: payload.calories,
          proteinG: payload.proteinG,
          carbsG: payload.carbsG,
          fatsG: payload.fatsG,
          imageUrl: modalDraft.imageUrl ?? undefined,
          imageKey: modalDraft.imageKey || `meal_${payload.mealType}`,
        }),
      });
      setModalDraft(null);
      setPickerOpen(false);
      showToast(t.meals.addedToPlanSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to plan meal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          logDate: date,
          mealType: activeSlot,
          titleEn: manualName.trim(),
          titleAr: manualName.trim(),
          quantityGrams: manualGrams,
          servingsCount: 1,
          calories: manualKcal,
          proteinG: manualProt,
          carbsG: manualCarbs,
          fatsG: manualFats,
          imageKey: `meal_${activeSlot}`,
          sourceType: 'manual',
        }),
      });
      setManualName('');
      setPickerOpen(false);
      showToast(t.meals.addedSuccess);
      await loadMeals();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add meal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/meals/${id}`, { method: 'DELETE' });
      showToast(t.meals.deleteSuccess, 'info');
      await loadMeals();
    } catch {
      showToast('Unable to delete item', 'error');
    }
  };

  const slotList: Array<{ key: MealType; label: string }> = [
    { key: 'breakfast', label: t.common.breakfast },
    { key: 'lunch', label: t.common.lunch },
    { key: 'dinner', label: t.common.dinner },
    { key: 'snack', label: t.common.snack },
    { key: 'drink', label: t.common.drink },
  ];

  const dayTotals = entries.reduce(
    (acc, e) => {
      acc.kcal += e.calories;
      acc.p += e.proteinG;
      acc.c += e.carbsG;
      acc.f += e.fatsG;
      return acc;
    },
    { kcal: 0, p: 0, c: 0, f: 0 }
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={lang === 'ar' ? 'سجل الطعام والوصفات' : 'Food Diary & Culinary Library'}
        title={t.meals.title}
        subtitle={t.meals.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Log date"
              className="min-h-[42px] px-3 rounded-2xl bg-white dark:bg-[#111B15] border border-[#1C2921]/12 dark:border-white/12 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF] nm-mono"
            />
            <button
              type="button"
              onClick={() => {
                setWorkspaceTab('diary');
                setPickerOpen((v) => !v);
              }}
              className="min-h-[42px] px-4 rounded-2xl bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] dark:hover:bg-[#7DD19F] text-white dark:text-[#08120E] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t.meals.addFoodBtn}</span>
            </button>
          </div>
        }
      />

      <NutritionHubNav activePath="/meals" onNavigate={onNavigate} />

      {/* Focused View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={workspaceTab}
          onChange={setWorkspaceTab}
          options={[
            {
              id: 'diary',
              label: `${lang === 'ar' ? 'سجل اليوم' : "Today's Diary"} (${entries.length})`,
            },
            {
              id: 'recipes',
              label: lang === 'ar' ? 'مكتبة ٩٠ وصفة' : '90 Curated Recipes',
            },
          ]}
        />

        <button
          type="button"
          onClick={() => setEncyclopediaOpen(true)}
          className="min-h-[38px] px-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold text-[#102D22] dark:text-[#A9C98D] hover:underline cursor-pointer"
        >
          <BookOpenCheck className="w-3.5 h-3.5" />
          <span>
            {lang === 'ar'
              ? 'الجدول الغذائي والمراجع (٩٠)'
              : 'Nutrition Table & References (90)'}
          </span>
        </button>
      </div>

      {workspaceTab === 'diary' && (
        <>
          {/* Summary Strip */}
          <SectionCard elevated className="grid grid-cols-2 sm:grid-cols-4 text-center overflow-hidden">
            <div className="p-4 border-b sm:border-b-0 border-e border-[#E9EAE3] dark:border-white/8">
              <p className="text-xs font-medium text-[#5B655D] dark:text-[#9CB0A3]">{t.common.calories}</p>
              <p className="text-xl font-bold text-[#202923] dark:text-[#EEF3EF] nm-num mt-0.5">
                {Math.round(dayTotals.kcal)}
              </p>
            </div>
            <div className="p-4 border-b sm:border-b-0 sm:border-e border-[#E9EAE3] dark:border-white/8">
              <p className="text-xs font-semibold text-[#102D22] dark:text-[#A9C98D]">{t.common.protein}</p>
              <p className="text-xl font-bold text-[#202923] dark:text-[#EEF3EF] nm-num mt-0.5">
                {Math.round(dayTotals.p)}g
              </p>
            </div>
            <div className="p-4 border-e border-[#E9EAE3] dark:border-white/8">
              <p className="text-xs font-semibold text-[#245B43] dark:text-[#66C48C]">{t.common.carbs}</p>
              <p className="text-xl font-bold text-[#202923] dark:text-[#EEF3EF] nm-num mt-0.5">
                {Math.round(dayTotals.c)}g
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-semibold text-[#5A7D43] dark:text-[#A9C98D]">{t.common.fats}</p>
              <p className="text-xl font-bold text-[#202923] dark:text-[#EEF3EF] nm-num mt-0.5">
                {Math.round(dayTotals.f)}g
              </p>
            </div>
          </SectionCard>

          {/* Quick Add Picker Drawer */}
          {pickerOpen && (
            <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5 bg-[#F2EFE8] dark:bg-[#16241B] p-1 rounded-xl">
                  {slotList.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setActiveSlot(s.key)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        activeSlot === s.key
                          ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                          : 'text-[#4F5F54] dark:text-[#A4B7AA]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'search', label: t.common.search.replace('...', '') },
                      { id: 'favorites', label: t.library.favoritesOnly },
                      { id: 'recent', label: lang === 'ar' ? 'الأخيرة' : 'Recent' },
                      { id: 'manual', label: t.meals.customFoodBtn },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPickerTab(tab.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        pickerTab === tab.id
                          ? 'border-[#1F4731] dark:border-[#45B874] bg-[#EEF4EC] dark:bg-[#18291E] text-[#1F4731] dark:text-[#7BC47F]'
                          : 'border-[#16211A]/10 dark:border-white/10 text-[#4F5F54] dark:text-[#A4B7AA]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {pickerTab === 'manual' ? (
                <form
                  onSubmit={handleManualSubmit}
                  className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-2"
                >
                  <div className="col-span-2 sm:col-span-2">
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {lang === 'ar' ? 'اسم الوجبة' : 'Meal Name'}
                    </label>
                    <input
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder={lang === 'ar' ? 'مثال: سلطة تونة' : 'e.g. Tuna Salad'}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {t.common.grams}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={manualGrams}
                      onChange={(e) => setManualGrams(Number(e.target.value) || 100)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {t.common.calories}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={manualKcal}
                      onChange={(e) => setManualKcal(Number(e.target.value) || 0)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {t.common.protein} (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualProt}
                      onChange={(e) => setManualProt(Number(e.target.value) || 0)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[42px] rounded-xl bg-[#1F4731] dark:bg-[#45B874] hover:bg-[#173524] text-white dark:text-[#07140D] text-xs font-semibold cursor-pointer"
                    >
                      {t.common.addMeal}
                    </button>
                  </div>
                  <div className="col-span-1">
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {t.common.carbs} (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualCarbs}
                      onChange={(e) => setManualCarbs(Number(e.target.value) || 0)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                    />
                  </div>
                  <div className="col-span-1">
                    <label className="block text-xs text-[#4F5F54] dark:text-[#A4B7AA] mb-1">
                      {t.common.fats} (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualFats}
                      onChange={(e) => setManualFats(Number(e.target.value) || 0)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                    />
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  {pickerTab !== 'recent' && (
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#6B7A70] dark:text-[#869B8E] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t.common.search}
                        className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm focus:outline-none focus:ring-2 focus:ring-[#1F4731] dark:focus:ring-[#45B874]"
                      />
                    </div>
                  )}

                  {searching ? (
                    <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] py-3">
                      {t.common.loading}
                    </p>
                  ) : pickerTab === 'recent' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
                      {recentItems.length === 0 ? (
                        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] py-3">
                          {t.common.noData}
                        </p>
                      ) : (
                        recentItems.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() =>
                              setModalDraft({
                                mode: 'create',
                                mealType: activeSlot,
                                logDate: date,
                                foodId: r.foodId,
                                productBarcode: r.productBarcode,
                                titleEn: r.titleEn,
                                titleAr: r.titleAr,
                                baseGrams: r.quantityGrams || 100,
                                baseCalories: r.calories,
                                baseProteinG: r.proteinG,
                                baseCarbsG: r.carbsG,
                                baseFatsG: r.fatsG,
                                quantityGrams: r.quantityGrams || 100,
                                imageUrl: r.imageUrl ?? undefined,
                                imageKey: r.imageKey,
                                sourceType: 'library',
                              })
                            }
                            className="flex items-center justify-between p-3 rounded-xl border border-[#16211A]/8 dark:border-white/10 hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] text-start cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                                {lang === 'ar' ? r.titleAr : r.titleEn}
                              </p>
                              <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                                {Math.round(r.calories)} {t.common.kcal} · {r.quantityGrams}{' '}
                                {t.common.grams}
                              </p>
                            </div>
                            <Plus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F] shrink-0" />
                          </button>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
                      {foods.length === 0 ? (
                        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] py-3">
                          {t.library.emptyLibrary}
                        </p>
                      ) : (
                        foods.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => openFoodDraft(f)}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#16211A]/8 dark:border-white/10 hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] text-start cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FoodImage
                                imageKey={f.imageKey}
                                alt={lang === 'ar' ? f.nameAr : f.nameEn}
                                className="w-11 h-11 rounded-xl shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                                  {lang === 'ar' ? f.nameAr : f.nameEn}
                                </p>
                                <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                                  {Math.round(f.caloriesPer100g)} {t.common.kcal} / 100
                                  {t.common.grams}
                                </p>
                              </div>
                            </div>
                            <Plus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F] shrink-0" />
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5 Daily Meal & Drink Log Sections */}
          {loadError && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadMeals}
                className="px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                {t.common.retry}
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className={`h-36 rounded-2xl nm-skeleton border border-[#16211A]/6 dark:border-white/8 ${
                    i === 5 ? 'lg:col-span-2' : ''
                  }`}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {slotList.map((slot) => {
                const list = entries.filter((e) => e.mealType === slot.key);
                const totalKcal = Math.round(list.reduce((s, e) => s + e.calories, 0));
                const sharePct =
                  dayTotals.kcal > 0 ? Math.round((totalKcal / dayTotals.kcal) * 100) : 0;

                return (
                  <section
                    key={slot.key}
                    className={`bg-white dark:bg-[#0E1A15] rounded-3xl border border-[#E9EAE3] dark:border-white/10 overflow-hidden flex flex-col justify-between nm-card-3d ${
                      slot.key === 'drink' ? 'lg:col-span-2' : ''
                    }`}
                  >
                    <div className="px-5 py-4 border-b border-[#E9EAE3] dark:border-white/10 flex items-center justify-between bg-[#F8F7F1] dark:bg-[#13231C]">
                      <div>
                        <h2 className="text-base font-semibold text-[#202923] dark:text-[#EEF3EF]">
                          {slot.label}
                        </h2>
                        <p className="text-xs text-[#5B655D] dark:text-[#9CB0A3] nm-num">
                          {totalKcal} {t.common.kcal}
                          {dayTotals.kcal > 0 ? ` · ${sharePct}%` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSlot(slot.key);
                          setPickerOpen(true);
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#DCEBDD] dark:bg-[#162C22] hover:bg-[#102D22] dark:hover:bg-[#66C48C] text-[#102D22] dark:text-[#A9C98D] hover:text-white dark:hover:text-[#08120E] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t.common.add}</span>
                      </button>
                    </div>

                    {list.length === 0 ? (
                      <div className="p-5 flex items-center gap-3 text-xs text-[#6B7A70] dark:text-[#869B8E]">
                        <Utensils className="w-4 h-4 opacity-60" />
                        <span>{t.meals.emptyMeal}</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#16211A]/6 dark:divide-white/8">
                        {list.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 hover:bg-[#FAF8F4]/70 dark:hover:bg-[#16241B]/70 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <FoodImage
                                src={item.imageUrl}
                                imageKey={item.imageKey}
                                mealType={item.mealType}
                                alt={lang === 'ar' ? item.titleAr : item.titleEn}
                                eager
                                className="w-11 h-11 rounded-xl shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF] truncate">
                                  {lang === 'ar' ? item.titleAr : item.titleEn}
                                </p>
                                <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num mt-0.5">
                                  {item.quantityGrams} {t.common.grams} · P {item.proteinG}g · C{' '}
                                  {item.carbsG}g · F {item.fatsG}g
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 ms-auto">
                              <span className="text-xs sm:text-sm font-bold text-[#16211A] dark:text-[#EDF4EF] nm-num me-1">
                                {Math.round(item.calories)} {t.common.kcal}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditDraft(item)}
                                aria-label={t.common.edit}
                                className="min-h-[36px] min-w-[36px] rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#EFECE3] dark:hover:bg-[#1D2D23] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                aria-label={t.common.delete}
                                className="min-h-[36px] min-w-[36px] rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* 75-Recipe Curated Directory */}
      {workspaceTab === 'recipes' && (
        <section className="space-y-6">
          <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/9 dark:border-white/10 p-5 sm:p-7 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#245B43] dark:text-[#A9C98D]">
                  <BookOpen className="w-4 h-4" />
                  <span>
                    {lang === 'ar'
                      ? 'موسوعة الوجبات الصحية والعصائر (٩٠ وصفة)'
                      : 'Healthy Meals & Juices Encyclopedia (90)'}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                  {lang === 'ar'
                    ? 'اضغط على أي وجبة لعرض القيم الغذائية والمكونات أو تسجيلها فورًا'
                    : 'Tap any recipe for full nutrition facts, ingredients, or 1-tap meal logging'}
                </h2>
                <p className="text-xs sm:text-sm text-[#4F5F54] dark:text-[#A4B7AA]">
                  {lang === 'ar' ? activeCategoryMeta.descAr : activeCategoryMeta.descEn}
                </p>
              </div>

              <div className="relative w-full lg:w-72 shrink-0">
                <Search className="w-4 h-4 text-[#6B7A70] dark:text-[#869B8E] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={curatedSearch}
                  onChange={(e) => setCuratedSearch(e.target.value)}
                  placeholder={
                    lang === 'ar' ? 'ابحث باسم الوصفة أو المكوّن...' : 'Search recipe or ingredient...'
                  }
                  className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm focus:outline-none focus:ring-2 focus:ring-[#243D2D] dark:focus:ring-[#45B874]"
                />
              </div>
            </div>

            {/* Category Switcher — Editorial Underline Strip */}
            <div className="flex items-center gap-6 overflow-x-auto no-scrollbar border-b border-[#1C2921]/10 dark:border-white/10">
              {CURATED_CATEGORY_META.map((cat) => {
                const active = curatedCategory === cat.id;
                const count = curatedMeals.filter((m) => m.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCuratedCategory(cat.id);
                      setCuratedSearch('');
                    }}
                    className={`relative pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'text-[#243D2D] dark:text-[#EDF4EF]'
                        : 'text-[#6B7A70] dark:text-[#869B8E] hover:text-[#1C2921] dark:hover:text-[#EDF4EF]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{lang === 'ar' ? cat.labelAr : cat.labelEn}</span>
                      <span className="opacity-70 text-[11px] nm-num">({count})</span>
                    </span>
                    {active && (
                      <span className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#243D2D] dark:bg-[#45B874]" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Filter Strip */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'favorites', ar: 'المفضلة', en: 'Favorites' },
                  { id: 'high_protein', ar: 'بروتين عالٍ (+25g)', en: 'High Protein (25g+)' },
                  { id: 'high_fiber', ar: 'ألياف عالية (+5g)', en: 'High Fiber (5g+)' },
                  { id: 'light', ar: 'خفيف (≤400 سعرة)', en: 'Light (≤400 kcal)' },
                  { id: 'quick', ar: 'سريع (≤15 د)', en: 'Quick (≤15m)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCuratedFilter(f.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    curatedFilter === f.id
                      ? 'bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] border-transparent'
                      : 'bg-[#F8F7F1] dark:bg-[#13231C] border-[#E9EAE3] dark:border-white/10 text-[#4E5951] dark:text-[#A9BBB0]'
                  }`}
                >
                  {lang === 'ar' ? f.ar : f.en}
                </button>
              ))}
            </div>
          </div>

          {/* Recipes Grid — Clean Direct Gallery Cards (No Nested Card-in-Card) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCuratedMeals.map((meal) => {
              const isFav = favoriteRecipeIds.includes(meal.id);
              return (
                <div
                  key={meal.id}
                  className="relative rounded-3xl border border-[#1C2921]/9 dark:border-white/10 bg-white dark:bg-[#111B15] overflow-hidden flex flex-col justify-between group hover:border-[#3D7148]/40 dark:hover:border-[#45B874]/40 nm-card-3d"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleRecipeFavorite(meal.id);
                    }}
                    aria-label={lang === 'ar' ? 'حفظ بالمفضلة' : 'Toggle favorite'}
                    className="absolute top-3 end-3 z-20 w-9 h-9 rounded-full bg-white/90 dark:bg-[#111B15]/90 backdrop-blur-md flex items-center justify-center border border-[#1C2921]/10 dark:border-white/15 cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isFav ? 'text-rose-500 fill-rose-500' : 'text-[#4F5F54] dark:text-[#A4B7AA]'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedRecipe(meal)}
                    className="text-start flex-1 flex flex-col cursor-pointer"
                  >
                    <div className="h-44 w-full bg-[#EFECE3] dark:bg-[#1B2B21] overflow-hidden">
                      <FoodImage
                        src={meal.imageUrl}
                        thumbSrc={meal.imageThumbUrl}
                        width={meal.imageWidth}
                        height={meal.imageHeight}
                        imageKey={meal.imageKey}
                        imageStatus={meal.imageStatus}
                        category={meal.category}
                        alt={lang === 'ar' ? meal.titleAr : meal.titleEn}
                        className="w-full h-full"
                        imgClassName="group-hover:scale-103 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4 sm:p-5 space-y-2 flex-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7A70] dark:text-[#869B8E] nm-num">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#3D7148] dark:text-[#A8C98C]" />
                          {meal.prepMinutes} {lang === 'ar' ? 'د' : 'min'} ·{' '}
                          {lang === 'ar' ? meal.servingAr : meal.servingEn}
                        </span>
                        <span className="font-bold text-[#243D2D] dark:text-[#A8C98C]">
                          {meal.calories} {t.common.kcal}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] leading-snug group-hover:text-[#3D7148] dark:group-hover:text-[#A8C98C] transition-colors">
                        {lang === 'ar' ? meal.titleAr : meal.titleEn}
                      </h3>
                      <p className="text-xs text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed line-clamp-2">
                        {lang === 'ar' ? meal.taglineAr : meal.taglineEn}
                      </p>
                    </div>
                  </button>

                  <div className="px-4 sm:px-5 py-3 border-t border-[#1C2921]/8 dark:border-white/10 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#4F5F54] dark:text-[#A4B7AA] nm-num">
                      P {meal.proteinG}g · C {meal.carbsG}g · F {meal.fatsG}g
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedRecipe(meal)}
                        className="min-h-[38px] px-2 rounded-lg inline-flex items-center text-xs font-semibold text-[#243D2D] dark:text-[#A8C98C] hover:underline cursor-pointer"
                      >
                        {lang === 'ar' ? 'الوصفة' : 'Recipe'}
                      </button>
                      <button
                        type="button"
                        disabled={loggingRecipe}
                        onClick={() => handleLogCuratedMeal(meal)}
                        aria-label={t.common.addMeal}
                        title={t.common.addMeal}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] text-white dark:text-[#08120E] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredCuratedMeals.length === 0 && (
            <p className="text-sm text-[#4F5F54] dark:text-[#A4B7AA] text-center py-6">
              {t.common.noData}
            </p>
          )}
        </section>
      )}

      <AddMealModal
        draft={modalDraft}
        onClose={() => setModalDraft(null)}
        onConfirm={handleConfirmModal}
        onAddToPlan={handleAddToPlanModal}
        submitting={submitting}
      />

      <RecipeDetailModal
        meal={selectedRecipe}
        onClose={() => setSelectedRecipe(null)}
        onAddToLog={handleLogCuratedMeal}
        onAddToPlan={handlePlanCuratedMeal}
        isFavorite={selectedRecipe ? favoriteRecipeIds.includes(selectedRecipe.id) : false}
        onToggleFavorite={toggleRecipeFavorite}
        adding={loggingRecipe}
      />

      <EncyclopediaTableModal
        open={encyclopediaOpen}
        onClose={() => setEncyclopediaOpen(false)}
        onSelectMeal={(meal) => {
          setEncyclopediaOpen(false);
          setSelectedRecipe(meal);
        }}
      />
    </div>
  );
}
