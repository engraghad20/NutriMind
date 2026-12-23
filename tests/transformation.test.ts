import assert from 'node:assert/strict';
import { CURATED_MEALS } from '../src/data/curatedMeals.ts';
import {
  DESSERT_ALLERGENS_MAP,
  DESSERT_IMAGE_URL_MAP,
  SAUDI_DESSERT_MEALS,
} from '../src/data/saudiDesserts.ts';
import {
  isEmailTypePaused,
  isOptionalEmailEnabled,
  SECURITY_ONLY_EMAIL_TYPES,
} from '../src/lib/emailService.ts';
import {
  generateIntelligentMealPlan,
  pickReplacementRecipe,
  type PlannerRecipeCandidate,
} from '../src/lib/mealPlannerEngine.ts';
import { calculateRecipeFromIngredients } from '../src/lib/recipeGenerator.ts';
import { getCurrentMonthKey, getPlanEntitlements, SUBSCRIPTION_PLANS } from '../src/lib/subscriptions.ts';

let passed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

const CATALOG: PlannerRecipeCandidate[] = [
  ...CURATED_MEALS.map((m) => ({
    id: m.id,
    category: m.category,
    diaryMealType: m.diaryMealType,
    titleAr: m.titleAr,
    titleEn: m.titleEn,
    servingGrams: m.servingGrams,
    calories: m.calories,
    proteinG: m.proteinG,
    carbsG: m.carbsG,
    fatsG: m.fatsG,
    prepMinutes: m.prepMinutes,
    ingredientsAr: m.ingredientsAr,
    ingredientsEn: m.ingredientsEn,
    imageUrl: m.imageUrl,
    imageKey: m.imageKey ?? null,
    allergens: [],
  })),
  ...SAUDI_DESSERT_MEALS.map((d) => ({
    id: d.id,
    category: d.category,
    diaryMealType: d.diaryMealType,
    titleAr: d.titleAr,
    titleEn: d.titleEn,
    servingGrams: d.servingGrams,
    calories: d.calories,
    proteinG: d.proteinG,
    carbsG: d.carbsG,
    fatsG: d.fatsG,
    prepMinutes: d.prepMinutes,
    ingredientsAr: d.ingredientsAr,
    ingredientsEn: d.ingredientsEn,
    imageUrl: d.imageUrl || null,
    imageKey: null,
    allergens: DESSERT_ALLERGENS_MAP[d.id] ?? [],
  })),
];

check('1. Core 75 recipes + 15 healthy desserts preserved with Atwater consistency and unique images', () => {
  assert.equal(CURATED_MEALS.length, 75, 'Core recipe count must remain exactly 75');
  assert.equal(SAUDI_DESSERT_MEALS.length, 15, 'Should include 15 unique healthy desserts');
  const ids = new Set(SAUDI_DESSERT_MEALS.map((d) => d.id));
  assert.equal(ids.size, 15, 'All 15 dessert IDs must be unique');
  const readyUrls = SAUDI_DESSERT_MEALS.filter((d) => d.imageStatus === 'ready').map((d) => d.imageUrl);
  assert.equal(Object.keys(DESSERT_IMAGE_URL_MAP).length, 15, 'Should map all 15 cohesive generated dessert photos');
  assert.equal(readyUrls.length, 15, 'All 15 desserts should have ready photos');
  assert.equal(new Set(readyUrls).size, 15, 'Dessert image URLs must be completely unique (no duplicates)');
  assert.equal(
    SAUDI_DESSERT_MEALS.filter((d) => d.imageStatus === 'pending' || !d.imageUrl).length,
    0,
    'Zero desserts should remain pending'
  );
  for (const d of SAUDI_DESSERT_MEALS) {
    const atwater = d.proteinG * 4 + d.carbsG * 4 + d.fatsG * 9;
    const diff = Math.abs(atwater - d.calories);
    assert.ok(diff <= 35, `Dessert ${d.id} Atwater diff too high: ${diff} kcal (${d.calories} vs ${atwater})`);
  }
});

check('2. Intelligent 1-day meal plan fits target and includes healthy dessert', () => {
  const plan = generateIntelligentMealPlan(CATALOG, {
    startDate: '2026-12-20',
    durationDays: 1,
    mealsPerDay: 4,
    includeDessert: true,
    includeDrink: false,
    allergies: [],
    dislikedIngredients: [],
    dietaryPreferences: [],
    preferredProteinRotation: true,
    calorieTarget: 2000,
    proteinTargetG: 140,
    carbsTargetG: 210,
    fatsTargetG: 65,
  });
  assert.equal(plan.dailySummaries.length, 1);
  assert.equal(plan.entries.length, 4);
  assert.ok(
    Math.abs(plan.validation.calorieDeltaPct) <= 15,
    `Expected daily calories within ±15%, got ${plan.validation.calorieDeltaPct}%`
  );
  assert.ok(plan.validation.valid);
});

