import crypto from 'crypto';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { getStore } from '@netlify/blobs';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { mealEntries, mealPlanItems, recipes } from '../db/schema.ts';

export const RECIPE_IMAGES_DIR = path.resolve(process.cwd(), 'storage', 'recipe-images');
export const DIST_RECIPE_IMAGES_DIR = path.resolve(process.cwd(), 'dist', 'media', 'recipes');
export const BLOBS_STORE_NAME = 'recipe-uploads';
export const UPLOAD_URL_PREFIX = '/media/uploads/';
export const STATIC_URL_PREFIX = '/media/recipes/';

const ALLOWED_EXTENSIONS = /\.(webp|jpe?g|png|avif)$/i;
const RECIPE_ID_PATTERN = /(?:^|[^a-z0-9])((?:bf|ln|dn|sn|jc)-\d{2})(?:[^a-z0-9]|$)/i;

function useNetlifyBlobsStorage(): boolean {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT);
}

export interface ProcessedRecipeImage {
  imageUrl: string;
  imageThumbUrl: string;
  imageFilename: string;
  width: number;
  height: number;
  byteSize: number;
  sha256: string;
  format: 'webp';
  detailFilePath: string;
  thumbFilePath: string;
}

export async function ensureRecipeImagesDir(): Promise<void> {
  if (useNetlifyBlobsStorage()) return;
  await fsp.mkdir(RECIPE_IMAGES_DIR, { recursive: true });
}

