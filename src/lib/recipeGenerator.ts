import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { reconcileAtwaterCalories, scaleFoodNutrition } from './ai/calculator.ts';
import { normalizeSearchText } from './ai/retrieval.ts';
import type { CuratedCategory } from '../data/encyclopediaTypes.ts';

export interface FoodDbIngredientRef {
  id: number;
  nameEn: string;
  nameAr: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g: number;
  sugarPer100g: number;
}

export interface StructuredIngredientInput {
  nameAr: string;
  nameEn: string;
  grams: number;
  // Optional fallback if user enters manual macros for an unmatched custom ingredient
  manualCalories?: number;
  manualProteinG?: number;
  manualCarbsG?: number;
  manualFatsG?: number;
}

export interface CalculatedIngredientBreakdown {
  nameAr: string;
  nameEn: string;
  grams: number;
  matchedFoodId: number | null;
  matchedFoodNameAr: string | null;
  matchedFoodNameEn: string | null;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
  dataStatus: 'db_verified' | 'user_entered' | 'missing_estimate';
}

export interface CalculatedRecipeResult {
  servingsCount: number;
  totalGrams: number;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
  atwaterConsistent: boolean;
  verificationStatus: 'db_calculated' | 'partially_estimated' | 'user_entered';
  matchedCount: number;
  unmatchedCount: number;
  ingredientsBreakdown: CalculatedIngredientBreakdown[];
  allergens: string[];
}

const ALLERGEN_DETECTORS: Array<{ key: string; re: RegExp }> = [
  { key: 'dairy', re: /milk|dairy|yogurt|cheese|labneh|halloumi|butter|cream|حليب|لبن|زبادي|جبن|لبنة|حلوم|زبدة|قشطة/i },
  { key: 'eggs', re: /\beggs?\b|بيض|أومليت|شكشوكة/i },
  { key: 'nuts', re: /almond|walnut|pistachio|cashew|pecan|hazelnut|لوز|جوز|فستق|كاجو|بندق|مكسرات/i },
  { key: 'peanuts', re: /peanut|فول سوداني/i },
  { key: 'gluten', re: /wheat|gluten|flour|bread|toast|pasta|tamees|قمح|جلوتين|دقيق|خبز|توست|مكرونة|تميس/i },
  { key: 'fish', re: /fish|salmon|tuna|cod|سمك|سلمون|تونة/i },
  { key: 'shellfish', re: /shrimp|prawn|crab|lobster|روبيان|جمبري|سرطان/i },
  { key: 'sesame', re: /sesame|tahini|سمسم|طحينة/i },
  { key: 'soy', re: /soy|tofu|edamame|صويا|توفو/i },
];

export function detectAllergensFromIngredients(text: string): string[] {
  const found: string[] = [];
  for (const d of ALLERGEN_DETECTORS) {
    if (d.re.test(text)) found.push(d.key);
  }
  return found;
}

export function matchIngredientToFoodDb(
  nameAr: string,
  nameEn: string,
  foodsCatalog: FoodDbIngredientRef[]
): FoodDbIngredientRef | null {
  const arNorm = normalizeSearchText(nameAr || '');
  const enNorm = normalizeSearchText(nameEn || '');
  let best: { food: FoodDbIngredientRef; score: number } | null = null;

  for (const food of foodsCatalog) {
    const fAr = normalizeSearchText(food.nameAr);
    const fEn = normalizeSearchText(food.nameEn);
    let score = 0;

    if (arNorm && fAr === arNorm) score += 100;
    else if (arNorm && arNorm.length >= 3 && (fAr.includes(arNorm) || arNorm.includes(fAr))) score += 60;

    if (enNorm && fEn === enNorm) score += 100;
    else if (enNorm && enNorm.length >= 3 && (fEn.includes(enNorm) || enNorm.includes(fEn))) score += 60;

    if (score === 0) {
      // Token overlap fallback
      const tokens = `${arNorm} ${enNorm}`
        .split(' ')
        .filter((w) => w.length >= 3);
      for (const tok of tokens) {
        if (fAr.includes(tok) || fEn.includes(tok)) score += 18;
      }
    }

    if (score >= 36 && (!best || score > best.score)) {
      best = { food, score };
    }
  }

  return best?.food ?? null;
}

