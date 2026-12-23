export interface DailyBalanceMetrics {
  dailyCaloriesTarget: number;
  caloriesConsumed: number;
  remainingCalories: number; // positive = left to eat, negative = over target
  overCalories: number;
  isOverCalorieTarget: boolean;
  proteinTargetG: number;
  proteinConsumedG: number;
  remainingProteinG: number;
  carbsTargetG: number;
  carbsConsumedG: number;
  remainingCarbsG: number;
  fatsTargetG: number;
  fatsConsumedG: number;
  remainingFatsG: number;
  waterTargetMl: number;
  waterConsumedMl: number;
  remainingWaterMl: number;
  macroCaloriesFromConsumed: number;
  proteinSharePct: number;
  carbsSharePct: number;
  fatsSharePct: number;
}

export function computeDailyBalance(params: {
  dailyCaloriesTarget: number;
  caloriesConsumed: number;
  proteinTargetG: number;
  proteinConsumedG: number;
  carbsTargetG: number;
  carbsConsumedG: number;
  fatsTargetG: number;
  fatsConsumedG: number;
  waterTargetMl: number;
  waterConsumedMl: number;
}): DailyBalanceMetrics {
  const dailyCaloriesTarget = Math.max(0, Math.round(params.dailyCaloriesTarget));
  const caloriesConsumed = Math.max(0, Math.round(params.caloriesConsumed));
  const remainingCalories = dailyCaloriesTarget - caloriesConsumed;
  const overCalories = remainingCalories < 0 ? Math.abs(remainingCalories) : 0;

  const proteinTargetG = Math.max(0, Math.round(params.proteinTargetG));
  const proteinConsumedG = Math.max(0, Math.round(params.proteinConsumedG * 10) / 10);
  const carbsTargetG = Math.max(0, Math.round(params.carbsTargetG));
  const carbsConsumedG = Math.max(0, Math.round(params.carbsConsumedG * 10) / 10);
  const fatsTargetG = Math.max(0, Math.round(params.fatsTargetG));
  const fatsConsumedG = Math.max(0, Math.round(params.fatsConsumedG * 10) / 10);
  const waterTargetMl = Math.max(0, Math.round(params.waterTargetMl));
  const waterConsumedMl = Math.max(0, Math.round(params.waterConsumedMl));

  const pCal = proteinConsumedG * 4;
  const cCal = carbsConsumedG * 4;
  const fCal = fatsConsumedG * 9;
  const macroCaloriesFromConsumed = Math.round(pCal + cCal + fCal);
  const denom = macroCaloriesFromConsumed > 0 ? macroCaloriesFromConsumed : 1;

  return {
    dailyCaloriesTarget,
    caloriesConsumed,
    remainingCalories,
    overCalories,
    isOverCalorieTarget: remainingCalories < 0,
    proteinTargetG,
    proteinConsumedG,
    remainingProteinG: Math.round((proteinTargetG - proteinConsumedG) * 10) / 10,
    carbsTargetG,
    carbsConsumedG,
    remainingCarbsG: Math.round((carbsTargetG - carbsConsumedG) * 10) / 10,
    fatsTargetG,
    fatsConsumedG,
    remainingFatsG: Math.round((fatsTargetG - fatsConsumedG) * 10) / 10,
    waterTargetMl,
    waterConsumedMl,
    remainingWaterMl: Math.max(0, waterTargetMl - waterConsumedMl),
    macroCaloriesFromConsumed,
    proteinSharePct: macroCaloriesFromConsumed > 0 ? Math.round((pCal / denom) * 100) : 0,
    carbsSharePct: macroCaloriesFromConsumed > 0 ? Math.round((cCal / denom) * 100) : 0,
    fatsSharePct: macroCaloriesFromConsumed > 0 ? Math.round((fCal / denom) * 100) : 0,
  };
}

export interface FoodPer100gInput {
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g?: number;
  sugarPer100g?: number;
}

export interface ScaledNutrition {
  grams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
}

