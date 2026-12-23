import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { addDaysLocalIso, localTodayIso } from '../lib/date';
import { loadGroceryChecks, saveGroceryChecks } from '../lib/calcDraft';
import { CURATED_CATEGORY_META, type CuratedCategory, type CuratedMeal } from '../data/curatedMeals';
import { useCuratedRecipes } from '../lib/recipesApi';
import { FoodImage } from '../components/FoodImage';
import { AddMealModal, type MealModalDraft, type MealType } from '../components/AddMealModal';
import { PageHeader } from '../components/ui/WorkspacePrimitives';
import { NutritionHubNav } from '../components/HubNavigation';
import { DualMealPlannerPanel } from '../components/DualMealPlannerPanel';

interface PlanItem {
  id: number;
  planDate: string;
  mealType: MealType;
  foodId: number | null;
  productBarcode: string | null;
  titleEn: string;
  titleAr: string;
  quantityGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  imageUrl?: string | null;
  imageKey: string;
  recipeId?: string | null;
  isLogged: boolean;
  isLocked?: boolean;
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
  imageKey: string;
}

interface GroceryItem {
  titleEn: string;
  titleAr: string;
  totalGrams: number;
  count: number;
}

type GroceryCategoryKey = 'proteins' | 'produce' | 'grains' | 'dairy' | 'other';

function classifyGroceryItem(titleEn: string, titleAr: string): GroceryCategoryKey {
  const txt = `${titleEn} ${titleAr}`.toLowerCase();
  if (
    /chicken|beef|lamb|meat|fish|salmon|tuna|shrimp|egg|turkey|shawarma|kebab|steak|دجاج|لحم|سمك|سلمون|تونة|بيض|تركي|شاورما|كباب|روبيان/.test(
      txt
    )
  ) {
    return 'proteins';
  }
  if (
    /salad|tomato|cucumber|avocado|apple|banana|berry|berries|orange|mango|pomegranate|watermelon|pineapple|dates|lemon|carrot|fattoush|سلطة|طماطم|خيار|أفوكادو|تفاح|موز|توت|فراولة|برتقال|مانجو|رمان|بطيخ|أناناس|تمر|ليمون|جزر|فتوش|خضار/.test(
      txt
    )
  ) {
    return 'produce';
  }
  if (
    /rice|oats|bread|toast|pasta|kabsa|mandi|jareesh|qursan|marqooq|matazeez|sayadiyah|quinoa|chickpea|hummus|foul|lentil|shakshuka|أرز|شوفان|خبز|توست|مكرونة|كبسة|مندي|جريش|قرصان|مرقوق|مطازيز|صيادية|كينوا|حمص|فول|عدس|فشار/.test(
      txt
    )
  ) {
    return 'grains';
  }
  if (
    /milk|yogurt|labneh|halloumi|cheese|juice|smoothie|حليب|زبادي|لبنة|حلوم|جبن|عصير|سموذي|قهوة|شاي/.test(
      txt
    )
  ) {
    return 'dairy';
  }
  return 'other';
}

function getSaturdayWeekStart(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const localDt = new Date(y, m - 1, d);
  const dayOfWeek = localDt.getDay(); // 0 Sun .. 6 Sat
  const deltaToSat = -((dayOfWeek + 1) % 7);
  return addDaysLocalIso(iso, deltaToSat);
}

function getWeekDays(startIso: string, lang: 'ar' | 'en') {
  const days: Array<{ iso: string; dayNum: string; dayShort: string }> = [];
  const locale = lang === 'ar' ? 'ar-SA' : 'en-US';
  for (let i = 0; i < 7; i++) {
    const iso = addDaysLocalIso(startIso, i);
    const [y, m, d] = iso.split('-').map(Number);
    const localDt = new Date(y, m - 1, d);
    days.push({
      iso,
      dayNum: String(localDt.getDate()),
      dayShort: localDt.toLocaleDateString(locale, { weekday: 'short' }),
    });
  }
  return days;
}