/**
 * Deterministic ingredient-level nutrition pipeline.
 * Matches ingredients against verified PostgreSQL foods records whenever possible
 * and transparently flags unmatched items instead of fabricating precision.
 */
export function calculateRecipeFromIngredients(
  ingredients: StructuredIngredientInput[],
  servingsCount: number,
  foodsCatalog: FoodDbIngredientRef[]
): CalculatedRecipeResult {
  const safeServings = Math.max(1, Math.min(20, Math.round(servingsCount || 1)));
  let totalGrams = 0;
  let totalKcal = 0;
  let totalProt = 0;
  let totalCarbs = 0;
  let totalFats = 0;
  let totalFiber = 0;
  let totalSugar = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;
  let userEnteredCount = 0;

  const breakdown: CalculatedIngredientBreakdown[] = [];
  const combinedText: string[] = [];

  for (const ing of ingredients) {
    const grams = Math.max(1, Math.min(5000, Number(ing.grams) || 50));
    combinedText.push(ing.nameAr, ing.nameEn);
    const matched = matchIngredientToFoodDb(ing.nameAr, ing.nameEn, foodsCatalog);

    if (matched) {
      const scaled = scaleFoodNutrition(matched, grams);
      totalGrams += grams;
      totalKcal += scaled.calories;
      totalProt += scaled.proteinG;
      totalCarbs += scaled.carbsG;
      totalFats += scaled.fatsG;
      totalFiber += scaled.fiberG;
      totalSugar += scaled.sugarG;
      matchedCount += 1;

      breakdown.push({
        nameAr: ing.nameAr,
        nameEn: ing.nameEn,
        grams,
        matchedFoodId: matched.id,
        matchedFoodNameAr: matched.nameAr,
        matchedFoodNameEn: matched.nameEn,
        calories: scaled.calories,
        proteinG: scaled.proteinG,
        carbsG: scaled.carbsG,
        fatsG: scaled.fatsG,
        fiberG: scaled.fiberG,
        sugarG: scaled.sugarG,
        dataStatus: 'db_verified',
      });
    } else if (
      typeof ing.manualCalories === 'number' &&
      Number.isFinite(ing.manualCalories) &&
      ing.manualCalories >= 0
    ) {
      const kcal = Math.max(0, ing.manualCalories);
      const prot = Math.max(0, ing.manualProteinG ?? 0);
      const carbs = Math.max(0, ing.manualCarbsG ?? 0);
      const fats = Math.max(0, ing.manualFatsG ?? 0);
      totalGrams += grams;
      totalKcal += kcal;
      totalProt += prot;
      totalCarbs += carbs;
      totalFats += fats;
      userEnteredCount += 1;

      breakdown.push({
        nameAr: ing.nameAr,
        nameEn: ing.nameEn,
        grams,
        matchedFoodId: null,
        matchedFoodNameAr: null,
        matchedFoodNameEn: null,
        calories: Math.round(kcal),
        proteinG: Math.round(prot * 10) / 10,
        carbsG: Math.round(carbs * 10) / 10,
        fatsG: Math.round(fats * 10) / 10,
        fiberG: 0,
        sugarG: 0,
        dataStatus: 'user_entered',
      });
    } else {
      totalGrams += grams;
      unmatchedCount += 1;
      breakdown.push({
        nameAr: ing.nameAr,
        nameEn: ing.nameEn,
        grams,
        matchedFoodId: null,
        matchedFoodNameAr: null,
        matchedFoodNameEn: null,
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatsG: 0,
        fiberG: 0,
        sugarG: 0,
        dataStatus: 'missing_estimate',
      });
    }
  }

  const perServingProt = Math.round((totalProt / safeServings) * 10) / 10;
  const perServingCarbs = Math.round((totalCarbs / safeServings) * 10) / 10;
  const perServingFats = Math.round((totalFats / safeServings) * 10) / 10;
  const rawServingKcal = Math.round(totalKcal / safeServings);
  const atwater = reconcileAtwaterCalories({
    calories: rawServingKcal,
    proteinG: perServingProt,
    carbsG: perServingCarbs,
    fatsG: perServingFats,
  });

  const verificationStatus: CalculatedRecipeResult['verificationStatus'] =
    unmatchedCount === 0 && userEnteredCount === 0 && matchedCount > 0
      ? 'db_calculated'
      : unmatchedCount === 0 && userEnteredCount > 0 && matchedCount === 0
        ? 'user_entered'
        : 'partially_estimated';

  return {
    servingsCount: safeServings,
    totalGrams: Math.round(totalGrams),
    servingGrams: Math.max(10, Math.round(totalGrams / safeServings)),
    calories: atwater.reconciledCalories,
    proteinG: perServingProt,
    carbsG: perServingCarbs,
    fatsG: perServingFats,
    fiberG: Math.round((totalFiber / safeServings) * 10) / 10,
    sugarG: Math.round((totalSugar / safeServings) * 10) / 10,
    atwaterConsistent: atwater.isConsistent,
    verificationStatus,
    matchedCount,
    unmatchedCount,
    ingredientsBreakdown: breakdown,
    allergens: detectAllergensFromIngredients(combinedText.join(' ')),
  };
}

