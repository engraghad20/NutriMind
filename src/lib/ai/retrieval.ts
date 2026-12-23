import { and, desc, eq, gte, lte, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  activityLogs,
  bodyMeasurements,
  favoriteFoods,
  foods,
  habitDefinitions,
  habitLogs,
  mealEntries,
  mealPlanItems,
  nutritionGoals,
  products,
  userProfiles,
  waterLogs,
  weightLogs,
} from '../../db/schema.ts';
import {
  getCachedPublicFoods,
  getCachedRecipesCatalog,
  getUserLocalTodayIso,
} from '../catalogCache.ts';
import { calculateNutritionMetrics } from '../nutritionCalc.ts';
import { computeDailyBalance, scaleFoodNutrition, type DailyBalanceMetrics } from './calculator.ts';
import { sanitizeUntrustedText, type HistoryTurn, type SupportedLang } from './guardrails.ts';

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(text: string): string[] {
  const norm = normalizeSearchText(text);
  const rawTokens = norm.split(' ').filter((w) => w.length >= 2);
  const expanded = new Set<string>();

  const synonyms: Record<string, string[]> = {
    بيضه: ['بيض', 'egg', 'eggs'],
    بيض: ['بيض', 'egg', 'eggs'],
    بيضة: ['بيض', 'egg', 'eggs'],
    بيضتين: ['بيض', 'egg', 'eggs'],
    egg: ['egg', 'eggs', 'بيض'],
    eggs: ['egg', 'eggs', 'بيض'],
    دجاج: ['chicken', 'دجاج'],
    chicken: ['chicken', 'دجاج'],
    رز: ['ارز', 'rice'],
    ارز: ['ارز', 'rice'],
    rice: ['rice', 'ارز'],
    شوفان: ['oats', 'oat', 'شوفان'],
    oats: ['oats', 'oat', 'شوفان'],
    زبادي: ['yogurt', 'زبادي'],
    yogurt: ['yogurt', 'زبادي'],
    تفاحه: ['تفاح', 'apple'],
    تفاح: ['تفاح', 'apple'],
    apple: ['apple', 'تفاح'],
    موزه: ['موز', 'banana'],
    موز: ['موز', 'banana'],
    banana: ['banana', 'موز'],
    تمر: ['dates', 'تمر'],
    dates: ['dates', 'تمر'],
    سمك: ['fish', 'salmon', 'tuna', 'سمك'],
    fish: ['fish', 'سمك'],
    قهوه: ['coffee', 'قهوه'],
    coffee: ['coffee', 'قهوه'],
    فطور: ['breakfast', 'فطور'],
    breakfast: ['breakfast', 'فطور'],
    غداء: ['lunch', 'غداء'],
    lunch: ['lunch', 'غداء'],
    عشاء: ['dinner', 'عشاء'],
    dinner: ['dinner', 'عشاء'],
    سناك: ['snack', 'سناك'],
    snack: ['snack', 'سناك'],
    عصير: ['juice', 'smoothie', 'عصير'],
    سموذي: ['smoothie', 'سموذي'],
    حلوى: ['dessert', 'pudding', 'حلوى', 'حلويات'],
    حلويات: ['dessert', 'حلويات'],
    dessert: ['dessert', 'sweet', 'حلوى'],
  };

  for (const tok of rawTokens) {
    expanded.add(tok);
    if (tok.startsWith('ال') && tok.length >= 4) {
      const stripped = tok.slice(2);
      expanded.add(stripped);
      if (stripped.endsWith('ه') && stripped.length >= 4) {
        expanded.add(stripped.slice(0, -1));
      }
      if (synonyms[stripped]) {
        for (const syn of synonyms[stripped]) expanded.add(syn);
      }
    }
    if (tok.endsWith('ه') && tok.length >= 4) {
      expanded.add(tok.slice(0, -1));
    }
    if (tok.endsWith('s') && tok.length >= 4) {
      expanded.add(tok.slice(0, -1));
    }
    if (synonyms[tok]) {
      for (const syn of synonyms[tok]) expanded.add(syn);
    }
  }
  return Array.from(expanded);
}

export interface RetrievedFoodFact {
  id: number;
  nameAr: string;
  nameEn: string;
  category: string;
  servingNameAr: string;
  servingNameEn: string;
  servingGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g: number;
  servingCalories: number;
  servingProteinG: number;
  servingCarbsG: number;
  servingFatsG: number;
  source: string;
}