export function MealPlannerPage({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
} = {}) {
  const { lang, t, goals, profile, showToast } = useApp();
  const curatedMeals = useCuratedRecipes();
  const [extendedRecipes, setExtendedRecipes] = useState<CuratedMeal[] | null>(null);
  const [plannerMode, setPlannerMode] = useState<'manual' | 'smart'>('manual');
  const [lockingId, setLockingId] = useState<number | null>(null);
  const [swappingId, setSwappingId] = useState<number | null>(null);
  const [regeneratingDay, setRegeneratingDay] = useState(false);
  const todayStr = useMemo(() => localTodayIso(), []);
  const currentWeekStart = useMemo(() => getSaturdayWeekStart(todayStr), [todayStr]);
  const [startDate, setStartDate] = useState(currentWeekStart);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [items, setItems] = useState<PlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pickerSlot, setPickerSlot] = useState<MealType | null>(null);
  const [pickerSource, setPickerSource] = useState<'recipes' | 'foods'>('recipes');
  const [recipeCategory, setRecipeCategory] = useState<'all' | CuratedCategory>('all');
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [foodsLoading, setFoodsLoading] = useState(false);
  const [modalDraft, setModalDraft] = useState<MealModalDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [groceryOpen, setGroceryOpen] = useState(false);
  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>([]);
  const [groceryChecks, setGroceryChecks] = useState<Record<string, boolean>>(() =>
    loadGroceryChecks()
  );

  const weekDays = useMemo(() => getWeekDays(startDate, lang), [startDate, lang]);
  const [copyTargetDate, setCopyTargetDate] = useState<string>(() => addDaysLocalIso(todayStr, 1));
  const [copyingDay, setCopyingDay] = useState(false);

  useEffect(() => {
    const nextOther = weekDays.find((d) => d.iso !== selectedDate)?.iso;
    if (nextOther) {
      setCopyTargetDate((prev) =>
        prev === selectedDate || !weekDays.some((w) => w.iso === prev) ? nextOther : prev
      );
    }
  }, [selectedDate, weekDays]);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<{ items: PlanItem[] }>(
        `/api/planner?startDate=${startDate}&days=7`
      );
      setItems(res.items);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load meal plan';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, showToast]);

  const loadExtendedRecipes = useCallback(async () => {
    try {
      const res = await apiFetch<{ recipes: CuratedMeal[] }>('/api/recipes/catalog-extended');
      if (Array.isArray(res.recipes) && res.recipes.length > 0) {
        setExtendedRecipes(
          res.recipes.map((r) => ({
            ...r,
            imageUrl: r.imageUrl ?? '',
            imageStatus: r.imageUrl ? 'ready' : 'pending',
          }))
        );
      }
    } catch {
      // fall back to curated core catalog
    }
  }, []);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  useEffect(() => {
    loadExtendedRecipes();
  }, [loadExtendedRecipes]);

  useEffect(() => {
    if (!pickerSlot && !groceryOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modalDraft) {
        if (groceryOpen) setGroceryOpen(false);
        else if (pickerSlot) setPickerSlot(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerSlot, groceryOpen, modalDraft]);

  useEffect(() => {
    if (!pickerSlot || pickerSource !== 'foods') return;
    let active = true;
    setFoodsLoading(true);
    (async () => {
      try {
        const res = await apiFetch<{ foods: FoodRecord[] }>(
          `/api/foods?q=${encodeURIComponent(query)}`
        );
        if (active) setFoods(res.foods);
      } catch {
        // ignore
      } finally {
        if (active) setFoodsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [pickerSlot, pickerSource, query]);

  const catalogMeals = extendedRecipes ?? curatedMeals;

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogMeals.filter((m) => {
      if (recipeCategory !== 'all' && m.category !== recipeCategory) return false;
      if (!q) return true;
      return (
        m.titleAr.toLowerCase().includes(q) ||
        m.titleEn.toLowerCase().includes(q) ||
        m.ingredientsAr.some((i) => i.toLowerCase().includes(q)) ||
        m.ingredientsEn.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [catalogMeals, recipeCategory, query]);

  const openGrocery = async () => {
    setGroceryOpen(true);
    try {
      const res = await apiFetch<{ groceryItems: GroceryItem[] }>(
        `/api/planner/grocery?startDate=${startDate}&days=7`
      );
      setGroceryItems(res.groceryItems);
    } catch {
      setGroceryItems([]);
    }
  };

  const toggleGroceryCheck = (key: string) => {
    setGroceryChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveGroceryChecks(next);
      return next;
    });
  };

  const clearCheckedGroceries = () => {
    setGroceryChecks({});
    saveGroceryChecks({});
  };

  const handleCopyGroceryList = async () => {
    const lines = groceryItems.map(
      (g) =>
        `${groceryChecks[g.titleEn] ? '[x]' : '[ ]'} ${lang === 'ar' ? g.titleAr : g.titleEn} — ${g.totalGrams}${t.common.grams} (${g.count}x)`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast(t.planner.copiedList);
    } catch {
      showToast(t.planner.copiedList, 'info');
    }
  };

  const groupedGroceries = useMemo(() => {
    const groups: Record<GroceryCategoryKey, GroceryItem[]> = {
      proteins: [],
      produce: [],
      grains: [],
      dairy: [],
      other: [],
    };
    for (const item of groceryItems) {
      groups[classifyGroceryItem(item.titleEn, item.titleAr)].push(item);
    }
    return groups;
  }, [groceryItems]);

  const handleConfirmPlanItem = async (payload: {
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
          planDate: selectedDate,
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
      setPickerSlot(null);
      showToast({
        title: lang === 'ar' ? 'تمت إضافة الوجبة للخطة! 🥗' : 'Added to meal plan! 🥗',
        message: t.meals.addedToPlanSuccess,
        tone: 'success',
        sound: 'success',
      });
      await loadPlan();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to plan meal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogAsEaten = async (id: number) => {
    try {
      await apiFetch(`/api/planner/${id}/log`, { method: 'POST' });
      showToast(t.meals.addedSuccess);
      await loadPlan();
    } catch {
      showToast('Could not log planned meal', 'error');
    }
  };

  const handleDeletePlanItem = async (id: number) => {
    try {
      await apiFetch(`/api/planner/${id}`, { method: 'DELETE' });
      await loadPlan();
    } catch {
      showToast('Could not remove item', 'error');
    }
  };

  const handleToggleLock = async (item: PlanItem) => {
    setLockingId(item.id);
    try {
      await apiFetch(`/api/planner/${item.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked: !item.isLocked }),
      });
      await loadPlan();
      showToast(
        !item.isLocked
          ? lang === 'ar'
            ? 'تم تثبيت الوجبة ولن تتغير عند إعادة الترتيب.'
            : 'Meal locked—preserved during regeneration.'
          : lang === 'ar'
            ? 'تم إلغاء تثبيت الوجبة.'
            : 'Meal unlocked.'
      );
    } catch {
      showToast(lang === 'ar' ? 'تعذر تحديث حالة التثبيت.' : 'Unable to update lock state.', 'error');
    } finally {
      setLockingId(null);
    }
  };

  const handleReplaceMeal = async (item: PlanItem) => {
    if (item.isLocked || item.isLogged) return;
    setSwappingId(item.id);
    try {
      await apiFetch(`/api/planner/${item.id}/replace`, { method: 'POST' });
      await loadPlan();
      showToast({
        title: lang === 'ar' ? 'تم تبديل الوجبة بنجاح! 🔄' : 'Meal swapped! 🔄',
        message:
          lang === 'ar'
            ? 'اخترنا لك بديلًا مناسبًا ومتنوعًا لسعراتك وحساسياتك.'
            : 'Replaced with a matching allergy-safe alternative.',
        tone: 'success',
        sound: 'success',
      });
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر إيجاد بديل مناسب لهذه الوجبة.'
            : 'No matching replacement found.',
        'error'
      );
    } finally {
      setSwappingId(null);
    }
  };

  const handleRegenerateSelectedDay = async () => {
    setRegeneratingDay(true);
    try {
      const res = await apiFetch<{ createdCount: number; preservedLockedCount: number }>(
        '/api/planner/auto-generate',
        {
          method: 'POST',
          body: JSON.stringify({
            startDate: selectedDate,
            durationDays: 1,
            mealsPerDay: 4,
            includeDessert: true,
            includeDrink: false,
            preferredProteinRotation: true,
          }),
        }
      );
      await loadPlan();
      showToast({
        title: lang === 'ar' ? 'تم تحديث يومك بوجبات متنوعة! ✨' : 'Day regenerated! ✨',
        message:
          lang === 'ar'
            ? `أعدنا ترتيب ${res.createdCount} وجبة ليوم ${selectedDate}${res.preservedLockedCount > 0 ? ` وحفظنا ${res.preservedLockedCount} وجبة مثبتة` : ''}.`
            : `Regenerated ${res.createdCount} meal(s) for ${selectedDate}.`,
        tone: 'success',
        sound: 'success',
      });
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر إعادة ترتيب هذا اليوم.'
            : 'Unable to regenerate day.',
        'error'
      );
    } finally {
      setRegeneratingDay(false);
    }
  };

  const dayItems = items.filter((i) => i.planDate === selectedDate);
  const handleCopyDayPlan = async () => {
    if (!copyTargetDate || copyTargetDate === selectedDate || dayItems.length === 0) return;
    setCopyingDay(true);
    try {
      const res = await apiFetch<{ copiedCount: number }>('/api/planner/copy-day', {
        method: 'POST',
        body: JSON.stringify({
          sourceDate: selectedDate,
          targetDate: copyTargetDate,
        }),
      });
      showToast(
        lang === 'ar'
          ? `تم نسخ ${res.copiedCount} وجبة إلى ${copyTargetDate}`
          : `Copied ${res.copiedCount} meal(s) to ${copyTargetDate}`
      );
      await loadPlan();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to copy day plan', 'error');
    } finally {
      setCopyingDay(false);
    }
  };

  const shiftWeek = (deltaDays: number) => {
    const nextStart = addDaysLocalIso(startDate, deltaDays);
    setStartDate(nextStart);
    setSelectedDate(nextStart);
  };

  const dayTotals = dayItems.reduce(
    (acc, i) => {
      acc.kcal += i.calories;
      acc.p += i.proteinG;
      acc.c += i.carbsG;
      acc.f += i.fatsG;
      return acc;
    },
    { kcal: 0, p: 0, c: 0, f: 0 }
  );

  const repeatedDishes = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const i of items) {
      const key = i.titleEn.trim().toLowerCase();
      if (!key) continue;
      const prev = counts.get(key);
      counts.set(key, {
        label: lang === 'ar' ? i.titleAr : i.titleEn,
        count: (prev?.count ?? 0) + 1,
      });
    }
    return Array.from(counts.values()).filter((entry) => entry.count >= 3);
  }, [items, lang]);

  const slots: Array<{ key: MealType; label: string }> = [
    { key: 'breakfast', label: t.common.breakfast },
    { key: 'lunch', label: t.common.lunch },
    { key: 'dinner', label: t.common.dinner },
    { key: 'snack', label: t.common.snack },
    { key: 'drink', label: t.common.drink },
  ];

  const targetKcal = goals?.dailyCalories ?? 2000;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={lang === 'ar' ? 'جدولة الأسبوع والتسوق' : 'Weekly Planning & Groceries'}
        title={t.planner.title}
        subtitle={t.planner.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 bg-white dark:bg-[#111B15] border border-[#1C2921]/12 dark:border-white/12 rounded-2xl p-1">
              <button
                type="button"
                onClick={() => shiftWeek(-7)}
                aria-label={t.planner.prevWeek}
                title={t.planner.prevWeek}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate(currentWeekStart);
                  setSelectedDate(todayStr);
                }}
                className="min-h-[36px] px-2.5 rounded-xl text-xs font-semibold hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
              >
                {t.planner.thisWeek}
              </button>
              <button
                type="button"
                onClick={() => shiftWeek(7)}
                aria-label={t.planner.nextWeek}
                title={t.planner.nextWeek}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>

            <button
              type="button"
              onClick={openGrocery}
              className="min-h-[44px] px-4 rounded-2xl bg-white dark:bg-[#111B15] border border-[#1C2921]/12 dark:border-white/12 hover:bg-[#FBF9F4] dark:hover:bg-[#16241B] text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 text-[#3D7148] dark:text-[#A8C98C]" />
              <span>{t.planner.groceryListBtn}</span>
            </button>
          </div>
        }
      />

      <NutritionHubNav activePath="/planner" onNavigate={onNavigate} />

      <DualMealPlannerPanel
        mode={plannerMode}
        onModeChange={setPlannerMode}
        startDate={selectedDate}
        onPlanGenerated={loadPlan}
        onRecipeSaved={loadExtendedRecipes}
        allergies={profile?.allergies ?? []}
      />

      {/* 7-Day Single-Row Strip */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {weekDays.map((d) => {
          const active = selectedDate === d.iso;
          const countForDay = items.filter((i) => i.planDate === d.iso).length;
          return (
            <button
              key={d.iso}
              type="button"
              onClick={() => setSelectedDate(d.iso)}
              className={`min-h-[60px] py-2 sm:py-3 px-1 sm:px-2 rounded-2xl border text-center transition-colors cursor-pointer ${
                active
                  ? 'bg-[#243D2D] dark:bg-[#45B874] border-[#243D2D] dark:border-[#45B874] text-white dark:text-[#07140D]'
                  : 'bg-white dark:bg-[#111B15] border-[#1C2921]/9 dark:border-white/10 text-[#1C2921] dark:text-[#EDF4EF] hover:bg-[#FBF9F4] dark:hover:bg-[#16241B]'
              }`}
            >
              <span
                className={`block text-[10px] sm:text-[11px] truncate ${
                  active ? 'opacity-80' : 'text-[#6B7A70] dark:text-[#869B8E]'
                }`}
              >
                {d.dayShort}
              </span>
              <span className="block text-sm sm:text-base font-bold nm-num mt-0.5">{d.dayNum}</span>
              <span
                className={`block text-[10px] nm-num mt-0.5 ${
                  active ? 'opacity-80' : 'text-[#6B7A70] dark:text-[#869B8E]'
                }`}
              >
                {countForDay > 0 ? `${countForDay}` : '·'}
              </span>
            </button>
          );
        })}
      </div>

      {repeatedDishes.length > 0 && (
        <div className="px-4 py-3 rounded-2xl bg-[#DCEBDD]/70 dark:bg-[#162C22] border border-[#245B43]/15 dark:border-[#66C48C]/20 text-xs text-[#102D22] dark:text-[#A9C98D] flex flex-wrap items-center justify-between gap-2">
          <span>
            {lang === 'ar'
              ? `ملاحظة تنويع ذكية: الطبق (${repeatedDishes.map((r) => `${r.label} ×${r.count}`).join('، ')}) مكرر في عدة أيام. جرّب التنويع من مكتبة الـ ٩٠ وصفة لمصادر بروتين وفيتامينات أوسع.`
              : `Smart Variety Tip: ${repeatedDishes.map((r) => `${r.label} (${r.count}x)`).join(', ')} appears often this week. Try rotating recipes from our 90-meal library for broader nutrients.`}
          </span>
        </div>
      )}

      {loadError && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadPlan}
            className="px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Planner Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl nm-skeleton border border-[#16211A]/6 dark:border-white/8"
                />
              ))}
            </div>
          ) : (
            slots.map((slot) => {
              const slotItems = dayItems.filter((i) => i.mealType === slot.key);
              return (
                <section
                  key={slot.key}
                  className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/9 dark:border-white/10 overflow-hidden nm-card-3d"
                >
                  <div className="px-5 py-3.5 border-b border-[#1C2921]/8 dark:border-white/10 flex items-center justify-between bg-[#FBF9F4] dark:bg-[#16241B]">
                    <h2 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                      {slot.label}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setPickerSlot(slot.key);
                      }}
                      className="min-h-[36px] px-3 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#A8C98C] hover:text-white dark:hover:text-[#07140D] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.common.add}</span>
                    </button>
                  </div>

                  {slotItems.length === 0 ? (
                    <p className="p-5 text-xs text-[#6B7A70] dark:text-[#869B8E]">
                      {t.planner.emptyDayPlan}
                    </p>
                  ) : (
                    <div className="divide-y divide-[#1C2921]/6 dark:divide-white/8">
                      {slotItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FoodImage
                              src={item.imageUrl}
                              imageKey={item.imageKey}
                              mealType={item.mealType}
                              alt={lang === 'ar' ? item.titleAr : item.titleEn}
                              className="w-12 h-12 rounded-xl shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                                {lang === 'ar' ? item.titleAr : item.titleEn}
                              </p>
                              <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                                {Math.round(item.calories)} {t.common.kcal} · {item.quantityGrams}g
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center">
                            {item.isLogged ? (
                              <span className="text-xs font-semibold text-[#243D2D] dark:text-[#A8C98C] inline-flex items-center gap-1 px-2.5">
                                <Check className="w-3.5 h-3.5" />
                                <span>{t.planner.loggedBadge}</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleLogAsEaten(item.id)}
                                className="min-h-[36px] px-3 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#A8C98C] hover:text-white dark:hover:text-[#07140D] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                {t.planner.logAsEaten}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={lockingId === item.id}
                              onClick={() => handleToggleLock(item)}
                              aria-label={
                                item.isLocked
                                  ? lang === 'ar'
                                    ? 'إلغاء تثبيت الوجبة'
                                    : 'Unlock meal'
                                  : lang === 'ar'
                                    ? 'تثبيت الوجبة'
                                    : 'Lock meal'
                              }
                              title={
                                item.isLocked
                                  ? lang === 'ar'
                                    ? 'مثبتة — اضغط لإلغاء التثبيت'
                                    : 'Locked — click to unlock'
                                  : lang === 'ar'
                                    ? 'تثبيت الوجبة عند إعادة الترتيب'
                                    : 'Lock meal during regeneration'
                              }
                              className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-45 ${
                                item.isLocked
                                  ? 'bg-[#EEF4EC] dark:bg-[#18291E] text-[#243D2D] dark:text-[#7BC47F]'
                                  : 'text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#FBF9F4] dark:hover:bg-[#16241B]'
                              }`}
                            >
                              {item.isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                            </button>
                            {!item.isLogged && (
                              <button
                                type="button"
                                disabled={Boolean(item.isLocked) || swappingId === item.id}
                                onClick={() => handleReplaceMeal(item)}
                                aria-label={lang === 'ar' ? 'استبدال الوجبة' : 'Swap meal'}
                                title={
                                  item.isLocked
                                    ? lang === 'ar'
                                      ? 'ألغِ التثبيت لاستبدال الوجبة'
                                      : 'Unlock to replace'
                                    : lang === 'ar'
                                      ? 'استبدال بوجبة بديلة'
                                      : 'Swap with alternative'
                                }
                                className="min-h-[36px] min-w-[36px] rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#EEF4EC] dark:hover:bg-[#18291E] hover:text-[#243D2D] dark:hover:text-[#7BC47F] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors"
                              >
                                <RefreshCw className={`w-4 h-4 ${swappingId === item.id ? 'animate-spin' : ''}`} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeletePlanItem(item.id)}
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
            })
          )}
        </div>

        {/* Daily Total Summary */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/9 dark:border-white/10 p-6 space-y-4 shadow-[0_8px_28px_-18px_rgba(28,41,33,0.14)] dark:shadow-[0_12px_30px_-18px_rgba(0,0,0,0.65)] lg:sticky lg:top-24">
          <h2 className="text-sm font-semibold text-[#6B7A70] dark:text-[#869B8E]">
            {t.planner.dailySummary}
          </h2>
          <div>
            <p className="text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] nm-num">
              {Math.round(dayTotals.kcal)}
            </p>
            <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num mt-0.5">
              / {targetKcal} {t.common.kcal}
            </p>
          </div>
          <div className="w-full h-2.5 bg-[#ECE9DF] dark:bg-[#1B2B21] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#45B874] rounded-full transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round((dayTotals.kcal / Math.max(1, targetKcal)) * 100))}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#6B7A70] dark:text-[#869B8E]">
              {lang === 'ar'
                ? dayTotals.kcal <= targetKcal
                  ? 'المتبقي للهدف اليومي'
                  : 'فوق الهدف اليومي'
                : dayTotals.kcal <= targetKcal
                  ? 'Remaining to target'
                  : 'Above daily target'}
            </span>
            <span
              className={`font-bold nm-num ${
                dayTotals.kcal <= targetKcal
                  ? 'text-[#3D7148] dark:text-[#A8C98C]'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {Math.abs(Math.round(targetKcal - dayTotals.kcal))} {t.common.kcal}
            </span>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#E9EAE3] dark:border-white/10 text-sm">
            {[
              {
                label: t.common.protein,
                val: dayTotals.p,
                target: goals?.proteinG ?? 120,
                textCls: 'text-[#102D22] dark:text-[#A9C98D]',
                barColor: '#102D22',
              },
              {
                label: t.common.carbs,
                val: dayTotals.c,
                target: goals?.carbsG ?? 220,
                textCls: 'text-[#245B43] dark:text-[#66C48C]',
                barColor: '#245B43',
              },
              {
                label: t.common.fats,
                val: dayTotals.f,
                target: goals?.fatsG ?? 65,
                textCls: 'text-[#5A7D43] dark:text-[#A9C98D]',
                barColor: '#88AE6B',
              },
            ].map((row) => {
              const rowPct = Math.min(100, Math.round((row.val / Math.max(1, row.target)) * 100));
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className={`${row.textCls} font-semibold text-xs`}>{row.label}</span>
                    <span className="font-bold text-xs text-[#202923] dark:text-[#EEF3EF] nm-num">
                      {Math.round(row.val)}g{' '}
                      <span className="font-normal text-[#5B655D] dark:text-[#9CB0A3]">
                        / {row.target}g
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#E9EAE3] dark:bg-[#1D3328] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${rowPct}%`, backgroundColor: row.barColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Regenerate Selected Day */}
          <div className="pt-3 border-t border-[#16211A]/8 dark:border-white/10">
            <button
              type="button"
              disabled={regeneratingDay}
              onClick={handleRegenerateSelectedDay}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#A8C98C] hover:text-white dark:hover:text-[#07140D] disabled:opacity-50 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${regeneratingDay ? 'animate-spin' : ''}`} />
              <span>
                {regeneratingDay
                  ? lang === 'ar'
                    ? 'جاري إعادة ترتيب اليوم...'
                    : 'Regenerating day...'
                  : lang === 'ar'
                    ? 'إعادة ترتيب وجبات هذا اليوم'
                    : 'Regenerate This Day'}
              </span>
            </button>
          </div>

          {/* Copy Day Plan Action */}
          <div className="pt-3 border-t border-[#16211A]/8 dark:border-white/10 space-y-2">
            <label className="block text-xs font-medium text-[#6B7A70] dark:text-[#869B8E]">
              {lang === 'ar'
                ? 'نسخ وجبات هذا اليوم إلى يوم آخر'
                : 'Copy this day to another day'}
            </label>
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center lg:items-stretch xl:items-center gap-2">
              <select
                value={copyTargetDate}
                onChange={(e) => setCopyTargetDate(e.target.value)}
                className="min-w-0 w-full flex-1 min-h-[40px] px-2.5 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-xs font-medium"
              >
                {weekDays
                  .filter((d) => d.iso !== selectedDate)
                  .map((d) => (
                    <option key={d.iso} value={d.iso}>
                      {d.dayShort} ({d.iso})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={dayItems.length === 0 || copyingDay || copyTargetDate === selectedDate}
                onClick={handleCopyDayPlan}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#1F4731] dark:hover:bg-[#45B874] text-[#1F4731] dark:text-[#7BC47F] hover:text-white dark:hover:text-[#07140D] disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copyingDay ? t.common.saving : lang === 'ar' ? 'نسخ اليوم' : 'Copy Day'}
                </span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Unified Food & Curated Recipe Picker Modal */}
      {pickerSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/12 dark:border-white/12 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
                {t.planner.addPlannedMeal}
              </h2>
              <button
                type="button"
                onClick={() => setPickerSlot(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-[#F2EFE8] dark:bg-[#16241B] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setPickerSource('recipes')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  pickerSource === 'recipes'
                    ? 'bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                    : 'text-[#4F5F54] dark:text-[#A4B7AA]'
                }`}
              >
                {t.planner.recipesTab}
              </button>
              <button
                type="button"
                onClick={() => setPickerSource('foods')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  pickerSource === 'foods'
                    ? 'bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                    : 'text-[#4F5F54] dark:text-[#A4B7AA]'
                }`}
              >
                {t.planner.foodsTab}
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7A70] dark:text-[#869B8E] absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.common.search}
                className="w-full min-h-[42px] ps-10 pe-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm"
              />
            </div>

            {pickerSource === 'recipes' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setRecipeCategory('all')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    recipeCategory === 'all'
                      ? 'bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                      : 'bg-[#FAF8F4] dark:bg-[#16241B] text-[#4F5F54] dark:text-[#A4B7AA]'
                  }`}
                >
                  {t.common.all}
                </button>
                {CURATED_CATEGORY_META.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setRecipeCategory(cat.id)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      recipeCategory === cat.id
                        ? 'bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                        : 'bg-[#FAF8F4] dark:bg-[#16241B] text-[#4F5F54] dark:text-[#A4B7AA]'
                    }`}
                  >
                    {lang === 'ar' ? cat.labelAr : cat.labelEn}
                  </button>
                ))}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto divide-y divide-[#16211A]/6 dark:divide-white/8">
              {pickerSource === 'recipes' ? (
                filteredRecipes.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#6B7A70] dark:text-[#869B8E]">
                    {t.common.noData}
                  </p>
                ) : (
                  filteredRecipes.map((meal) => (
                    <button
                      key={meal.id}
                      type="button"
                      onClick={() =>
                        setModalDraft({
                          mode: 'plan',
                          mealType: pickerSlot,
                          logDate: selectedDate,
                          recipeId: meal.id,
                          titleEn: meal.titleEn,
                          titleAr: meal.titleAr,
                          baseGrams: meal.servingGrams,
                          baseCalories: meal.calories,
                          baseProteinG: meal.proteinG,
                          baseCarbsG: meal.carbsG,
                          baseFatsG: meal.fatsG,
                          baseFiberG: meal.fiberG,
                          baseSugarG: meal.sugarG,
                          quantityGrams: meal.servingGrams,
                          imageUrl: meal.imageUrl,
                          imageKey: meal.imageKey ?? undefined,
                        })
                      }
                      className="w-full py-3 px-2 flex items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] text-start cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FoodImage
                          src={meal.imageUrl}
                          thumbSrc={meal.imageThumbUrl}
                          width={meal.imageWidth}
                          height={meal.imageHeight}
                          imageKey={meal.imageKey}
                          imageStatus={meal.imageStatus}
                          category={meal.category}
                          alt={lang === 'ar' ? meal.titleAr : meal.titleEn}
                          className="w-11 h-11 rounded-xl shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                            {lang === 'ar' ? meal.titleAr : meal.titleEn}
                          </p>
                          <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                            {meal.calories} {t.common.kcal} · P {meal.proteinG}g ·{' '}
                            {meal.servingGrams}g
                          </p>
                        </div>
                      </div>
                      <Plus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F] shrink-0" />
                    </button>
                  ))
                )
              ) : foodsLoading ? (
                <div className="space-y-2 py-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded-xl nm-skeleton" />
                  ))}
                </div>
              ) : foods.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7A70] dark:text-[#869B8E]">
                  {t.common.noData}
                </p>
              ) : (
                foods.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      setModalDraft({
                        mode: 'plan',
                        mealType: pickerSlot,
                        logDate: selectedDate,
                        foodId: f.id,
                        titleEn: f.nameEn,
                        titleAr: f.nameAr,
                        baseGrams: 100,
                        baseCalories: f.caloriesPer100g,
                        baseProteinG: f.proteinPer100g,
                        baseCarbsG: f.carbsPer100g,
                        baseFatsG: f.fatsPer100g,
                        quantityGrams: f.servingGrams || 150,
                        imageKey: f.imageKey,
                      })
                    }
                    className="w-full py-3 px-2 flex items-center justify-between hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] text-start cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FoodImage
                        imageKey={f.imageKey}
                        alt={lang === 'ar' ? f.nameAr : f.nameEn}
                        className="w-10 h-10 rounded-xl shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                          {lang === 'ar' ? f.nameAr : f.nameEn}
                        </p>
                        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                          {Math.round(f.caloriesPer100g)} {t.common.kcal} / 100g
                        </p>
                      </div>
                    </div>
                    <Plus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F] shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Categorized Persistent Grocery List Modal */}
      {groceryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/12 dark:border-white/12 p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
                {t.planner.groceryTitle}
              </h2>
              <button
                type="button"
                onClick={() => setGroceryOpen(false)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {groceryItems.length === 0 ? (
              <p className="text-sm text-[#6B7A70] dark:text-[#869B8E] py-4">
                {t.planner.groceryEmpty}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#16211A]/8 dark:border-white/10">
                  <button
                    type="button"
                    onClick={handleCopyGroceryList}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] text-[#1F4731] dark:text-[#7BC47F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.planner.copyList}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearCheckedGroceries}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#16211A]/12 dark:border-white/12 text-xs font-medium text-[#4F5F54] dark:text-[#A4B7AA] hover:text-[#16211A] dark:hover:text-white cursor-pointer"
                  >
                    {t.planner.clearChecked}
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto space-y-4 pe-1">
                  {(['proteins', 'produce', 'grains', 'dairy', 'other'] as GroceryCategoryKey[]).map(
                    (catKey) => {
                      const list = groupedGroceries[catKey];
                      if (list.length === 0) return null;
                      return (
                        <div key={catKey} className="space-y-1.5">
                          <h3 className="text-xs font-semibold text-[#243D2D] dark:text-[#A8C98C]">
                            {t.planner.groceryCategories[catKey]}
                          </h3>
                          <div className="divide-y divide-[#1C2921]/6 dark:divide-white/8 border-y border-[#1C2921]/8 dark:border-white/10">
                            {list.map((g, idx) => {
                              const checked = Boolean(groceryChecks[g.titleEn]);
                              return (
                                <label
                                  key={`${catKey}-${idx}`}
                                  className="py-2.5 flex items-center justify-between gap-3 text-sm cursor-pointer"
                                >
                                  <span className="flex items-center gap-2.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleGroceryCheck(g.titleEn)}
                                      className="w-4 h-4 accent-[#1F4731] dark:accent-[#45B874] shrink-0"
                                    />
                                    <span
                                      className={`font-medium truncate ${
                                        checked
                                          ? 'line-through text-[#6B7A70] dark:text-[#869B8E]'
                                          : 'text-[#16211A] dark:text-[#EDF4EF]'
                                      }`}
                                    >
                                      {lang === 'ar' ? g.titleAr : g.titleEn}
                                    </span>
                                  </span>
                                  <span className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num shrink-0">
                                    {g.totalGrams} {t.common.grams} ({g.count}x)
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <AddMealModal
        draft={modalDraft}
        onClose={() => setModalDraft(null)}
        onConfirm={handleConfirmPlanItem}
        submitting={submitting}
      />
    </div>
  );
}