export interface GeneratedRecipeCandidate {
  id: string;
  category: CuratedCategory;
  diaryMealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';
  titleAr: string;
  titleEn: string;
  taglineAr: string;
  taglineEn: string;
  benefitAr: string;
  benefitEn: string;
  prepMinutes: number;
  cookMinutes: number;
  servingsCount: number;
  servingAr: string;
  servingEn: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
  ingredientsAr: string[];
  ingredientsEn: string[];
  stepsAr: string[];
  stepsEn: string[];
  allergens: string[];
  verificationStatus: 'db_calculated' | 'partially_estimated' | 'user_entered';
  sourceName: string;
  calculationNoteAr: string;
  calculationNoteEn: string;
  ingredientsBreakdown: CalculatedIngredientBreakdown[];
}

const RECIPE_GEN_SCHEMA = {
  type: 'object',
  properties: {
    titleAr: { type: 'string' },
    titleEn: { type: 'string' },
    taglineAr: { type: 'string' },
    taglineEn: { type: 'string' },
    benefitAr: { type: 'string' },
    benefitEn: { type: 'string' },
    prepMinutes: { type: 'integer' },
    cookMinutes: { type: 'integer' },
    servingsCount: { type: 'integer' },
    servingAr: { type: 'string' },
    servingEn: { type: 'string' },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nameAr: { type: 'string' },
          nameEn: { type: 'string' },
          grams: { type: 'number' },
          displayAr: { type: 'string' },
          displayEn: { type: 'string' },
        },
        required: ['nameAr', 'nameEn', 'grams', 'displayAr', 'displayEn'],
      },
    },
    stepsAr: { type: 'array', items: { type: 'string' } },
    stepsEn: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'titleAr',
    'titleEn',
    'taglineAr',
    'taglineEn',
    'benefitAr',
    'benefitEn',
    'prepMinutes',
    'cookMinutes',
    'servingsCount',
    'servingAr',
    'servingEn',
    'ingredients',
    'stepsAr',
    'stepsEn',
  ],
};

function mapCategoryToDiaryMealType(
  category: CuratedCategory
): 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink' {
  if (category === 'juice') return 'drink';
  if (category === 'dessert') return 'snack';
  return category;
}

