export type Gender = 'male' | 'female' | 'other';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete';
export type GoalType = 'lose' | 'maintain' | 'gain';

export interface NutritionCalcInput {
  gender: string;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg?: number;
  activityLevel: string;
  goalType: string;
}

export interface NutritionMetricsResult {
  isAdult: boolean;
  adultOnlyNotice: boolean;
  underweightLossBlocked: boolean;
  bmr: number;
  tdee: number;
  bmi: number;
  bmiCategory: 'underweight' | 'healthy' | 'overweight' | 'obese' | 'pediatric_consult';
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  waterMl: number;
  macroCaloriesTotal: number;
  weightDiffKg: number;
  estimatedWeeksToGoal: number | null;
}

export interface WhtrMetricsResult {
  whtr: number;
  isAdult: boolean;
  category: 'healthy' | 'increased' | 'high' | 'pediatric_consult';
  labelEn: string;
  labelAr: string;
  guidanceEn: string;
  guidanceAr: string;
}

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  athlete: 1.9,
};

export function calculateNutritionMetrics(input: NutritionCalcInput): NutritionMetricsResult {
  const safeWeight = Math.max(30, Math.min(350, Number(input.currentWeightKg) || 70));
  const safeHeight = Math.max(100, Math.min(250, Number(input.heightCm) || 170));
  const safeAge = Math.max(13, Math.min(110, Number(input.age) || 28));
  const isAdult = safeAge >= 18;
  const adultOnlyNotice = !isAdult;
  const targetWeight = Math.max(
    30,
    Math.min(350, Number(input.targetWeightKg ?? safeWeight) || safeWeight)
  );

  // Mifflin-St Jeor Equation
  const genderOffset = input.gender === 'female' ? -161 : input.gender === 'male' ? 5 : -78;
  const rawBmr = 10 * safeWeight + 6.25 * safeHeight - 5 * safeAge + genderOffset;
  const bmr = Math.round(rawBmr);

  const multiplier = ACTIVITY_MULTIPLIERS[input.activityLevel] ?? 1.55;
  const tdee = Math.round(rawBmr * multiplier);

  // BMI calculation computed first so safety guardrails apply to calorie targets
  const heightMeters = safeHeight / 100;
  const bmi = Number((safeWeight / (heightMeters * heightMeters)).toFixed(1));
  let bmiCategory: NutritionMetricsResult['bmiCategory'] = 'pediatric_consult';
  if (isAdult) {
    if (bmi < 18.5) bmiCategory = 'underweight';
    else if (bmi < 25) bmiCategory = 'healthy';
    else if (bmi < 30) bmiCategory = 'overweight';
    else bmiCategory = 'obese';
  }

  // Daily Calorie Target — never apply adult calorie-deficit targets to minors (< 18) or underweight adults (BMI < 18.5)
  const minSafeCalories = input.gender === 'female' ? 1200 : 1400;
  const underweightLossBlocked = isAdult && bmi < 18.5 && input.goalType === 'lose';
  let dailyCalories = tdee;
  if (isAdult) {
    if (input.goalType === 'lose' && !underweightLossBlocked) {
      dailyCalories = Math.max(minSafeCalories, Math.round(tdee - 450));
    } else if (input.goalType === 'gain') {
      dailyCalories = Math.round(tdee + 350);
    }
  }

  // Exact Macro Allocation ensuring P*4 + C*4 + F*9 aligns strictly with dailyCalories
  const desiredProteinRatio = !isAdult
    ? 1.3
    : input.goalType === 'lose'
      ? 2.0
      : input.goalType === 'gain'
        ? 1.9
        : 1.7;
  const maxProteinG = Math.floor((dailyCalories * 0.36) / 4);
  const proteinG = Math.max(45, Math.min(maxProteinG, Math.round(safeWeight * desiredProteinRatio)));

  // Target ~27% calories from healthy fats
  const fatsG = Math.max(30, Math.round((dailyCalories * 0.27) / 9));

  // Remaining calories go strictly to carbohydrates
  const remainingForCarbs = Math.max(80, dailyCalories - proteinG * 4 - fatsG * 9);
  const carbsG = Math.round(remainingForCarbs / 4);
  const macroCaloriesTotal = proteinG * 4 + carbsG * 4 + fatsG * 9;

  // Dietary Fiber reference: ~14g per 1,000 kcal (IOM/USDA Adequate Intake guideline, clamped 22-40g)
  const fiberG = Math.max(22, Math.min(40, Math.round((dailyCalories / 1000) * 14)));

  // Hydration: 35 ml per kg clamped between 2000 ml and 4000 ml
  const waterMl = Math.max(2000, Math.min(4000, Math.round((safeWeight * 35) / 50) * 50));

  // Estimated timeline only for adults pursuing safe intentional weight change
  const weightDiffKg = Number((targetWeight - safeWeight).toFixed(1));
  let estimatedWeeksToGoal: number | null = null;
  if (isAdult && !underweightLossBlocked && Math.abs(weightDiffKg) >= 0.3) {
    if (input.goalType === 'lose' && weightDiffKg < 0) {
      estimatedWeeksToGoal = Math.max(1, Math.round(Math.abs(weightDiffKg) / 0.45));
    } else if (input.goalType === 'gain' && weightDiffKg > 0) {
      estimatedWeeksToGoal = Math.max(1, Math.round(Math.abs(weightDiffKg) / 0.35));
    } else {
      estimatedWeeksToGoal = Math.max(1, Math.round(Math.abs(weightDiffKg) / 0.4));
    }
  }

  return {
    isAdult,
    adultOnlyNotice,
    underweightLossBlocked,
    bmr,
    tdee,
    bmi,
    bmiCategory,
    dailyCalories,
    proteinG,
    carbsG,
    fatsG,
    fiberG,
    waterMl,
    macroCaloriesTotal,
    weightDiffKg,
    estimatedWeeksToGoal,
  };
}