export function resolveSafeRecipeImagePath(filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(RECIPE_IMAGES_DIR, filename);
  if (!resolved.startsWith(RECIPE_IMAGES_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function resolveSafeDistImagePath(filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(DIST_RECIPE_IMAGES_DIR, filename);
  if (!resolved.startsWith(DIST_RECIPE_IMAGES_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function recipeImageFileExists(imageUrl: string | null | undefined): boolean {
  if (!imageUrl || !imageUrl.startsWith(STATIC_URL_PREFIX)) return false;
  const filename = imageUrl.slice(STATIC_URL_PREFIX.length);
  for (const candidate of [resolveSafeRecipeImagePath(filename), resolveSafeDistImagePath(filename)]) {
    if (!candidate) continue;
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile() && stat.size > 1024) return true;
    } catch {
      // continue checking fallback location
    }
  }
  return false;
}

export async function recipeImageAssetExists(imageUrl: string | null | undefined): Promise<boolean> {
  if (!imageUrl) return false;
  if (imageUrl.startsWith(UPLOAD_URL_PREFIX)) {
    const filename = imageUrl.slice(UPLOAD_URL_PREFIX.length);
    if (!/^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/.test(filename)) return false;
    if (!useNetlifyBlobsStorage()) return false;
    try {
      const store = getStore(BLOBS_STORE_NAME);
      const meta = await store.getMetadata(filename);
      return Boolean(meta);
    } catch {
      return false;
    }
  }
  return recipeImageFileExists(imageUrl);
}

export function validateUploadFilename(filename: string): { valid: boolean; reason?: string } {
  const base = path.basename(filename || '').trim();
  if (!base || base.length > 180) {
    return { valid: false, reason: 'Invalid or overly long filename.' };
  }
  if (!ALLOWED_EXTENSIONS.test(base)) {
    return {
      valid: false,
      reason: 'Unsupported file extension. Allowed: .webp, .jpg, .jpeg, .png, .avif',
    };
  }
  return { valid: true };
}

export function extractRecipeIdFromFilename(
  filename: string,
  validIds?: Set<string>
): string | null {
  const base = path.basename(filename || '').trim();
  const match = base.match(RECIPE_ID_PATTERN);
  if (!match) return null;
  const candidate = match[1].toLowerCase();
  if (validIds && !validIds.has(candidate)) {
    return null;
  }
  return candidate;
}

async function atomicWriteFile(targetPath: string, data: Buffer): Promise<void> {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmpPath, data);
  await fsp.rename(tmpPath, targetPath);
}

async function safeRemoveIfExists(imageUrl: string | null | undefined): Promise<void> {
  if (!imageUrl) return;
  if (imageUrl.startsWith(UPLOAD_URL_PREFIX)) {
    const filename = imageUrl.slice(UPLOAD_URL_PREFIX.length);
    if (!/^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/.test(filename)) return;
    if (!useNetlifyBlobsStorage()) return;
    try {
      const store = getStore(BLOBS_STORE_NAME);
      await store.delete(filename);
    } catch {
      // ignore if missing
    }
    return;
  }
  if (!imageUrl.startsWith(STATIC_URL_PREFIX)) return;
  if (useNetlifyBlobsStorage()) {
    // Seed static files in Netlify CDN are read-only at runtime
    return;
  }
  const filename = imageUrl.slice(STATIC_URL_PREFIX.length);
  const resolved = resolveSafeRecipeImagePath(filename);
  if (!resolved) return;
  try {
    await fsp.unlink(resolved);
  } catch {
    // ignore if missing
  }
}

export async function validateAndOptimizeToWebp(
  rawBuffer: Buffer,
  recipeId: string,
  versionTag: string
): Promise<ProcessedRecipeImage> {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.byteLength < 4096) {
    throw new Error('Image file is empty or too small (minimum 4 KB).');
  }

  const image = sharp(rawBuffer, { failOn: 'error' });
  const metadata = await image.metadata();
  if (!metadata.format || !metadata.width || !metadata.height) {
    throw new Error('Unable to decode valid image format or dimensions.');
  }
  if (!['jpeg', 'png', 'webp', 'heif', 'avif', 'tiff'].includes(metadata.format)) {
    throw new Error(`Unsupported decoded image format: ${metadata.format}`);
  }
  if (metadata.width < 256 || metadata.height < 256) {
    throw new Error(
      `Image resolution too small (${metadata.width}x${metadata.height}). Minimum is 256x256.`
    );
  }

  // Reject blank or single-color placeholder images
  const stats = await sharp(rawBuffer).stats();
  const maxStdev = Math.max(...stats.channels.map((c) => c.stdev));
  if (maxStdev < 8) {
    throw new Error('Image validation failed: image appears blank or lacks visual detail.');
  }

  // Detail high-res 4:3 WebP (960x720)
  const detailBuffer = await sharp(rawBuffer)
    .rotate()
    .resize(960, 720, { fit: 'cover', position: 'attention' })
    .webp({ quality: 84, effort: 4 })
    .toBuffer();

  // Card thumbnail 4:3 WebP (520x390) for fast grid loading
  const thumbBuffer = await sharp(rawBuffer)
    .rotate()
    .resize(520, 390, { fit: 'cover', position: 'attention' })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  if (detailBuffer.byteLength < 2048 || thumbBuffer.byteLength < 1024) {
    throw new Error('WebP optimization produced invalid output size.');
  }

  const detailMeta = await sharp(detailBuffer).metadata();
  const sha256 = crypto.createHash('sha256').update(detailBuffer).digest('hex');

  const safeId = recipeId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeVer = versionTag.replace(/[^a-zA-Z0-9_-]/g, '');
  const detailName = `${safeId}-${safeVer}.webp`;
  const thumbName = `${safeId}-${safeVer}-card.webp`;

  if (useNetlifyBlobsStorage()) {
    const store = getStore(BLOBS_STORE_NAME);
    const detailAb = detailBuffer.buffer.slice(detailBuffer.byteOffset, detailBuffer.byteOffset + detailBuffer.byteLength) as ArrayBuffer;
    const thumbAb = thumbBuffer.buffer.slice(thumbBuffer.byteOffset, thumbBuffer.byteOffset + thumbBuffer.byteLength) as ArrayBuffer;
    await Promise.all([
      store.set(detailName, detailAb, { metadata: { contentType: 'image/webp', recipeId: safeId } }),
      store.set(thumbName, thumbAb, { metadata: { contentType: 'image/webp', recipeId: safeId } }),
    ]);

    return {
      imageUrl: `${UPLOAD_URL_PREFIX}${detailName}`,
      imageThumbUrl: `${UPLOAD_URL_PREFIX}${thumbName}`,
      imageFilename: detailName,
      width: detailMeta.width ?? 960,
      height: detailMeta.height ?? 720,
      byteSize: detailBuffer.byteLength,
      sha256,
      format: 'webp',
      detailFilePath: `blobs://${BLOBS_STORE_NAME}/${detailName}`,
      thumbFilePath: `blobs://${BLOBS_STORE_NAME}/${thumbName}`,
    };
  }

  await ensureRecipeImagesDir();

  const detailFilePath = resolveSafeRecipeImagePath(detailName);
  const thumbFilePath = resolveSafeRecipeImagePath(thumbName);
  if (!detailFilePath || !thumbFilePath) {
    throw new Error('Unsafe recipe image destination path.');
  }

  await atomicWriteFile(detailFilePath, detailBuffer);
  await atomicWriteFile(thumbFilePath, thumbBuffer);

  const [detailStat, thumbStat] = await Promise.all([
    fsp.stat(detailFilePath),
    fsp.stat(thumbFilePath),
  ]);
  if (detailStat.size < 2048 || thumbStat.size < 1024) {
    throw new Error('Stored WebP image verification failed after write.');
  }

  return {
    imageUrl: `${STATIC_URL_PREFIX}${detailName}`,
    imageThumbUrl: `${STATIC_URL_PREFIX}${thumbName}`,
    imageFilename: detailName,
    width: detailMeta.width ?? 960,
    height: detailMeta.height ?? 720,
    byteSize: detailStat.size,
    sha256,
    format: 'webp',
    detailFilePath,
    thumbFilePath,
  };
}

export async function bootstrapLocalAssetToWebp(
  recipeId: string,
  assetPublicPath: string
): Promise<ProcessedRecipeImage> {
  const cleanRel = assetPublicPath.replace(/^\/+/, '');
  const normalizedRel = cleanRel.startsWith('assets/opt/') ? `public/${cleanRel}` : cleanRel;
  const sourcePath = path.resolve(process.cwd(), normalizedRel);
  const assetsRoot = path.resolve(process.cwd(), 'src', 'assets', 'images');
  const optRoot = path.resolve(process.cwd(), 'public', 'assets', 'opt');
  if (
    !sourcePath.startsWith(assetsRoot + path.sep) &&
    !sourcePath.startsWith(optRoot + path.sep)
  ) {
    throw new Error(`Invalid local food asset path: ${assetPublicPath}`);
  }
  const rawBuffer = await fsp.readFile(sourcePath);
  return validateAndOptimizeToWebp(rawBuffer, recipeId, 'verified');
}

export class DuplicateRecipeImageError extends Error {
  conflictingRecipeId: string;
  constructor(conflictingRecipeId: string) {
    super(`Duplicate image detected: identical image is already linked to recipe "${conflictingRecipeId}".`);
    this.name = 'DuplicateRecipeImageError';
    this.conflictingRecipeId = conflictingRecipeId;
  }
}

export async function attachUploadedImageToRecipe(params: {
  recipeId: string;
  rawBuffer: Buffer;
  originalFilename: string;
}) {
  const { recipeId, rawBuffer, originalFilename } = params;

  const fileCheck = validateUploadFilename(originalFilename);
  if (!fileCheck.valid) {
    throw new Error(fileCheck.reason || 'Invalid filename.');
  }

  const existingRows = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
  if (existingRows.length === 0) {
    throw new Error(`Recipe "${recipeId}" was not found in the catalog.`);
  }
  const existing = existingRows[0];

  const versionTag = `lib-${Date.now()}`;
  const stored = await validateAndOptimizeToWebp(rawBuffer, recipeId, versionTag);

  // Enforce unique image across all OTHER recipes using SHA-256
  const dupRows = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(eq(recipes.imageSha256, stored.sha256))
    .limit(2);

  const collision = dupRows.find((r) => r.id !== recipeId);
  if (collision) {
    await Promise.all([
      safeRemoveIfExists(stored.imageUrl),
      safeRemoveIfExists(stored.imageThumbUrl),
    ]);
    throw new DuplicateRecipeImageError(collision.id);
  }

  const updatedAt = new Date();
  await db
    .update(recipes)
    .set({
      imageUrl: stored.imageUrl,
      imageThumbUrl: stored.imageThumbUrl,
      imageFilename: stored.imageFilename,
      imageStatus: 'completed',
      imageFormat: stored.format,
      imageWidth: stored.width,
      imageHeight: stored.height,
      imageByteSize: stored.byteSize,
      imageSha256: stored.sha256,
      imageNeedsReview: false,
      imageUpdatedAt: updatedAt,
      imageGenerationError: null,
      updatedAt,
    })
    .where(eq(recipes.id, recipeId));

  // Sync diary & planner entries pointing to this recipe
  await Promise.all([
    db
      .update(mealEntries)
      .set({ imageUrl: stored.imageUrl })
      .where(eq(mealEntries.recipeId, recipeId)),
    db
      .update(mealPlanItems)
      .set({ imageUrl: stored.imageUrl })
      .where(eq(mealPlanItems.recipeId, recipeId)),
  ]);

  // Clean up old superseded WebP files for this recipe
  if (existing.imageUrl && existing.imageUrl !== stored.imageUrl) {
    await safeRemoveIfExists(existing.imageUrl);
  }
  if (existing.imageThumbUrl && existing.imageThumbUrl !== stored.imageThumbUrl) {
    await safeRemoveIfExists(existing.imageThumbUrl);
  }

  return {
    id: recipeId,
    titleAr: existing.titleAr,
    titleEn: existing.titleEn,
    imageUrl: stored.imageUrl,
    imageThumbUrl: stored.imageThumbUrl,
    imageFilename: stored.imageFilename,
    imageWidth: stored.width,
    imageHeight: stored.height,
    imageByteSize: stored.byteSize,
    imageFormat: stored.format,
    imageStatus: 'completed' as const,
    imageUpdatedAt: updatedAt.toISOString(),
  };
}

export async function clearRecipeImage(recipeId: string) {
  const rows = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
  if (rows.length === 0) {
    throw new Error(`Recipe "${recipeId}" not found.`);
  }
  const existing = rows[0];

  await db
    .update(recipes)
    .set({
      imageUrl: null,
      imageThumbUrl: null,
      imageFilename: null,
      imageStatus: 'pending',
      imageFormat: '',
      imageWidth: null,
      imageHeight: null,
      imageByteSize: null,
      imageSha256: null,
      imageNeedsReview: false,
      imageGenerationError: null,
      imageUpdatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(recipes.id, recipeId));

  await Promise.all([
    db.update(mealEntries).set({ imageUrl: null }).where(eq(mealEntries.recipeId, recipeId)),
    db.update(mealPlanItems).set({ imageUrl: null }).where(eq(mealPlanItems.recipeId, recipeId)),
    safeRemoveIfExists(existing.imageUrl),
    safeRemoveIfExists(existing.imageThumbUrl),
  ]);

  return { id: recipeId, imageStatus: 'pending' as const };
}

export async function auditRecipeImageLibrary() {
  const allRecipes = await db.select().from(recipes).orderBy(recipes.id);

  const shaCounts = new Map<string, number>();
  for (const r of allRecipes) {
    if (r.imageSha256) {
      shaCounts.set(r.imageSha256, (shaCounts.get(r.imageSha256) ?? 0) + 1);
    }
  }

  let completed = 0;
  let pending = 0;
  let failed = 0;
  let needsReview = 0;
  let duplicateCount = 0;

  const items = await Promise.all(
    allRecipes.map(async (r) => {
      const fileOk =
        r.imageStatus === 'completed' &&
        (await recipeImageAssetExists(r.imageUrl)) &&
        (await recipeImageAssetExists(r.imageThumbUrl));
      const isDuplicate = Boolean(r.imageSha256 && (shaCounts.get(r.imageSha256) ?? 0) > 1);
      if (isDuplicate) duplicateCount += 1;
      if (r.imageNeedsReview) needsReview += 1;

      const effectiveStatus = fileOk
        ? 'completed'
        : r.imageStatus === 'failed'
          ? 'failed'
          : 'pending';

      if (effectiveStatus === 'completed') completed += 1;
      else if (effectiveStatus === 'failed') failed += 1;
      else pending += 1;

      const derivedFilename =
        r.imageFilename ||
        (r.imageUrl && r.imageUrl.startsWith(UPLOAD_URL_PREFIX)
          ? r.imageUrl.slice(UPLOAD_URL_PREFIX.length)
          : r.imageUrl && r.imageUrl.startsWith(STATIC_URL_PREFIX)
            ? r.imageUrl.slice(STATIC_URL_PREFIX.length)
            : null);

      return {
        id: r.id,
        category: r.category,
        titleAr: r.titleAr,
        titleEn: r.titleEn,
        imageUrl: r.imageUrl,
        imageThumbUrl: r.imageThumbUrl,
        imageFilename: derivedFilename,
        imageStatus: effectiveStatus,
        imageWidth: r.imageWidth,
        imageHeight: r.imageHeight,
        imageByteSize: r.imageByteSize,
        imageFormat: r.imageFormat,
        imageNeedsReview: r.imageNeedsReview,
        imageUpdatedAt: r.imageUpdatedAt,
        imageGenerationError:
          !fileOk && r.imageStatus === 'completed'
            ? 'Image file missing on storage; upload required.'
            : r.imageGenerationError,
        fileVerified: fileOk,
        isDuplicate,
      };
    })
  );

  return {
    stats: {
      totalRecipes: allRecipes.length,
      completed,
      pending,
      failed,
      missing: allRecipes.length - completed,
      needsReview,
      duplicateCount,
    },
    recipes: items,
  };
}