check('3. Intelligent 7-day plan enforces hard dairy & nuts allergy filter', () => {
  const plan = generateIntelligentMealPlan(CATALOG, {
    startDate: '2026-12-20',
    durationDays: 7,
    mealsPerDay: 4,
    includeDessert: true,
    includeDrink: true,
    allergies: ['dairy', 'nuts'],
    dislikedIngredients: [],
    dietaryPreferences: [],
    preferredProteinRotation: true,
    calorieTarget: 1900,
    proteinTargetG: 130,
    carbsTargetG: 200,
    fatsTargetG: 60,
  });
  assert.equal(plan.dailySummaries.length, 7);
  assert.ok(plan.entries.length >= 20, `Expected at least 20 planned meals, got ${plan.entries.length}`);
  const bannedRe = /milk|yogurt|cheese|labneh|halloumi|butter|cream|almond|walnut|pistachio|peanut|cashew|hazelnut|حليب|زبادي|جبن|لبنة|حلوم|زبدة|لوز|جوز|فستق|فول سوداني|كاجو/i;
  for (const entry of plan.entries) {
    const rec = CATALOG.find((c) => c.id === entry.recipeId)!;
    assert.ok(!(rec.allergens ?? []).includes('dairy'), `Dairy allergen leaked: ${rec.id}`);
    assert.ok(!(rec.allergens ?? []).includes('nuts'), `Nuts allergen leaked: ${rec.id}`);
    const haystack = `${rec.titleEn} ${rec.titleAr} ${rec.ingredientsEn.join(' ')} ${rec.ingredientsAr.join(' ')}`;
    assert.ok(!bannedRe.test(haystack), `Ingredient allergen leaked in ${rec.id}: ${haystack}`);
  }
});

check('4. Intelligent 30-day plan scales smoothly with protein rotation & no locked slot overwrite', () => {
  const lockedKeys = new Set(['2026-12-20:breakfast', '2026-12-25:lunch']);
  const lockedDayCalories = new Map([
    ['2026-12-20', 420],
    ['2026-12-25', 600],
  ]);
  const plan = generateIntelligentMealPlan(CATALOG, {
    startDate: '2026-12-20',
    durationDays: 30,
    mealsPerDay: 4,
    includeDessert: true,
    includeDrink: false,
    allergies: [],
    dislikedIngredients: ['shrimp', 'روبيان'],
    dietaryPreferences: [],
    preferredProteinRotation: true,
    calorieTarget: 2100,
    proteinTargetG: 145,
    carbsTargetG: 225,
    fatsTargetG: 68,
    lockedKeys,
    lockedDayCalories,
  });
  assert.equal(plan.dailySummaries.length, 30);
  assert.equal(plan.entries.length, 30 * 4 - 2);
  for (const entry of plan.entries) {
    assert.ok(!lockedKeys.has(`${entry.planDate}:${entry.mealType}`), 'Locked slot must never be overwritten');
  }
  assert.ok(plan.validation.proteinSourcesRotated.length >= 2, 'Should rotate multiple protein sources');
  assert.ok(plan.validation.uniqueRecipesUsed >= 15, `Expected high diversity, got ${plan.validation.uniqueRecipesUsed}`);
});

check('5. Intelligent planner respects vegetarian preference', () => {
  const plan = generateIntelligentMealPlan(CATALOG, {
    startDate: '2026-12-20',
    durationDays: 7,
    mealsPerDay: 3,
    includeDessert: false,
    includeDrink: false,
    allergies: [],
    dislikedIngredients: [],
    dietaryPreferences: ['vegetarian'],
    preferredProteinRotation: false,
    calorieTarget: 1700,
    proteinTargetG: 80,
    carbsTargetG: 220,
    fatsTargetG: 55,
  });
  const meatRe = /\b(chicken|beef|lamb|meat|fish|salmon|tuna|shrimp|turkey)\b|دجاج|سمك|سلمون|تونة|روبيان|ديك رومي|(?:^|[\s،,])(?:ال)?لحم(?:$|[\s،,])/i;
  for (const entry of plan.entries) {
    const rec = CATALOG.find((c) => c.id === entry.recipeId)!;
    const text = `${rec.titleEn} ${rec.titleAr} ${rec.ingredientsEn.join(' ')} ${rec.ingredientsAr.join(' ')}`;
    assert.ok(!meatRe.test(text), `Non-vegetarian meal leaked into vegetarian plan: ${rec.id}`);
  }
});

check('6. Single-meal replacement returns safe alternative without duplicating current meal', () => {
  const current = CATALOG.find((r) => r.category === 'lunch')!;
  const alt = pickReplacementRecipe({
    catalog: CATALOG,
    mealType: 'lunch',
    currentRecipeId: current.id,
    targetCalories: current.calories,
    allergies: ['seafood'],
    dietaryPreferences: [],
    excludeRecipeIds: [current.id],
  });
  assert.ok(alt, 'Expected replacement recipe');
  assert.notEqual(alt.recipeId, current.id);
  const rec = CATALOG.find((r) => r.id === alt.recipeId)!;
  assert.ok(!/fish|salmon|tuna|shrimp|سمك|سلمون|تونة|روبيان/i.test(`${rec.titleEn} ${rec.ingredientsEn.join(' ')}`));
});

