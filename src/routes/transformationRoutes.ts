import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  favoriteFoods,
  foods,
  mealPlanItems,
  nutritionGoals,
  products,
  recipes,
  userProfiles,
  userSubscriptions,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { invalidateCatalogCache } from '../lib/catalogCache.ts';
import { searchOpenFoodFactsWithStatus } from '../lib/openfoodfacts.ts';
import {
  generateIntelligentMealPlan,
  pickReplacementRecipe,
  type PlannerMealSlot,
  type PlannerRecipeCandidate,
} from '../lib/mealPlannerEngine.ts';
import {
  calculateRecipeFromIngredients,
  generateStructuredRecipeWithGemini,
} from '../lib/recipeGenerator.ts';
import {
  getCurrentMonthKey,
  getPlanEntitlements,
  SUBSCRIPTION_PLANS,
} from '../lib/subscriptions.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECIPE_CATS = ['breakfast', 'lunch', 'dinner', 'snack', 'juice', 'dessert'] as const;

function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

async function getOrCreateUserSubscription(userId: number) {
  const existing = await db
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.userId, userId))
    .limit(1);
  const monthKey = getCurrentMonthKey();

  if (existing.length > 0) {
    const row = existing[0];
    if (row.usageMonthKey !== monthKey) {
      const [reset] = await db
        .update(userSubscriptions)
        .set({ aiRecipesUsedThisMonth: 0, usageMonthKey: monthKey, updatedAt: new Date() })
        .where(eq(userSubscriptions.id, row.id))
        .returning();
      return reset ?? row;
    }
    return row;
  }

  const [created] = await db
    .insert(userSubscriptions)
    .values({
      userId,
      planTier: 'free',
      status: 'active',
      provider: 'none',
      aiRecipesUsedThisMonth: 0,
      usageMonthKey: monthKey,
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;
  const [refetched] = await db
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.userId, userId))
    .limit(1);
  return refetched;
}

async function loadPlannerCatalog(userId: number): Promise<PlannerRecipeCandidate[]> {
  const rows = await db
    .select()
    .from(recipes)
    .where(or(eq(recipes.isPublic, true), eq(recipes.createdByUserId, userId)));
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    diaryMealType: r.diaryMealType,
    titleAr: r.titleAr,
    titleEn: r.titleEn,
    servingGrams: r.servingGrams,
    calories: r.calories,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatsG: r.fatsG,
    prepMinutes: r.prepMinutes,
    ingredientsAr: r.ingredientsAr,
    ingredientsEn: r.ingredientsEn,
    imageUrl: r.imageUrl,
    imageKey: r.imageKey,
    allergens: r.allergens ?? [],
  }));
}

