import { normalizeSearchText } from './ai/retrieval.ts';

export type PlannerMealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';

export interface PlannerRecipeCandidate {
  id: string;
  category: string; // 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'juice' | 'dessert'
  diaryMealType: string;
  titleAr: string;
  titleEn: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  prepMinutes: number;
  ingredientsAr: string[];
  ingredientsEn: string[];
  imageUrl: string | null;
  imageKey: string | null;
  allergens?: string[];
}

export interface AutoPlanPreferences {
  startDate: string; // YYYY-MM-DD
  durationDays: 1 | 7 | 30;
  mealsPerDay: 3 | 4 | 5; // 3 = B/L/D, 4 = +snack, 5 = +snack+drink/dessert
  includeDessert: boolean;
  includeDrink: boolean;
  maxPrepMinutes?: number;
  allergies: string[];
  dislikedIngredients: string[];
  dietaryPreferences: string[];
  preferredProteinRotation: boolean;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatsTargetG: number;
  lockedKeys?: Set<string>; // `${date}:${mealType}`
  lockedDayCalories?: Map<string, number>;
  favoriteRecipeIds?: Set<string>;
}

export interface GeneratedPlanEntry {
  planDate: string;
  mealType: PlannerMealSlot;
  recipeId: string;
  titleAr: string;
  titleEn: string;
  quantityGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  imageUrl: string | null;
  imageKey: string;
  proteinSource: string;
  carbSource: string;
}

