import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { foods, notificationPreferences, recipes } from '../db/schema.ts';
import { ensureRecipesSeeded } from '../db/seedRecipes.ts';
import { getLocalClockForTimezone } from './reminderScheduler.ts';

const CATALOG_TTL_MS = 60_000;

export interface CachedRecipeRow {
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
  sugarG: number;
  ingredientsAr: string[];
  ingredientsEn: string[];
  sourceName: string;
}

export interface CachedPublicFoodRow {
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
  sugarPer100g: number;
  source: string;
}

let cachedRecipes: { rows: CachedRecipeRow[]; expiresAt: number } | null = null;
let cachedPublicFoods: { rows: CachedPublicFoodRow[]; expiresAt: number } | null = null;

export function invalidateCatalogCache(): void {
  cachedRecipes = null;
  cachedPublicFoods = null;
}

export async function getCachedRecipesCatalog(): Promise<CachedRecipeRow[]> {
  if (cachedRecipes && Date.now() < cachedRecipes.expiresAt) {
    return cachedRecipes.rows;
  }
  await ensureRecipesSeeded();
  const rows = await db
    .select({
      id: recipes.id,
      category: recipes.category,
      diaryMealType: recipes.diaryMealType,
      titleAr: recipes.titleAr,
      titleEn: recipes.titleEn,
      servingAr: recipes.servingAr,
      servingEn: recipes.servingEn,
      servingGrams: recipes.servingGrams,
      calories: recipes.calories,
      proteinG: recipes.proteinG,
      carbsG: recipes.carbsG,
      fatsG: recipes.fatsG,
      fiberG: recipes.fiberG,
      sugarG: recipes.sugarG,
      ingredientsAr: recipes.ingredientsAr,
      ingredientsEn: recipes.ingredientsEn,
      sourceName: recipes.sourceName,
    })
    .from(recipes)
    .where(eq(recipes.isPublic, true));

  cachedRecipes = { rows, expiresAt: Date.now() + CATALOG_TTL_MS };
  return rows;
}

export async function getCachedPublicFoods(): Promise<CachedPublicFoodRow[]> {
  if (cachedPublicFoods && Date.now() < cachedPublicFoods.expiresAt) {
    return cachedPublicFoods.rows;
  }
  const rows = await db
    .select({
      id: foods.id,
      nameAr: foods.nameAr,
      nameEn: foods.nameEn,
      category: foods.category,
      servingNameAr: foods.servingNameAr,
      servingNameEn: foods.servingNameEn,
      servingGrams: foods.servingGrams,
      caloriesPer100g: foods.caloriesPer100g,
      proteinPer100g: foods.proteinPer100g,
      carbsPer100g: foods.carbsPer100g,
      fatsPer100g: foods.fatsPer100g,
      fiberPer100g: foods.fiberPer100g,
      sugarPer100g: foods.sugarPer100g,
      source: foods.source,
    })
    .from(foods)
    .where(eq(foods.isPublic, true));

  cachedPublicFoods = { rows, expiresAt: Date.now() + CATALOG_TTL_MS };
  return rows;
}

export async function getUserLocalClock(userId: number) {
  const prefRows = await db
    .select({ timezone: notificationPreferences.timezone })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  const tz = prefRows[0]?.timezone || 'Asia/Riyadh';
  return { timezone: tz, ...getLocalClockForTimezone(tz) };
}

export async function getUserLocalTodayIso(userId: number): Promise<string> {
  const clock = await getUserLocalClock(userId);
  return clock.date;
}
