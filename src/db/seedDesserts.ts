import { db } from '../db/index.ts';
import { recipes } from '../db/schema.ts';
import {
  DESSERT_ALLERGENS_MAP,
  DESSERT_IMAGE_URL_MAP,
  SAUDI_DESSERT_MEALS,
} from '../data/saudiDesserts.ts';
import { eq } from 'drizzle-orm';

/**
 * Idempotently inserts all 15 Healthy Dessert recipes into the unified `recipes`
 * table and attaches all 15 optimized WebP studio photos (`ds-01`–`ds-15`)
 * without ever modifying or deleting the existing 75 core recipes.
 */
export async function ensureHealthyDessertsSeeded(): Promise<number> {
  let inserted = 0;
  for (const meal of SAUDI_DESSERT_MEALS) {
    const mappedImageUrl = DESSERT_IMAGE_URL_MAP[meal.id] ?? null;
    const mappedFilename = mappedImageUrl ? (mappedImageUrl.split('/').pop() ?? null) : null;
    const mappedStatus = mappedImageUrl ? 'completed' : 'pending';

    const existing = await db
      .select({ id: recipes.id, imageUrl: recipes.imageUrl, imageStatus: recipes.imageStatus })
      .from(recipes)
      .where(eq(recipes.id, meal.id))
      .limit(1);

    if (existing.length > 0) {
      // Only attach newly generated image assets to existing dessert rows
      if (
        mappedImageUrl &&
        (existing[0].imageUrl !== mappedImageUrl || existing[0].imageStatus !== 'completed')
      ) {
        await db
          .update(recipes)
          .set({
            imageUrl: mappedImageUrl,
            imageThumbUrl: mappedImageUrl,
            imageFilename: mappedFilename,
            imageStatus: 'completed',
          })
          .where(eq(recipes.id, meal.id));
      }
      continue;
    }

    await db
      .insert(recipes)
      .values({
        id: meal.id,
        category: meal.category,
        diaryMealType: meal.diaryMealType,
        titleAr: meal.titleAr,
        titleEn: meal.titleEn,
        taglineAr: meal.taglineAr,
        taglineEn: meal.taglineEn,
        benefitAr: meal.benefitAr,
        benefitEn: meal.benefitEn,
        prepMinutes: meal.prepMinutes,
        cookMinutes: meal.cookMinutes,
        servingsCount: meal.servingsCount,
        servingAr: meal.servingAr,
        servingEn: meal.servingEn,
        servingGrams: meal.servingGrams,
        calories: meal.calories,
        proteinG: meal.proteinG,
        carbsG: meal.carbsG,
        fatsG: meal.fatsG,
        saturatedFatG: meal.saturatedFatG,
        unsaturatedFatG: meal.unsaturatedFatG ?? null,
        fiberG: meal.fiberG,
        sugarG: meal.sugarG,
        addedSugarG: meal.addedSugarG,
        sodiumMg: meal.sodiumMg,
        cholesterolMg: meal.cholesterolMg,
        calciumMg: meal.calciumMg ?? null,
        ironMg: meal.ironMg ?? null,
        potassiumMg: meal.potassiumMg ?? null,
        magnesiumMg: meal.magnesiumMg ?? null,
        vitaminAMcg: meal.vitaminAMcg ?? null,
        vitaminCMg: meal.vitaminCMg ?? null,
        vitaminDMcg: meal.vitaminDMcg ?? null,
        drinkKind: null,
        isModifiedLighter: true,
        sourceName: meal.sourceName,
        sourceUrl: meal.sourceUrl,
        calculationNoteAr: meal.calculationNoteAr,
        calculationNoteEn: meal.calculationNoteEn,
        ingredientsAr: meal.ingredientsAr,
        ingredientsEn: meal.ingredientsEn,
        stepsAr: meal.stepsAr,
        stepsEn: meal.stepsEn,
        imageKey: null,
        imageUrl: mappedImageUrl,
        imageThumbUrl: mappedImageUrl,
        imageFilename: mappedFilename,
        imageStatus: mappedStatus,
        createdByUserId: null,
        isPublic: true,
        recipeOrigin: 'verified_catalog',
        verificationStatus: 'calculated_from_references',
        allergens: DESSERT_ALLERGENS_MAP[meal.id] ?? [],
      })
      .onConflictDoNothing();
    inserted += 1;
  }
  return inserted;
}
