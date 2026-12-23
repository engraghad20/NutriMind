export type PlanTier = 'free' | 'premium' | 'pro';

export interface PlanEntitlements {
  tier: PlanTier;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  monthlyPriceLabelAr: string;
  monthlyPriceLabelEn: string;
  billingEnabled: boolean;
  featuresAr: string[];
  featuresEn: string[];
  limits: {
    maxPlanDays: number;
    aiRecipesPerMonth: number;
    aiAssistantMessagesPerDay: number;
    customRecipesMax: number;
    exportReports: boolean;
    monthlyPlanning: boolean;
    priorityVarietyEngine: boolean;
  };
}

export const SUBSCRIPTION_PLANS: Record<PlanTier, PlanEntitlements> = {
  free: {
    tier: 'free',
    nameAr: 'الباقة الأساسية',
    nameEn: 'Free',
    taglineAr: 'كل الأساسيات لبدء رحلتك الغذائية بوضوح.',
    taglineEn: 'Everything essential to start your nutrition journey clearly.',
    monthlyPriceLabelAr: 'مجانية',
    monthlyPriceLabelEn: 'Free',
    billingEnabled: false,
    featuresAr: [
      'حساب السعرات والماكروز بمعادلة Mifflin-St Jeor',
      'سجل الطعام اليومي والماء وتتبع الوزن',
      'الوصول إلى مكتبة الوجبات والحلويات الصحية',
      'الماسح الذكي للباركود وتخطيط وجبات يومي/أسبوعي أساسي',
      '٣ وصفات مولدة بالذكاء الاصطناعي شهريًا',
    ],
    featuresEn: [
      'Mifflin-St Jeor calorie & macro calculator',
      'Daily food diary, hydration, and weight tracking',
      'Access to the recipe & healthy dessert library',
      'Barcode scanner and basic daily/weekly planning',
      '3 AI-generated recipe ideas per month',
    ],
    limits: {
      maxPlanDays: 7,
      aiRecipesPerMonth: 3,
      aiAssistantMessagesPerDay: 25,
      customRecipesMax: 20,
      exportReports: false,
      monthlyPlanning: false,
      priorityVarietyEngine: false,
    },
  },
  premium: {
    tier: 'premium',
    nameAr: 'باقة بريميوم',
    nameEn: 'Premium',
    taglineAr: 'تخطيط أسبوعي ذكي وتنويع تلقائي ومرونة أعلى.',
    taglineEn: 'Smart weekly planning, automatic variety, and deeper customization.',
    monthlyPriceLabelAr: 'قريبًا (الدفع غير مفعّل حاليًا)',
    monthlyPriceLabelEn: 'Coming soon (billing not active yet)',
    billingEnabled: false,
    featuresAr: [
      'كل مزايا الباقة الأساسية',
      'تخطيط أسبوعي ذكي مع قفل الوجبات واستبدال فوري',
      'محرك التنويع الذكي وتدوير مصادر البروتين والكربوهيدرات',
      '٢٥ وصفة مولدة بالذكاء الاصطناعي شهريًا',
      'تحليلات أسبوعية وشهرية موسعة',
    ],
    featuresEn: [
      'Everything in Free',
      'Smart weekly planning with meal locking & instant swaps',
      'Variety engine with protein & carbohydrate rotation',
      '25 AI-generated recipes per month',
      'Expanded weekly & monthly nutrition insights',
    ],
    limits: {
      maxPlanDays: 14,
      aiRecipesPerMonth: 25,
      aiAssistantMessagesPerDay: 100,
      customRecipesMax: 100,
      exportReports: true,
      monthlyPlanning: false,
      priorityVarietyEngine: true,
    },
  },
  pro: {
    tier: 'pro',
    nameAr: 'باقة برو',
    nameEn: 'Pro',
    taglineAr: 'خطة شهرية متكاملة (٣٠ يومًا) وتخصيص متقدم.',
    taglineEn: 'Full 30-day meal planning, advanced personalization, and export tools.',
    monthlyPriceLabelAr: 'قريبًا (الدفع غير مفعّل حاليًا)',
    monthlyPriceLabelEn: 'Coming soon (billing not active yet)',
    billingEnabled: false,
    featuresAr: [
      'كل مزايا باقة بريميوم',
      'خطة غذائية شهرية متكاملة لمدة ٣٠ يومًا',
      '١٠٠ وصفة مولدة بالذكاء الاصطناعي شهريًا',
      'تصدير الخطط والتقارير وقوائم المشتريات',
      'أولوية في الميزات التجريبية والمساعد الذكي',
    ],
    featuresEn: [
      'Everything in Premium',
      'Full 30-day automated monthly meal plans',
      '100 AI-generated recipes per month',
      'Plan, report, and grocery list exports',
      'Priority access to new AI planning capabilities',
    ],
    limits: {
      maxPlanDays: 30,
      aiRecipesPerMonth: 100,
      aiAssistantMessagesPerDay: 300,
      customRecipesMax: 500,
      exportReports: true,
      monthlyPlanning: true,
      priorityVarietyEngine: true,
    },
  },
};

export function getPlanEntitlements(tier: string | null | undefined): PlanEntitlements {
  if (tier === 'premium') return SUBSCRIPTION_PLANS.premium;
  if (tier === 'pro') return SUBSCRIPTION_PLANS.pro;
  return SUBSCRIPTION_PLANS.free;
}

export function getCurrentMonthKey(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}