export function scaleFoodNutrition(food: FoodPer100gInput, grams: number): ScaledNutrition {
  const safeGrams = Math.max(1, Number(grams) || 100);
  const factor = safeGrams / 100;
  return {
    grams: Math.round(safeGrams * 10) / 10,
    calories: Math.round(food.caloriesPer100g * factor),
    proteinG: Math.round(food.proteinPer100g * factor * 10) / 10,
    carbsG: Math.round(food.carbsPer100g * factor * 10) / 10,
    fatsG: Math.round(food.fatsPer100g * factor * 10) / 10,
    fiberG: Math.round((food.fiberPer100g ?? 0) * factor * 10) / 10,
    sugarG: Math.round((food.sugarPer100g ?? 0) * factor * 10) / 10,
  };
}

export interface AtwaterReconciliation {
  expectedCalories: number;
  reportedCalories: number;
  driftCalories: number;
  isConsistent: boolean;
  reconciledCalories: number;
}

export function reconcileAtwaterCalories(params: {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}): AtwaterReconciliation {
  const expectedCalories = Math.max(
    0,
    Math.round(params.proteinG * 4 + params.carbsG * 4 + params.fatsG * 9)
  );
  const reportedCalories = Math.max(0, Math.round(params.calories));
  const driftCalories = Math.abs(reportedCalories - expectedCalories);
  const tolerance = Math.max(40, Math.round(expectedCalories * 0.18));
  const isConsistent = expectedCalories === 0 ? reportedCalories <= 40 : driftCalories <= tolerance;
  return {
    expectedCalories,
    reportedCalories,
    driftCalories,
    isConsistent,
    reconciledCalories: isConsistent ? reportedCalories : expectedCalories,
  };
}

export interface CatalogRecipeRef {
  id: string;
  diaryMealType: string;
  titleAr: string;
  titleEn: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  sourceName?: string;
}

export interface CatalogFoodRef {
  id: number;
  nameAr: string;
  nameEn: string;
  servingGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  source?: string;
}

export interface VerifiedMealSuggestion {
  titleEn: string;
  titleAr: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';
  quantityGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  verification: 'verified_recipe' | 'verified_food' | 'estimated';
  sourceLabelEn: string;
  sourceLabelAr: string;
  recipeId?: string;
  foodId?: number;
}

function normalizeCompare(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMealType(raw?: string): 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink' {
  if (
    raw === 'breakfast' ||
    raw === 'lunch' ||
    raw === 'dinner' ||
    raw === 'snack' ||
    raw === 'drink'
  ) {
    return raw;
  }
  return 'lunch';
}

