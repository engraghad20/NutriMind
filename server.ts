import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { closePoolGracefully, db, isTransientSqlConnectionError } from './src/db/index.ts';
import {
  activityLogs,
  aiAnalyses,
  aiMessages,
  bodyMeasurements,
  contactMessages,
  favoriteFoods,
  foods,
  habitLogs,
  mealEntries,
  mealPlanItems,
  notificationPreferences,
  nutritionGoals,
  products,
  rbacAuditLogs,
  recipes,
  scanHistory,
  userProfiles,
  users,
  waterLogs,
  weightLogs,
} from './src/db/schema.ts';
import { verifyDatabaseSecurityPolicies } from './src/db/securityPolicies.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  evaluateRoleChangePolicy,
  isPrimaryAdminEmail,
  logRbacEvent,
} from './src/lib/rbac.ts';
import { analyzeFoodImage, streamNutritionAssistant } from './src/lib/gemini.ts';
import { evaluateGuardrails } from './src/lib/ai/guardrails.ts';
import { retrieveAuthorizedContext } from './src/lib/ai/retrieval.ts';
import { reconcileAtwaterCalories, scaleFoodNutrition } from './src/lib/ai/calculator.ts';
import { fetchOpenFoodFactsByBarcode, searchOpenFoodFactsWithStatus } from './src/lib/openfoodfacts.ts';
import { sendContactOwnerNotification } from './src/lib/emailService.ts';
import { logStartupEnvironmentReport } from './src/lib/envValidation.ts';
import { ensureRecipesSeeded } from './src/db/seedRecipes.ts';
import { ensureHealthyDessertsSeeded } from './src/db/seedDesserts.ts';
import { createWellnessRouter } from './src/routes/wellnessRoutes.ts';
import { createAuthRouter } from './src/routes/authRoutes.ts';
import { createTransformationRouter } from './src/routes/transformationRoutes.ts';
import {
  clearSessionCookie,
  parseCookieHeader,
  resolveRequestOrigin,
  SESSION_COOKIE_NAME,
  sanitizePublicUser,
  verifySessionToken,
} from './src/lib/localAuth.ts';
import { calculateNutritionMetrics } from './src/lib/nutritionCalc.ts';
import {
  getCachedPublicFoods,
  getCachedRecipesCatalog,
  getUserLocalTodayIso,
  invalidateCatalogCache,
} from './src/lib/catalogCache.ts';
import { evaluateUserAchievements } from './src/lib/achievements.ts';
import {
  corsMiddleware,
  createRateLimiter,
  securityHeadersMiddleware,
} from './src/middleware/security.ts';
import { getConfiguredEmailProvider, getEmailConfigSummary } from './src/lib/emailService.ts';
import { isWebPushConfigured } from './src/lib/pushService.ts';
import {
  isReminderSchedulerActive,
  startReminderScheduler,
  stopReminderScheduler,
} from './src/lib/reminderScheduler.ts';
import {
  attachUploadedImageToRecipe,
  auditRecipeImageLibrary,
  clearRecipeImage,
  DuplicateRecipeImageError,
  extractRecipeIdFromFilename,
  resolveSafeRecipeImagePath,
  validateUploadFilename,
} from './src/lib/recipeImagePipeline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MEAL_TYPE_ENUM = z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'drink']);

function addDaysIso(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function calculateRecommendedTargets(input: {
  gender: string;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  activityLevel: string;
  goalType: string;
}) {
  const m = calculateNutritionMetrics(input);
  return {
    dailyCalories: m.dailyCalories,
    proteinG: m.proteinG,
    carbsG: m.carbsG,
    fatsG: m.fatsG,
    waterMl: m.waterMl,
  };
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(corsMiddleware);
app.use(express.json({ limit: '5mb' }));

const aiRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'ai',
});

const contactRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'contact',
});

app.get('/api/health', async (_req, res) => {
  let dbStatus: 'ok' | 'error' = 'ok';
  try {
    await db.execute(sql`SELECT 1`);
  } catch (err) {
    if (isTransientSqlConnectionError(err)) {
      try {
        await db.execute(sql`SELECT 1`);
      } catch (retryErr) {
        console.error('Health check DB query failed after retry:', retryErr);
        dbStatus = 'error';
      }
    } else {
      console.error('Health check DB query failed:', err);
      dbStatus = 'error';
    }
  }
  const emailProvider = getConfiguredEmailProvider();
  const emailMeta = getEmailConfigSummary();
  const payload = {
    ok: dbStatus === 'ok',
    service: 'NutriMind',
    database: dbStatus,
    emailConfigured: emailProvider !== 'preview_only',
    emailProvider,
    optionalEmailsEnabled: emailMeta.optionalEmailsEnabled,
    emailPauseMode: emailMeta.emailPauseMode,
    isSandboxSender: emailMeta.isSandboxSender,
    pushConfigured: isWebPushConfigured(),
    schedulerActive: isReminderSchedulerActive(),
    billingActive: false,
  };
  res.status(dbStatus === 'ok' ? 200 : 503).json(payload);
});

// ---------------------------------------------------------------------------
// User Profile, Onboarding, Goals, Export & Delete
// ---------------------------------------------------------------------------
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.dbUser!;
    const [profileRows, goalRows] = await Promise.all([
      db.select().from(userProfiles).where(eq(userProfiles.userId, u.id)).limit(1),
      db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, u.id)).limit(1),
    ]);
    res.json({
      user: u,
      profile: profileRows[0] ?? null,
      goals: goalRows[0] ?? null,
    });
  } catch (err) {
    console.error('GET /api/me failed:', err);
    res.status(500).json({ error: 'Unable to load account settings.' });
  }
});

const patchMeSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  preferredLang: z.enum(['ar', 'en']).optional(),
  onboarded: z.boolean().optional(),
  recalculateGoals: z.boolean().optional(),
  profile: z
    .object({
      gender: z.enum(['male', 'female', 'other']).optional(),
      age: z.number().int().min(13).max(110).optional(),
      heightCm: z.number().min(100).max(250).optional(),
      currentWeightKg: z.number().min(25).max(350).optional(),
      targetWeightKg: z.number().min(25).max(350).optional(),
      activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active', 'athlete']).optional(),
      goalType: z.enum(['lose', 'maintain', 'gain']).optional(),
      dietaryPreferences: z.array(z.string().trim().max(60)).max(20).optional(),
      allergies: z.array(z.string().trim().max(60)).max(20).optional(),
      unitSystem: z.enum(['metric', 'imperial']).optional(),
      notes: z.string().max(500).optional(),
      healthNote: z.string().max(500).optional(),
    })
    .optional(),
  goals: z
    .object({
      dailyCalories: z.number().int().min(1000).max(8000).optional(),
      proteinG: z.number().int().min(20).max(500).optional(),
      carbsG: z.number().int().min(20).max(900).optional(),
      fatsG: z.number().int().min(15).max(300).optional(),
      waterMl: z.number().int().min(500).max(8000).optional(),
    })
    .optional(),
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  const parsed = patchMeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile fields.', code: 'INVALID_INPUT' });
  }

  try {
    const u = req.dbUser!;
    const data = parsed.data;
    const userToday =
      data.profile?.currentWeightKg !== undefined && data.onboarded
        ? await getUserLocalTodayIso(u.id)
        : null;

    const result = await db.transaction(async (tx) => {
      if (
        data.displayName !== undefined ||
        data.preferredLang !== undefined ||
        data.onboarded !== undefined
      ) {
        await tx
          .update(users)
          .set({
            ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
            ...(data.preferredLang !== undefined ? { preferredLang: data.preferredLang } : {}),
            ...(data.onboarded !== undefined ? { onboarded: data.onboarded } : {}),
          })
          .where(eq(users.id, u.id));
      }

      if (data.profile) {
        const existingProfiles = await tx
          .select()
          .from(userProfiles)
          .where(eq(userProfiles.userId, u.id))
          .limit(1);
        const currentProfile = existingProfiles[0];

        const mergedProfile = {
          gender: data.profile.gender ?? currentProfile?.gender ?? 'male',
          age: data.profile.age ?? currentProfile?.age ?? 28,
          heightCm: data.profile.heightCm ?? currentProfile?.heightCm ?? 172,
          currentWeightKg: data.profile.currentWeightKg ?? currentProfile?.currentWeightKg ?? 74,
          targetWeightKg: data.profile.targetWeightKg ?? currentProfile?.targetWeightKg ?? 70,
          activityLevel: data.profile.activityLevel ?? currentProfile?.activityLevel ?? 'moderate',
          goalType: data.profile.goalType ?? currentProfile?.goalType ?? 'lose',
          dietaryPreferences:
            data.profile.dietaryPreferences ?? currentProfile?.dietaryPreferences ?? [],
          allergies: data.profile.allergies ?? currentProfile?.allergies ?? [],
          unitSystem: data.profile.unitSystem ?? currentProfile?.unitSystem ?? 'metric',
          notes: data.profile.notes ?? currentProfile?.notes ?? '',
          healthNote: data.profile.healthNote ?? currentProfile?.healthNote ?? '',
          updatedAt: new Date(),
        };

        await tx
          .insert(userProfiles)
          .values({ userId: u.id, ...mergedProfile })
          .onConflictDoUpdate({
            target: userProfiles.userId,
            set: mergedProfile,
          });

        if (data.recalculateGoals) {
          const recommended = calculateRecommendedTargets(mergedProfile);
          await tx
            .insert(nutritionGoals)
            .values({ userId: u.id, ...recommended, updatedAt: new Date() })
            .onConflictDoUpdate({
              target: nutritionGoals.userId,
              set: { ...recommended, updatedAt: new Date() },
            });
        }

        if (data.profile.currentWeightKg !== undefined && data.onboarded && userToday) {
          const existingTodayWeight = await tx
            .select()
            .from(weightLogs)
            .where(and(eq(weightLogs.userId, u.id), eq(weightLogs.logDate, userToday)))
            .limit(1);
          if (existingTodayWeight.length === 0) {
            await tx.insert(weightLogs).values({
              userId: u.id,
              logDate: userToday,
              weightKg: data.profile.currentWeightKg,
              note: 'Initial profile weight',
            });
          }
        }
      }

      if (data.goals && !data.recalculateGoals) {
        const existingGoals = await tx
          .select()
          .from(nutritionGoals)
          .where(eq(nutritionGoals.userId, u.id))
          .limit(1);
        const currG = existingGoals[0];
        const mergedGoals = {
          dailyCalories: data.goals.dailyCalories ?? currG?.dailyCalories ?? 2000,
          proteinG: data.goals.proteinG ?? currG?.proteinG ?? 140,
          carbsG: data.goals.carbsG ?? currG?.carbsG ?? 210,
          fatsG: data.goals.fatsG ?? currG?.fatsG ?? 65,
          waterMl: data.goals.waterMl ?? currG?.waterMl ?? 2500,
          updatedAt: new Date(),
        };
        await tx
          .insert(nutritionGoals)
          .values({ userId: u.id, ...mergedGoals })
          .onConflictDoUpdate({
            target: nutritionGoals.userId,
            set: mergedGoals,
          });
      }

      const [updatedUser, updatedProfile, updatedGoals] = await Promise.all([
        tx.select().from(users).where(eq(users.id, u.id)).limit(1),
        tx.select().from(userProfiles).where(eq(userProfiles.userId, u.id)).limit(1),
        tx.select().from(nutritionGoals).where(eq(nutritionGoals.userId, u.id)).limit(1),
      ]);

      return {
        user: updatedUser[0] ? sanitizePublicUser(updatedUser[0]) : req.dbUser,
        profile: updatedProfile[0] ?? null,
        goals: updatedGoals[0] ?? null,
      };
    });

    res.json(result);
  } catch (err) {
    console.error('PATCH /api/me failed:', err);
    res.status(500).json({ error: 'Unable to save profile updates.' });
  }
});

