import { FOOD_IMAGE_MAP, type FoodImageKey } from '../lib/foodVisuals';
import type { MealType } from '../components/AddMealModal';

export type CuratedCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'juice' | 'dessert';

export type DrinkKind = 'juice' | 'smoothie' | 'milk_drink';

export interface ScientificSource {
  id: string;
  nameAr: string;
  nameEn: string;
  shortName: string;
  roleAr: string;
  roleEn: string;
  url: string;
  accessedDate: string;
}

export interface CuratedMeal {
  id: string;
  category: CuratedCategory;
  diaryMealType: MealType;
  imageKey?: FoodImageKey | null;
  imageUrl: string;
  imageThumbUrl?: string;
  imageFilename?: string | null;
  imageStatus: 'ready' | 'pending';
  imageWidth?: number | null;
  imageHeight?: number | null;
  titleAr: string;
  titleEn: string;
  taglineAr: string;
  taglineEn: string;
  benefitAr: string;
  benefitEn: string;
  prepMinutes: number;
  cookMinutes: number;
  servingsCount: number;
  servingAr: string;
  servingEn: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  saturatedFatG: number;
  unsaturatedFatG?: number;
  fiberG: number;
  sugarG: number;
  addedSugarG: number;
  sodiumMg: number;
  cholesterolMg: number;
  calciumMg?: number;
  ironMg?: number;
  potassiumMg?: number;
  magnesiumMg?: number;
  vitaminAMcg?: number;
  vitaminCMg?: number;
  vitaminDMcg?: number;
  drinkKind?: DrinkKind;
  isModifiedLighter?: boolean;
  sourceName: string;
  sourceUrl: string;
  calculationNoteAr: string;
  calculationNoteEn: string;
  ingredientsAr: string[];
  ingredientsEn: string[];
  stepsAr: string[];
  stepsEn: string[];
}

export type CuratedMealSeed = Omit<CuratedMeal, 'imageUrl' | 'imageStatus'>;

export function hydrateCuratedMeals(items: CuratedMealSeed[]): CuratedMeal[] {
  return items.map((item) => {
    const url = item.imageKey ? FOOD_IMAGE_MAP[item.imageKey] : '';
    return {
      ...item,
      imageUrl: url,
      imageStatus: url ? 'ready' : 'pending',
    };
  });
}

export const SCIENTIFIC_SOURCES: ScientificSource[] = [
  {
    id: 'usda',
    shortName: 'USDA FoodData Central',
    nameAr: 'قاعدة بيانات وزارة الزراعة الأمريكية (USDA FoodData Central)',
    nameEn: 'USDA FoodData Central — Standard Reference & Foundation Foods',
    roleAr: 'المرجع الأساسي لحساب القيم الغذائية للمكونات الخام والمطبوخة والفيتامينات والمعادن.',
    roleEn: 'Primary nutrient database for raw and cooked single-ingredient weights and micronutrients.',
    url: 'https://fdc.nal.usda.gov/',
    accessedDate: '2026-11-30',
  },
  {
    id: 'sfda',
    shortName: 'Saudi Food and Drug Authority (SFDA)',
    nameAr: 'الهيئة العامة للغذاء والدواء (SFDA) — جداول تركيب الأغذية',
    nameEn: 'Saudi Food and Drug Authority (SFDA) — Food Composition Tables',
    roleAr: 'المرجع المعتمد لتركيب الأطباق الإقليمية والخبز والتمور والألبان المحلية.',
    roleEn: 'Official regional reference for traditional dishes, flatbreads, dates, and dairy.',
    url: 'https://www.sfda.gov.sa/',
    accessedDate: '2026-11-30',
  },
  {
    id: 'who',
    shortName: 'World Health Organization (WHO)',
    nameAr: 'منظمة الصحة العالمية (WHO) — إرشادات التغذية الصحية',
    nameEn: 'World Health Organization (WHO) — Healthy Diet Guidelines',
    roleAr: 'المعيار العالمي لحدود السكريات المضافة (<١٠٪)، الدهون المشبعة (<١٠٪)، والصوديوم (<٢٠٠٠ ملجم).',
    roleEn: 'Global limits for free sugars (<10% energy), saturated fat (<10%), sodium (<2000 mg), and fiber.',
    url: 'https://www.who.int/',
    accessedDate: '2026-11-30',
  },
  {
    id: 'fao',
    shortName: 'Food and Agriculture Organization (FAO)',
    nameAr: 'منظمة الأغذية والزراعة للأمم المتحدة (FAO) — قواعد تركيب الأغذية',
    nameEn: 'FAO — Food and Agriculture Organization Composition Databases',
    roleAr: 'مراجع معايير الاحتساب الغذائي وطرق الطهي والاحتفاظ بالمغذيات.',
    roleEn: 'Food composition standards, cooking yield factors, and nutrient retention.',
    url: 'https://www.fao.org/',
    accessedDate: '2026-11-30',
  },
  {
    id: 'moh',
    shortName: 'Saudi Ministry of Health (MOH)',
    nameAr: 'وزارة الصحة — الدليل الغذائي الصحي (النخلة الغذائية)',
    nameEn: 'Saudi Ministry of Health (MOH) — Healthy Food Palm Guidelines',
    roleAr: 'التوصيات الغذائية لتوازن الحصص اليومية وتقليل الملح والسكريات.',
    roleEn: 'Dietary guidelines for balanced daily food groups, salt, and sugar moderation.',
    url: 'https://www.moh.gov.sa/',
    accessedDate: '2026-11-30',
  },
  {
    id: 'harvard',
    shortName: 'Harvard T.H. Chan School of Public Health',
    nameAr: 'كلية هارفارد للصحة العامة — مصدر التغذية المتوازنة',
    nameEn: 'Harvard T.H. Chan School of Public Health — The Nutrition Source',
    roleAr: 'مراجع جودة الكربوهيدرات الكاملة والدهون غير المشبعة وتنويع مصادر البروتين.',
    roleEn: 'Evidence-based guidance on whole grains, unsaturated fats, and diverse protein quality.',
    url: 'https://nutritionsource.hsph.harvard.edu/',
    accessedDate: '2026-11-30',
  },
];