export function verifyMealSuggestion(
  raw: {
    titleEn?: string;
    titleAr?: string;
    mealType?: string;
    quantityGrams?: number;
    calories?: number;
    proteinG?: number;
    carbsG?: number;
    fatsG?: number;
  },
  catalogRecipes: CatalogRecipeRef[],
  catalogFoods: CatalogFoodRef[]
): VerifiedMealSuggestion {
  const titleEn = String(raw.titleEn || raw.titleAr || 'Meal').trim().slice(0, 140);
  const titleAr = String(raw.titleAr || raw.titleEn || 'وجبة').trim().slice(0, 140);
  const normEn = normalizeCompare(titleEn);
  const normAr = normalizeCompare(titleAr);

  // 1. Try exact or strong match against NutriMind verified recipes
  const matchedRecipe = catalogRecipes.find((r) => {
    const rEn = normalizeCompare(r.titleEn);
    const rAr = normalizeCompare(r.titleAr);
    return (
      (normEn.length >= 4 && (rEn === normEn || rEn.includes(normEn) || normEn.includes(rEn))) ||
      (normAr.length >= 4 && (rAr === normAr || rAr.includes(normAr) || normAr.includes(rAr)))
    );
  });

  if (matchedRecipe) {
    const requestedGrams = Number(raw.quantityGrams);
    const scale =
      requestedGrams > 0 && matchedRecipe.servingGrams > 0
        ? Math.max(0.25, Math.min(4, requestedGrams / matchedRecipe.servingGrams))
        : 1;
    // Snap to exact 1 serving if close (within 12%)
    const finalScale = Math.abs(scale - 1) <= 0.12 ? 1 : scale;
    return {
      titleEn: matchedRecipe.titleEn,
      titleAr: matchedRecipe.titleAr,
      mealType: normalizeMealType(raw.mealType || matchedRecipe.diaryMealType),
      quantityGrams: Math.round(matchedRecipe.servingGrams * finalScale),
      calories: Math.round(matchedRecipe.calories * finalScale),
      proteinG: Math.round(matchedRecipe.proteinG * finalScale * 10) / 10,
      carbsG: Math.round(matchedRecipe.carbsG * finalScale * 10) / 10,
      fatsG: Math.round(matchedRecipe.fatsG * finalScale * 10) / 10,
      verification: 'verified_recipe',
      sourceLabelEn: matchedRecipe.sourceName || 'NutriMind Verified Recipe',
      sourceLabelAr: 'وصفة موثقة من مكتبة NutriMind',
      recipeId: matchedRecipe.id,
    };
  }

  // 2. Try matching against verified foods table
  const matchedFood = catalogFoods.find((f) => {
    const fEn = normalizeCompare(f.nameEn);
    const fAr = normalizeCompare(f.nameAr);
    return (
      (normEn.length >= 4 && (fEn === normEn || fEn.includes(normEn))) ||
      (normAr.length >= 4 && (fAr === normAr || fAr.includes(normAr)))
    );
  });

  if (matchedFood) {
    const grams =
      Number(raw.quantityGrams) > 0 ? Number(raw.quantityGrams) : matchedFood.servingGrams || 100;
    const scaled = scaleFoodNutrition(matchedFood, grams);
    return {
      titleEn: matchedFood.nameEn,
      titleAr: matchedFood.nameAr,
      mealType: normalizeMealType(raw.mealType),
      quantityGrams: Math.round(scaled.grams),
      calories: scaled.calories,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatsG: scaled.fatsG,
      verification: 'verified_food',
      sourceLabelEn: 'NutriMind Verified Food Database',
      sourceLabelAr: 'بيانات غذائية موثقة في NutriMind',
      foodId: matchedFood.id,
    };
  }

  // 3. Estimated / custom modified meal — enforce Atwater deterministic consistency
  const proteinG = Math.max(0, Math.round((Number(raw.proteinG) || 0) * 10) / 10);
  const carbsG = Math.max(0, Math.round((Number(raw.carbsG) || 0) * 10) / 10);
  const fatsG = Math.max(0, Math.round((Number(raw.fatsG) || 0) * 10) / 10);
  const check = reconcileAtwaterCalories({
    calories: Number(raw.calories) || 0,
    proteinG,
    carbsG,
    fatsG,
  });

  return {
    titleEn,
    titleAr,
    mealType: normalizeMealType(raw.mealType),
    quantityGrams: Math.max(10, Math.round(Number(raw.quantityGrams) || 250)),
    calories: check.reconciledCalories,
    proteinG,
    carbsG,
    fatsG,
    verification: 'estimated',
    sourceLabelEn: 'Estimated nutrition values',
    sourceLabelAr: 'قيم غذائية تقديرية',
  };
}

export function extractAndVerifySuggestions(
  rawText: string,
  catalogRecipes: CatalogRecipeRef[],
  catalogFoods: CatalogFoodRef[]
): {
  cleanText: string;
  suggestions: VerifiedMealSuggestion[];
} {
  const suggestions: VerifiedMealSuggestion[] = [];
  const regex = /\[MEAL_SUGGESTION\]([\s\S]*?)\[\/MEAL_SUGGESTION\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawText)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as Record<string, unknown>;
      if (parsed && (parsed.titleEn || parsed.titleAr)) {
        suggestions.push(verifyMealSuggestion(parsed, catalogRecipes, catalogFoods));
      }
    } catch {
      // ignore malformed tag
    }
  }
  const cleanText = rawText
    .replace(/\[MEAL_SUGGESTION\][\s\S]*?\[\/MEAL_SUGGESTION\]/g, '')
    .replace(/\[MEAL_SUGGESTION\][\s\S]*$/, '')
    .trim();

  return { cleanText, suggestions };
}