export interface RetrievedRecipeFact {
  id: string;
  category: string;
  diaryMealType: string;
  titleAr: string;
  titleEn: string;
  servingAr: string;
  servingEn: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  ingredientsAr: string[];
  ingredientsEn: string[];
  sourceName: string;
}

export interface RetrievedProductFact {
  barcode: string;
  nameAr: string;
  nameEn: string;
  brand: string;
  servingSize: string;
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatsPer100g: number | null;
  caloriesPerServing: number | null;
  source: string;
}

export interface AuthorizedAssistantContext {
  lang: SupportedLang;
  sharePersonalContext: boolean;
  displayName?: string;
  age?: number;
  isUnder18: boolean;
  gender?: string;
  heightCm?: number;
  currentWeightKg?: number;
  targetWeightKg?: number;
  activityLevel?: string;
  goalType: string;
  bmr?: number;
  tdee?: number;
  balance: DailyBalanceMetrics;
  dietaryPreferences: string[];
  allergies: string[];
  profileNote?: string;
  healthNote?: string;
  todaysMeals: Array<{
    mealType: string;
    title: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  }>;
  plannedMeals: Array<{
    planDate: string;
    mealType: string;
    title: string;
    calories: number;
  }>;
  savedFavorites: Array<{
    kind: 'recipe' | 'food';
    title: string;
    calories: number;
  }>;
  recentDiarySummary: {
    daysLogged: number;
    avgDailyCalories: number;
    recentMealTitles: string[];
  };
  recentWeights: Array<{ logDate: string; weightKg: number }>;
  weeklyActivitySummary: {
    sessionsCount: number;
    totalMinutes: number;
    totalSteps: number;
    recentTypes: string[];
  };
  latestMeasurement: {
    logDate: string;
    waistCm: number;
    whtr: number;
  } | null;
  habitsToday: {
    completedCount: number;
    totalActive: number;
    completedTitles: string[];
  };
  verifiedFoods: RetrievedFoodFact[];
  verifiedRecipes: RetrievedRecipeFact[];
  verifiedProducts: RetrievedProductFact[];
  allRecipesCatalog: RetrievedRecipeFact[];
  allFoodsCatalog: RetrievedFoodFact[];
  knowledgeSnippets: string[];
}

function buildKnowledgeSnippets(params: {
  message: string;
  intent: string;
  isUnder18: boolean;
}): string[] {
  const msg = params.message.toLowerCase();
  const snippets: string[] = [];

  if (params.isUnder18) {
    snippets.push(
      'NutriMind Under-18 Safety Policy: Users under 18 never receive calorie-deficit weight-loss targets or adult BMI/WHtR cutoffs. Focus on balanced growth, regular meals, hydration, and consulting a pediatric/healthcare specialist.'
    );
  }

  if (
    params.intent === 'nutrition_science' ||
    params.intent === 'personal_progress' ||
    /(bmr|tdee|سعرات|احتياج|حرق|mifflin|fiber|ألياف|protein|بروتين|water|ماء|whtr|خصر)/i.test(msg)
  ) {
    snippets.push(
      'NutriMind Science Basis: Energy targets use Mifflin-St Jeor (BMR) × activity multiplier (1.2 sedentary to 1.9 athlete) for TDEE; healthy fiber reference is ~14 g per 1,000 kcal (IOM/USDA); general hydration baseline is ~35 ml/kg/day (2,000–4,000 ml); adult WHtR screening uses NICE NG246 (<0.50 healthy central range, 0.50–0.59 increased, ≥0.60 higher risk).'
    );
  }

  if (
    params.intent === 'platform_help' ||
    /(باركود|مسح|صورة|مخطط|سجل|تصدير|تذكير|barcode|scan|photo|planner|diary|export|reminder|nutrimind)/i.test(
      msg
    )
  ) {
    snippets.push(
      'NutriMind Platform Features: (1) Food Library (/foods) has 75 verified recipes across Breakfast, Lunch, Dinner, Snacks, Juices plus verified foods; (2) Scanner (/scan) supports live EAN/UPC barcode lookup via Open Food Facts (100g vs serving basis) and AI dish photo estimation; (3) Food Diary (/meals) logs meals by date; (4) Meal Planner (/planner) schedules Sat–Fri plans and builds a grocery list; (5) Wellness & Fitness (/fitness) tracks workouts, steps, waist/WHtR, and daily habits; (6) Profile (/profile) manages goals, reminders, and JSON export.'
    );
  }

  return snippets;
}