app.get('/api/me/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const [profile, goals, meals, water, plans, weights, activities, measurements, habits, notifPrefs] = await Promise.all([
      db.select().from(userProfiles).where(eq(userProfiles.userId, uid)),
      db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, uid)),
      db.select().from(mealEntries).where(eq(mealEntries.userId, uid)),
      db.select().from(waterLogs).where(eq(waterLogs.userId, uid)),
      db.select().from(mealPlanItems).where(eq(mealPlanItems.userId, uid)),
      db.select().from(weightLogs).where(eq(weightLogs.userId, uid)),
      db.select().from(activityLogs).where(eq(activityLogs.userId, uid)),
      db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, uid)),
      db.select().from(habitLogs).where(eq(habitLogs.userId, uid)),
      db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, uid)),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      user: {
        email: req.dbUser!.email,
        displayName: req.dbUser!.displayName,
        preferredLang: req.dbUser!.preferredLang,
        createdAt: req.dbUser!.createdAt,
      },
      profile: profile[0] ?? null,
      goals: goals[0] ?? null,
      mealEntries: meals,
      waterLogs: water,
      mealPlanItems: plans,
      weightLogs: weights,
      activityLogs: activities,
      bodyMeasurements: measurements,
      habitLogs: habits,
      notificationPreferences: notifPrefs[0] ?? null,
    });
  } catch (err) {
    console.error('GET /api/me/export failed:', err);
    res.status(500).json({ error: 'Unable to export user data.' });
  }
});

app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (isPrimaryAdminEmail(req.dbUser!.email) && req.dbUser!.role === 'admin') {
      return res.status(403).json({
        error: 'The primary administrator account cannot be deleted via self-service.',
        code: 'PRIMARY_ADMIN_PROTECTED',
      });
    }
    await db.delete(users).where(eq(users.id, req.dbUser!.id));
    clearSessionCookie(req, res);
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/me failed:', err);
    res.status(500).json({ error: 'Unable to delete account.' });
  }
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const date =
      typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
        ? req.query.date
        : await getUserLocalTodayIso(uid);

    const [goalRows, entries, waterRows] = await Promise.all([
      db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, uid)).limit(1),
      db
        .select()
        .from(mealEntries)
        .where(and(eq(mealEntries.userId, uid), eq(mealEntries.logDate, date)))
        .orderBy(desc(mealEntries.createdAt)),
      db
        .select()
        .from(waterLogs)
        .where(and(eq(waterLogs.userId, uid), eq(waterLogs.logDate, date)))
        .orderBy(desc(waterLogs.createdAt)),
    ]);

    const goals = goalRows[0] ?? {
      dailyCalories: 2000,
      proteinG: 140,
      carbsG: 210,
      fatsG: 65,
      waterMl: 2500,
    };

    const totals = entries.reduce(
      (acc, e) => {
        acc.calories += e.calories;
        acc.proteinG += e.proteinG;
        acc.carbsG += e.carbsG;
        acc.fatsG += e.fatsG;
        return acc;
      },
      { calories: 0, proteinG: 0, carbsG: 0, fatsG: 0 }
    );

    const waterTotalMl = waterRows.reduce((sum, w) => sum + w.amountMl, 0);

    res.json({
      date,
      goals,
      consumed: {
        calories: Math.round(totals.calories),
        proteinG: Math.round(totals.proteinG * 10) / 10,
        carbsG: Math.round(totals.carbsG * 10) / 10,
        fatsG: Math.round(totals.fatsG * 10) / 10,
        waterMl: waterTotalMl,
      },
      entries,
      waterLogs: waterRows,
    });
  } catch (err) {
    console.error('GET /api/dashboard failed:', err);
    res.status(500).json({ error: 'Unable to load dashboard.' });
  }
});

// ---------------------------------------------------------------------------
// Meals CRUD
// ---------------------------------------------------------------------------
app.get('/api/meals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const date =
      typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
        ? req.query.date
        : await getUserLocalTodayIso(uid);

    const entries = await db
      .select()
      .from(mealEntries)
      .where(and(eq(mealEntries.userId, uid), eq(mealEntries.logDate, date)))
      .orderBy(desc(mealEntries.createdAt));

    res.json({ date, entries });
  } catch (err) {
    console.error('GET /api/meals failed:', err);
    res.status(500).json({ error: 'Unable to load meals.' });
  }
});

const createMealSchema = z.object({
  logDate: z.string().regex(DATE_REGEX),
  mealType: MEAL_TYPE_ENUM,
  foodId: z.number().int().positive().nullable().optional(),
  productBarcode: z.string().max(32).nullable().optional(),
  titleEn: z.string().min(1).max(160),
  titleAr: z.string().min(1).max(160),
  quantityGrams: z.number().min(1).max(5000),
  servingsCount: z.number().min(0.1).max(50).default(1),
  calories: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(1000),
  fatsG: z.number().min(0).max(1000),
  fiberG: z.number().min(0).max(500).optional(),
  sugarG: z.number().min(0).max(500).optional(),
  imageKey: z.string().max(64).optional(),
  recipeId: z.string().max(32).optional(),
  imageUrl: z
    .string()
    .max(300)
    .refine(
      (v) =>
        v === '' ||
        v.startsWith('/media/recipes/') ||
        v.startsWith('/media/uploads/') ||
        v.startsWith('/assets/opt/') ||
        v.startsWith('/src/assets/') ||
        v.startsWith('/assets/aistudio/'),
      'Invalid image path'
    )
    .optional(),
  sourceType: z
    .enum(['library', 'barcode', 'ai_photo', 'ai_assistant', 'manual', 'planner'])
    .optional(),
});

app.post('/api/meals', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createMealSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid meal entry data.' });
  }

  try {
    const uid = req.dbUser!.id;
    const d = parsed.data;
    const quantityGrams = Math.round(d.quantityGrams * 10) / 10;
    let servingsCount = Math.round(d.servingsCount * 10) / 10;
    let calories = Math.round(d.calories);
    let proteinG = Math.round(d.proteinG * 10) / 10;
    let carbsG = Math.round(d.carbsG * 10) / 10;
    let fatsG = Math.round(d.fatsG * 10) / 10;
    let fiberG = Math.round((d.fiberG ?? 0) * 10) / 10;
    let sugarG = Math.round((d.sugarG ?? 0) * 10) / 10;

    if (d.foodId) {
      const foodRows = await db
        .select()
        .from(foods)
        .where(
          and(
            eq(foods.id, d.foodId),
            or(eq(foods.isPublic, true), eq(foods.createdByUserId, uid))
          )
        )
        .limit(1);
      if (foodRows.length === 0) {
        return res.status(404).json({ error: 'Food item not found.' });
      }
      const food = foodRows[0];
      const scaled = scaleFoodNutrition(food, quantityGrams);
      calories = scaled.calories;
      proteinG = scaled.proteinG;
      carbsG = scaled.carbsG;
      fatsG = scaled.fatsG;
      fiberG = scaled.fiberG;
      sugarG = scaled.sugarG;
      servingsCount = Math.max(0.1, Math.round((quantityGrams / Math.max(1, food.servingGrams)) * 10) / 10);
    } else if (d.recipeId) {
      const catalogRecipes = await getCachedRecipesCatalog();
      const recipe = catalogRecipes.find((r) => r.id === d.recipeId);
      if (!recipe) {
        return res.status(404).json({ error: 'Recipe not found.' });
      }
      const baseGrams = Math.max(1, recipe.servingGrams);
      const ratio = quantityGrams / baseGrams;
      calories = Math.round(recipe.calories * ratio);
      proteinG = Math.round(recipe.proteinG * ratio * 10) / 10;
      carbsG = Math.round(recipe.carbsG * ratio * 10) / 10;
      fatsG = Math.round(recipe.fatsG * ratio * 10) / 10;
      fiberG = Math.round(recipe.fiberG * ratio * 10) / 10;
      sugarG = Math.round(recipe.sugarG * ratio * 10) / 10;
      servingsCount = Math.max(0.1, Math.round(ratio * 10) / 10);
    } else {
      if (d.productBarcode) {
        const prodRows = await db
          .select()
          .from(products)
          .where(
            and(
              eq(products.barcode, d.productBarcode),
              or(eq(products.source, 'openfoodfacts'), eq(products.createdByUserId, uid))
            )
          )
          .limit(1);
        if (prodRows.length === 0) {
          return res.status(404).json({ error: 'Referenced product barcode not found.' });
        }
      }
      const check = reconcileAtwaterCalories({ calories, proteinG, carbsG, fatsG });
      if (
        check.expectedCalories > 0 &&
        check.driftCalories > Math.max(80, Math.round(check.expectedCalories * 0.35))
      ) {
        calories = check.reconciledCalories;
      }
    }

    const inserted = await db
      .insert(mealEntries)
      .values({
        userId: uid,
        logDate: d.logDate,
        mealType: d.mealType,
        foodId: d.foodId ?? null,
        productBarcode: d.productBarcode ?? null,
        titleEn: d.titleEn.trim(),
        titleAr: d.titleAr.trim(),
        quantityGrams,
        servingsCount,
        calories,
        proteinG,
        carbsG,
        fatsG,
        fiberG,
        sugarG,
        imageKey: d.imageKey ?? `meal_${d.mealType}`,
        recipeId: d.recipeId ?? null,
        imageUrl: d.imageUrl || null,
        sourceType: d.sourceType ?? 'manual',
      })
      .returning();

    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/meals failed:', err);
    res.status(500).json({ error: 'Unable to save meal entry.' });
  }
});

const patchMealSchema = z.object({
  mealType: MEAL_TYPE_ENUM.optional(),
  quantityGrams: z.number().min(1).max(5000).optional(),
  servingsCount: z.number().min(0.1).max(50).optional(),
  calories: z.number().min(0).max(10000).optional(),
  proteinG: z.number().min(0).max(1000).optional(),
  carbsG: z.number().min(0).max(1000).optional(),
  fatsG: z.number().min(0).max(1000).optional(),
});

