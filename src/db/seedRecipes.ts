import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { recipes } from './schema.ts';
import { CURATED_MEALS } from '../data/curatedMeals.ts';
import { FOOD_IMAGE_MAP } from '../lib/foodVisuals.ts';
import {
  bootstrapLocalAssetToWebp,
  ensureRecipeImagesDir,
  recipeImageFileExists,
} from '../lib/recipeImagePipeline.ts';

let recipesSeedPromise: Promise<void> | null = null;

export async function ensureRecipesSeeded(forceRefresh = false): Promise<void> {
  if (forceRefresh) {
    recipesSeedPromise = null;
  }
  if (!recipesSeedPromise) {
    recipesSeedPromise = (async () => {
      try {
        await ensureRecipeImagesDir();

        const existingRows = await db.select().from(recipes);
        const existingMap = new Map(existingRows.map((r) => [r.id, r]));

        for (const meal of CURATED_MEALS) {
          const existing = existingMap.get(meal.id);

          const baseFields = {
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
            drinkKind: meal.drinkKind ?? null,
            isModifiedLighter: Boolean(meal.isModifiedLighter),
            sourceName: meal.sourceName,
            sourceUrl: meal.sourceUrl,
            calculationNoteAr: meal.calculationNoteAr,
            calculationNoteEn: meal.calculationNoteEn,
            ingredientsAr: meal.ingredientsAr,
            ingredientsEn: meal.ingredientsEn,
            stepsAr: meal.stepsAr,
            stepsEn: meal.stepsEn,
          };

          const hasCompletedImage =
            existing &&
            existing.imageStatus === 'completed' &&
            recipeImageFileExists(existing.imageUrl) &&
            recipeImageFileExists(existing.imageThumbUrl);

          if (!existing) {
            let imgFields: {
              imageKey: string | null;
              imageUrl: string | null;
              imageThumbUrl: string | null;
              imageFilename: string | null;
              imageStatus: string;
              imageFormat: string;
              imageWidth: number | null;
              imageHeight: number | null;
              imageByteSize: number | null;
              imageSha256: string | null;
              imageUpdatedAt: Date | null;
            } = {
              imageKey: meal.imageKey ?? null,
              imageUrl: null,
              imageThumbUrl: null,
              imageFilename: null,
              imageStatus: 'pending',
              imageFormat: '',
              imageWidth: null,
              imageHeight: null,
              imageByteSize: null,
              imageSha256: null,
              imageUpdatedAt: null,
            };

            if (meal.imageKey && meal.imageKey in FOOD_IMAGE_MAP) {
              try {
                const converted = await bootstrapLocalAssetToWebp(
                  meal.id,
                  FOOD_IMAGE_MAP[meal.imageKey]
                );
                imgFields = {
                  imageKey: meal.imageKey,
                  imageUrl: converted.imageUrl,
                  imageThumbUrl: converted.imageThumbUrl,
                  imageFilename: converted.imageFilename,
                  imageStatus: 'completed',
                  imageFormat: converted.format,
                  imageWidth: converted.width,
                  imageHeight: converted.height,
                  imageByteSize: converted.byteSize,
                  imageSha256: converted.sha256,
                  imageUpdatedAt: new Date(),
                };
              } catch (err) {
                console.warn(`Failed to bootstrap asset for ${meal.id}:`, err);
              }
            }

            await db.insert(recipes).values({
              id: meal.id,
              ...baseFields,
              ...imgFields,
            });
          } else {
            let extraImgPatch: Record<string, unknown> = {};

            if (hasCompletedImage && !existing.imageFilename && existing.imageUrl?.startsWith('/media/recipes/')) {
              extraImgPatch.imageFilename = existing.imageUrl.slice('/media/recipes/'.length);
            }

            if (!hasCompletedImage) {
              if (existing.imageStatus === 'generating' || existing.imageStatus === 'uploading') {
                extraImgPatch.imageStatus = 'pending';
              }
              if (meal.imageKey && meal.imageKey in FOOD_IMAGE_MAP && existing.imageStatus !== 'failed') {
                try {
                  const converted = await bootstrapLocalAssetToWebp(
                    meal.id,
                    FOOD_IMAGE_MAP[meal.imageKey]
                  );
                  extraImgPatch = {
                    imageKey: meal.imageKey,
                    imageUrl: converted.imageUrl,
                    imageThumbUrl: converted.imageThumbUrl,
                    imageFilename: converted.imageFilename,
                    imageStatus: 'completed',
                    imageFormat: converted.format,
                    imageWidth: converted.width,
                    imageHeight: converted.height,
                    imageByteSize: converted.byteSize,
                    imageSha256: converted.sha256,
                    imageUpdatedAt: new Date(),
                    imageGenerationError: null,
                  };
                } catch (err) {
                  console.warn(`Bootstrap retry failed for ${meal.id}:`, err);
                }
              } else if (existing.imageStatus === 'completed' && !recipeImageFileExists(existing.imageUrl)) {
                extraImgPatch = {
                  imageStatus: 'pending',
                  imageUrl: null,
                  imageThumbUrl: null,
                  imageFilename: null,
                  imageSha256: null,
                  imageGenerationError: 'Stored image file missing on disk; upload required.',
                };
              }
            }

            await db
              .update(recipes)
              .set({
                ...baseFields,
                ...extraImgPatch,
                updatedAt: new Date(),
              })
              .where(eq(recipes.id, meal.id));
          }
        }
      } catch (err) {
        recipesSeedPromise = null;
        throw err;
      }
    })();
  }
  return recipesSeedPromise;
}