export async function retrieveAuthorizedContext(params: {
  uid: number;
  displayName?: string;
  message: string;
  history: HistoryTurn[];
  lang: SupportedLang;
  intent: string;
  sharePersonalContext: boolean;
  excludedIngredients: string[];
}): Promise<AuthorizedAssistantContext> {
  const date = await getUserLocalTodayIso(params.uid);
  const weekAgo = addDaysIso(date, -6);

  const [
    profileRows,
    goalRows,
    todaysEntries,
    todaysWaterRows,
    upcomingPlanRows,
    recentWeightRows,
    recentActivityRows,
    latestMeasurementRows,
    habitDefsRows,
    todaysHabitLogRows,
    publicFoodsCached,
    ownPrivateFoods,
    allRecipesRows,
    cachedProductsRows,
    favoriteRows,
    recentDiaryRows,
  ] = await Promise.all([
    db.select().from(userProfiles).where(eq(userProfiles.userId, params.uid)).limit(1),
    db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, params.uid)).limit(1),
    db
      .select()
      .from(mealEntries)
      .where(and(eq(mealEntries.userId, params.uid), eq(mealEntries.logDate, date))),
    db
      .select()
      .from(waterLogs)
      .where(and(eq(waterLogs.userId, params.uid), eq(waterLogs.logDate, date))),
    db
      .select()
      .from(mealPlanItems)
      .where(
        and(
          eq(mealPlanItems.userId, params.uid),
          gte(mealPlanItems.planDate, date),
          lte(mealPlanItems.planDate, addDaysIso(date, 2))
        )
      )
      .orderBy(mealPlanItems.planDate, mealPlanItems.id),
    db
      .select()
      .from(weightLogs)
      .where(eq(weightLogs.userId, params.uid))
      .orderBy(desc(weightLogs.logDate))
      .limit(7),
    db
      .select()
      .from(activityLogs)
      .where(and(eq(activityLogs.userId, params.uid), gte(activityLogs.logDate, weekAgo)))
      .orderBy(desc(activityLogs.logDate)),
    db
      .select()
      .from(bodyMeasurements)
      .where(eq(bodyMeasurements.userId, params.uid))
      .orderBy(desc(bodyMeasurements.logDate))
      .limit(1),
    db
      .select()
      .from(habitDefinitions)
      .where(and(eq(habitDefinitions.userId, params.uid), eq(habitDefinitions.active, true))),
    db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, params.uid), eq(habitLogs.logDate, date), eq(habitLogs.completed, true))),
    getCachedPublicFoods(),
    db
      .select()
      .from(foods)
      .where(and(eq(foods.isPublic, false), eq(foods.createdByUserId, params.uid))),
    getCachedRecipesCatalog(),
    db
      .select()
      .from(products)
      .where(or(eq(products.source, 'openfoodfacts'), eq(products.createdByUserId, params.uid)))
      .orderBy(desc(products.cachedAt))
      .limit(40),
    db
      .select()
      .from(favoriteFoods)
      .where(eq(favoriteFoods.userId, params.uid))
      .limit(25),
    db
      .select()
      .from(mealEntries)
      .where(and(eq(mealEntries.userId, params.uid), gte(mealEntries.logDate, weekAgo)))
      .orderBy(desc(mealEntries.logDate)),
  ]);

  const publicAndOwnFoods = [...publicFoodsCached, ...ownPrivateFoods];

  const profile = profileRows[0];
  const goals = goalRows[0] ?? {
    dailyCalories: 2000,
    proteinG: 140,
    carbsG: 210,
    fatsG: 65,
    waterMl: 2500,
  };

  const totals = todaysEntries.reduce(
    (acc, e) => {
      acc.calories += e.calories;
      acc.proteinG += e.proteinG;
      acc.carbsG += e.carbsG;
      acc.fatsG += e.fatsG;
      return acc;
    },
    { calories: 0, proteinG: 0, carbsG: 0, fatsG: 0 }
  );
  const waterConsumedMl = todaysWaterRows.reduce((sum, w) => sum + w.amountMl, 0);

  const balance = computeDailyBalance({
    dailyCaloriesTarget: params.sharePersonalContext ? goals.dailyCalories : 2000,
    caloriesConsumed: params.sharePersonalContext ? totals.calories : 0,
    proteinTargetG: params.sharePersonalContext ? goals.proteinG : 120,
    proteinConsumedG: params.sharePersonalContext ? totals.proteinG : 0,
    carbsTargetG: params.sharePersonalContext ? goals.carbsG : 220,
    carbsConsumedG: params.sharePersonalContext ? totals.carbsG : 0,
    fatsTargetG: params.sharePersonalContext ? goals.fatsG : 65,
    fatsConsumedG: params.sharePersonalContext ? totals.fatsG : 0,
    waterTargetMl: params.sharePersonalContext ? goals.waterMl : 2500,
    waterConsumedMl: params.sharePersonalContext ? waterConsumedMl : 0,
  });

  const isUnder18 = profile ? profile.age < 18 : false;
  const computedMetrics = profile
    ? calculateNutritionMetrics({
        gender: profile.gender,
        age: profile.age,
        heightCm: profile.heightCm,
        currentWeightKg: profile.currentWeightKg,
        targetWeightKg: profile.targetWeightKg,
        activityLevel: profile.activityLevel,
        goalType: profile.goalType,
      })
    : null;

  // Query tokens from current message + last user message for contextual retrieval
  const lastUserTurn = params.history.filter((h) => h.role === 'user').slice(-1)[0]?.text ?? '';
  const tokens = tokenizeQuery(`${params.message} ${lastUserTurn}`);
  const msgNorm = normalizeSearchText(params.message);

  // Merge profile allergies + prompt exclusions for hard filtering
  const profileAllergies = params.sharePersonalContext ? profile?.allergies ?? [] : [];
  const exclusionSet = new Set<string>([
    ...params.excludedIngredients.map((x) => normalizeSearchText(x)),
    ...profileAllergies.map((x) => normalizeSearchText(x)).filter(Boolean),
  ]);

  const containsExcluded = (haystack: string): boolean => {
    if (exclusionSet.size === 0) return false;
    const normHay = normalizeSearchText(haystack);
    for (const ex of exclusionSet) {
      if (ex.length >= 2 && normHay.includes(ex)) return true;
    }
    return false;
  };

  // Map & score verified foods
  const allFoodsCatalog: RetrievedFoodFact[] = publicAndOwnFoods.map((f) => {
    const scaled = scaleFoodNutrition(
      {
        caloriesPer100g: f.caloriesPer100g,
        proteinPer100g: f.proteinPer100g,
        carbsPer100g: f.carbsPer100g,
        fatsPer100g: f.fatsPer100g,
        fiberPer100g: f.fiberPer100g,
        sugarPer100g: f.sugarPer100g,
      },
      f.servingGrams || 100
    );
    return {
      id: f.id,
      nameAr: f.nameAr,
      nameEn: f.nameEn,
      category: f.category,
      servingNameAr: f.servingNameAr,
      servingNameEn: f.servingNameEn,
      servingGrams: f.servingGrams,
      caloriesPer100g: f.caloriesPer100g,
      proteinPer100g: f.proteinPer100g,
      carbsPer100g: f.carbsPer100g,
      fatsPer100g: f.fatsPer100g,
      fiberPer100g: f.fiberPer100g,
      servingCalories: scaled.calories,
      servingProteinG: scaled.proteinG,
      servingCarbsG: scaled.carbsG,
      servingFatsG: scaled.fatsG,
      source: f.source,
    };
  });

  const scoredFoods = allFoodsCatalog
    .filter((f) => !containsExcluded(`${f.nameAr} ${f.nameEn}`))
    .map((f) => {
      const hay = normalizeSearchText(`${f.nameAr} ${f.nameEn} ${f.category}`);
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 4;
      }
      if (f.source === 'verified') score += 0.5;
      return { f, score };
    })
    .filter((x) => x.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => x.f);

  // Score recipes while strictly excluding allergies & requested exclusions
  const wantsHighProtein = /بروتين|protein/i.test(msgNorm);
  const wantsLight = /خفيف|اقل سعر|سعرات|light|low cal/i.test(msgNorm);
  const wantsBreakfast = /فطور|صباح|breakfast/i.test(`${params.message} ${lastUserTurn}`);
  const wantsLunch = /غداء|lunch/i.test(`${params.message} ${lastUserTurn}`);
  const wantsDinner = /عشاء|مساء|dinner/i.test(`${params.message} ${lastUserTurn}`);
  const wantsSnack = /سناك|snack/i.test(`${params.message} ${lastUserTurn}`);
  const wantsJuice = /عصير|سموذي|مشروب|juice|smoothie|drink/i.test(`${params.message} ${lastUserTurn}`);

  const eligibleRecipes = allRecipesRows.filter((r) => {
    const fullText = `${r.titleAr} ${r.titleEn} ${r.ingredientsAr.join(' ')} ${r.ingredientsEn.join(' ')}`;
    return !containsExcluded(fullText);
  });

  const scoredRecipes = eligibleRecipes.map((r) => {
    const hay = normalizeSearchText(
      `${r.titleAr} ${r.titleEn} ${r.category} ${r.ingredientsAr.join(' ')} ${r.ingredientsEn.join(' ')}`
    );
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 3;
    }
    if (wantsBreakfast && r.category === 'breakfast') score += 6;
    if (wantsLunch && r.category === 'lunch') score += 6;
    if (wantsDinner && r.category === 'dinner') score += 6;
    if (wantsSnack && r.category === 'snack') score += 6;
    if (wantsJuice && r.category === 'juice') score += 6;
    if (wantsHighProtein && r.proteinG >= 20) score += 4;
    if (wantsLight && r.calories <= 360) score += 3;
    if (
      params.sharePersonalContext &&
      balance.remainingCalories > 0 &&
      r.calories <= balance.remainingCalories + 80
    ) {
      score += 2;
    }
    return { r, score };
  });

  scoredRecipes.sort((a, b) => b.score - a.score);
  const pickedRecipeIds = new Set<string>();
  const verifiedRecipes: RetrievedRecipeFact[] = [];
  for (const item of scoredRecipes) {
    if (item.score > 0 && verifiedRecipes.length < 12) {
      pickedRecipeIds.add(item.r.id);
      verifiedRecipes.push(item.r);
    }
  }
  for (const cat of ['breakfast', 'lunch', 'dinner', 'snack', 'juice']) {
    const extra = eligibleRecipes.filter((r) => r.category === cat && !pickedRecipeIds.has(r.id));
    for (const item of extra.slice(0, 2)) {
      if (verifiedRecipes.length >= 18) break;
      pickedRecipeIds.add(item.id);
      verifiedRecipes.push(item);
    }
  }

  // Cached barcode products matching query
  const verifiedProducts: RetrievedProductFact[] = cachedProductsRows
    .filter((p) => {
      const hay = normalizeSearchText(`${p.nameAr} ${p.nameEn} ${p.brand}`);
      return tokens.some((tok) => tok.length >= 3 && hay.includes(tok));
    })
    .slice(0, 4)
    .map((p) => ({
      barcode: p.barcode,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      brand: p.brand,
      servingSize: p.servingSize,
      caloriesPer100g: p.caloriesPer100g,
      proteinPer100g: p.proteinPer100g,
      carbsPer100g: p.carbsPer100g,
      fatsPer100g: p.fatsPer100g,
      caloriesPerServing: p.caloriesPerServing,
      source: p.source,
    }));

  // Habit progress
  const activeHabitMap = new Map(habitDefsRows.map((h) => [h.id, h]));
  const completedTitles = todaysHabitLogRows
    .map((hl) => activeHabitMap.get(hl.habitId))
    .filter((h): h is NonNullable<typeof h> => Boolean(h))
    .map((h) => (params.lang === 'ar' ? h.titleAr : h.titleEn));

  // Activity summary
  const totalMinutes = recentActivityRows.reduce((s, a) => s + a.durationMin, 0);
  const totalSteps = recentActivityRows.reduce((s, a) => s + (a.steps ?? 0), 0);
  const recentTypes = Array.from(new Set(recentActivityRows.map((a) => a.activityType))).slice(0, 4);

  const knowledgeSnippets = buildKnowledgeSnippets({
    message: params.message,
    intent: params.intent,
    isUnder18,
  });

  return {
    lang: params.lang,
    sharePersonalContext: params.sharePersonalContext,
    displayName: params.displayName ? sanitizeUntrustedText(params.displayName, 60) : undefined,
    age: params.sharePersonalContext ? profile?.age : undefined,
    isUnder18,
    gender: params.sharePersonalContext ? profile?.gender : undefined,
    heightCm: params.sharePersonalContext ? profile?.heightCm : undefined,
    currentWeightKg: params.sharePersonalContext ? profile?.currentWeightKg : undefined,
    targetWeightKg: params.sharePersonalContext ? profile?.targetWeightKg : undefined,
    activityLevel: params.sharePersonalContext ? profile?.activityLevel : undefined,
    goalType: params.sharePersonalContext ? profile?.goalType ?? 'maintain' : 'general',
    bmr: params.sharePersonalContext ? computedMetrics?.bmr : undefined,
    tdee: params.sharePersonalContext ? computedMetrics?.tdee : undefined,
    balance,
    dietaryPreferences: params.sharePersonalContext ? profile?.dietaryPreferences ?? [] : [],
    allergies: profileAllergies,
    profileNote:
      params.sharePersonalContext && profile?.notes
        ? sanitizeUntrustedText(profile.notes, 200)
        : undefined,
    healthNote:
      params.sharePersonalContext && profile?.healthNote
        ? sanitizeUntrustedText(profile.healthNote, 200)
        : undefined,
    todaysMeals: params.sharePersonalContext
      ? todaysEntries.map((e) => ({
          mealType: e.mealType,
          title: sanitizeUntrustedText(params.lang === 'ar' ? e.titleAr : e.titleEn, 100),
          calories: Math.round(e.calories),
          proteinG: Math.round(e.proteinG * 10) / 10,
          carbsG: Math.round(e.carbsG * 10) / 10,
          fatsG: Math.round(e.fatsG * 10) / 10,
        }))
      : [],
    plannedMeals: params.sharePersonalContext
      ? upcomingPlanRows.map((p) => ({
          planDate: p.planDate,
          mealType: p.mealType,
          title: sanitizeUntrustedText(params.lang === 'ar' ? p.titleAr : p.titleEn, 100),
          calories: Math.round(p.calories),
        }))
      : [],
    savedFavorites: params.sharePersonalContext
      ? favoriteRows
          .map((fav) => {
            if (fav.recipeId) {
              const r = allRecipesRows.find((x) => x.id === fav.recipeId);
              if (r) {
                return {
                  kind: 'recipe' as const,
                  title: sanitizeUntrustedText(params.lang === 'ar' ? r.titleAr : r.titleEn, 100),
                  calories: Math.round(r.calories),
                };
              }
            }
            if (fav.foodId) {
              const f = allFoodsCatalog.find((x) => x.id === fav.foodId);
              if (f) {
                return {
                  kind: 'food' as const,
                  title: sanitizeUntrustedText(params.lang === 'ar' ? f.nameAr : f.nameEn, 100),
                  calories: Math.round(f.servingCalories),
                };
              }
            }
            return null;
          })
          .filter((x): x is { kind: 'recipe' | 'food'; title: string; calories: number } => Boolean(x))
      : [],
    recentDiarySummary: params.sharePersonalContext
      ? (() => {
          const byDate = new Map<string, number>();
          for (const entry of recentDiaryRows) {
            byDate.set(entry.logDate, (byDate.get(entry.logDate) ?? 0) + entry.calories);
          }
          const daysLogged = byDate.size;
          const total = Array.from(byDate.values()).reduce((a, b) => a + b, 0);
          return {
            daysLogged,
            avgDailyCalories: daysLogged > 0 ? Math.round(total / daysLogged) : 0,
            recentMealTitles: Array.from(
              new Set(recentDiaryRows.slice(0, 8).map((e) => (params.lang === 'ar' ? e.titleAr : e.titleEn)))
            ).slice(0, 6),
          };
        })()
      : { daysLogged: 0, avgDailyCalories: 0, recentMealTitles: [] },
    recentWeights: params.sharePersonalContext
      ? recentWeightRows.map((w) => ({ logDate: w.logDate, weightKg: w.weightKg }))
      : [],
    weeklyActivitySummary: params.sharePersonalContext
      ? {
          sessionsCount: recentActivityRows.length,
          totalMinutes,
          totalSteps,
          recentTypes,
        }
      : { sessionsCount: 0, totalMinutes: 0, totalSteps: 0, recentTypes: [] },
    latestMeasurement:
      params.sharePersonalContext && latestMeasurementRows[0]
        ? {
            logDate: latestMeasurementRows[0].logDate,
            waistCm: latestMeasurementRows[0].waistCm,
            whtr: latestMeasurementRows[0].whtr,
          }
        : null,
    habitsToday: params.sharePersonalContext
      ? {
          completedCount: completedTitles.length,
          totalActive: habitDefsRows.length,
          completedTitles,
        }
      : { completedCount: 0, totalActive: 0, completedTitles: [] },
    verifiedFoods: scoredFoods,
    verifiedRecipes,
    verifiedProducts,
    allRecipesCatalog: allRecipesRows,
    allFoodsCatalog: allFoodsCatalog,
    knowledgeSnippets,
  };
}