app.patch('/api/meals/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid meal ID.' });
  }
  const parsed = patchMealSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid update values.' });
  }

  try {
    const uid = req.dbUser!.id;
    const existing = await db
      .select()
      .from(mealEntries)
      .where(and(eq(mealEntries.id, id), eq(mealEntries.userId, uid)))
      .limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Meal entry not found.' });
    }

    const current = existing[0];
    const d = parsed.data;
    const nextPatch: Record<string, unknown> = {};
    if (d.mealType !== undefined) nextPatch.mealType = d.mealType;

    const hasExplicitMacros =
      d.calories !== undefined ||
      d.proteinG !== undefined ||
      d.carbsG !== undefined ||
      d.fatsG !== undefined;

    if (d.quantityGrams !== undefined) {
      const nextGrams = Math.round(d.quantityGrams * 10) / 10;
      nextPatch.quantityGrams = nextGrams;
      if (current.foodId) {
        const foodRows = await db
          .select()
          .from(foods)
          .where(eq(foods.id, current.foodId))
          .limit(1);
        if (foodRows[0]) {
          const scaled = scaleFoodNutrition(foodRows[0], nextGrams);
          nextPatch.calories = scaled.calories;
          nextPatch.proteinG = scaled.proteinG;
          nextPatch.carbsG = scaled.carbsG;
          nextPatch.fatsG = scaled.fatsG;
          nextPatch.fiberG = scaled.fiberG;
          nextPatch.sugarG = scaled.sugarG;
          nextPatch.servingsCount = Math.max(
            0.1,
            Math.round((nextGrams / Math.max(1, foodRows[0].servingGrams)) * 10) / 10
          );
        }
      } else if (current.recipeId) {
        const catalogRecipes = await getCachedRecipesCatalog();
        const recipe = catalogRecipes.find((r) => r.id === current.recipeId);
        if (recipe && recipe.servingGrams > 0) {
          const ratio = nextGrams / recipe.servingGrams;
          nextPatch.calories = Math.round(recipe.calories * ratio);
          nextPatch.proteinG = Math.round(recipe.proteinG * ratio * 10) / 10;
          nextPatch.carbsG = Math.round(recipe.carbsG * ratio * 10) / 10;
          nextPatch.fatsG = Math.round(recipe.fatsG * ratio * 10) / 10;
          nextPatch.fiberG = Math.round(recipe.fiberG * ratio * 10) / 10;
          nextPatch.sugarG = Math.round(recipe.sugarG * ratio * 10) / 10;
          nextPatch.servingsCount = Math.max(0.1, Math.round(ratio * 10) / 10);
        }
      } else if (!hasExplicitMacros && current.quantityGrams > 0) {
        const ratio = nextGrams / current.quantityGrams;
        nextPatch.calories = Math.round(current.calories * ratio);
        nextPatch.proteinG = Math.round(current.proteinG * ratio * 10) / 10;
        nextPatch.carbsG = Math.round(current.carbsG * ratio * 10) / 10;
        nextPatch.fatsG = Math.round(current.fatsG * ratio * 10) / 10;
        nextPatch.fiberG = Math.round(current.fiberG * ratio * 10) / 10;
        nextPatch.sugarG = Math.round(current.sugarG * ratio * 10) / 10;
        nextPatch.servingsCount = Math.max(0.1, Math.round(current.servingsCount * ratio * 10) / 10);
      }
    }

    if (d.servingsCount !== undefined && nextPatch.servingsCount === undefined) {
      nextPatch.servingsCount = d.servingsCount;
    }

    if (hasExplicitMacros && !current.foodId && !current.recipeId) {
      const nextProtein = d.proteinG !== undefined ? Math.round(d.proteinG * 10) / 10 : current.proteinG;
      const nextCarbs = d.carbsG !== undefined ? Math.round(d.carbsG * 10) / 10 : current.carbsG;
      const nextFats = d.fatsG !== undefined ? Math.round(d.fatsG * 10) / 10 : current.fatsG;
      let nextCal = d.calories !== undefined ? Math.round(d.calories) : current.calories;
      const check = reconcileAtwaterCalories({
        calories: nextCal,
        proteinG: nextProtein,
        carbsG: nextCarbs,
        fatsG: nextFats,
      });
      if (
        check.expectedCalories > 0 &&
        check.driftCalories > Math.max(80, Math.round(check.expectedCalories * 0.35))
      ) {
        nextCal = check.reconciledCalories;
      }
      if (d.calories !== undefined) nextPatch.calories = nextCal;
      if (d.proteinG !== undefined) nextPatch.proteinG = nextProtein;
      if (d.carbsG !== undefined) nextPatch.carbsG = nextCarbs;
      if (d.fatsG !== undefined) nextPatch.fatsG = nextFats;
    }

    const updated = await db
      .update(mealEntries)
      .set(nextPatch)
      .where(and(eq(mealEntries.id, id), eq(mealEntries.userId, uid)))
      .returning();

    res.json(updated[0]);
  } catch (err) {
    console.error('PATCH /api/meals/:id failed:', err);
    res.status(500).json({ error: 'Unable to update meal entry.' });
  }
});

app.delete('/api/meals/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid meal ID.' });
  }
  try {
    const deleted = await db
      .delete(mealEntries)
      .where(and(eq(mealEntries.id, id), eq(mealEntries.userId, req.dbUser!.id)))
      .returning();
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Meal entry not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/meals/:id failed:', err);
    res.status(500).json({ error: 'Unable to delete meal entry.' });
  }
});

// ---------------------------------------------------------------------------
// Water Tracking
// ---------------------------------------------------------------------------
const waterSchema = z.object({
  logDate: z.string().regex(DATE_REGEX),
  amountMl: z.number().int().min(50).max(3000),
});

app.post('/api/water', requireAuth, async (req: AuthRequest, res) => {
  const parsed = waterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid water amount.' });
  }
  try {
    const inserted = await db
      .insert(waterLogs)
      .values({
        userId: req.dbUser!.id,
        logDate: parsed.data.logDate,
        amountMl: parsed.data.amountMl,
      })
      .returning();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/water failed:', err);
    res.status(500).json({ error: 'Unable to log water.' });
  }
});

app.delete('/api/water/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid water log ID.' });
  }
  try {
    const deleted = await db
      .delete(waterLogs)
      .where(and(eq(waterLogs.id, id), eq(waterLogs.userId, req.dbUser!.id)))
      .returning({ id: waterLogs.id });
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Water log entry not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/water/:id failed:', err);
    res.status(500).json({ error: 'Unable to remove water entry.' });
  }
});

// ---------------------------------------------------------------------------
// Food Library & Favorites
// ---------------------------------------------------------------------------
app.get('/api/foods', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'all';
    const favoritesOnly = req.query.favoritesOnly === 'true';
    const includeOff = req.query.includeOff === 'true';

    const favRows = await db
      .select()
      .from(favoriteFoods)
      .where(eq(favoriteFoods.userId, uid));
    const favFoodIds = new Set(favRows.map((f) => f.foodId).filter((x): x is number => x !== null));

    const conditions = [or(eq(foods.isPublic, true), eq(foods.createdByUserId, uid))];
    if (category && category !== 'all') {
      conditions.push(eq(foods.category, category));
    }
    if (q) {
      conditions.push(or(ilike(foods.nameEn, `%${q}%`), ilike(foods.nameAr, `%${q}%`)));
    }
    if (favoritesOnly) {
      const ids = Array.from(favFoodIds);
      if (ids.length === 0) {
        return res.json({ foods: [], externalProducts: [] });
      }
      conditions.push(inArray(foods.id, ids));
    }

    const rows = await db
      .select()
      .from(foods)
      .where(and(...conditions))
      .orderBy(ascNameOrder())
      .limit(80);

    const mappedFoods = rows.map((r) => ({
      ...r,
      isFavorite: favFoodIds.has(r.id),
    }));

    let externalProducts: Awaited<ReturnType<typeof searchOpenFoodFactsWithStatus>>['products'] = [];
    let externalSearchFailed = false;
    if (includeOff && q.length >= 2 && !favoritesOnly) {
      const offResult = await searchOpenFoodFactsWithStatus(q);
      externalProducts = offResult.products;
      externalSearchFailed = offResult.failed;
    }

    res.json({ foods: mappedFoods, externalProducts, externalSearchFailed });
  } catch (err) {
    console.error('GET /api/foods failed:', err);
    res.status(500).json({ error: 'Unable to load food library.' });
  }
});

function ascNameOrder() {
  return foods.id;
}

app.get('/api/foods/recent', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const recentEntries = await db
      .select()
      .from(mealEntries)
      .where(eq(mealEntries.userId, uid))
      .orderBy(desc(mealEntries.createdAt))
      .limit(30);

    const seen = new Set<string>();
    const recent: typeof recentEntries = [];
    for (const item of recentEntries) {
      const key = `${item.foodId ?? ''}:${item.productBarcode ?? ''}:${item.titleEn}`;
      if (!seen.has(key)) {
        seen.add(key);
        recent.push(item);
      }
      if (recent.length >= 10) break;
    }

    res.json({ recent });
  } catch (err) {
    console.error('GET /api/foods/recent failed:', err);
    res.status(500).json({ error: 'Unable to load recent foods.' });
  }
});

const createFoodSchema = z.object({
  nameEn: z.string().min(1).max(120),
  nameAr: z.string().min(1).max(120),
  category: z.enum([
    'protein',
    'carbs',
    'fruits',
    'vegetables',
    'dairy',
    'healthy_fats',
    'meals',
    'beverages',
  ]),
  servingNameEn: z.string().min(1).max(80).default('1 serving'),
  servingNameAr: z.string().min(1).max(80).default('حصة واحدة'),
  servingGrams: z.number().min(1).max(2000).default(100),
  caloriesPer100g: z.number().min(0).max(1000),
  proteinPer100g: z.number().min(0).max(100),
  carbsPer100g: z.number().min(0).max(100),
  fatsPer100g: z.number().min(0).max(100),
  fiberPer100g: z.number().min(0).max(100).optional(),
  sugarPer100g: z.number().min(0).max(100).optional(),
  imageKey: z.string().max(64).optional(),
});

app.post('/api/foods', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createFoodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid custom food fields.' });
  }
  try {
    const d = parsed.data;
    const inserted = await db
      .insert(foods)
      .values({
        nameEn: d.nameEn.trim(),
        nameAr: d.nameAr.trim(),
        category: d.category,
        servingNameEn: d.servingNameEn.trim(),
        servingNameAr: d.servingNameAr.trim(),
        servingGrams: d.servingGrams,
        caloriesPer100g: d.caloriesPer100g,
        proteinPer100g: d.proteinPer100g,
        carbsPer100g: d.carbsPer100g,
        fatsPer100g: d.fatsPer100g,
        fiberPer100g: d.fiberPer100g ?? 0,
        sugarPer100g: d.sugarPer100g ?? 0,
        imageKey: d.imageKey ?? 'meal_lunch',
        source: 'user',
        createdByUserId: req.dbUser!.id,
        isPublic: false,
      })
      .returning();

    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/foods failed:', err);
    res.status(500).json({ error: 'Unable to save custom food.' });
  }
});

const toggleFavoriteSchema = z
  .object({
    foodId: z.number().int().positive().nullable().optional(),
    productBarcode: z.string().regex(/^[0-9A-Za-z-]{4,32}$/).nullable().optional(),
  })
  .refine((v) => Boolean(v.foodId || v.productBarcode), {
    message: 'Food or product identifier required.',
  });