export function createTransformationRouter(aiRateLimiter: express.RequestHandler) {
  const router = express.Router();

  // -------------------------------------------------------------------------
  // 1. Resilient Packaged Product Search (Open Food Facts + PostgreSQL cache)
  // -------------------------------------------------------------------------
  router.get('/products/search', requireAuth, async (req: AuthRequest, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) {
      return res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    }
    try {
      const uid = req.dbUser!.id;
      const offResult = await searchOpenFoodFactsWithStatus(q);
      const localRows = await db
        .select()
        .from(products)
        .where(
          and(
            or(eq(products.source, 'openfoodfacts'), eq(products.createdByUserId, uid)),
            or(
              ilike(products.nameEn, `%${q}%`),
              ilike(products.nameAr, `%${q}%`),
              ilike(products.brand, `%${q}%`),
              ilike(products.barcode, `%${q}%`)
            )
          )
        )
        .orderBy(desc(products.cachedAt))
        .limit(12);

      const seen = new Set<string>();
      const combined = [];
      for (const p of offResult.products) {
        if (!seen.has(p.barcode)) {
          seen.add(p.barcode);
          combined.push({ ...p, resultOrigin: 'openfoodfacts' as const });
        }
      }
      for (const p of localRows) {
        if (!seen.has(p.barcode)) {
          seen.add(p.barcode);
          combined.push({ ...p, resultOrigin: 'local_cache' as const });
        }
      }

      return res.json({
        query: q,
        products: combined,
        upstreamUnavailable: offResult.failed,
        sourceNote: offResult.failed
          ? 'Open Food Facts search is temporarily unavailable; showing cached verified products only.'
          : 'Results combine live Open Food Facts records with NutriMind cached products.',
      });
    } catch (err) {
      console.error('GET /api/products/search failed:', err);
      return res.status(500).json({ error: 'Unable to search products right now.' });
    }
  });

  // -------------------------------------------------------------------------
  // 2. Extended Unified Recipe Catalog (75 core + Healthy Desserts + own custom/AI)
  // -------------------------------------------------------------------------
  router.get('/recipes/catalog-extended', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const category = String(req.query.category || 'all').trim();
      const rows = await db
        .select()
        .from(recipes)
        .where(or(eq(recipes.isPublic, true), eq(recipes.createdByUserId, uid)))
        .orderBy(recipes.category, recipes.id);

      const normalized = rows.map((r) => ({
        ...r,
        imageUrl: r.imageUrl ?? '',
        imageThumbUrl: r.imageThumbUrl ?? r.imageUrl ?? '',
        imageStatus:
          r.imageUrl && (r.imageStatus === 'completed' || r.imageStatus === 'ready')
            ? 'ready'
            : 'pending',
      }));

      const filtered =
        category === 'all' ? normalized : normalized.filter((r) => r.category === category);

      return res.json({
        recipes: filtered,
        counts: {
          total: normalized.length,
          core: normalized.filter((r) => r.recipeOrigin === 'verified_catalog' && r.category !== 'dessert').length,
          desserts: normalized.filter((r) => r.category === 'dessert').length,
          custom: normalized.filter((r) => r.createdByUserId === uid).length,
        },
      });
    } catch (err) {
      console.error('GET /api/recipes/catalog-extended failed:', err);
      return res.status(500).json({ error: 'Unable to load extended recipe catalog.' });
    }
  });

  // -------------------------------------------------------------------------
  // 3. Intelligent Meal Planner (1 / 7 / 30 days) with Locking & Swap
  // -------------------------------------------------------------------------
  const autoGenerateSchema = z.object({
    startDate: z.string().regex(DATE_RE),
    durationDays: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
    mealsPerDay: z.union([z.literal(3), z.literal(4), z.literal(5)]).default(4),
    includeDessert: z.boolean().default(true),
    includeDrink: z.boolean().default(false),
    maxPrepMinutes: z.number().int().min(5).max(180).optional(),
    dislikedIngredients: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    extraAllergies: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    preferredProteinRotation: z.boolean().default(true),
  });

  router.post('/planner/auto-generate', requireAuth, async (req: AuthRequest, res) => {
    const parsed = autoGenerateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid meal plan options.', details: parsed.error.flatten() });
    }
    try {
      const uid = req.dbUser!.id;
      const [profileRows, goalRows, favRows, catalog] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, uid)).limit(1),
        db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, uid)).limit(1),
        db.select().from(favoriteFoods).where(eq(favoriteFoods.userId, uid)),
        loadPlannerCatalog(uid),
      ]);

      const profile = profileRows[0];
      const goals = goalRows[0] ?? {
        dailyCalories: 2000,
        proteinG: 140,
        carbsG: 210,
        fatsG: 65,
      };
      const endDate = addDaysIso(parsed.data.startDate, parsed.data.durationDays - 1);

      // Load existing items in window to preserve locked meals & logged items
      const existingRows = await db
        .select()
        .from(mealPlanItems)
        .where(
          and(
            eq(mealPlanItems.userId, uid),
            gte(mealPlanItems.planDate, parsed.data.startDate),
            lte(mealPlanItems.planDate, endDate)
          )
        );

      const lockedKeys = new Set<string>();
      const lockedDayCalories = new Map<string, number>();
      const unlockedIdsToDelete: number[] = [];

      for (const row of existingRows) {
        if (row.isLocked || row.isLogged) {
          lockedKeys.add(`${row.planDate}:${row.mealType}`);
          lockedDayCalories.set(
            row.planDate,
            (lockedDayCalories.get(row.planDate) ?? 0) + row.calories
          );
        } else {
          unlockedIdsToDelete.push(row.id);
        }
      }

      const allergies = Array.from(
        new Set([...(profile?.allergies ?? []), ...parsed.data.extraAllergies].filter(Boolean))
      );
      const favoriteRecipeIds = new Set<string>(
        favRows.map((f) => f.recipeId).filter((id): id is string => Boolean(id))
      );

      const plan = generateIntelligentMealPlan(catalog, {
        startDate: parsed.data.startDate,
        durationDays: parsed.data.durationDays,
        mealsPerDay: parsed.data.mealsPerDay,
        includeDessert: parsed.data.includeDessert,
        includeDrink: parsed.data.includeDrink,
        maxPrepMinutes: parsed.data.maxPrepMinutes,
        allergies,
        dislikedIngredients: parsed.data.dislikedIngredients,
        dietaryPreferences: profile?.dietaryPreferences ?? [],
        preferredProteinRotation: parsed.data.preferredProteinRotation,
        calorieTarget: goals.dailyCalories,
        proteinTargetG: goals.proteinG,
        carbsTargetG: goals.carbsG,
        fatsTargetG: goals.fatsG,
        lockedKeys,
        lockedDayCalories,
        favoriteRecipeIds,
      });

      if (plan.entries.length === 0) {
        return res.status(422).json({
          error:
            'Could not generate a safe meal plan matching all current restrictions. Please review allergies or excluded ingredients.',
          validation: plan.validation,
        });
      }

      // Persist safely inside a transaction (delete only unlocked/unlogged items in window)
      const savedItems = await db.transaction(async (tx) => {
        for (const id of unlockedIdsToDelete) {
          await tx
            .delete(mealPlanItems)
            .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)));
        }
        return tx
          .insert(mealPlanItems)
          .values(
            plan.entries.map((entry) => ({
              userId: uid,
              planDate: entry.planDate,
              mealType: entry.mealType,
              foodId: null,
              productBarcode: null,
              titleEn: entry.titleEn,
              titleAr: entry.titleAr,
              quantityGrams: entry.quantityGrams,
              calories: entry.calories,
              proteinG: entry.proteinG,
              carbsG: entry.carbsG,
              fatsG: entry.fatsG,
              imageKey: entry.imageKey,
              recipeId: entry.recipeId,
              imageUrl: entry.imageUrl,
              isLogged: false,
              isLocked: false,
            }))
          )
          .returning();
      });

      return res.status(201).json({
        createdCount: savedItems.length,
        preservedLockedCount: lockedKeys.size,
        validation: plan.validation,
        dailySummaries: plan.dailySummaries,
        items: savedItems,
      });
    } catch (err) {
      console.error('POST /api/planner/auto-generate failed:', err);
      return res.status(500).json({ error: 'Unable to generate meal plan right now.' });
    }
  });

  router.patch('/planner/:id/lock', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid meal plan item ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const [existing] = await db
        .select()
        .from(mealPlanItems)
        .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Planned meal not found.' });
      }
      const nextLocked =
        typeof req.body?.isLocked === 'boolean' ? req.body.isLocked : !existing.isLocked;
      const [updated] = await db
        .update(mealPlanItems)
        .set({ isLocked: nextLocked })
        .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)))
        .returning();
      return res.json({ item: updated });
    } catch (err) {
      console.error('PATCH /api/planner/:id/lock failed:', err);
      return res.status(500).json({ error: 'Unable to update lock state.' });
    }
  });

  router.post('/planner/:id/replace', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid meal plan item ID.' });
    }
    try {
      const uid = req.dbUser!.id;
      const [existing] = await db
        .select()
        .from(mealPlanItems)
        .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Planned meal not found.' });
      }
      if (existing.isLocked) {
        return res.status(409).json({ error: 'Unlock this meal before replacing it.' });
      }

      const [profileRows, catalog, sameDayRows] = await Promise.all([
        db.select().from(userProfiles).where(eq(userProfiles.userId, uid)).limit(1),
        loadPlannerCatalog(uid),
        db
          .select({ recipeId: mealPlanItems.recipeId })
          .from(mealPlanItems)
          .where(and(eq(mealPlanItems.userId, uid), eq(mealPlanItems.planDate, existing.planDate))),
      ]);

      const replacement = pickReplacementRecipe({
        catalog,
        mealType: existing.mealType as PlannerMealSlot,
        currentRecipeId: existing.recipeId,
        targetCalories: Math.max(120, Math.round(existing.calories)),
        allergies: profileRows[0]?.allergies ?? [],
        dietaryPreferences: profileRows[0]?.dietaryPreferences ?? [],
        excludeRecipeIds: sameDayRows
          .map((r) => r.recipeId)
          .filter((x): x is string => Boolean(x)),
      });

      if (!replacement) {
        return res.status(404).json({
          error: 'No alternative allergy-safe recipe found for this slot.',
        });
      }

      const [updated] = await db
        .update(mealPlanItems)
        .set({
          recipeId: replacement.recipeId,
          titleAr: replacement.titleAr,
          titleEn: replacement.titleEn,
          quantityGrams: replacement.quantityGrams,
          calories: replacement.calories,
          proteinG: replacement.proteinG,
          carbsG: replacement.carbsG,
          fatsG: replacement.fatsG,
          imageUrl: replacement.imageUrl,
          imageKey: replacement.imageKey,
          foodId: null,
          productBarcode: null,
        })
        .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)))
        .returning();

      return res.json({ item: updated });
    } catch (err) {
      console.error('POST /api/planner/:id/replace failed:', err);
      return res.status(500).json({ error: 'Unable to replace planned meal.' });
    }
  });

  // -------------------------------------------------------------------------
  // 4. AI Recipe Generation Engine & Custom Recipe Creator (Unified Schema)
  // -------------------------------------------------------------------------
  const generateRecipeSchema = z.object({
    category: z.enum(RECIPE_CATS),
    prompt: z.string().trim().max(300).optional(),
    availableIngredients: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    excludedIngredients: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    targetCalories: z.number().int().min(80).max(1800).optional(),
    highProtein: z.boolean().optional(),
    maxPrepMinutes: z.number().int().min(3).max(180).optional(),
    servingsCount: z.number().int().min(1).max(12).optional(),
  });

  router.post('/recipes/generate', aiRateLimiter, requireAuth, async (req: AuthRequest, res) => {
    const parsed = generateRecipeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid recipe generation parameters.' });
    }
    try {
      const uid = req.dbUser!.id;
      const [sub, profileRows, publicFoods, ownFoods] = await Promise.all([
        getOrCreateUserSubscription(uid),
        db.select().from(userProfiles).where(eq(userProfiles.userId, uid)).limit(1),
        db.select().from(foods).where(eq(foods.isPublic, true)),
        db
          .select()
          .from(foods)
          .where(and(eq(foods.isPublic, false), eq(foods.createdByUserId, uid))),
      ]);

      const entitlements = getPlanEntitlements(sub?.planTier);
      // Track monthly usage without blocking in preview/free evaluation unless admin enforces hard cap
      const candidate = await generateStructuredRecipeWithGemini({
        category: parsed.data.category,
        prompt: parsed.data.prompt,
        availableIngredients: parsed.data.availableIngredients,
        excludedIngredients: parsed.data.excludedIngredients,
        targetCalories: parsed.data.targetCalories,
        highProtein: parsed.data.highProtein,
        maxPrepMinutes: parsed.data.maxPrepMinutes,
        servingsCount: parsed.data.servingsCount,
        allergies: profileRows[0]?.allergies ?? [],
        foodsCatalog: [...publicFoods, ...ownFoods],
      });

      let updatedCount = (sub?.aiRecipesUsedThisMonth ?? 0) + 1;
      if (sub) {
        const [incRow] = await db
          .update(userSubscriptions)
          .set({
            aiRecipesUsedThisMonth: sql`${userSubscriptions.aiRecipesUsedThisMonth} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(userSubscriptions.id, sub.id))
          .returning({ aiRecipesUsedThisMonth: userSubscriptions.aiRecipesUsedThisMonth });
        if (incRow) updatedCount = incRow.aiRecipesUsedThisMonth;
      }

      return res.json({
        recipe: candidate,
        usage: {
          usedThisMonth: updatedCount,
          softLimit: entitlements.limits.aiRecipesPerMonth,
          planTier: entitlements.tier,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      console.error('POST /api/recipes/generate failed:', msg);
      if (msg.includes('GEMINI_API_KEY')) {
        return res.status(503).json({
          error: 'AI recipe generation is not configured on the server.',
          code: 'AI_NOT_CONFIGURED',
        });
      }
      if (msg.includes('ALLERGEN_CONFLICT')) {
        return res.status(422).json({
          error: 'The generated draft conflicted with your allergy or exclusion settings. Please try again with different preferences.',
          code: 'ALLERGEN_CONFLICT',
        });
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return res.status(504).json({
          error: 'Recipe generation timed out. Please try again.',
          code: 'TIMEOUT',
        });
      }
      return res.status(500).json({
        error: 'Unable to generate recipe right now. Please try again shortly.',
        code: 'GENERATION_FAILED',
      });
    }
  });

  const saveCustomRecipeSchema = z.object({
    category: z.enum(RECIPE_CATS),
    titleAr: z.string().trim().min(2).max(120),
    titleEn: z.string().trim().min(2).max(120).optional(),
    taglineAr: z.string().trim().max(240).optional(),
    taglineEn: z.string().trim().max(240).optional(),
    prepMinutes: z.number().int().min(1).max(240).default(15),
    cookMinutes: z.number().int().min(0).max(360).default(0),
    servingsCount: z.number().int().min(1).max(20).default(1),
    recipeOrigin: z.enum(['user_custom', 'ai_generated']).default('user_custom'),
    ingredients: z
      .array(
        z.object({
          nameAr: z.string().trim().min(1).max(100),
          nameEn: z.string().trim().max(100).default(''),
          grams: z.number().min(1).max(5000),
          manualCalories: z.number().min(0).max(5000).optional(),
          manualProteinG: z.number().min(0).max(500).optional(),
          manualCarbsG: z.number().min(0).max(500).optional(),
          manualFatsG: z.number().min(0).max(500).optional(),
        })
      )
      .min(1)
      .max(30),
    stepsAr: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
    stepsEn: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
  });

  router.post('/recipes/custom', requireAuth, async (req: AuthRequest, res) => {
    const parsed = saveCustomRecipeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid recipe data.', details: parsed.error.flatten() });
    }
    try {
      const uid = req.dbUser!.id;
      const [publicFoods, ownFoods] = await Promise.all([
        db.select().from(foods).where(eq(foods.isPublic, true)),
        db
          .select()
          .from(foods)
          .where(and(eq(foods.isPublic, false), eq(foods.createdByUserId, uid))),
      ]);

      const calc = calculateRecipeFromIngredients(
        parsed.data.ingredients.map((i) => ({
          nameAr: i.nameAr,
          nameEn: i.nameEn || i.nameAr,
          grams: i.grams,
          manualCalories: i.manualCalories,
          manualProteinG: i.manualProteinG,
          manualCarbsG: i.manualCarbsG,
          manualFatsG: i.manualFatsG,
        })),
        parsed.data.servingsCount,
        [...publicFoods, ...ownFoods]
      );

      const idPrefix = parsed.data.recipeOrigin === 'ai_generated' ? 'ai' : 'usr';
      const id = `${idPrefix}-${uid}-${crypto.randomBytes(4).toString('hex')}`;
      const diaryMealType =
        parsed.data.category === 'juice'
          ? 'drink'
          : parsed.data.category === 'dessert'
            ? 'snack'
            : parsed.data.category;

      const [saved] = await db
        .insert(recipes)
        .values({
          id,
          category: parsed.data.category,
          diaryMealType,
          titleAr: parsed.data.titleAr,
          titleEn: parsed.data.titleEn || parsed.data.titleAr,
          taglineAr: parsed.data.taglineAr || 'وصفة مخصصة محسوبة من قاعدة البيانات.',
          taglineEn: parsed.data.taglineEn || 'Custom recipe calculated from ingredient data.',
          benefitAr:
            calc.verificationStatus === 'db_calculated'
              ? 'تم حساب القيم الغذائية تلقائيًا من قاعدة البيانات الموثقة.'
              : 'تتضمن مكونات مُدخلة يدويًا أو تحتاج مراجعة.',
          benefitEn:
            calc.verificationStatus === 'db_calculated'
              ? 'Nutrition calculated directly from verified ingredient records.'
              : 'Includes user-entered or partially matched ingredient estimates.',
          prepMinutes: parsed.data.prepMinutes,
          cookMinutes: parsed.data.cookMinutes,
          servingsCount: calc.servingsCount,
          servingAr: `حصة واحدة (${calc.servingGrams} جم)`,
          servingEn: `1 serving (${calc.servingGrams} g)`,
          servingGrams: calc.servingGrams,
          calories: calc.calories,
          proteinG: calc.proteinG,
          carbsG: calc.carbsG,
          fatsG: calc.fatsG,
          saturatedFatG: 0,
          fiberG: calc.fiberG,
          sugarG: calc.sugarG,
          addedSugarG: 0,
          sodiumMg: 0,
          cholesterolMg: 0,
          isModifiedLighter: false,
          sourceName:
            calc.verificationStatus === 'db_calculated'
              ? 'NutriMind DB Calculated'
              : calc.verificationStatus === 'user_entered'
                ? 'User Entered Values'
                : 'Partially Estimated Recipe',
          sourceUrl: 'https://fdc.nal.usda.gov/',
          calculationNoteAr: `تمت مطابقة ${calc.matchedCount} مكونات مع قاعدة البيانات (${calc.unmatchedCount} غير مطابقة).`,
          calculationNoteEn: `${calc.matchedCount} ingredient(s) matched the verified foods database (${calc.unmatchedCount} unmatched).`,
          ingredientsAr: parsed.data.ingredients.map((i) => `${Math.round(i.grams)} جم ${i.nameAr}`),
          ingredientsEn: parsed.data.ingredients.map(
            (i) => `${Math.round(i.grams)} g ${i.nameEn || i.nameAr}`
          ),
          stepsAr: parsed.data.stepsAr.length > 0 ? parsed.data.stepsAr : ['حضّر المكونات وامزجها وفق الكميات الموضحة.'],
          stepsEn: parsed.data.stepsEn.length > 0 ? parsed.data.stepsEn : ['Prepare and combine ingredients as listed.'],
          imageKey: null,
          imageUrl: null,
          imageThumbUrl: null,
          imageFilename: null,
          imageStatus: 'pending',
          createdByUserId: uid,
          isPublic: false,
          recipeOrigin: parsed.data.recipeOrigin,
          verificationStatus: calc.verificationStatus,
          allergens: calc.allergens,
        })
        .returning();

      const normTitle = (s: string) =>
        s.toLowerCase().replace(/[\u064B-\u0652\s\-_,،.]+/g, '').trim();
      const targetNormAr = normTitle(parsed.data.titleAr);
      const targetNormEn = normTitle(parsed.data.titleEn || '');
      const existingVisible = await db
        .select({ id: recipes.id, titleAr: recipes.titleAr, titleEn: recipes.titleEn })
        .from(recipes)
        .where(or(eq(recipes.isPublic, true), eq(recipes.createdByUserId, uid)));
      const duplicateMatches = existingVisible
        .filter((r) => {
          if (r.id === saved.id) return false;
          const rAr = normTitle(r.titleAr);
          const rEn = normTitle(r.titleEn);
          return (
            (targetNormAr.length >= 3 && (rAr === targetNormAr || rAr.includes(targetNormAr))) ||
            (targetNormEn.length >= 3 && (rEn === targetNormEn || rEn.includes(targetNormEn)))
          );
        })
        .slice(0, 3);

      invalidateCatalogCache();
      return res.status(201).json({ recipe: saved, calculation: calc, duplicateMatches });
    } catch (err) {
      console.error('POST /api/recipes/custom failed:', err);
      return res.status(500).json({ error: 'Unable to save custom recipe.' });
    }
  });

  router.delete('/recipes/custom/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Recipe ID is required.' });
    try {
      const uid = req.dbUser!.id;
      const deleted = await db
        .delete(recipes)
        .where(and(eq(recipes.id, id), eq(recipes.createdByUserId, uid)))
        .returning({ id: recipes.id });
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Custom recipe not found or not owned by you.' });
      }
      invalidateCatalogCache();
      return res.json({ deleted: true, id });
    } catch (err) {
      console.error('DELETE /api/recipes/custom/:id failed:', err);
      return res.status(500).json({ error: 'Unable to delete custom recipe.' });
    }
  });

  // -------------------------------------------------------------------------
  // 5. Commercial-Ready Subscription Plans & Entitlements (Billing NOT active)
  // -------------------------------------------------------------------------
  router.get('/plans', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const sub = await getOrCreateUserSubscription(uid);
      const current = getPlanEntitlements(sub?.planTier);
      return res.json({
        billingActive: false,
        currentPlan: {
          tier: current.tier,
          status: sub?.status ?? 'active',
          aiRecipesUsedThisMonth: sub?.aiRecipesUsedThisMonth ?? 0,
          usageMonthKey: sub?.usageMonthKey ?? getCurrentMonthKey(),
          limits: current.limits,
        },
        plans: Object.values(SUBSCRIPTION_PLANS),
      });
    } catch (err) {
      console.error('GET /api/plans failed:', err);
      return res.status(500).json({ error: 'Unable to load subscription plans.' });
    }
  });

  return router;
}
