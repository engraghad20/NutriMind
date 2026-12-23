import { useCallback, useEffect, useState } from 'react';
import { Heart, Plus, Search, Utensils, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { localTodayIso } from '../lib/date';
import { FoodImage } from '../components/FoodImage';
import { AddMealModal, type MealModalDraft, type MealType } from '../components/AddMealModal';
import { EmptyState, PageHeader, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { NutritionHubNav } from '../components/HubNavigation';

interface LibraryFood {
  id: number;
  nameEn: string;
  nameAr: string;
  category: string;
  servingNameEn: string;
  servingNameAr: string;
  servingGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g: number;
  sugarPer100g: number;
  imageKey: string;
  isFavorite?: boolean;
}

interface ExternalProduct {
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  imageUrl: string;
  servingGrams: number | null;
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatsPer100g: number | null;
}

export function FoodLibraryPage({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
} = {}) {
  const { lang, t, showToast } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [includeOff, setIncludeOff] = useState(false);
  const [foods, setFoods] = useState<LibraryFood[]>([]);
  const [externalProducts, setExternalProducts] = useState<ExternalProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modalDraft, setModalDraft] = useState<MealModalDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [displayBasis, setDisplayBasis] = useState<'per100g' | 'perServing'>('per100g');

  const [newNameAr, setNewNameAr] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newCat, setNewCat] = useState<'protein' | 'carbs' | 'meals' | 'snacks'>('meals');
  const [newKcal, setNewKcal] = useState(180);
  const [newProt, setNewProt] = useState(12);
  const [newCarbs, setNewCarbs] = useState(20);
  const [newFats, setNewFats] = useState(5);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<{ foods: LibraryFood[]; externalProducts: ExternalProduct[] }>(
        `/api/foods?q=${encodeURIComponent(query)}&category=${category}&favoritesOnly=${favoritesOnly}&includeOff=${includeOff}`
      );
      setFoods(res.foods);
      setExternalProducts(res.externalProducts || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load food library';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [query, category, favoritesOnly, includeOff, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLibrary();
    }, 220);
    return () => clearTimeout(timer);
  }, [loadLibrary]);

  const toggleFavorite = async (foodId: number) => {
    try {
      const res = await apiFetch<{ isFavorite: boolean }>('/api/favorites/toggle', {
        method: 'POST',
        body: JSON.stringify({ foodId }),
      });
      setFoods((prev) =>
        prev.map((f) => (f.id === foodId ? { ...f, isFavorite: res.isFavorite } : f))
      );
    } catch {
      showToast('Could not update favorite', 'error');
    }
  };

  const handleConfirmAdd = async (payload: {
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
          imageKey: modalDraft.imageKey || `meal_${payload.mealType}`,
          sourceType: modalDraft.sourceType || 'library',
        }),
      });
      setModalDraft(null);
      showToast(t.meals.addedSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to log meal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToPlan = async (payload: {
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
          titleEn: modalDraft.titleEn,
          titleAr: modalDraft.titleAr,
          quantityGrams: payload.quantityGrams,
          calories: payload.calories,
          proteinG: payload.proteinG,
          carbsG: payload.carbsG,
          fatsG: payload.fatsG,
          imageKey: modalDraft.imageKey || `meal_${payload.mealType}`,
        }),
      });
      setModalDraft(null);
      showToast(t.meals.addedToPlanSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add to planner', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCustomFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNameAr.trim() && !newNameEn.trim()) return;
    setSubmitting(true);
    try {
      const mappedCat = newCat === 'snacks' ? 'meals' : newCat;
      await apiFetch('/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          nameAr: newNameAr.trim() || newNameEn.trim(),
          nameEn: newNameEn.trim() || newNameAr.trim(),
          category: mappedCat,
          caloriesPer100g: newKcal,
          proteinPer100g: newProt,
          carbsPer100g: newCarbs,
          fatsPer100g: newFats,
          servingGrams: 100,
        }),
      });
      setCreateOpen(false);
      setNewNameAr('');
      setNewNameEn('');
      showToast(t.profile.savedToast);
      await loadLibrary();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save food', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const categories = Object.entries(t.library.categories);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={lang === 'ar' ? 'مرجع العناصر الغذائية' : 'Nutrient Reference Database'}
        title={t.library.title}
        subtitle={t.library.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl
              size="sm"
              value={displayBasis}
              onChange={setDisplayBasis}
              options={[
                { id: 'per100g', label: t.scan.per100g },
                { id: 'perServing', label: t.scan.perServing },
              ]}
            />

            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                favoritesOnly
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-white dark:bg-[#111B15] border-[#1C2921]/12 dark:border-white/12 text-[#4F5F54] dark:text-[#A4B7AA]'
              }`}
            >
              <Heart className={`w-4 h-4 ${favoritesOnly ? 'fill-rose-600 text-rose-600' : ''}`} />
              <span>{t.library.favoritesOnly}</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="min-h-[40px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#45B874] hover:bg-[#1A2D21] text-white dark:text-[#07140D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.library.createCustomFood}</span>
            </button>
          </div>
        }
      />

      <NutritionHubNav activePath="/library" onNavigate={onNavigate} />

      {/* Search & Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B7A70] dark:text-[#869B8E] absolute start-4 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.search}
              className="w-full min-h-[46px] ps-11 pe-4 rounded-2xl bg-white dark:bg-[#111B15] border border-[#1C2921]/10 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#243D2D] dark:focus:ring-[#45B874]"
            />
          </div>

          <label className="min-h-[46px] px-4 rounded-2xl bg-white dark:bg-[#111B15] border border-[#1C2921]/10 dark:border-white/10 inline-flex items-center gap-2.5 text-xs font-medium text-[#4F5F54] dark:text-[#A4B7AA] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={includeOff}
              onChange={(e) => setIncludeOff(e.target.checked)}
              className="accent-[#243D2D] dark:accent-[#45B874] w-4 h-4"
            />
            <span>{t.library.includeOpenFoodFacts}</span>
          </label>
        </div>

        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-[#1C2921]/10 dark:border-white/10">
          {categories.map(([key, label]) => {
            const active = category === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCategory(key)}
                className={`relative pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#243D2D] dark:text-[#EDF4EF]'
                    : 'text-[#6B7A70] dark:text-[#869B8E] hover:text-[#1C2921] dark:hover:text-[#EDF4EF]'
                }`}
              >
                {label}
                {active && (
                  <span className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#243D2D] dark:bg-[#45B874]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {loadError && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadLibrary}
            className="px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Food Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="h-60 nm-skeleton rounded-2xl border border-[#16211A]/6 dark:border-white/8"
            />
          ))}
        </div>
      ) : foods.length === 0 && externalProducts.length === 0 ? (
        <div className="bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/10 dark:border-white/10">
          <EmptyState
            icon={Utensils}
            title={t.library.emptyLibrary}
            description={
              lang === 'ar'
                ? 'جرب كلمة بحث أخرى أو أضف طعامك الخاص بقيمه الغذائية.'
                : 'Try another search term or add your own custom food entry.'
            }
            action={
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="min-h-[42px] px-4 rounded-xl bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-semibold cursor-pointer"
              >
                {t.library.createCustomFood}
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {foods.map((food) => {
              const title = lang === 'ar' ? food.nameAr : food.nameEn;
              const defaultMealType: MealType =
                food.imageKey === 'meal_breakfast' ||
                food.imageKey === 'food_eggs_avocado' ||
                food.imageKey === 'food_shakshuka_foul' ||
                food.imageKey === 'food_pancakes_chia'
                  ? 'breakfast'
                  : food.imageKey === 'meal_dinner' ||
                      food.imageKey === 'food_steak_sweet_potato' ||
                      food.imageKey === 'food_tuna_salad' ||
                      food.imageKey === 'food_lentil_veggie_soup'
                    ? 'dinner'
                    : food.imageKey === 'meal_snack' ||
                        food.imageKey === 'food_hummus_dates' ||
                        food.imageKey === 'footer_smoothie' ||
                        food.imageKey === 'juice_berry_beet_detox' ||
                        food.imageKey === 'juice_citrus_ginger_turmeric'
                      ? 'snack'
                      : 'lunch';

              const scale = displayBasis === 'perServing' ? (food.servingGrams || 100) / 100 : 1;
              const shownKcal = Math.round(food.caloriesPer100g * scale);
              const shownP = Math.round(food.proteinPer100g * scale * 10) / 10;
              const shownC = Math.round(food.carbsPer100g * scale * 10) / 10;
              const shownF = Math.round(food.fatsPer100g * scale * 10) / 10;
              const basisLabel =
                displayBasis === 'perServing'
                  ? `${lang === 'ar' ? food.servingNameAr : food.servingNameEn} (${food.servingGrams || 100}g)`
                  : t.library.per100gLabel;

              return (
                <div
                  key={food.id}
                  className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/9 dark:border-white/10 overflow-hidden flex flex-col justify-between hover:border-[#3D7148]/40 dark:hover:border-[#45B874]/40 nm-card-3d group"
                >
                  <div className="relative h-40 bg-[#EFECE3] dark:bg-[#16241B] overflow-hidden">
                    <FoodImage
                      imageKey={food.imageKey}
                      alt={title}
                      className="w-full h-full group-hover:scale-103 transition-transform duration-300"
                    />
                    <button
                      type="button"
                      onClick={() => toggleFavorite(food.id)}
                      aria-label="Toggle favorite"
                      className="absolute top-2.5 end-2.5 w-9 h-9 rounded-full bg-white/90 dark:bg-[#111B15]/90 backdrop-blur-xs flex items-center justify-center border border-[#1C2921]/10 dark:border-white/15 cursor-pointer"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          food.isFavorite
                            ? 'fill-rose-600 text-rose-600'
                            : 'text-[#6B7A70] dark:text-[#869B8E]'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-4 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                        {title}
                      </h3>
                      <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num mt-0.5 truncate">
                        {shownKcal} {t.common.kcal} · {basisLabel}
                      </p>
                      <p className="text-[11px] font-medium text-[#4F5F54] dark:text-[#A4B7AA] nm-num mt-1.5 flex flex-wrap items-center gap-x-1.5">
                        <span className="text-blue-700 dark:text-blue-400">P {shownP}g</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 dark:text-amber-400">C {shownC}g</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-violet-700 dark:text-violet-400">F {shownF}g</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setModalDraft({
                          mode: 'create',
                          mealType: defaultMealType,
                          logDate: localTodayIso(),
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
                        })
                      }
                      aria-label={`${t.common.addMeal} ${title}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#A8C98C] hover:text-white dark:hover:text-[#07140D] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {externalProducts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
                  Open Food Facts
                </h2>
                <span className="text-xs text-[#6B7A70] dark:text-[#869B8E]">
                  {lang === 'ar' ? 'بيانات المنتجات المعلبة' : 'Packaged product database'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {externalProducts.map((p) => (
                  <div
                    key={p.barcode}
                    className="bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/10 dark:border-white/10 p-4 flex items-center justify-between gap-3 nm-card-3d"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FoodImage
                        src={p.imageUrl}
                        imageKey="meal_snack"
                        alt={lang === 'ar' ? p.nameAr : p.nameEn}
                        className="w-14 h-14 rounded-xl shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF] truncate">
                          {lang === 'ar' ? p.nameAr : p.nameEn}
                        </p>
                        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] truncate">
                          {p.brand || p.barcode} · Open Food Facts
                        </p>
                        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E] nm-num">
                          {p.caloriesPer100g !== null
                            ? `${Math.round(p.caloriesPer100g)} ${t.common.kcal} / 100g`
                            : t.common.noData}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setModalDraft({
                          mode: 'create',
                          mealType: 'snack',
                          logDate: localTodayIso(),
                          productBarcode: p.barcode,
                          titleEn: p.nameEn,
                          titleAr: p.nameAr,
                          baseGrams: 100,
                          baseCalories: p.caloriesPer100g ?? 0,
                          baseProteinG: p.proteinPer100g ?? 0,
                          baseCarbsG: p.carbsPer100g ?? 0,
                          baseFatsG: p.fatsPer100g ?? 0,
                          quantityGrams: p.servingGrams || 100,
                          imageUrl: p.imageUrl,
                          imageKey: 'meal_snack',
                          sourceType: 'barcode',
                        })
                      }
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#1F4731] dark:hover:bg-[#45B874] text-[#1F4731] dark:text-[#7BC47F] hover:text-white dark:hover:text-[#07140D] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Custom Food Creation Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateCustomFood}
            className="w-full max-w-md bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/12 dark:border-white/12 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
                {t.library.createCustomFood}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#6B7A70] dark:text-[#869B8E] hover:bg-[#FAF8F4] dark:hover:bg-[#16241B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <input
                required
                value={newNameAr}
                onChange={(e) => setNewNameAr(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
                className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm"
              />
              <input
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم بالإنجليزية (اختياري)' : 'English Name'}
                className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm"
              />
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as typeof newCat)}
                className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm"
              >
                <option value="meals">{t.library.categories.meals}</option>
                <option value="protein">{t.library.categories.protein}</option>
                <option value="carbs">{t.library.categories.carbs}</option>
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#6B7A70] dark:text-[#869B8E] mb-1">
                    {t.common.calories} / 100g
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newKcal}
                    onChange={(e) => setNewKcal(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7A70] dark:text-[#869B8E] mb-1">
                    {t.common.protein} / 100g
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={newProt}
                    onChange={(e) => setNewProt(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7A70] dark:text-[#869B8E] mb-1">
                    {t.common.carbs} / 100g
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={newCarbs}
                    onChange={(e) => setNewCarbs(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7A70] dark:text-[#869B8E] mb-1">
                    {t.common.fats} / 100g
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={newFats}
                    onChange={(e) => setNewFats(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#16241B] text-sm nm-num"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-[#1F4731] dark:bg-[#45B874] hover:bg-[#173524] text-white dark:text-[#07140D] text-sm font-semibold cursor-pointer"
            >
              {submitting ? t.common.saving : t.common.save}
            </button>
          </form>
        </div>
      )}

      <AddMealModal
        draft={modalDraft}
        onClose={() => setModalDraft(null)}
        onConfirm={handleConfirmAdd}
        onAddToPlan={handleAddToPlan}
        submitting={submitting}
      />
    </div>
  );
}