app.post('/api/favorites/toggle', requireAuth, async (req: AuthRequest, res) => {
  const parsed = toggleFavoriteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid food or product identifier required.' });
  }
  const foodId = parsed.data.foodId ?? null;
  const productBarcode = parsed.data.productBarcode ?? null;

  try {
    const uid = req.dbUser!.id;
    if (foodId) {
      const foodRows = await db
        .select({ id: foods.id })
        .from(foods)
        .where(
          and(
            eq(foods.id, foodId),
            or(eq(foods.isPublic, true), eq(foods.createdByUserId, uid))
          )
        )
        .limit(1);
      if (foodRows.length === 0) {
        return res.status(404).json({ error: 'Food item not found.' });
      }
    } else if (productBarcode) {
      const prodRows = await db
        .select({ barcode: products.barcode })
        .from(products)
        .where(
          and(
            eq(products.barcode, productBarcode),
            or(eq(products.source, 'openfoodfacts'), eq(products.createdByUserId, uid))
          )
        )
        .limit(1);
      if (prodRows.length === 0) {
        return res.status(404).json({ error: 'Product not found.' });
      }
    }

    const cond = foodId
      ? and(eq(favoriteFoods.userId, uid), eq(favoriteFoods.foodId, foodId))
      : and(eq(favoriteFoods.userId, uid), eq(favoriteFoods.productBarcode, productBarcode!));

    const existing = await db.select().from(favoriteFoods).where(cond).limit(1);
    if (existing.length > 0) {
      await db.delete(favoriteFoods).where(eq(favoriteFoods.id, existing[0].id));
      return res.json({ isFavorite: false });
    }

    await db.insert(favoriteFoods).values({
      userId: uid,
      foodId,
      productBarcode,
    });
    res.json({ isFavorite: true });
  } catch (err) {
    console.error('POST /api/favorites/toggle failed:', err);
    res.status(500).json({ error: 'Unable to update favorites.' });
  }
});

// ---------------------------------------------------------------------------
// Barcode Scanner & Product Analysis (Open Food Facts + Cache)
// ---------------------------------------------------------------------------
app.get('/api/products/barcode/:barcode', requireAuth, async (req: AuthRequest, res) => {
  const barcode = String(req.params.barcode || '').trim();
  if (!/^[0-9A-Za-z-]{4,32}$/.test(barcode)) {
    return res.status(400).json({ error: 'Invalid barcode format.' });
  }

  try {
    const uid = req.dbUser!.id;
    const cached = await db.select().from(products).where(eq(products.barcode, barcode)).limit(1);
    const cachedRow = cached[0] ?? null;
    let product =
      cachedRow && (cachedRow.source === 'openfoodfacts' || cachedRow.createdByUserId === uid)
        ? cachedRow
        : null;

    if (!product) {
      const liveProduct = await fetchOpenFoodFactsByBarcode(barcode);
      if (!liveProduct) {
        return res.status(404).json({ found: false, barcode });
      }
      if (cachedRow && cachedRow.source === 'user' && cachedRow.createdByUserId !== uid) {
        // Return verified Open Food Facts product without overwriting another user's private entry
        product = {
          ...liveProduct,
          createdByUserId: null,
          cachedAt: new Date(),
        };
      } else {
        const inserted = await db
          .insert(products)
          .values({
            ...liveProduct,
            cachedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: products.barcode,
            set: { ...liveProduct, cachedAt: new Date() },
          })
          .returning();
        product = inserted[0];
      }
    }

    await db.insert(scanHistory).values({
      userId: req.dbUser!.id,
      scanType: 'barcode',
      barcode: product.barcode,
      titleEn: product.nameEn,
      titleAr: product.nameAr,
      calories: product.caloriesPerServing ?? product.caloriesPer100g ?? 0,
      proteinG: product.proteinPerServing ?? product.proteinPer100g ?? 0,
      carbsG: product.carbsPerServing ?? product.carbsPer100g ?? 0,
      fatsG: product.fatsPerServing ?? product.fatsPer100g ?? 0,
    });

    res.json({ found: true, product });
  } catch (err) {
    console.error('GET /api/products/barcode failed:', err);
    res.status(502).json({ error: 'Could not reach food product database. Please try again.' });
  }
});

const createProductSchema = z.object({
  barcode: z.string().regex(/^[0-9A-Za-z-]{4,32}$/),
  nameEn: z.string().min(1).max(160),
  nameAr: z.string().min(1).max(160),
  brand: z.string().max(120).optional(),
  servingSize: z.string().max(80).optional(),
  servingGrams: z.number().min(1).max(2000).nullable().optional(),
  caloriesPer100g: z.number().min(0).max(1000).nullable().optional(),
  proteinPer100g: z.number().min(0).max(100).nullable().optional(),
  carbsPer100g: z.number().min(0).max(100).nullable().optional(),
  fatsPer100g: z.number().min(0).max(100).nullable().optional(),
});

app.post('/api/products', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid product details.' });
  }

  try {
    const uid = req.dbUser!.id;
    const d = parsed.data;
    const existing = await db
      .select()
      .from(products)
      .where(eq(products.barcode, d.barcode))
      .limit(1);

    if (existing.length > 0) {
      const row = existing[0];
      if (
        row.source !== 'user' ||
        (row.createdByUserId !== null && row.createdByUserId !== uid)
      ) {
        return res.status(409).json({
          error: 'Product barcode already exists in catalog and cannot be overwritten.',
        });
      }
      const updated = await db
        .update(products)
        .set({
          nameEn: d.nameEn.trim(),
          nameAr: d.nameAr.trim(),
          brand: d.brand?.trim() ?? '',
          servingSize: d.servingSize?.trim() ?? row.servingSize,
          servingGrams: d.servingGrams ?? row.servingGrams ?? 100,
          caloriesPer100g: d.caloriesPer100g ?? 0,
          proteinPer100g: d.proteinPer100g ?? 0,
          carbsPer100g: d.carbsPer100g ?? 0,
          fatsPer100g: d.fatsPer100g ?? 0,
          createdByUserId: uid,
          cachedAt: new Date(),
        })
        .where(eq(products.barcode, d.barcode))
        .returning();
      return res.status(201).json({ product: updated[0] });
    }

    const saved = await db
      .insert(products)
      .values({
        barcode: d.barcode,
        nameEn: d.nameEn.trim(),
        nameAr: d.nameAr.trim(),
        brand: d.brand?.trim() ?? '',
        imageUrl: '',
        servingSize: d.servingSize?.trim() ?? '',
        servingGrams: d.servingGrams ?? 100,
        caloriesPer100g: d.caloriesPer100g ?? 0,
        proteinPer100g: d.proteinPer100g ?? 0,
        carbsPer100g: d.carbsPer100g ?? 0,
        fatsPer100g: d.fatsPer100g ?? 0,
        fiberPer100g: null,
        sugarPer100g: null,
        sodiumPer100g: null,
        caloriesPerServing: null,
        proteinPerServing: null,
        carbsPerServing: null,
        fatsPerServing: null,
        ingredients: '',
        allergens: '',
        nutriScore: '',
        source: 'user',
        createdByUserId: uid,
        cachedAt: new Date(),
      })
      .returning();

    res.status(201).json({ product: saved[0] });
  } catch (err) {
    console.error('POST /api/products failed:', err);
    res.status(500).json({ error: 'Unable to save product.' });
  }
});

app.get('/api/scans/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(scanHistory)
      .where(eq(scanHistory.userId, req.dbUser!.id))
      .orderBy(desc(scanHistory.createdAt))
      .limit(20);
    res.json({ history: rows });
  } catch (err) {
    console.error('GET /api/scans/history failed:', err);
    res.status(500).json({ error: 'Unable to load scan history.' });
  }
});

// ---------------------------------------------------------------------------
// AI Food Vision & Contextual Meal Assistant (Gemini 4 Hydrogen)
// ---------------------------------------------------------------------------
const analyzeFoodSchema = z.object({
  // Capped at 4.5M base64 chars to stay safely inside Netlify's 6 MB buffered payload limit
  imageBase64: z.string().min(50).max(4_500_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  lang: z.enum(['ar', 'en']).default('ar'),
  note: z.string().max(240).optional(),
});

app.post('/api/ai/analyze-food', aiRateLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = analyzeFoodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid food image (JPEG, PNG, or WebP).' });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'AI service is not configured on the server.',
      code: 'AI_NOT_CONFIGURED',
    });
  }

  try {
    const [publicFoodsCached, ownFoods, catalogRecipes] = await Promise.all([
      getCachedPublicFoods(),
      db
        .select({
          id: foods.id,
          nameAr: foods.nameAr,
          nameEn: foods.nameEn,
          servingGrams: foods.servingGrams,
          caloriesPer100g: foods.caloriesPer100g,
          proteinPer100g: foods.proteinPer100g,
          carbsPer100g: foods.carbsPer100g,
          fatsPer100g: foods.fatsPer100g,
          source: foods.source,
        })
        .from(foods)
        .where(and(eq(foods.isPublic, false), eq(foods.createdByUserId, req.dbUser!.id))),
      getCachedRecipesCatalog(),
    ]);

    const result = await analyzeFoodImage({
      base64Data: parsed.data.imageBase64,
      mimeType: parsed.data.mimeType,
      lang: parsed.data.lang,
      note: parsed.data.note,
      catalogFoods: [...publicFoodsCached, ...ownFoods],
      catalogRecipes,
    });

    await db.insert(aiAnalyses).values({
      userId: req.dbUser!.id,
      analysisType: 'food_vision',
      promptOrSummary: result.dishNameEn,
      resultJson: result as unknown as Record<string, unknown>,
      confidence: result.confidence,
    });

    if (result.isFood) {
      await db.insert(scanHistory).values({
        userId: req.dbUser!.id,
        scanType: 'food_photo',
        barcode: null,
        titleEn: result.dishNameEn,
        titleAr: result.dishNameAr,
        calories: result.calories,
        proteinG: result.proteinG,
        carbsG: result.carbsG,
        fatsG: result.fatsG,
      });
    }

    res.json({ analysis: result });
  } catch (err: unknown) {
    console.error('POST /api/ai/analyze-food failed:', err);
    const errText = err instanceof Error ? err.message : '';
    const isRateLimit = errText.includes('429') || errText.includes('RESOURCE_EXHAUSTED');
    res.status(isRateLimit ? 429 : 502).json({
      error: isRateLimit
        ? 'AI rate limit reached temporarily. Please wait a moment and try again.'
        : 'Unable to analyze food image right now. Please try again or add the meal manually.',
      code: isRateLimit ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
    });
  }
});

const assistantSchema = z.object({
  message: z.string().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(4000),
      })
    )
    .max(20)
    .default([]),
  lang: z.enum(['ar', 'en']).default('ar'),
  sharePersonalContext: z.boolean().default(true),
});

app.get('/api/ai/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.userId, req.dbUser!.id))
      .orderBy(desc(aiMessages.id))
      .limit(50);
    res.json({ messages: rows.reverse() });
  } catch (err) {
    console.error('GET /api/ai/history failed:', err);
    res.status(500).json({ error: 'Unable to load assistant history.' });
  }
});

