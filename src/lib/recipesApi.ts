import { useEffect, useState } from 'react';
import { CURATED_MEALS, type CuratedMeal } from '../data/curatedMeals';

interface RecipesApiResponse {
  recipes: CuratedMeal[];
  total: number;
  catalogTotal: number;
  completedImages: number;
}

let cachedRecipes: CuratedMeal[] | null = null;
let inflightRequest: Promise<CuratedMeal[]> | null = null;
const listeners = new Set<(data: CuratedMeal[]) => void>();

export function invalidateRecipesCache() {
  cachedRecipes = null;
  inflightRequest = null;
}

export async function fetchCuratedRecipesOnce(force = false): Promise<CuratedMeal[]> {
  if (!force && cachedRecipes) return cachedRecipes;
  if (!force && inflightRequest) return inflightRequest;

  inflightRequest = fetch('/api/recipes?limit=200')
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed to fetch recipes (${res.status})`);
      const data = (await res.json()) as RecipesApiResponse;
      if (Array.isArray(data.recipes) && data.recipes.length > 0) {
        cachedRecipes = data.recipes;
        listeners.forEach((fn) => fn(cachedRecipes!));
        return cachedRecipes;
      }
      return CURATED_MEALS;
    })
    .catch(() => CURATED_MEALS)
    .finally(() => {
      inflightRequest = null;
    });

  return inflightRequest;
}

export function useCuratedRecipes() {
  const [recipes, setRecipes] = useState<CuratedMeal[]>(() => cachedRecipes ?? CURATED_MEALS);

  useEffect(() => {
    let active = true;
    const onUpdate = (next: CuratedMeal[]) => {
      if (active) setRecipes(next);
    };
    listeners.add(onUpdate);

    fetchCuratedRecipesOnce().then((list) => {
      if (active) setRecipes(list);
    });

    return () => {
      active = false;
      listeners.delete(onUpdate);
    };
  }, []);

  return recipes;
}