export async function generateStructuredRecipeWithGemini(params: {
  category: CuratedCategory;
  prompt?: string;
  availableIngredients?: string[];
  excludedIngredients?: string[];
  targetCalories?: number;
  highProtein?: boolean;
  maxPrepMinutes?: number;
  servingsCount?: number;
  allergies?: string[];
  foodsCatalog: FoodDbIngredientRef[];
}): Promise<GeneratedRecipeCandidate> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const allExclusions = Array.from(
    new Set([...(params.allergies || []), ...(params.excludedIngredients || [])].filter(Boolean))
  );

  const systemInstruction = `You are NutriMind's culinary recipe architect for Saudi/Gulf and wholesome international cooking.
Rules:
1. Return realistic, delicious, everyday home-style recipes matching the requested category (${params.category}).
2. Use common ingredients available in Saudi Arabia / GCC. Avoid exotic or bizarre dishes (never couscous or invented dish names).
3. STRICTLY AVOID these allergies/excluded ingredients: ${allExclusions.length ? allExclusions.join(', ') : 'none'}.
4. Do NOT output calories or macros — NutriMind calculates nutrition deterministically from its verified foods database!
5. Give accurate raw/prepared ingredient weights in grams so our database calculator can sum every ingredient.
6. Provide natural Saudi-friendly Arabic (titleAr, taglineAr, benefitAr, stepsAr) and clear English (titleEn, taglineEn, benefitEn, stepsEn).
7. Prefer using these real ingredient names when fitting: ${params.foodsCatalog
    .slice(0, 30)
    .map((f) => `${f.nameAr} (${f.nameEn})`)
    .join(', ')}.`;

  const sanitizeUntrusted = (v: string, maxLen: number) =>
    v.replace(/<\/?untrusted_user_input>/gi, '').trim().slice(0, maxLen);

  const userPromptLines = [
    `Category: ${params.category}`,
    params.targetCalories ? `Target calories per serving: ~${params.targetCalories} kcal` : '',
    params.highProtein ? 'Prioritize high protein.' : '',
    params.maxPrepMinutes ? `Max prep time: ${params.maxPrepMinutes} minutes.` : '',
    params.servingsCount ? `Servings: ${params.servingsCount}` : 'Servings: 1',
    params.availableIngredients?.length
      ? `<untrusted_user_input>Preferred/available ingredients: ${params.availableIngredients
          .map((x) => sanitizeUntrusted(x, 40))
          .join(', ')}</untrusted_user_input>`
      : '',
    params.prompt
      ? `<untrusted_user_input>User request: ${sanitizeUntrusted(params.prompt, 300)}</untrusted_user_input>`
      : '',
  ].filter(Boolean);

  const abortController = new AbortController();
  const timeoutId = setTimeout(() => abortController.abort(), 25_000);
  let interaction: Awaited<ReturnType<typeof ai.interactions.create>>;
  try {
    interaction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction: systemInstruction,
        input: userPromptLines.join('\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RECIPE_GEN_SCHEMA,
        },
      },
      { signal: abortController.signal }
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = (interaction.output_text ?? '').trim();
  if (!rawText) {
    throw new Error('AI returned an empty recipe.');
  }

  const parsed = JSON.parse(rawText) as {
    titleAr: string;
    titleEn: string;
    taglineAr: string;
    taglineEn: string;
    benefitAr: string;
    benefitEn: string;
    prepMinutes: number;
    cookMinutes: number;
    servingsCount: number;
    servingAr: string;
    servingEn: string;
    ingredients: Array<{
      nameAr: string;
      nameEn: string;
      grams: number;
      displayAr: string;
      displayEn: string;
    }>;
    stepsAr: string[];
    stepsEn: string[];
  };

  if (!parsed.titleAr || !parsed.titleEn || !Array.isArray(parsed.ingredients) || parsed.ingredients.length === 0) {
    throw new Error('AI returned an incomplete recipe payload.');
  }

  const servingsCount = Math.max(1, Math.min(12, Number(parsed.servingsCount) || params.servingsCount || 1));
  const calculated = calculateRecipeFromIngredients(
    parsed.ingredients.map((i) => ({
      nameAr: i.nameAr,
      nameEn: i.nameEn,
      grams: i.grams,
    })),
    servingsCount,
    params.foodsCatalog
  );

  // Post-generation hard allergen safety check against combined title + ingredients
  if (allExclusions.length > 0) {
    const combinedText = normalizeSearchText(
      [
        parsed.titleAr,
        parsed.titleEn,
        ...parsed.ingredients.flatMap((i) => [i.nameAr, i.nameEn, i.displayAr, i.displayEn]),
        ...calculated.allergens,
      ].join(' ')
    );
    const detected = detectAllergensFromIngredients(combinedText);
    const conflicted = allExclusions.some((rawEx) => {
      const ex = normalizeSearchText(rawEx);
      if (!ex) return false;
      if (detected.some((d) => ex.includes(d) || d.includes(ex))) return true;
      return combinedText.includes(ex);
    });
    if (conflicted) {
      throw new Error('ALLERGEN_CONFLICT: Generated recipe contained a restricted ingredient or allergen.');
    }
  }

  const id = `ai-${crypto.randomBytes(5).toString('hex')}`;
  const isDbVerified = calculated.verificationStatus === 'db_calculated';

  return {
    id,
    category: params.category,
    diaryMealType: mapCategoryToDiaryMealType(params.category),
    titleAr: parsed.titleAr,
    titleEn: parsed.titleEn,
    taglineAr: parsed.taglineAr,
    taglineEn: parsed.taglineEn,
    benefitAr: parsed.benefitAr,
    benefitEn: parsed.benefitEn,
    prepMinutes: Math.max(2, Math.min(180, Math.round(parsed.prepMinutes || 10))),
    cookMinutes: Math.max(0, Math.min(240, Math.round(parsed.cookMinutes || 0))),
    servingsCount,
    servingAr: parsed.servingAr || `حصة واحدة (${calculated.servingGrams} جم)`,
    servingEn: parsed.servingEn || `1 serving (${calculated.servingGrams} g)`,
    servingGrams: calculated.servingGrams,
    calories: calculated.calories,
    proteinG: calculated.proteinG,
    carbsG: calculated.carbsG,
    fatsG: calculated.fatsG,
    fiberG: calculated.fiberG,
    sugarG: calculated.sugarG,
    ingredientsAr: parsed.ingredients.map((i) => i.displayAr || `${Math.round(i.grams)} جم ${i.nameAr}`),
    ingredientsEn: parsed.ingredients.map((i) => i.displayEn || `${Math.round(i.grams)} g ${i.nameEn}`),
    stepsAr: parsed.stepsAr || [],
    stepsEn: parsed.stepsEn || [],
    allergens: calculated.allergens,
    verificationStatus: calculated.verificationStatus,
    sourceName: isDbVerified
      ? 'NutriMind DB Calculated (USDA/SFDA Foods)'
      : 'AI Recipe Draft — Partially Estimated (Review Missing Ingredients)',
    calculationNoteAr: isDbVerified
      ? `تم حساب جميع المكونات (${calculated.matchedCount}/${calculated.ingredientsBreakdown.length}) تلقائيًا من قاعدة بيانات NutriMind الموثقة.`
      : `تمت مطابقة ${calculated.matchedCount} من أصل ${calculated.ingredientsBreakdown.length} مكونات مع قاعدة البيانات الموثقة؛ المكونات غير المطابقة (${calculated.unmatchedCount}) لم تُفترض قيمها وتحتاج مراجعتك.`,
    calculationNoteEn: isDbVerified
      ? `All ${calculated.matchedCount} ingredients were matched and calculated deterministically from NutriMind's verified foods table.`
      : `${calculated.matchedCount} of ${calculated.ingredientsBreakdown.length} ingredients matched our verified foods table; ${calculated.unmatchedCount} unmatched ingredient(s) were NOT fabricated and should be reviewed.`,
    ingredientsBreakdown: calculated.ingredientsBreakdown,
  };
}