app.delete('/api/ai/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(aiMessages).where(eq(aiMessages.userId, req.dbUser!.id));
    res.json({ cleared: true });
  } catch (err) {
    console.error('DELETE /api/ai/history failed:', err);
    res.status(500).json({ error: 'Unable to clear assistant history.' });
  }
});

app.post('/api/ai/assistant', aiRateLimiter, requireAuth, async (req: AuthRequest, res) => {
  const parsed = assistantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid message.' });
  }

  const uid = req.dbUser!.id;
  const guardrails = evaluateGuardrails({
    message: parsed.data.message,
    history: parsed.data.history,
    uiLang: parsed.data.lang,
  });

  const openSseStream = () => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Content-Encoding', 'none');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
    res.write(': connected\n\n');
  };

  if (guardrails.action === 'short_circuit' && guardrails.directReply) {
    // Persist audit/history BEFORE closing the HTTP response so serverless containers never drop writes
    await Promise.all([
      db.insert(aiMessages).values([
        {
          userId: uid,
          role: 'user',
          text: parsed.data.message.trim(),
          verifiedSuggestions: [],
          lang: guardrails.lang,
        },
        {
          userId: uid,
          role: 'model',
          text: guardrails.directReply,
          verifiedSuggestions: [],
          lang: guardrails.lang,
        },
      ]),
      db.insert(aiAnalyses).values({
        userId: uid,
        analysisType: 'assistant',
        promptOrSummary: `[${guardrails.reason}] ${guardrails.sanitizedMessage.slice(0, 160)}`,
        resultJson: {
          guardrailReason: guardrails.reason,
          intent: guardrails.intent,
          replyLength: guardrails.directReply.length,
        },
        confidence: 'high',
      }),
    ]).catch((err) => {
      console.error('Failed to persist short-circuit assistant log:', err instanceof Error ? err.message : String(err));
    });

    openSseStream();
    res.write(`data: ${JSON.stringify({ chunk: guardrails.directReply })}\n\n`);
    res.write(
      `data: ${JSON.stringify({
        verifiedSuggestions: [],
        meta: {
          lang: guardrails.lang,
          intent: guardrails.intent,
          guardrailReason: guardrails.reason,
          clinicalBoundary: guardrails.clinicalBoundary,
        },
      })}\n\n`
    );
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'AI service is not configured on the server.',
      code: 'AI_NOT_CONFIGURED',
    });
  }

  try {
    const context = await retrieveAuthorizedContext({
      uid,
      displayName: req.dbUser?.displayName || undefined,
      message: guardrails.sanitizedMessage,
      history: parsed.data.history,
      lang: guardrails.lang,
      intent: guardrails.intent,
      sharePersonalContext: parsed.data.sharePersonalContext,
      excludedIngredients: guardrails.excludedIngredients,
    });

    await db.insert(aiMessages).values({
      userId: uid,
      role: 'user',
      text: parsed.data.message.trim(),
      verifiedSuggestions: [],
      lang: guardrails.lang,
    });

    openSseStream();

    const streamAbort = new AbortController();
    const timeoutId = setTimeout(() => streamAbort.abort(), 40_000);
    const heartbeatId = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 10_000);
    res.on('close', () => {
      if (!res.writableEnded) {
        streamAbort.abort();
      }
    });

    let result: Awaited<ReturnType<typeof streamNutritionAssistant>> | null = null;
    try {
      result = await streamNutritionAssistant({
        message: guardrails.sanitizedMessage,
        history: parsed.data.history,
        context,
        clinicalBoundary: guardrails.clinicalBoundary,
        excludedIngredients: guardrails.excludedIngredients,
        signal: streamAbort.signal,
        onChunk: (chunk) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
          }
        },
      });
    } finally {
      clearTimeout(timeoutId);
      clearInterval(heartbeatId);
    }

    if (result && result.cleanText.trim().length > 0) {
      await Promise.all([
        db.insert(aiMessages).values({
          userId: uid,
          role: 'model',
          text: result.cleanText,
          verifiedSuggestions: result.verifiedSuggestions as unknown as Array<Record<string, unknown>>,
          lang: guardrails.lang,
        }),
        db.insert(aiAnalyses).values({
          userId: uid,
          analysisType: 'assistant',
          promptOrSummary: guardrails.sanitizedMessage.slice(0, 200),
          resultJson: {
            intent: guardrails.intent,
            lang: guardrails.lang,
            replyLength: result.cleanText.length,
            verifiedSuggestionsCount: result.verifiedSuggestions.length,
          },
          confidence: 'high',
        }),
      ]);
    }

    if (!res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({
          verifiedSuggestions: result?.verifiedSuggestions ?? [],
          meta: {
            lang: guardrails.lang,
            intent: guardrails.intent,
            guardrailReason: guardrails.reason,
            clinicalBoundary: guardrails.clinicalBoundary,
          },
        })}\n\n`
      );
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    }
  } catch (err) {
    console.error('POST /api/ai/assistant failed:', err);
    const errText = err instanceof Error ? err.message : '';
    const isRateLimit = errText.includes('429') || errText.includes('RESOURCE_EXHAUSTED');
    if (!res.headersSent) {
      return res.status(isRateLimit ? 429 : 502).json({
        error: isRateLimit
          ? 'AI rate limit reached temporarily. Please wait a moment and try again.'
          : 'Assistant service is temporarily unavailable.',
        code: isRateLimit ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
      });
    }
    if (!res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({
          error: isRateLimit
            ? 'AI rate limit reached temporarily. Please wait a moment and try again.'
            : 'Stream interrupted. Please try again.',
          code: isRateLimit ? 'RATE_LIMIT' : 'STREAM_INTERRUPTED',
        })}\n\n`
      );
      res.end();
    }
  }
});

// ---------------------------------------------------------------------------
// Meal Planner & Grocery List
// ---------------------------------------------------------------------------
app.get('/api/planner', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const startDate =
      typeof req.query.startDate === 'string' && DATE_REGEX.test(req.query.startDate)
        ? req.query.startDate
        : await getUserLocalTodayIso(uid);
    const days = Math.min(14, Math.max(1, Number(req.query.days) || 7));
    const endDate = addDaysIso(startDate, days - 1);

    const items = await db
      .select()
      .from(mealPlanItems)
      .where(
        and(
          eq(mealPlanItems.userId, uid),
          gte(mealPlanItems.planDate, startDate),
          lte(mealPlanItems.planDate, endDate)
        )
      )
      .orderBy(mealPlanItems.planDate, mealPlanItems.id);

    res.json({ startDate, endDate, items });
  } catch (err) {
    console.error('GET /api/planner failed:', err);
    res.status(500).json({ error: 'Unable to load meal plan.' });
  }
});

const createPlanItemSchema = z.object({
  planDate: z.string().regex(DATE_REGEX),
  mealType: MEAL_TYPE_ENUM,
  foodId: z.number().int().positive().nullable().optional(),
  productBarcode: z.string().max(32).nullable().optional(),
  titleEn: z.string().min(1).max(160),
  titleAr: z.string().min(1).max(160),
  quantityGrams: z.number().min(1).max(5000),
  calories: z.number().min(0).max(10000),
  proteinG: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(1000),
  fatsG: z.number().min(0).max(1000),
  imageKey: z.string().max(64).optional(),
  recipeId: z.string().max(32).optional(),
  imageUrl: z
    .string()
    .max(300)
    .refine(
      (v) =>
        v === '' ||
        v.startsWith('/media/recipes/') ||
        v.startsWith('/media/uploads/') ||
        v.startsWith('/assets/opt/') ||
        v.startsWith('/src/assets/') ||
        v.startsWith('/assets/aistudio/'),
      'Invalid image path'
    )
    .optional(),
});

app.post('/api/planner', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createPlanItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid meal plan item.' });
  }
  try {
    const uid = req.dbUser!.id;
    const d = parsed.data;
    const quantityGrams = Math.round(d.quantityGrams * 10) / 10;
    let calories = Math.round(d.calories);
    let proteinG = Math.round(d.proteinG * 10) / 10;
    let carbsG = Math.round(d.carbsG * 10) / 10;
    let fatsG = Math.round(d.fatsG * 10) / 10;

    if (d.foodId) {
      const foodRows = await db
        .select()
        .from(foods)
        .where(
          and(
            eq(foods.id, d.foodId),
            or(eq(foods.isPublic, true), eq(foods.createdByUserId, uid))
          )
        )
        .limit(1);
      if (foodRows.length === 0) {
        return res.status(404).json({ error: 'Food item not found.' });
      }
      const scaled = scaleFoodNutrition(foodRows[0], quantityGrams);
      calories = scaled.calories;
      proteinG = scaled.proteinG;
      carbsG = scaled.carbsG;
      fatsG = scaled.fatsG;
    } else if (d.recipeId) {
      const catalogRecipes = await getCachedRecipesCatalog();
      const recipe = catalogRecipes.find((r) => r.id === d.recipeId);
      if (!recipe) {
        return res.status(404).json({ error: 'Recipe not found.' });
      }
      const ratio = quantityGrams / Math.max(1, recipe.servingGrams);
      calories = Math.round(recipe.calories * ratio);
      proteinG = Math.round(recipe.proteinG * ratio * 10) / 10;
      carbsG = Math.round(recipe.carbsG * ratio * 10) / 10;
      fatsG = Math.round(recipe.fatsG * ratio * 10) / 10;
    } else {
      if (d.productBarcode) {
        const prodRows = await db
          .select({ barcode: products.barcode })
          .from(products)
          .where(
            and(
              eq(products.barcode, d.productBarcode),
              or(eq(products.source, 'openfoodfacts'), eq(products.createdByUserId, uid))
            )
          )
          .limit(1);
        if (prodRows.length === 0) {
          return res.status(404).json({ error: 'Referenced product barcode not found.' });
        }
      }
      const check = reconcileAtwaterCalories({ calories, proteinG, carbsG, fatsG });
      if (
        check.expectedCalories > 0 &&
        check.driftCalories > Math.max(80, Math.round(check.expectedCalories * 0.35))
      ) {
        calories = check.reconciledCalories;
      }
    }

    const inserted = await db
      .insert(mealPlanItems)
      .values({
        userId: uid,
        planDate: d.planDate,
        mealType: d.mealType,
        foodId: d.foodId ?? null,
        productBarcode: d.productBarcode ?? null,
        titleEn: d.titleEn.trim(),
        titleAr: d.titleAr.trim(),
        quantityGrams,
        calories,
        proteinG,
        carbsG,
        fatsG,
        imageKey: d.imageKey ?? `meal_${d.mealType}`,
        recipeId: d.recipeId ?? null,
        imageUrl: d.imageUrl || null,
        isLogged: false,
      })
      .returning();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/planner failed:', err);
    res.status(500).json({ error: 'Unable to add item to meal plan.' });
  }
});

const patchPlanItemSchema = z.object({
  planDate: z.string().regex(DATE_REGEX).optional(),
  mealType: MEAL_TYPE_ENUM.optional(),
  quantityGrams: z.number().min(1).max(5000).optional(),
  calories: z.number().min(0).max(10000).optional(),
  proteinG: z.number().min(0).max(1000).optional(),
  carbsG: z.number().min(0).max(1000).optional(),
  fatsG: z.number().min(0).max(1000).optional(),
});