check('7. Deterministic ingredient nutrition calculator flags unmatched items honestly', () => {
  const mockFoods = [
    {
      id: 1,
      nameEn: 'Chicken Breast Cooked',
      nameAr: 'صدر دجاج مشوي',
      caloriesPer100g: 165,
      proteinPer100g: 31,
      carbsPer100g: 0,
      fatsPer100g: 3.6,
      fiberPer100g: 0,
      sugarPer100g: 0,
    },
    {
      id: 2,
      nameEn: 'Cooked White Rice',
      nameAr: 'أرز أبيض مطبوخ',
      caloriesPer100g: 130,
      proteinPer100g: 2.7,
      carbsPer100g: 28.2,
      fatsPer100g: 0.3,
      fiberPer100g: 0.4,
      sugarPer100g: 0,
    },
    {
      id: 3,
      nameEn: 'Greek Yogurt',
      nameAr: 'زبادي يوناني',
      caloriesPer100g: 59,
      proteinPer100g: 10,
      carbsPer100g: 3.6,
      fatsPer100g: 0.4,
      fiberPer100g: 0,
      sugarPer100g: 3.2,
    },
  ];

  // Fully verified match
  const exact = calculateRecipeFromIngredients(
    [
      { nameAr: 'صدر دجاج مشوي', nameEn: 'Chicken Breast Cooked', grams: 150 },
      { nameAr: 'أرز أبيض مطبوخ', nameEn: 'Cooked White Rice', grams: 150 },
    ],
    1,
    mockFoods
  );
  assert.equal(exact.verificationStatus, 'db_calculated');
  assert.equal(exact.matchedCount, 2);
  assert.equal(exact.unmatchedCount, 0);
  assert.ok(exact.calories >= 420 && exact.calories <= 470, `Unexpected kcal: ${exact.calories}`);

  // Partial match with unknown ingredient -> honest missing_estimate (never fabricated!)
  const partial = calculateRecipeFromIngredients(
    [
      { nameAr: 'زبادي يوناني', nameEn: 'Greek Yogurt', grams: 150 },
      { nameAr: 'بودرة مخصصة غريبة', nameEn: 'Mystery Rare Powder', grams: 20 },
    ],
    1,
    mockFoods
  );
  assert.equal(partial.verificationStatus, 'partially_estimated');
  assert.equal(partial.matchedCount, 1);
  assert.equal(partial.unmatchedCount, 1);
  assert.ok(partial.allergens.includes('dairy'), 'Should detect dairy allergen from Greek yogurt');
  const mystery = partial.ingredientsBreakdown.find((i) => i.nameEn === 'Mystery Rare Powder')!;
  assert.equal(mystery.dataStatus, 'missing_estimate');
  assert.equal(mystery.calories, 0, 'Unmatched ingredient must never fabricate calories');
});

check('8. Subscription entitlements define FREE / PREMIUM / PRO cleanly without fake billing', () => {
  assert.deepEqual(Object.keys(SUBSCRIPTION_PLANS).sort(), ['free', 'premium', 'pro']);
  const free = getPlanEntitlements('free');
  const pro = getPlanEntitlements('pro');
  assert.equal(free.tier, 'free');
  assert.equal(pro.tier, 'pro');
  assert.ok(pro.limits.aiRecipesPerMonth > free.limits.aiRecipesPerMonth);
  assert.ok(/^\d{4}-\d{2}$/.test(getCurrentMonthKey()));
});

check('9. Optional outbound emails default to paused while security-only email flows stay enabled', () => {
  const prev = process.env.ENABLE_OPTIONAL_EMAILS;
  try {
    delete process.env.ENABLE_OPTIONAL_EMAILS;
    assert.equal(isOptionalEmailEnabled(), false, 'Optional emails must default to paused');
    assert.equal(isEmailTypePaused('welcome'), true);
    assert.equal(isEmailTypePaused('welcome_back'), true);
    assert.equal(isEmailTypePaused('login_security_alert'), true);
    assert.equal(isEmailTypePaused('email_verification'), true);
    assert.equal(isEmailTypePaused('daily_summary'), true);
    assert.equal(isEmailTypePaused('hydration_reminder'), true);

    const securityTypes = [
      'password_reset',
      'password_changed',
      'email_changed',
      'email_change_verification',
    ] as const;
    for (const secType of securityTypes) {
      assert.ok(SECURITY_ONLY_EMAIL_TYPES.has(secType), `Missing security type ${secType}`);
      assert.equal(isEmailTypePaused(secType), false, `Security email ${secType} must never be paused`);
    }
  } finally {
    if (prev !== undefined) process.env.ENABLE_OPTIONAL_EMAILS = prev;
    else delete process.env.ENABLE_OPTIONAL_EMAILS;
  }
});

console.log(`\nTransformation suite summary: ${passed}/9 checks passed.`);
