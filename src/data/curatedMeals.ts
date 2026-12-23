import { SAUDI_BREAKFAST_MEALS } from './saudiBreakfast';
import { SAUDI_LUNCH_MEALS } from './saudiLunch';
import { SAUDI_DINNER_MEALS } from './saudiDinner';
import { SAUDI_SNACK_MEALS } from './saudiSnacks';
import { SAUDI_JUICE_MEALS } from './saudiJuices';
import {
  CURATED_CATEGORY_META,
  SCIENTIFIC_SOURCES,
  type CuratedCategory,
  type CuratedMeal,
  type DrinkKind,
  type ScientificSource,
} from './encyclopediaTypes';

export {
  CURATED_CATEGORY_META,
  SCIENTIFIC_SOURCES,
  SAUDI_BREAKFAST_MEALS,
  SAUDI_LUNCH_MEALS,
  SAUDI_DINNER_MEALS,
  SAUDI_SNACK_MEALS,
  SAUDI_JUICE_MEALS,
};
export type { CuratedCategory, CuratedMeal, DrinkKind, ScientificSource };

export const CURATED_MEALS: CuratedMeal[] = [
  ...SAUDI_BREAKFAST_MEALS,
  ...SAUDI_LUNCH_MEALS,
  ...SAUDI_DINNER_MEALS,
  ...SAUDI_SNACK_MEALS,
  ...SAUDI_JUICE_MEALS,
];