app.patch('/api/planner/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid plan item ID.' });
  }
  const parsed = patchPlanItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid update values.' });
  }
  try {
    const d = parsed.data;
    const existingRows = await db
      .select()
      .from(mealPlanItems)
      .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, req.dbUser!.id)))
      .limit(1);

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Planned meal not found.' });
    }
    const existing = existingRows[0];

    let nextCalories = d.calories !== undefined ? Math.round(d.calories) : existing.calories;
    let nextProteinG = d.proteinG !== undefined ? Math.round(d.proteinG * 10) / 10 : existing.proteinG;
    let nextCarbsG = d.carbsG !== undefined ? Math.round(d.carbsG * 10) / 10 : existing.carbsG;
    let nextFatsG = d.fatsG !== undefined ? Math.round(d.fatsG * 10) / 10 : existing.fatsG;

    // Rescale nutrients proportionally when quantityGrams changes without explicit macro overrides
    const hasExplicitMacros =
      d.calories !== undefined ||
      d.proteinG !== undefined ||
      d.carbsG !== undefined ||
      d.fatsG !== undefined;
    if (d.quantityGrams !== undefined && !hasExplicitMacros && existing.quantityGrams > 0) {
      const ratio = d.quantityGrams / existing.quantityGrams;
      nextCalories = Math.round(existing.calories * ratio);
      nextProteinG = Math.round(existing.proteinG * ratio * 10) / 10;
      nextCarbsG = Math.round(existing.carbsG * ratio * 10) / 10;
      nextFatsG = Math.round(existing.fatsG * ratio * 10) / 10;
    }

    const updated = await db
      .update(mealPlanItems)
      .set({
        ...(d.planDate !== undefined ? { planDate: d.planDate } : {}),
        ...(d.mealType !== undefined ? { mealType: d.mealType } : {}),
        ...(d.quantityGrams !== undefined ? { quantityGrams: d.quantityGrams } : {}),
        calories: nextCalories,
        proteinG: nextProteinG,
        carbsG: nextCarbsG,
        fatsG: nextFatsG,
      })
      .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, req.dbUser!.id)))
      .returning();

    res.json(updated[0]);
  } catch (err) {
    console.error('PATCH /api/planner/:id failed:', err);
    res.status(500).json({ error: 'Unable to update planned meal.' });
  }
});

app.delete('/api/planner/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid plan item ID.' });
  }
  try {
    const deleted = await db
      .delete(mealPlanItems)
      .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, req.dbUser!.id)))
      .returning();
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Planned meal not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/planner/:id failed:', err);
    res.status(500).json({ error: 'Unable to remove planned meal.' });
  }
});

app.post('/api/planner/:id/log', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid plan item ID.' });
  }
  try {
    const uid = req.dbUser!.id;
    const outcome = await db.transaction(async (tx) => {
      const locked = await tx
        .update(mealPlanItems)
        .set({ isLogged: true })
        .where(
          and(
            eq(mealPlanItems.id, id),
            eq(mealPlanItems.userId, uid),
            eq(mealPlanItems.isLogged, false)
          )
        )
        .returning();

      if (locked.length === 0) {
        const existing = await tx
          .select({ id: mealPlanItems.id, isLogged: mealPlanItems.isLogged })
          .from(mealPlanItems)
          .where(and(eq(mealPlanItems.id, id), eq(mealPlanItems.userId, uid)))
          .limit(1);
        if (existing.length === 0) {
          return { status: 404 as const };
        }
        return { status: 409 as const };
      }

      const item = locked[0];
      let resolvedFiberG = 0;
      let resolvedSugarG = 0;
      if (item.recipeId) {
        const rec = await tx
          .select({ fiberG: recipes.fiberG, sugarG: recipes.sugarG, servingGrams: recipes.servingGrams })
          .from(recipes)
          .where(eq(recipes.id, item.recipeId))
          .limit(1);
        if (rec[0] && rec[0].servingGrams > 0) {
          const scale = item.quantityGrams / rec[0].servingGrams;
          resolvedFiberG = Math.round(rec[0].fiberG * scale * 10) / 10;
          resolvedSugarG = Math.round(rec[0].sugarG * scale * 10) / 10;
        }
      } else if (item.foodId) {
        const foodRow = await tx
          .select({ fiberPer100g: foods.fiberPer100g, sugarPer100g: foods.sugarPer100g })
          .from(foods)
          .where(eq(foods.id, item.foodId))
          .limit(1);
        if (foodRow[0]) {
          const ratio = item.quantityGrams / 100;
          resolvedFiberG = Math.round((foodRow[0].fiberPer100g || 0) * ratio * 10) / 10;
          resolvedSugarG = Math.round((foodRow[0].sugarPer100g || 0) * ratio * 10) / 10;
        }
      }

      const entry = await tx
        .insert(mealEntries)
        .values({
          userId: uid,
          logDate: item.planDate,
          mealType: item.mealType,
          foodId: item.foodId,
          productBarcode: item.productBarcode,
          titleEn: item.titleEn,
          titleAr: item.titleAr,
          quantityGrams: item.quantityGrams,
          servingsCount: 1,
          calories: item.calories,
          proteinG: item.proteinG,
          carbsG: item.carbsG,
          fatsG: item.fatsG,
          fiberG: resolvedFiberG,
          sugarG: resolvedSugarG,
          imageKey: item.imageKey,
          recipeId: item.recipeId,
          imageUrl: item.imageUrl,
          sourceType: 'planner',
        })
        .returning();

      return { status: 200 as const, entry: entry[0], planItem: item };
    });

    if (outcome.status === 404) {
      return res.status(404).json({ error: 'Planned meal not found.' });
    }
    if (outcome.status === 409) {
      return res.status(409).json({ error: 'Meal plan item is already logged.' });
    }
    res.json({ entry: outcome.entry, planItem: outcome.planItem });
  } catch (err) {
    console.error('POST /api/planner/:id/log failed:', err);
    res.status(500).json({ error: 'Unable to log planned meal.' });
  }
});

app.get('/api/planner/grocery', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const startDate =
      typeof req.query.startDate === 'string' && DATE_REGEX.test(req.query.startDate)
        ? req.query.startDate
        : await getUserLocalTodayIso(uid);
    const days = Math.min(14, Math.max(1, Number(req.query.days) || 7));
    const endDate = addDaysIso(startDate, days - 1);

    const items = await db
      .select()
      .from(mealPlanItems)
      .where(
        and(
          eq(mealPlanItems.userId, uid),
          gte(mealPlanItems.planDate, startDate),
          lte(mealPlanItems.planDate, endDate)
        )
      );

    const grouped = new Map<
      string,
      { titleEn: string; titleAr: string; totalGrams: number; count: number }
    >();
    for (const item of items) {
      const key = item.titleEn.toLowerCase();
      const prev = grouped.get(key);
      if (prev) {
        prev.totalGrams += item.quantityGrams;
        prev.count += 1;
      } else {
        grouped.set(key, {
          titleEn: item.titleEn,
          titleAr: item.titleAr,
          totalGrams: item.quantityGrams,
          count: 1,
        });
      }
    }

    res.json({
      startDate,
      endDate,
      groceryItems: Array.from(grouped.values()).map((g) => ({
        ...g,
        totalGrams: Math.round(g.totalGrams),
      })),
    });
  } catch (err) {
    console.error('GET /api/planner/grocery failed:', err);
    res.status(500).json({ error: 'Unable to build grocery list.' });
  }
});

// ---------------------------------------------------------------------------
// Progress Tracking (Real User Logs Only)
// ---------------------------------------------------------------------------
app.get('/api/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.dbUser!.id;
    const endDate =
      typeof req.query.endDate === 'string' && DATE_REGEX.test(req.query.endDate)
        ? req.query.endDate
        : await getUserLocalTodayIso(uid);
    const days = Math.min(180, Math.max(1, Number(req.query.days) || 30));
    const startDate =
      typeof req.query.startDate === 'string' && DATE_REGEX.test(req.query.startDate)
        ? req.query.startDate
        : addDaysIso(endDate, -(days - 1));

    const [goalRows, profileRows, weights, meals] = await Promise.all([
      db.select().from(nutritionGoals).where(eq(nutritionGoals.userId, uid)).limit(1),
      db.select().from(userProfiles).where(eq(userProfiles.userId, uid)).limit(1),
      db
        .select()
        .from(weightLogs)
        .where(
          and(
            eq(weightLogs.userId, uid),
            gte(weightLogs.logDate, startDate),
            lte(weightLogs.logDate, endDate)
          )
        )
        .orderBy(weightLogs.logDate),
      db
        .select()
        .from(mealEntries)
        .where(
          and(
            eq(mealEntries.userId, uid),
            gte(mealEntries.logDate, startDate),
            lte(mealEntries.logDate, endDate)
          )
        )
        .orderBy(mealEntries.logDate),
    ]);

    const goals = goalRows[0] ?? {
      dailyCalories: 2000,
      proteinG: 140,
      carbsG: 210,
      fatsG: 65,
      waterMl: 2500,
    };

    const dailyMap = new Map<
      string,
      { date: string; calories: number; proteinG: number; carbsG: number; fatsG: number; mealsCount: number }
    >();
    for (const m of meals) {
      const existing = dailyMap.get(m.logDate) ?? {
        date: m.logDate,
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatsG: 0,
        mealsCount: 0,
      };
      existing.calories += m.calories;
      existing.proteinG += m.proteinG;
      existing.carbsG += m.carbsG;
      existing.fatsG += m.fatsG;
      existing.mealsCount += 1;
      dailyMap.set(m.logDate, existing);
    }

    const dailyNutrition = Array.from(dailyMap.values()).map((d) => ({
      ...d,
      calories: Math.round(d.calories),
      proteinG: Math.round(d.proteinG * 10) / 10,
      carbsG: Math.round(d.carbsG * 10) / 10,
      fatsG: Math.round(d.fatsG * 10) / 10,
    }));

    const loggedDays = dailyNutrition.length;
    const withinCalorieTargetDays = dailyNutrition.filter(
      (d) =>
        d.calories >= goals.dailyCalories * 0.8 &&
        d.calories <= goals.dailyCalories * 1.15
    ).length;
    const withinProteinDays = dailyNutrition.filter(
      (d) => d.proteinG >= goals.proteinG * 0.85
    ).length;

    const totalRangeDays = Math.max(
      1,
      Math.round(
        (new Date(`${endDate}T00:00:00Z`).getTime() -
          new Date(`${startDate}T00:00:00Z`).getTime()) /
          86_400_000
      ) + 1
    );

    res.json({
      startDate,
      endDate,
      goals,
      profile: profileRows[0] ?? null,
      weightLogs: weights,
      dailyNutrition,
      metrics: {
        loggedDays,
        totalRangeDays,
        trackingConsistencyPct: Math.min(100, Math.round((loggedDays / totalRangeDays) * 100)),
        calorieConsistencyPct:
          loggedDays > 0 ? Math.round((withinCalorieTargetDays / loggedDays) * 100) : 0,
        macroConsistencyPct:
          loggedDays > 0 ? Math.round((withinProteinDays / loggedDays) * 100) : 0,
      },
    });
  } catch (err) {
    console.error('GET /api/progress failed:', err);
    res.status(500).json({ error: 'Unable to load progress metrics.' });
  }
});