/**
 * NICE Waist-to-Height Ratio (WHtR) screening helper for adults (18+).
 * Never estimates or invents weight in kg.
 */
export function calculateWhtrMetrics(
  heightCm: number,
  waistCm: number,
  age = 28
): WhtrMetricsResult {
  const safeHeight = Math.max(100, Math.min(250, Number(heightCm) || 170));
  const safeWaist = Math.max(40, Math.min(220, Number(waistCm) || 80));
  const whtr = Number((safeWaist / safeHeight).toFixed(2));
  const isAdult = age >= 18;

  if (!isAdult) {
    return {
      whtr,
      isAdult: false,
      category: 'pediatric_consult',
      labelEn: 'Adult Screening Only (18+)',
      labelAr: 'مؤشر البالغين فقط (+١٨)',
      guidanceEn:
        'Standard adult Waist-to-Height Ratio cutoffs apply to adults 18+. For younger users, please consult a qualified healthcare or pediatric specialist.',
      guidanceAr:
        'تُطبق حدود نسبة الخصر إلى الطول القياسية على البالغين (+١٨ سنة) فقط. لمن هم دون ذلك يُنصح باستشارة مختص رعاية صحية.',
    };
  }

  if (whtr < 0.5) {
    return {
      whtr,
      isAdult: true,
      category: 'healthy',
      labelEn: 'Healthy Central Range (< 0.50)',
      labelAr: 'نطاق خصر صحي (أقل من ٠.٥٠)',
      guidanceEn:
        'Aligned with NICE general guidance: keeping your waist circumference under half your height is associated with lower central fat risk.',
      guidanceAr:
        'متوافق مع إرشادات NICE: الحفاظ على محيط خصر أقل من نصف الطول يرتبط بانخفاض مخاطر الدهون الحشوية.',
    };
  }

  if (whtr < 0.6) {
    return {
      whtr,
      isAdult: true,
      category: 'increased',
      labelEn: 'Increased Central Range (0.50–0.59)',
      labelAr: 'ارتفاع متوسط بمحيط الخصر (٠.٥٠–٠.٥٩)',
      guidanceEn:
        'Indicates moderately increased central fat accumulation. Balanced meals, fiber, hydration, and regular movement can support gradual improvement.',
      guidanceAr:
        'يشير إلى ارتفاع متوسط في تراكم الدهون حول الخصر. الوجبات المتوازنة والألياف والماء والنشاط المنتظم تساعد في التحسن التدريجي.',
    };
  }

  return {
    whtr,
    isAdult: true,
    category: 'high',
    labelEn: 'Higher Central Risk Range (≥ 0.60)',
    labelAr: 'نطاق مرتفع بمحيط الخصر (≥ ٠.٦٠)',
    guidanceEn:
      'Indicates higher central fat risk per NICE educational thresholds. Consider discussing personalized nutrition and health screening with a clinician.',
    guidanceAr:
      'يشير إلى ارتفاع أكبر في محيط الخصر وفق إرشادات NICE التثقيفية. يُنصح بمتابعة التغذية المتوازنة واستشارة طبيب مختص للتقييم الشخصي.',
  };
}