export interface PlanValidationReport {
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

export interface AutoPlanResult {
  entries: GeneratedPlanEntry[];
  validation: PlanValidationReport;
  dailySummaries: Array<{
    date: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    mealCount: number;
  }>;
}

const ALLERGY_KEYWORDS: Record<string, string[]> = {
  dairy: ['milk', 'dairy', 'yogurt', 'cheese', 'labneh', 'halloumi', 'butter', 'cream', 'حليب', 'لبن', 'زبادي', 'جبن', 'لبنة', 'حلوم', 'زبدة', 'قشطة'],
  milk: ['milk', 'dairy', 'yogurt', 'cheese', 'labneh', 'halloumi', 'حليب', 'لبن', 'زبادي', 'جبن', 'لبنة', 'حلوم'],
  lactose: ['milk', 'dairy', 'yogurt', 'cheese', 'labneh', 'halloumi', 'حليب', 'لبن', 'زبادي', 'جبن', 'لبنة', 'حلوم'],
  nuts: ['nuts', 'almond', 'walnut', 'pistachio', 'cashew', 'peanut', 'pecan', 'مكسرات', 'لوز', 'جوز', 'فستق', 'كاجو', 'فول سوداني'],
  peanut: ['peanut', 'فول سوداني'],
  peanuts: ['peanut', 'فول سوداني'],
  egg: ['egg', 'eggs', 'omelet', 'omelette', 'shakshuka', 'بيض', 'أومليت', 'شكشوكة'],
  eggs: ['egg', 'eggs', 'omelet', 'omelette', 'shakshuka', 'بيض', 'أومليت', 'شكشوكة'],
  gluten: ['gluten', 'wheat', 'bread', 'toast', 'pasta', 'tamees', 'flour', 'qursan', 'marqooq', 'matazeez', 'جلوتين', 'غلوتين', 'قمح', 'خبز', 'توست', 'مكرونة', 'تميس', 'دقيق', 'قرصان', 'مرقوق', 'مطازيز'],
  wheat: ['wheat', 'bread', 'toast', 'pasta', 'tamees', 'flour', 'قمح', 'خبز', 'توست', 'مكرونة', 'تميس', 'دقيق'],
  fish: ['fish', 'salmon', 'tuna', 'cod', 'sayadiyah', 'سمك', 'سلمون', 'تونة', 'صيادية'],
  shellfish: ['shellfish', 'shrimp', 'prawn', 'crab', 'lobster', 'scallop', 'clam', 'oyster', 'mussel', 'روبيان', 'جمبري', 'سرطان', 'سلطعون', 'جراد البحر', 'قشريات', 'محار'],
  seafood: ['fish', 'salmon', 'tuna', 'cod', 'shrimp', 'prawn', 'crab', 'lobster', 'shellfish', 'seafood', 'sayadiyah', 'سمك', 'سلمون', 'تونة', 'روبيان', 'جمبري', 'سرطان', 'سلطعون', 'قشريات', 'محار', 'بحري', 'صيادية'],
  sesame: ['sesame', 'tahini', 'hummus', 'سمسم', 'طحينة', 'حمص'],
  soy: ['soy', 'soybean', 'tofu', 'edamame', 'صويا', 'توفو'],
};

function expandRestrictionTokens(terms: string[]): string[] {
  const tokens = new Set<string>();
  for (const raw of terms) {
    const norm = normalizeSearchText(raw);
    if (!norm || norm.length < 2) continue;
    tokens.add(norm);
    for (const [key, list] of Object.entries(ALLERGY_KEYWORDS)) {
      if (norm.includes(key) || list.some((k) => normalizeSearchText(k) === norm)) {
        for (const item of list) tokens.add(normalizeSearchText(item));
      }
    }
  }
  return Array.from(tokens);
}

function matchesToken(haystack: string, tok: string): boolean {
  if (!tok || tok.length < 2) return false;
  // For exact ambiguous Arabic words (e.g. "لحم" inside "الحمص" or "لبن" inside unrelated roots), require boundary
  if (tok === 'لحم' || tok === 'لبن') {
    const words = haystack.split(/[\s،,.;:!?()\[\]{}"'\/\\\-_+]+/).filter(Boolean);
    return words.some((w) => w === tok || w === `ال${tok}` || w === `و${tok}` || w === `بال${tok}` || w === `${tok}ه` || w === `${tok}ي`);
  }
  return haystack.includes(tok);
}

export function recipeContainsRestrictedTerm(
  recipe: PlannerRecipeCandidate,
  restrictedTokens: string[]
): boolean {
  if (restrictedTokens.length === 0) return false;
  const allergenText = (recipe.allergens || []).join(' ');
  const haystack = normalizeSearchText(
    `${recipe.titleAr} ${recipe.titleEn} ${recipe.ingredientsAr.join(' ')} ${recipe.ingredientsEn.join(' ')} ${allergenText}`
  );
  return restrictedTokens.some((tok) => matchesToken(haystack, tok));
}

export function detectProteinSource(recipe: PlannerRecipeCandidate): string {
  const hay = normalizeSearchText(
    `${recipe.titleAr} ${recipe.titleEn} ${recipe.ingredientsAr.join(' ')} ${recipe.ingredientsEn.join(' ')}`
  );
  if (/دجاج|chicken|turkey|ديك رومي/.test(hay)) return 'chicken';
  if (/سمك|سلمون|تونة|fish|salmon|tuna|صيادية|sayadiyah/.test(hay)) return 'seafood';
  if (matchesToken(hay, 'لحم') || /beef|lamb|steak|كباب/.test(hay)) return 'red_meat';
  if (/بيض|egg|شكشوكة|أومليت|omelet/.test(hay)) return 'eggs';
  if (/فول|حمص|عدس|فاصوليا|foul|hummus|lentil|chickpea|bean/.test(hay)) return 'legumes';
  if (/زبادي|لبنة|جبن|حلوم|yogurt|labneh|cheese|halloumi/.test(hay)) return 'dairy';
  return 'plant';
}

export function detectCarbSource(recipe: PlannerRecipeCandidate): string {
  const hay = normalizeSearchText(
    `${recipe.titleAr} ${recipe.titleEn} ${recipe.ingredientsAr.join(' ')} ${recipe.ingredientsEn.join(' ')}`
  );
  if (/أرز|رز|كبسة|مندي|صيادية|rice|kabsa|mandi|sayadiyah/.test(hay)) return 'rice';
  if (/شوفان|oat/.test(hay)) return 'oats';
  if (/بطاطس|potato/.test(hay)) return 'potato';
  if (/مكرونة|pasta/.test(hay)) return 'pasta';
  if (/خبز|توست|تميس|راب|قرصان|bread|toast|wrap|tamees/.test(hay)) return 'bread';
  if (/كينوا|quinoa/.test(hay)) return 'quinoa';
  if (/تمر|موز|فواكه|date|banana|fruit|berry|mango|apple/.test(hay)) return 'fruit';
  return 'other';
}

function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function getMealDistribution(prefs: AutoPlanPreferences): Array<{ slot: PlannerMealSlot; share: number; categories: string[] }> {
  const slots: Array<{ slot: PlannerMealSlot; share: number; categories: string[] }> = [
    { slot: 'breakfast', share: prefs.mealsPerDay === 3 ? 0.28 : 0.24, categories: ['breakfast'] },
    { slot: 'lunch', share: prefs.mealsPerDay === 3 ? 0.40 : 0.35, categories: ['lunch'] },
    { slot: 'dinner', share: prefs.mealsPerDay === 3 ? 0.32 : 0.27, categories: ['dinner'] },
  ];
  if (prefs.mealsPerDay >= 4) {
    slots.push({
      slot: 'snack',
      share: 0.09,
      categories: prefs.includeDessert ? ['snack', 'dessert'] : ['snack'],
    });
  }
  if (prefs.mealsPerDay >= 5) {
    slots.push({
      slot: prefs.includeDrink ? 'drink' : 'snack',
      share: 0.08,
      categories: prefs.includeDrink ? ['juice'] : prefs.includeDessert ? ['dessert', 'snack'] : ['snack'],
    });
  }
  // Normalize shares to sum exactly 1.0
  const sum = slots.reduce((s, x) => s + x.share, 0);
  return slots.map((x) => ({ ...x, share: x.share / sum }));
}

function scaleRecipeForTarget(recipe: PlannerRecipeCandidate, targetCalories: number) {
  const baseKcal = Math.max(40, recipe.calories);
  // Keep realistic portion scaling bounds (0.65x to 1.65x) so dishes remain edible and natural
  const rawRatio = targetCalories / baseKcal;
  const ratio = Math.max(0.65, Math.min(1.65, rawRatio));
  const roundedRatio = Math.round(ratio * 20) / 20; // nearest 0.05 serving step
  return {
    quantityGrams: Math.max(30, Math.round(recipe.servingGrams * roundedRatio)),
    calories: Math.round(recipe.calories * roundedRatio),
    proteinG: Math.round(recipe.proteinG * roundedRatio * 10) / 10,
    carbsG: Math.round(recipe.carbsG * roundedRatio * 10) / 10,
    fatsG: Math.round(recipe.fatsG * roundedRatio * 10) / 10,
  };
}

export function generateIntelligentMealPlan(
  catalog: PlannerRecipeCandidate[],
  prefs: AutoPlanPreferences
): AutoPlanResult {
  const restrictedTokens = expandRestrictionTokens([
    ...prefs.allergies,
    ...prefs.dislikedIngredients,
  ]);
  const isVegetarian = prefs.dietaryPreferences.some((d) =>
    /vegetarian|vegan|نباتي/i.test(d)
  );
  const nonVegTokens = isVegetarian
    ? expandRestrictionTokens(['chicken', 'beef', 'lamb', 'fish', 'seafood', 'meat'])
    : [];

  const allBlocked = Array.from(new Set([...restrictedTokens, ...nonVegTokens]));

  const eligible = catalog.filter((r) => {
    if (recipeContainsRestrictedTerm(r, allBlocked)) return false;
    if (prefs.maxPrepMinutes && r.prepMinutes > prefs.maxPrepMinutes) return false;
    return true;
  });

  const warningsAr: string[] = [];
  const warningsEn: string[] = [];

  // Fallback without prep-time cap if overly restrictive (still keeping allergies HARD!)
  const pool =
    eligible.length >= 6
      ? eligible
      : catalog.filter((r) => !recipeContainsRestrictedTerm(r, allBlocked));

  if (eligible.length < 6 && pool.length >= 6) {
    warningsAr.push('تم توسيع مدة التحضير تلقائيًا لتوفير تنوع كافٍ مع احترام جميع قيود الحساسية.');
    warningsEn.push('Preparation time limit was relaxed to ensure adequate variety while strictly enforcing all allergies.');
  }

  const distribution = getMealDistribution(prefs);
  const lastUsedDayByRecipe = new Map<string, number>();
  const usageCountByRecipe = new Map<string, number>();
  const lastProteinBySlot = new Map<PlannerMealSlot, string>();
  const usedProteins = new Set<string>();
  const usedCarbs = new Set<string>();
  const uniqueRecipeIds = new Set<string>();

  const entries: GeneratedPlanEntry[] = [];
  const dailySummaries: AutoPlanResult['dailySummaries'] = [];

  for (let dayIdx = 0; dayIdx < prefs.durationDays; dayIdx += 1) {
    const planDate = addDaysIso(prefs.startDate, dayIdx);
    let dayKcal = prefs.lockedDayCalories?.get(planDate) ?? 0;
    let dayProt = 0;
    let dayCarbs = 0;
    let dayFats = 0;
    let dayCount = 0;
    const usedProteinToday = new Set<string>();

    for (const slotSpec of distribution) {
      const slotKey = `${planDate}:${slotSpec.slot}`;
      if (prefs.lockedKeys?.has(slotKey)) {
        continue;
      }

      const targetSlotCalories = Math.max(80, Math.round(prefs.calorieTarget * slotSpec.share));
      let candidates = pool.filter((r) => slotSpec.categories.includes(r.category));
      if (candidates.length === 0) {
        candidates = pool.filter((r) => r.category !== 'juice');
      }
      if (candidates.length === 0) {
        warningsAr.push(`لا توجد وصفات آمنة كافية لوجبة ${slotSpec.slot} في يوم ${planDate} دون خرق الحساسية.`);
        warningsEn.push(`Insufficient allergy-safe recipes available for ${slotSpec.slot} on ${planDate}.`);
        continue;
      }

      // Deterministic variety scoring with cooldown against recent repeats + protein rotation
      const scored = candidates.map((r) => {
        const lastDay = lastUsedDayByRecipe.get(r.id);
        const daysSinceUsed = lastDay === undefined ? 999 : dayIdx - lastDay;
        const timesUsed = usageCountByRecipe.get(r.id) ?? 0;
        const prot = detectProteinSource(r);
        const carb = detectCarbSource(r);

        let score = 100;
        // Strongly penalize back-to-back repeats
        if (daysSinceUsed <= 1) score -= 90;
        else if (daysSinceUsed <= 3) score -= 50;
        else if (daysSinceUsed <= 6) score -= 22;
        score -= timesUsed * 14;

        // Protein rotation for main meals
        if (prefs.preferredProteinRotation && (slotSpec.slot === 'lunch' || slotSpec.slot === 'dinner')) {
          if (prot === lastProteinBySlot.get(slotSpec.slot)) score -= 28;
          if (usedProteinToday.has(prot) && prot !== 'plant') score -= 18;
        }

        // Calorie fit (before scaling)
        const fitDiff = Math.abs(r.calories - targetSlotCalories) / Math.max(100, targetSlotCalories);
        score -= Math.min(25, fitDiff * 22);

        // Favorite slight boost (without breaking variety)
        if (prefs.favoriteRecipeIds?.has(r.id) && daysSinceUsed >= 4) score += 8;

        // Gentle deterministic rotation offset so each week feels fresh
        score += ((dayIdx * 7 + r.id.charCodeAt(r.id.length - 1)) % 9) * 0.6;

        return { r, score, prot, carb };
      });

      scored.sort((a, b) => b.score - a.score);
      const chosen = scored[0];
      const scaled = scaleRecipeForTarget(chosen.r, targetSlotCalories);

      lastUsedDayByRecipe.set(chosen.r.id, dayIdx);
      usageCountByRecipe.set(chosen.r.id, (usageCountByRecipe.get(chosen.r.id) ?? 0) + 1);
      lastProteinBySlot.set(slotSpec.slot, chosen.prot);
      if (chosen.prot !== 'plant') usedProteinToday.add(chosen.prot);
      usedProteins.add(chosen.prot);
      usedCarbs.add(chosen.carb);
      uniqueRecipeIds.add(chosen.r.id);

      entries.push({
        planDate,
        mealType: slotSpec.slot,
        recipeId: chosen.r.id,
        titleAr: chosen.r.titleAr,
        titleEn: chosen.r.titleEn,
        quantityGrams: scaled.quantityGrams,
        calories: scaled.calories,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatsG: scaled.fatsG,
        imageUrl: chosen.r.imageUrl,
        imageKey: chosen.r.imageKey || `meal_${slotSpec.slot}`,
        proteinSource: chosen.prot,
        carbSource: chosen.carb,
      });

      dayKcal += scaled.calories;
      dayProt += scaled.proteinG;
      dayCarbs += scaled.carbsG;
      dayFats += scaled.fatsG;
      dayCount += 1;
    }

    dailySummaries.push({
      date: planDate,
      calories: Math.round(dayKcal),
      proteinG: Math.round(dayProt * 10) / 10,
      carbsG: Math.round(dayCarbs * 10) / 10,
      fatsG: Math.round(dayFats * 10) / 10,
      mealCount: dayCount,
    });
  }

  const avgDailyCalories =
    dailySummaries.length > 0
      ? Math.round(dailySummaries.reduce((s, d) => s + d.calories, 0) / dailySummaries.length)
      : 0;
  const calorieDeltaPct =
    prefs.calorieTarget > 0
      ? Math.round(((avgDailyCalories - prefs.calorieTarget) / prefs.calorieTarget) * 1000) / 10
      : 0;

  if (Math.abs(calorieDeltaPct) > 15) {
    warningsAr.push(`متوسط السعرات اليومي (${avgDailyCalories} سعرة) يبتعد بنسبة ${Math.abs(calorieDeltaPct)}٪ عن الهدف (${prefs.calorieTarget}) بسبب حدود الحصص الواقعية.`);
    warningsEn.push(`Average daily calories (${avgDailyCalories} kcal) is ${Math.abs(calorieDeltaPct)}% from target (${prefs.calorieTarget} kcal) due to realistic portion bounds.`);
  }

  return {
    entries,
    dailySummaries,
    validation: {
      valid: entries.length > 0 && warningsAr.length <= 2,
      daysPlanned: prefs.durationDays,
      totalMeals: entries.length,
      averageDailyCalories: avgDailyCalories,
      targetDailyCalories: prefs.calorieTarget,
      calorieDeltaPct,
      uniqueRecipesUsed: uniqueRecipeIds.size,
      proteinSourcesRotated: Array.from(usedProteins),
      carbSourcesRotated: Array.from(usedCarbs),
      allergiesEnforced: prefs.allergies,
      warningsAr,
      warningsEn,
    },
  };
}

export function pickReplacementRecipe(params: {
  catalog: PlannerRecipeCandidate[];
  mealType: PlannerMealSlot;
  currentRecipeId?: string | null;
  targetCalories: number;
  allergies: string[];
  dislikedIngredients?: string[];
  dietaryPreferences?: string[];
  excludeRecipeIds?: string[];
}): GeneratedPlanEntry | null {
  const blocked = expandRestrictionTokens([
    ...params.allergies,
    ...(params.dislikedIngredients || []),
    ...(params.dietaryPreferences?.some((d) => /vegetarian|vegan|نباتي/i.test(d))
      ? ['chicken', 'beef', 'lamb', 'fish', 'seafood', 'meat']
      : []),
  ]);

  const excludeSet = new Set<string>(params.excludeRecipeIds || []);
  if (params.currentRecipeId) excludeSet.add(params.currentRecipeId);

  const desiredCats =
    params.mealType === 'drink'
      ? ['juice']
      : params.mealType === 'snack'
        ? ['snack', 'dessert']
        : [params.mealType];

  const pool = params.catalog.filter(
    (r) =>
      desiredCats.includes(r.category) &&
      !excludeSet.has(r.id) &&
      !recipeContainsRestrictedTerm(r, blocked)
  );

  if (pool.length === 0) return null;

  const sorted = [...pool].sort(
    (a, b) => Math.abs(a.calories - params.targetCalories) - Math.abs(b.calories - params.targetCalories)
  );
  // Pick among the closest 5 slightly rotated so repeated "swap" taps give fresh options
  const top = sorted.slice(0, Math.min(5, sorted.length));
  const chosen = top[Math.floor(Math.random() * top.length)];
  const scaled = scaleRecipeForTarget(chosen, Math.max(80, params.targetCalories));

  return {
    planDate: '',
    mealType: params.mealType,
    recipeId: chosen.id,
    titleAr: chosen.titleAr,
    titleEn: chosen.titleEn,
    quantityGrams: scaled.quantityGrams,
    calories: scaled.calories,
    proteinG: scaled.proteinG,
    carbsG: scaled.carbsG,
    fatsG: scaled.fatsG,
    imageUrl: chosen.imageUrl,
    imageKey: chosen.imageKey || `meal_${params.mealType}`,
    proteinSource: detectProteinSource(chosen),
    carbSource: detectCarbSource(chosen),
  };
}