const weightSchema = z.object({
  logDate: z.string().regex(DATE_REGEX),
  weightKg: z.number().min(25).max(350),
  note: z.string().max(160).optional(),
});

app.post('/api/progress/weight', requireAuth, async (req: AuthRequest, res) => {
  const parsed = weightSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid weight measurement.' });
  }
  try {
    const uid = req.dbUser!.id;
    const d = parsed.data;
    const inserted = await db
      .insert(weightLogs)
      .values({
        userId: uid,
        logDate: d.logDate,
        weightKg: Math.round(d.weightKg * 10) / 10,
        note: d.note?.trim() ?? '',
      })
      .returning();

    await db
      .update(userProfiles)
      .set({ currentWeightKg: Math.round(d.weightKg * 10) / 10, updatedAt: new Date() })
      .where(eq(userProfiles.userId, uid));

    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/progress/weight failed:', err);
    res.status(500).json({ error: 'Unable to save weight log.' });
  }
});

app.delete('/api/progress/weight/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid weight log ID.' });
  }
  try {
    const deleted = await db
      .delete(weightLogs)
      .where(and(eq(weightLogs.id, id), eq(weightLogs.userId, req.dbUser!.id)))
      .returning({ id: weightLogs.id });
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Weight log not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/progress/weight/:id failed:', err);
    res.status(500).json({ error: 'Unable to delete weight log.' });
  }
});

// ---------------------------------------------------------------------------
// Lightweight Admin Console (Protected by Role = 'admin')
// ---------------------------------------------------------------------------
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [
      userCountRes,
      foodCountRes,
      productCountRes,
      aiCountRes,
      scanCountRes,
      recentUsers,
      recentScans,
      recentAi,
      verifiedFoods,
    ] = await Promise.all([
      db.select({ value: count() }).from(users),
      db.select({ value: count() }).from(foods),
      db.select({ value: count() }).from(products),
      db.select({ value: count() }).from(aiAnalyses),
      db.select({ value: count() }).from(scanHistory),
      db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          emailVerified: users.emailVerified,
          preferredLang: users.preferredLang,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(25),
      db.select().from(scanHistory).orderBy(desc(scanHistory.createdAt)).limit(20),
      db.select().from(aiAnalyses).orderBy(desc(aiAnalyses.createdAt)).limit(20),
      db.select().from(foods).where(eq(foods.isPublic, true)).orderBy(desc(foods.id)).limit(100),
    ]);

    res.json({
      stats: {
        users: userCountRes[0]?.value ?? 0,
        foods: foodCountRes[0]?.value ?? 0,
        cachedProducts: productCountRes[0]?.value ?? 0,
        aiRequests: aiCountRes[0]?.value ?? 0,
        barcodeScans: scanCountRes[0]?.value ?? 0,
      },
      users: recentUsers.map((u) => ({
        ...u,
        isPrimaryAdmin: isPrimaryAdminEmail(u.email),
      })),
      recentScans,
      recentAi,
      verifiedFoods,
    });
  } catch (err) {
    console.error('GET /api/admin/overview failed:', err);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

app.post('/api/admin/foods', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const parsed = createFoodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid food record.' });
  }
  try {
    const d = parsed.data;
    const inserted = await db
      .insert(foods)
      .values({
        nameEn: d.nameEn.trim(),
        nameAr: d.nameAr.trim(),
        category: d.category,
        servingNameEn: d.servingNameEn.trim(),
        servingNameAr: d.servingNameAr.trim(),
        servingGrams: d.servingGrams,
        caloriesPer100g: d.caloriesPer100g,
        proteinPer100g: d.proteinPer100g,
        carbsPer100g: d.carbsPer100g,
        fatsPer100g: d.fatsPer100g,
        fiberPer100g: d.fiberPer100g ?? 0,
        sugarPer100g: d.sugarPer100g ?? 0,
        imageKey: d.imageKey ?? 'meal_lunch',
        source: 'verified',
        createdByUserId: req.dbUser!.id,
        isPublic: true,
      })
      .returning();
    invalidateCatalogCache();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('POST /api/admin/foods failed:', err);
    res.status(500).json({ error: 'Unable to create verified food.' });
  }
});

app.delete('/api/admin/foods/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid food ID.' });
  }
  try {
    const deleted = await db
      .delete(foods)
      .where(eq(foods.id, id))
      .returning({ id: foods.id });
    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Food item not found.' });
    }
    invalidateCatalogCache();
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/admin/foods/:id failed:', err);
    res.status(500).json({ error: 'Unable to remove food item.' });
  }
});

const updateUserRoleSchema = z
  .object({
    role: z.enum(['user', 'admin']),
  })
  .strict();

app.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = updateUserRoleSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    return res.status(400).json({ error: 'Invalid user role request.', code: 'INVALID_ROLE_REQUEST' });
  }

  try {
    const targetRows = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (targetRows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const target = targetRows[0];
    const decision = evaluateRoleChangePolicy({
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        role: req.dbUser!.role,
        emailVerified: req.dbUser!.emailVerified,
      },
      target,
      nextRole: parsed.data.role,
    });

    if (!decision.allowed) {
      await logRbacEvent({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'role_change',
        previousRole: target.role,
        newRole: parsed.data.role,
        outcome: 'denied',
        reason: decision.code,
      });
      return res.status(decision.status).json({ error: decision.error, code: decision.code });
    }

    const updated = await db.transaction(async (tx) => {
      const roleChanged = target.role !== decision.role;
      const rows = await tx
        .update(users)
        .set({
          role: decision.role,
          ...(roleChanged ? { tokenVersion: sql`${users.tokenVersion} + 1` } : {}),
        })
        .where(eq(users.id, id))
        .returning({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          emailVerified: users.emailVerified,
        });

      await tx.insert(rbacAuditLogs).values({
        actorUserId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'role_change',
        previousRole: target.role,
        newRole: decision.role,
        outcome: 'allowed',
        reason: roleChanged ? 'ROLE_UPDATED' : 'NO_CHANGE',
        metadata: { sessionsRevoked: roleChanged },
      });

      return rows[0];
    });

    res.json({
      ...updated,
      isPrimaryAdmin: isPrimaryAdminEmail(updated.email),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('PRIMARY_ADMIN_PROTECTED')) {
      return res.status(403).json({
        error: 'The primary administrator account cannot be demoted.',
        code: 'PRIMARY_ADMIN_PROTECTED',
      });
    }
    if (msg.includes('ADMIN_REQUIRES_VERIFIED_EMAIL')) {
      return res.status(400).json({
        error: 'An account must have a verified email address before receiving admin access.',
        code: 'VERIFIED_EMAIL_REQUIRED',
      });
    }
    console.error('PATCH /api/admin/users/:id/role failed:', err);
    res.status(500).json({ error: 'Unable to update user role.' });
  }
});

app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(rbacAuditLogs)
      .orderBy(desc(rbacAuditLogs.id))
      .limit(50);
    res.json({ logs });
  } catch (err) {
    console.error('GET /api/admin/audit-logs failed:', err);
    res.status(500).json({ error: 'Unable to load security audit logs.' });
  }
});

// ---------------------------------------------------------------------------
// Permanent Recipe Image Storage & Fast Public Recipes API
// ---------------------------------------------------------------------------
app.get('/media/recipes/:filename', (req, res) => {
  const safePath = resolveSafeRecipeImagePath(String(req.params.filename || ''));
  if (!safePath) {
    return res.status(400).json({ error: 'Invalid recipe image path.' });
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(safePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: 'Recipe image not found.' });
    }
  });
});

app.get('/api/recipes', async (req, res) => {
  try {
    await ensureRecipesSeeded();

    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    const includeDesserts = String(req.query.includeDesserts || '') === 'true';
    const allRows = await db
      .select()
      .from(recipes)
      .where(eq(recipes.isPublic, true))
      .orderBy(recipes.id);

    const filtered = allRows.filter((r) => {
      if (category === 'all' && !includeDesserts && r.category === 'dessert') return false;
      if (category && category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return (
        r.titleAr.toLowerCase().includes(q) ||
        r.titleEn.toLowerCase().includes(q) ||
        r.ingredientsAr.some((i) => i.toLowerCase().includes(q)) ||
        r.ingredientsEn.some((i) => i.toLowerCase().includes(q))
      );
    });

    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit).map((r) => {
      const {
        imagePrompt: _imagePrompt,
        imageSha256: _imageSha256,
        createdByUserId: _createdByUserId,
        imageGenerationError: _imageGenerationError,
        ...publicFields
      } = r;
      return {
        ...publicFields,
        imageUrl: r.imageUrl ?? '',
        imageThumbUrl: r.imageThumbUrl ?? r.imageUrl ?? '',
        imageFilename:
          r.imageFilename ??
          (r.imageUrl && r.imageUrl.startsWith('/media/uploads/')
            ? r.imageUrl.slice('/media/uploads/'.length)
            : r.imageUrl && r.imageUrl.startsWith('/media/recipes/')
              ? r.imageUrl.slice('/media/recipes/'.length)
              : null),
        imageStatus: r.imageStatus === 'completed' && r.imageUrl ? 'ready' : 'pending',
      };
    });

    const completedCount = allRows.filter(
      (r) => r.imageStatus === 'completed' && Boolean(r.imageUrl)
    ).length;

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      recipes: paged,
      total: filtered.length,
      catalogTotal: allRows.length,
      completedImages: completedCount,
      page,
      limit,
    });
  } catch (err) {
    console.error('GET /api/recipes failed:', err);
    res.status(500).json({ error: 'Unable to load recipes catalog.' });
  }
});

// ---------------------------------------------------------------------------
// Admin Permanent Recipe Image Library & Bulk Mapping Console (Zero-Cost)
// ---------------------------------------------------------------------------
app.get('/api/admin/recipes/images/status', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureRecipesSeeded();
    const audit = await auditRecipeImageLibrary();
    res.json(audit);
  } catch (err) {
    console.error('GET /api/admin/recipes/images/status failed:', err);
    res.status(500).json({ error: 'Unable to load recipe image library status.' });
  }
});

const previewMappingSchema = z.object({
  filenames: z.array(z.string().min(1).max(200)).min(1).max(200),
});

