import type { ActivityLevel, Gender, GoalType } from './nutritionCalc';

const CALC_DRAFT_KEY = 'nutrimind_calc_draft';
const AI_DRAFT_KEY = 'nutrimind_ai_draft';
const GROCERY_CHECKS_KEY = 'nutrimind_grocery_checks';

export interface CalcDraft {
  goalType: GoalType;
  gender: Gender;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg?: number;
  activityLevel: ActivityLevel;
  savedAt: string;
}

export function saveCalcDraft(draft: Omit<CalcDraft, 'savedAt'>) {
  if (typeof window === 'undefined') return;
  try {
    const payload: CalcDraft = { ...draft, savedAt: new Date().toISOString() };
    window.localStorage.setItem(CALC_DRAFT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCalcDraft(): CalcDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CALC_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CalcDraft>;
    if (!parsed || !parsed.goalType || !parsed.gender) return null;
    return parsed as CalcDraft;
  } catch {
    return null;
  }
}

export function clearCalcDraft() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CALC_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function savePendingAiPrompt(prompt: string) {
  if (typeof window === 'undefined' || !prompt.trim()) return;
  try {
    window.localStorage.setItem(AI_DRAFT_KEY, prompt.trim());
  } catch {
    // ignore
  }
}

export function consumePendingAiPrompt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(AI_DRAFT_KEY);
    if (val) {
      window.localStorage.removeItem(AI_DRAFT_KEY);
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadGroceryChecks(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(GROCERY_CHECKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveGroceryChecks(checks: Record<string, boolean>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GROCERY_CHECKS_KEY, JSON.stringify(checks));
  } catch {
    // ignore
  }
}
