export interface NormalizedProduct {
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  imageUrl: string;
  servingSize: string;
  servingGrams: number | null;
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatsPer100g: number | null;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  sodiumPer100g: number | null;
  caloriesPerServing: number | null;
  proteinPerServing: number | null;
  carbsPerServing: number | null;
  fatsPerServing: number | null;
  ingredients: string;
  allergens: string;
  nutriScore: string;
  source: 'openfoodfacts' | 'user';
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val * 10) / 10;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return Math.round(num * 10) / 10;
  }
  return null;
}

function parseServingGrams(servingSizeStr: string, servingQuantity: unknown): number | null {
  const qty = toFiniteNumber(servingQuantity);
  if (qty && qty > 0) return qty;
  const match = servingSizeStr.match(/(\d+(?:\.\d+)?)\s*(?:g|ml|جم|مل)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string' || !url.trim()) return '';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (host === 'openfoodfacts.org' || host.endsWith('.openfoodfacts.org'))
    ) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function mapOffProduct(barcode: string, p: Record<string, unknown>): NormalizedProduct {
  const nutriments = (p.nutriments as Record<string, unknown>) || {};
  const nameEn =
    (p.product_name_en as string) ||
    (p.product_name as string) ||
    (p.generic_name_en as string) ||
    `Product ${barcode}`;
  const nameAr =
    (p.product_name_ar as string) ||
    (p.product_name as string) ||
    nameEn;
  const servingSize = typeof p.serving_size === 'string' ? p.serving_size : '';
  const servingGrams = parseServingGrams(servingSize, p.serving_quantity);

  const kcalFromKj100 = toFiniteNumber(nutriments['energy_100g']);
  const kcal100Raw =
    toFiniteNumber(nutriments['energy-kcal_100g']) ??
    toFiniteNumber(nutriments['energy-kcal_value']) ??
    toFiniteNumber(nutriments['energy-kcal']) ??
    (kcalFromKj100 !== null ? Math.round(kcalFromKj100 / 4.184) : null);

  const prot100 = toFiniteNumber(nutriments['proteins_100g']);
  const carbs100 = toFiniteNumber(nutriments['carbohydrates_100g']);
  const fat100 = toFiniteNumber(nutriments['fat_100g']);
  const fiber100 = toFiniteNumber(nutriments['fiber_100g']);
  const sugar100 = toFiniteNumber(nutriments['sugars_100g']);
  const sodium100 = toFiniteNumber(nutriments['sodium_100g']);

  const kcal100 =
    kcal100Raw !== null
      ? kcal100Raw
      : prot100 !== null || carbs100 !== null || fat100 !== null
        ? Math.round((prot100 ?? 0) * 4 + (carbs100 ?? 0) * 4 + (fat100 ?? 0) * 9)
        : null;

  const kcalFromKjServ = toFiniteNumber(nutriments['energy_serving']);
  const kcalServ =
    toFiniteNumber(nutriments['energy-kcal_serving']) ??
    (kcalFromKjServ !== null ? Math.round(kcalFromKjServ / 4.184) : null);
  const protServ = toFiniteNumber(nutriments['proteins_serving']);
  const carbsServ = toFiniteNumber(nutriments['carbohydrates_serving']);
  const fatServ = toFiniteNumber(nutriments['fat_serving']);

  return {
    barcode,
    nameEn: nameEn.trim(),
    nameAr: nameAr.trim(),
    brand: typeof p.brands === 'string' ? p.brands.split(',')[0].trim() : '',
    imageUrl: sanitizeImageUrl(p.image_front_small_url || p.image_front_url || p.image_url),
    servingSize,
    servingGrams,
    caloriesPer100g: kcal100,
    proteinPer100g: prot100,
    carbsPer100g: carbs100,
    fatsPer100g: fat100,
    fiberPer100g: fiber100,
    sugarPer100g: sugar100,
    sodiumPer100g: sodium100,
    caloriesPerServing: kcalServ,
    proteinPerServing: protServ,
    carbsPerServing: carbsServ,
    fatsPerServing: fatServ,
    ingredients:
      (typeof p.ingredients_text_ar === 'string' && p.ingredients_text_ar) ||
      (typeof p.ingredients_text_en === 'string' && p.ingredients_text_en) ||
      (typeof p.ingredients_text === 'string' && p.ingredients_text) ||
      '',
    allergens:
      Array.isArray(p.allergens_tags) && p.allergens_tags.length > 0
        ? (p.allergens_tags as string[]).map((t) => t.replace(/^en:/, '')).join(', ')
        : typeof p.allergens === 'string'
          ? p.allergens
          : '',
    nutriScore:
      typeof p.nutriscore_grade === 'string' ? p.nutriscore_grade.toUpperCase() : '',
    source: 'openfoodfacts',
  };
}

export async function fetchOpenFoodFactsByBarcode(
  rawBarcode: string
): Promise<NormalizedProduct | null> {
  const barcode = rawBarcode.replace(/\s+/g, '');
  if (!/^[0-9A-Za-z-]{4,32}$/.test(barcode)) {
    throw new Error('Invalid barcode format.');
  }

  const url = new URL(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`);
  url.searchParams.set(
    'fields',
    'code,product_name,product_name_en,product_name_ar,generic_name_en,brands,image_front_small_url,image_front_url,image_url,serving_size,serving_quantity,nutriments,ingredients_text,ingredients_text_en,ingredients_text_ar,allergens,allergens_tags,nutriscore_grade'
  );

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(url.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NutriMindApp/1.0 (nutrition-platform)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        if (resp.status === 404) return null;
        if ((resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        throw new Error(`Open Food Facts returned status ${resp.status}`);
      }
      const data = (await resp.json()) as { status?: number; code?: string; product?: Record<string, unknown> };
      if (data.status !== 1 || !data.product) {
        return null;
      }
      const returnedCode =
        typeof data.product.code === 'string'
          ? data.product.code.replace(/\s+/g, '')
          : typeof data.code === 'string'
            ? data.code.replace(/\s+/g, '')
            : '';
      if (returnedCode) {
        const normReq = barcode.toUpperCase().replace(/^0+/, '') || '0';
        const normRet = returnedCode.toUpperCase().replace(/^0+/, '') || '0';
        if (normReq !== normRet) {
          return null;
        }
      }
      return mapOffProduct(barcode, data.product);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort || attempt > 0) throw err;
      await new Promise((r) => setTimeout(r, 350));
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function searchOpenFoodFactsWithStatus(
  query: string
): Promise<{ products: NormalizedProduct[]; failed: boolean }> {
  const clean = query.trim();
  if (!clean) return { products: [], failed: false };

  const fields =
    'code,product_name,product_name_en,product_name_ar,brands,image_front_small_url,serving_size,serving_quantity,nutriments,ingredients_text,ingredients_text_en,ingredients_text_ar,allergens,allergens_tags,nutriscore_grade';

  const v2Url = new URL('https://world.openfoodfacts.org/api/v2/search');
  v2Url.searchParams.set('search_terms', clean);
  v2Url.searchParams.set('page_size', '12');
  v2Url.searchParams.set('fields', fields);

  const cgiUrl = new URL('https://world.openfoodfacts.org/cgi/search.pl');
  cgiUrl.searchParams.set('search_terms', clean);
  cgiUrl.searchParams.set('search_simple', '1');
  cgiUrl.searchParams.set('action', 'process');
  cgiUrl.searchParams.set('json', '1');
  cgiUrl.searchParams.set('page_size', '12');
  cgiUrl.searchParams.set('fields', fields);

  const endpoints = [v2Url.toString(), cgiUrl.toString()];

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch(endpoint, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NutriMindApp/1.0 (nutrition-platform)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        if (resp.status === 502 || resp.status === 503 || resp.status === 504 || resp.status === 429) {
          continue;
        }
        continue;
      }
      const data = (await resp.json()) as { products?: Array<Record<string, unknown>> };
      if (!Array.isArray(data.products)) continue;
      return {
        products: data.products
          .filter((p) => typeof p.code === 'string' && /^[0-9A-Za-z-]{4,32}$/.test(p.code))
          .map((p) => mapOffProduct(String(p.code), p)),
        failed: false,
      };
    } catch {
      // Try next endpoint cleanly
    } finally {
      clearTimeout(timer);
    }
  }
  return { products: [], failed: true };
}

export async function searchOpenFoodFacts(query: string): Promise<NormalizedProduct[]> {
  const { products } = await searchOpenFoodFactsWithStatus(query);
  return products;
}