app.post(
  '/api/admin/recipes/images/preview-mapping',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    const parsed = previewMappingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid filenames list.' });
    }
    try {
      await ensureRecipesSeeded();
      const allRecipes = await db
        .select({
          id: recipes.id,
          titleAr: recipes.titleAr,
          titleEn: recipes.titleEn,
          imageStatus: recipes.imageStatus,
        })
        .from(recipes);
      const byId = new Map(allRecipes.map((r) => [r.id, r]));
      const validIds = new Set(allRecipes.map((r) => r.id));

      const mappings = parsed.data.filenames.map((filename) => {
        const fileCheck = validateUploadFilename(filename);
        if (!fileCheck.valid) {
          return {
            filename,
            matchedRecipeId: null,
            titleAr: null,
            titleEn: null,
            alreadyHasImage: false,
            error: fileCheck.reason || 'Invalid file extension',
          };
        }
        const matchedId = extractRecipeIdFromFilename(filename, validIds);
        const rec = matchedId ? byId.get(matchedId) : undefined;
        if (!rec) {
          return {
            filename,
            matchedRecipeId: null,
            titleAr: null,
            titleEn: null,
            alreadyHasImage: false,
            error: 'No Recipe ID (e.g. bf-03, dn-04) found in filename; select target recipe manually.',
          };
        }
        return {
          filename,
          matchedRecipeId: rec.id,
          titleAr: rec.titleAr,
          titleEn: rec.titleEn,
          alreadyHasImage: rec.imageStatus === 'completed',
          error: null,
        };
      });

      res.json({ mappings });
    } catch (err) {
      console.error('POST /api/admin/recipes/images/preview-mapping failed:', err);
      res.status(500).json({ error: 'Unable to preview filename mappings.' });
    }
  }
);

app.post(
  '/api/admin/recipes/images/upload',
  requireAuth,
  requireAdmin,
  // Capped at 4 MB to fit safely inside Netlify's ~4.5 MB effective binary upload limit after Base64 overhead
  express.raw({ type: ['image/*', 'application/octet-stream'], limit: '4mb' }),
  async (req: AuthRequest, res) => {
    const rawOriginalHeader = String(req.headers['x-original-filename'] || req.query.filename || '');
    let originalFilename = 'upload.webp';
    try {
      originalFilename = decodeURIComponent(rawOriginalHeader || 'upload.webp').trim() || 'upload.webp';
    } catch {
      originalFilename = 'upload.webp';
    }
    const explicitRecipeId = String(req.headers['x-recipe-id'] || req.query.recipeId || '')
      .trim()
      .toLowerCase();

    if (!Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
      return res.status(400).json({ error: 'Empty image payload received.' });
    }

    let resolvedRecipeId = explicitRecipeId;
    try {
      await ensureRecipesSeeded();
      const allRecipeIds = await db.select({ id: recipes.id }).from(recipes);
      const validIds = new Set(allRecipeIds.map((r) => r.id));

      if (!resolvedRecipeId) {
        resolvedRecipeId = extractRecipeIdFromFilename(originalFilename, validIds) ?? '';
      }

      if (!resolvedRecipeId || !validIds.has(resolvedRecipeId)) {
        return res.status(400).json({
          error:
            'Could not match a valid Recipe ID from filename or selection. Name files like "bf-03.jpg" or select a recipe explicitly.',
        });
      }

      const result = await attachUploadedImageToRecipe({
        recipeId: resolvedRecipeId,
        rawBuffer: req.body,
        originalFilename,
      });

      invalidateCatalogCache();
      res.status(201).json({ ok: true, recipe: result });
    } catch (err: unknown) {
      if (err instanceof DuplicateRecipeImageError) {
        return res.status(409).json({
          error: err.message,
          code: 'DUPLICATE_IMAGE',
          conflictingRecipeId: err.conflictingRecipeId,
        });
      }
      const msg = err instanceof Error ? err.message : 'Unable to process and save recipe image.';
      console.error('POST /api/admin/recipes/images/upload failed:', err);
      res.status(400).json({ error: msg });
    }
  }
);

app.patch('/api/admin/recipes/:id/review', requireAuth, requireAdmin, async (req, res) => {
  const recipeId = String(req.params.id || '').trim();
  const needsReview = Boolean(req.body?.needsReview);
  try {
    const updated = await db
      .update(recipes)
      .set({ imageNeedsReview: needsReview, updatedAt: new Date() })
      .where(eq(recipes.id, recipeId))
      .returning({ id: recipes.id, imageNeedsReview: recipes.imageNeedsReview });
    if (updated.length === 0) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }
    res.json(updated[0]);
  } catch (err) {
    console.error('PATCH /api/admin/recipes/:id/review failed:', err);
    res.status(500).json({ error: 'Unable to update review status.' });
  }
});

app.delete('/api/admin/recipes/:id/image', requireAuth, requireAdmin, async (req, res) => {
  const recipeId = String(req.params.id || '').trim();
  if (!/^[a-z0-9-]+$/i.test(recipeId)) {
    return res.status(400).json({ error: 'Invalid recipe ID.' });
  }
  try {
    const result = await clearRecipeImage(recipeId);
    invalidateCatalogCache();
    res.json(result);
  } catch (err: unknown) {
    console.error('DELETE /api/admin/recipes/:id/image failed:', err);
    res.status(404).json({
      error: err instanceof Error ? err.message : 'Unable to clear recipe image.',
    });
  }
});

// ---------------------------------------------------------------------------
// Achievements, Motivation & Contact Support
// ---------------------------------------------------------------------------
app.get('/api/achievements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await evaluateUserAchievements(req.dbUser!.id);
    res.json(data);
  } catch (err) {
    console.error('GET /api/achievements failed:', err);
    res.status(500).json({ error: 'Unable to load achievements.' });
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  subject: z.string().trim().min(2).max(160),
  message: z.string().trim().min(10).max(3000),
});

app.post('/api/contact', contactRateLimiter, async (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please complete all contact fields accurately.' });
  }
  try {
    let optionalUserId: number | null = null;
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '';
    const candidate = cookieToken || bearer;
    if (candidate) {
      const verified = verifySessionToken(candidate);
      if (verified && Number.isInteger(verified.userId)) {
        optionalUserId = verified.userId;
      }
    }

    const inserted = await db
      .insert(contactMessages)
      .values({
        userId: optionalUserId,
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning({ id: contactMessages.id, createdAt: contactMessages.createdAt });

    const saved = inserted[0];
    const reqOrigin = resolveRequestOrigin(req);
    let emailDelivery: { status: 'sent' | 'preview' | 'failed'; provider: string } = {
      status: 'failed',
      provider: 'unknown',
    };
    try {
      const notif = await sendContactOwnerNotification({
        messageId: saved.id,
        visitorName: parsed.data.name,
        visitorEmail: parsed.data.email.toLowerCase(),
        subject: parsed.data.subject,
        message: parsed.data.message,
        createdAt: saved.createdAt,
        appUrl: process.env.PUBLIC_APP_URL || process.env.APP_URL || reqOrigin,
      });
      emailDelivery = {
        status: notif.status,
        provider: notif.provider,
      };
      if (notif.status === 'failed') {
        console.warn(`[contact] message #${saved.id} saved, owner email failed: ${notif.errorMessage}`);
      }
    } catch (mailErr) {
      console.error(`[contact] message #${saved.id} saved, owner email error:`, mailErr);
    }

    res.status(201).json({
      ok: true,
      id: saved.id,
      createdAt: saved.createdAt,
      stored: true,
      emailDelivery,
    });
  } catch (err) {
    console.error('POST /api/contact failed:', err);
    res.status(500).json({ error: 'Unable to submit contact message right now.' });
  }
});

app.get('/api/admin/contact-messages', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const messages = await db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(50);
    res.json({ messages });
  } catch (err) {
    console.error('GET /api/admin/contact-messages failed:', err);
    res.status(500).json({ error: 'Unable to load contact messages.' });
  }
});

app.use('/api/auth', createAuthRouter());
app.use('/api', createWellnessRouter());
app.use('/api', createTransformationRouter(aiRateLimiter));

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving
// ---------------------------------------------------------------------------
async function startServer() {
  logStartupEnvironmentReport();
  const PORT = Number(process.env.PORT || 3000);
  const optAssetsPath = path.resolve(__dirname, 'public', 'assets', 'opt');
  const emailLogoPath = path.resolve(__dirname, 'public', 'email-logo.png');
  const fallbackLogoPath = path.resolve(__dirname, 'public', 'pwa-192x192.png');

  const serveEmailLogo = (_req: express.Request, res: express.Response) => {
    const filePath = fs.existsSync(emailLogoPath) ? emailLogoPath : fallbackLogoPath;
    if (!fs.existsSync(filePath)) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  };

  app.get('/api/public/email-logo.png', serveEmailLogo);
  app.get('/email-logo.png', serveEmailLogo);

  // Serve pre-optimized static WebP assets with strong cache headers in all environments
  app.use(
    '/assets/opt',
    express.static(optAssetsPath, {
      maxAge: '30d',
      immutable: true,
    })
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.all('/api/*', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const norm = filePath.replace(/\\/g, '/');
          if (norm.endsWith('/index.html') || norm.endsWith('/sw.js') || norm.endsWith('/manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (norm.endsWith('/email-logo.png') || norm.endsWith('/pwa-192x192.png')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
            res.setHeader('Access-Control-Allow-Origin', '*');
          } else if (norm.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    const indexHtmlPath = path.join(distPath, 'index.html');
    const cachedIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf-8')
      : null;
    const defaultPublicOrigin = 'https://nutri-mind-dun.vercel.app';
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (cachedIndexHtml) {
        let configuredOrigin = '';
        const rawEnvUrl = (process.env.PUBLIC_APP_URL || process.env.APP_URL || '').trim();
        if (rawEnvUrl) {
          try {
            const parsed = new URL(rawEnvUrl);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
              configuredOrigin = parsed.origin;
            }
          } catch {
            // ignore invalid PUBLIC_APP_URL / APP_URL
          }
        }
        if (configuredOrigin && configuredOrigin !== defaultPublicOrigin) {
          const safeOrigin = configuredOrigin.replace(/[&<>"']/g, '');
          return res
            .type('html')
            .send(cachedIndexHtml.replaceAll(defaultPublicOrigin, safeOrigin));
        }
        return res.type('html').send(cachedIndexHtml);
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`NutriMind server running on port ${PORT}`);
    // Read-only verification that PostgreSQL RBAC policies & audit table are active
    verifyDatabaseSecurityPolicies()
      .then((status) => {
        if (!status.auditTable || !status.roleCheck || !status.adminVerifiedCheck || !status.trigger) {
          console.warn('[RBAC] Some DB policies are missing; run npm run db:apply-rbac:', status);
        }
      })
      .catch((err) => console.warn('[RBAC] Policy verification warning:', err instanceof Error ? err.message : String(err)));
    // Initialize recipe database seed + verify local WebP image library + seed healthy desserts (non-destructive)
    ensureRecipesSeeded()
      .then(() => ensureHealthyDessertsSeeded())
      .then((count) => {
        if (count > 0) console.log(`[Seed] Added ${count} healthy dessert recipes`);
      })
      .catch((err) => console.error('Startup recipe library seed failed:', err));
    // Start timezone-aware background reminder & email digest scheduler
    startReminderScheduler();
  });

  const gracefulShutdown = () => {
    stopReminderScheduler();
    httpServer.close(() => {
      void closePoolGracefully().finally(() => {
        process.exit(0);
      });
    });
    // Force exit safety timer if open sockets linger
    setTimeout(() => {
      void closePoolGracefully().finally(() => process.exit(0));
    }, 4000).unref();
  };

  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

const isServerlessRuntime = Boolean(
  process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT
);

if (!isServerlessRuntime) {
  startServer();
}

export { app };
export default app;