export const CURATED_CATEGORY_META: Array<{
  id: CuratedCategory;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}> = [
  {
    id: 'breakfast',
    labelAr: 'الإفطار',
    labelEn: 'Breakfast',
    descAr: '١٥ وجبة إفطار متوازنة وعملية تجمع البيض والبقوليات والحبوب الكاملة والألبان.',
    descEn: '15 balanced everyday breakfast dishes combining eggs, legumes, whole grains, and dairy.',
  },
  {
    id: 'lunch',
    labelAr: 'الغداء',
    labelEn: 'Lunch',
    descAr: '١٥ وجبة غداء متنوعة ومشبعة من الدجاج واللحوم والأسماك والمكرونة والأرز.',
    descEn: '15 diverse, satisfying lunch dishes spanning poultry, meats, seafood, rice, and pasta.',
  },
  {
    id: 'dinner',
    labelAr: 'العشاء',
    labelEn: 'Dinner',
    descAr: '١٥ وجبة عشاء خفيفة ومختلفة عن الغداء من السلطات والشوربات والساندويتشات الصحية.',
    descEn: '15 lighter evening meals distinct from lunch, featuring salads, soups, and wholesome wraps.',
  },
  {
    id: 'snack',
    labelAr: 'السناك',
    labelEn: 'Snacks',
    descAr: '١٥ وجبة خفيفة موزونة من التمر والمكسرات والألبان والفواكه والخضار.',
    descEn: '15 portion-controlled snacks featuring dates, nuts, yogurt, chia, and fresh produce.',
  },
  {
    id: 'juice',
    labelAr: 'العصائر والمشروبات',
    labelEn: 'Juices & Smoothies',
    descAr: '١٥ عصيرًا وسموذي طبيعيًا بدون سكر مضاف مع توضيح نوع ومكونات كل مشروب.',
    descEn: '15 natural juices and smoothies with zero refined sugar and clear ingredient breakdowns.',
  },
  {
    id: 'dessert',
    labelAr: 'حلويات صحية',
    labelEn: 'Healthy Desserts',
    descAr: '١٥ حلوى منزلية موزونة السعرات والماكروز من الزبادي اليوناني والشوفان والتمر والفواكه.',
    descEn: '15 portion-balanced homemade desserts using Greek yogurt, oats, dates, chia, and fresh fruit.',
  },
];
