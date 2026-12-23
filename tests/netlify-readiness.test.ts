import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateRuntimeEnvironment } from '../src/lib/envValidation.ts';
import { calculateNutritionMetrics } from '../src/lib/nutritionCalc.ts';
import {
  recipeContainsRestrictedTerm,
  type PlannerRecipeCandidate,
} from '../src/lib/mealPlannerEngine.ts';
import { signSessionToken } from '../src/lib/localAuth.ts';

function run() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  };

  check('validateRuntimeEnvironment treats missing AUTH_SECRET as error on Netlify production', () => {
    const res = validateRuntimeEnvironment({
      NODE_ENV: 'production',
      NETLIFY: 'true',
      DATABASE_URL: 'postgres://user:pass@db.example.com:5432/nutrimind',
    });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('AUTH_SECRET')));
  });

  check('localAuth fails closed in Netlify production without AUTH_SECRET', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevNetlify = process.env.NETLIFY;
    const prevSecret = process.env.AUTH_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.NETLIFY = 'true';
      delete process.env.AUTH_SECRET;
      assert.throws(
        () => signSessionToken({ userId: 1, uid: 'u1', email: 'test@example.com' }),
        /AUTH_SECRET_REQUIRED/
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevNetlify === undefined) delete process.env.NETLIFY;
      else process.env.NETLIFY = prevNetlify;
      if (prevSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = prevSecret;
    }
  });

  check('nutritionCalc blocks calorie deficit for underweight adult (BMI < 18.5)', () => {
    const metrics = calculateNutritionMetrics({
      gender: 'female',
      age: 24,
      heightCm: 170,
      currentWeightKg: 48, // BMI = 16.6 (underweight)
      targetWeightKg: 45,
      activityLevel: 'moderate',
      goalType: 'lose',
    });
    assert.equal(metrics.bmiCategory, 'underweight');
    assert.equal(metrics.underweightLossBlocked, true);
    assert.equal(metrics.dailyCalories, metrics.tdee);
    assert.equal(metrics.estimatedWeeksToGoal, null);
  });

  check('nutritionCalc still prevents deficit for minors (<18)', () => {
    const metrics = calculateNutritionMetrics({
      gender: 'male',
      age: 16,
      heightCm: 172,
      currentWeightKg: 82,
      targetWeightKg: 70,
      activityLevel: 'moderate',
      goalType: 'lose',
    });
    assert.equal(metrics.isAdult, false);
    assert.equal(metrics.dailyCalories, metrics.tdee);
    assert.equal(metrics.estimatedWeeksToGoal, null);
  });

  check('mealPlannerEngine excludes shellfish in English and Arabic', () => {
    const shrimpDish: PlannerRecipeCandidate = {
      id: 'ln-test-shrimp',
      category: 'lunch',
      diaryMealType: 'lunch',
      titleAr: 'كبسة روبيان مشوية',
      titleEn: 'Grilled Shrimp Kabsa',
      servingGrams: 350,
      calories: 480,
      proteinG: 32,
      carbsG: 54,
      fatsG: 14,
      prepMinutes: 25,
      ingredientsAr: ['روبيان طازج', 'أرز بسمتي'],
      ingredientsEn: ['Fresh shrimp', 'Basmati rice'],
      imageUrl: null,
      imageKey: null,
    };
    const crabDish: PlannerRecipeCandidate = {
      ...shrimpDish,
      id: 'dn-test-crab',
      titleAr: 'سلطة سرطان البحر',
      titleEn: 'Crab Salad Bowl',
      ingredientsAr: ['سرطان بحر'],
      ingredientsEn: ['Crab meat'],
    };
    const chickenDish: PlannerRecipeCandidate = {
      ...shrimpDish,
      id: 'ln-test-chicken',
      titleAr: 'كبسة دجاج',
      titleEn: 'Chicken Kabsa',
      ingredientsAr: ['صدر دجاج', 'أرز بسمتي'],
      ingredientsEn: ['Chicken breast', 'Basmati rice'],
    };

    const shellfishTokens = ['shellfish', 'shrimp', 'prawn', 'crab', 'lobster', 'روبيان', 'جمبري', 'سرطان', 'سلطعون', 'قشريات'];
    assert.equal(recipeContainsRestrictedTerm(shrimpDish, shellfishTokens), true);
    assert.equal(recipeContainsRestrictedTerm(crabDish, shellfishTokens), true);
    assert.equal(recipeContainsRestrictedTerm(chickenDish, shellfishTokens), false);
  });

  check('netlify.toml has CSP, HSTS, sharp native includes, streaming route, and Blobs route', () => {
    const toml = fs.readFileSync('netlify.toml', 'utf8');
    assert.ok(toml.includes('Content-Security-Policy'));
    assert.ok(toml.includes('Strict-Transport-Security'));
    assert.ok(toml.includes('node_modules/sharp/**/*'));
    assert.ok(toml.includes('node_modules/@img/**/*'));
    assert.ok(!toml.includes('storage/recipe-images/**'));
    assert.ok(!toml.includes('"vite"'));
    assert.ok(toml.includes('/.netlify/functions/ai-assistant-stream'));
    assert.ok(toml.includes('/.netlify/functions/media-upload-serve/:splat'));
  });

  check('package.json keeps browser-only firebase in devDependencies and @netlify/blobs in dependencies', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    assert.ok(pkg.devDependencies?.firebase);
    assert.equal(pkg.dependencies?.firebase, undefined);
    assert.ok(pkg.dependencies?.['@netlify/blobs']);
  });

  console.log(`\nnetlify-readiness.test.ts: ${passed} passed, 0 failed`);
}

run();
