import { count, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { foods, notificationPreferences, nutritionGoals, userProfiles, users } from './schema.ts';

const INITIAL_FOODS = [
  // Breakfast dishes & ingredients
  {
    nameEn: 'Eggs & Avocado Sourdough Toast',
    nameAr: 'فطور: توست الأفوكادو مع البيض المسلوق',
    category: 'meals',
    servingNameEn: '2 slices (210g)',
    servingNameAr: 'شريحتان (٢١٠ جم)',
    servingGrams: 210,
    caloriesPer100g: 172,
    proteinPer100g: 8.6,
    carbsPer100g: 14.5,
    fatsPer100g: 9.2,
    fiberPer100g: 3.4,
    sugarPer100g: 1.5,
    imageKey: 'food_eggs_avocado',
  },
  {
    nameEn: 'Shakshuka with Whole Wheat Bread',
    nameAr: 'فطور: شكشوكة صحية بالخبز الأسمر',
    category: 'meals',
    servingNameEn: '1 skillet serving (250g)',
    servingNameAr: 'صحن فطور (٢٥٠ جم)',
    servingGrams: 250,
    caloriesPer100g: 132,
    proteinPer100g: 7.4,
    carbsPer100g: 10.2,
    fatsPer100g: 6.8,
    fiberPer100g: 2.1,
    sugarPer100g: 2.9,
    imageKey: 'food_shakshuka_foul',
  },
  {
    nameEn: 'Foul Medames with Olive Oil',
    nameAr: 'فطور: فول مدمس بزيت الزيتون والكمون',
    category: 'meals',
    servingNameEn: '1 bowl (200g)',
    servingNameAr: 'صحن متوسط (٢٠٠ جم)',
    servingGrams: 200,
    caloriesPer100g: 118,
    proteinPer100g: 6.8,
    carbsPer100g: 14.5,
    fatsPer100g: 3.5,
    fiberPer100g: 4.5,
    sugarPer100g: 0.9,
    imageKey: 'food_shakshuka_foul',
  },
  {
    nameEn: 'Greek Yogurt Berry Bowl',
    nameAr: 'فطور: طبق زبادي يوناني بالتوت والموز والشوفان',
    category: 'meals',
    servingNameEn: '1 bowl (260g)',
    servingNameAr: 'طبق واحد (٢٦٠ جم)',
    servingGrams: 260,
    caloriesPer100g: 124,
    proteinPer100g: 7.8,
    carbsPer100g: 17.2,
    fatsPer100g: 2.6,
    fiberPer100g: 3.1,
    sugarPer100g: 6.4,
    imageKey: 'meal_breakfast',
  },
  {
    nameEn: 'Boiled Eggs',
    nameAr: 'بيض مسلوق (مناسب للفطور)',
    category: 'protein',
    servingNameEn: '2 large eggs (100g)',
    servingNameAr: 'بيضتان كبيرتان (١٠٠ جم)',
    servingGrams: 100,
    caloriesPer100g: 155,
    proteinPer100g: 12.6,
    carbsPer100g: 1.1,
    fatsPer100g: 10.6,
    fiberPer100g: 0,
    sugarPer100g: 1.1,
    imageKey: 'food_eggs_avocado',
  },
  {
    nameEn: 'Greek Yogurt (Low Fat)',
    nameAr: 'زبادي يوناني قليل الدسم بالتوت',
    category: 'dairy',
    servingNameEn: '1 cup (170g)',
    servingNameAr: 'كوب واحد (١٧٠ جم)',
    servingGrams: 170,
    caloriesPer100g: 73,
    proteinPer100g: 10,
    carbsPer100g: 3.9,
    fatsPer100g: 1.9,
    fiberPer100g: 0,
    sugarPer100g: 3.6,
    imageKey: 'meal_breakfast',
  },
  {
    nameEn: 'Rolled Oats',
    nameAr: 'شوفان كامل الحبة مع موز وتوت',
    category: 'carbs',
    servingNameEn: '1/2 cup dry (45g)',
    servingNameAr: 'نصف كوب جاف (٤٥ جم)',
    servingGrams: 45,
    caloriesPer100g: 379,
    proteinPer100g: 13.2,
    carbsPer100g: 67.7,
    fatsPer100g: 6.5,
    fiberPer100g: 10.1,
    sugarPer100g: 1,
    imageKey: 'meal_breakfast',
  },
  {
    nameEn: 'Low-Fat Labneh',
    nameAr: 'فطور: لبنة قليلة الدسم بزيت الزيتون',
    category: 'dairy',
    servingNameEn: '2 tbsp (40g)',
    servingNameAr: 'ملعقتان كبيرتان (٤٠ جم)',
    servingGrams: 40,
    caloriesPer100g: 140,
    proteinPer100g: 9.5,
    carbsPer100g: 5.5,
    fatsPer100g: 9,
    fiberPer100g: 0,
    sugarPer100g: 4,
    imageKey: 'food_shakshuka_foul',
  },
  {
    nameEn: 'Cottage Cheese (Low Fat)',
    nameAr: 'فطور: جبنة قريش قليلة الدسم',
    category: 'dairy',
    servingNameEn: '1/2 cup (113g)',
    servingNameAr: 'نصف كوب (١١٣ جم)',
    servingGrams: 113,
    caloriesPer100g: 82,
    proteinPer100g: 11.1,
    carbsPer100g: 4.3,
    fatsPer100g: 2.3,
    fiberPer100g: 0,
    sugarPer100g: 4.1,
    imageKey: 'food_eggs_avocado',
  },

  // Lunch dishes & ingredients
  {
    nameEn: 'Chicken Kabsa Bowl (Light)',
    nameAr: 'غداء: كبسة دجاج منزلية خفيفة باللوز',
    category: 'meals',
    servingNameEn: '1 bowl (320g)',
    servingNameAr: 'طبق واحد (٣٢٠ جم)',
    servingGrams: 320,
    caloriesPer100g: 152,
    proteinPer100g: 11.5,
    carbsPer100g: 18.2,
    fatsPer100g: 3.4,
    fiberPer100g: 1.2,
    sugarPer100g: 1.1,
    imageKey: 'food_chicken_kabsa',
  },
  {
    nameEn: 'Grilled Chicken Breast',
    nameAr: 'غداء: صدر دجاج مشوي مع أرز بني وبروكلي',
    category: 'protein',
    servingNameEn: '1 breast (150g)',
    servingNameAr: 'صدر واحد (١٥٠ جم)',
    servingGrams: 150,
    caloriesPer100g: 165,
    proteinPer100g: 31,
    carbsPer100g: 0,
    fatsPer100g: 3.6,
    fiberPer100g: 0,
    sugarPer100g: 0,
    imageKey: 'meal_lunch',
  },
  {
    nameEn: 'Grilled Chicken Quinoa Bowl',
    nameAr: 'غداء: طبق دجاج مشوي مع كينوا وأفوكادو وتوت',
    category: 'meals',
    servingNameEn: '1 bowl (350g)',
    servingNameAr: 'طبق كامل (٣٥٠ جم)',
    servingGrams: 350,
    caloriesPer100g: 145,
    proteinPer100g: 13.4,
    carbsPer100g: 12.8,
    fatsPer100g: 4.5,
    fiberPer100g: 2.9,
    sugarPer100g: 1.8,
    imageKey: 'meal_hero',
  },
  {
    nameEn: 'Steamed Brown Rice',
    nameAr: 'أرز بني مطهو على البخار',
    category: 'carbs',
    servingNameEn: '1 cup cooked (195g)',
    servingNameAr: 'كوب مطهو (١٩٥ جم)',
    servingGrams: 195,
    caloriesPer100g: 112,
    proteinPer100g: 2.6,
    carbsPer100g: 23.5,
    fatsPer100g: 0.9,
    fiberPer100g: 1.8,
    sugarPer100g: 0.4,
    imageKey: 'meal_lunch',
  },
  {
    nameEn: 'Steamed White Basmati Rice',
    nameAr: 'أرز بسمتي أبيض مطهو',
    category: 'carbs',
    servingNameEn: '1 cup cooked (160g)',
    servingNameAr: 'كوب مطهو (١٦٠ جم)',
    servingGrams: 160,
    caloriesPer100g: 130,
    proteinPer100g: 2.7,
    carbsPer100g: 28.2,
    fatsPer100g: 0.3,
    fiberPer100g: 0.4,
    sugarPer100g: 0.1,
    imageKey: 'food_chicken_kabsa',
  },
  {
    nameEn: 'Roasted Sweet Potato',
    nameAr: 'بطاطا حلوة مشوية',
    category: 'carbs',
    servingNameEn: '1 medium (150g)',
    servingNameAr: 'حبة متوسطة (١٥٠ جم)',
    servingGrams: 150,
    caloriesPer100g: 90,
    proteinPer100g: 2,
    carbsPer100g: 20.7,
    fatsPer100g: 0.1,
    fiberPer100g: 3.3,
    sugarPer100g: 6.5,
    imageKey: 'food_steak_sweet_potato',
  },
  {
    nameEn: 'Steamed Broccoli',
    nameAr: 'بروكلي مطهو على البخار',
    category: 'vegetables',
    servingNameEn: '1 cup (150g)',
    servingNameAr: 'كوب واحد (١٥٠ جم)',
    servingGrams: 150,
    caloriesPer100g: 35,
    proteinPer100g: 2.4,
    carbsPer100g: 7.2,
    fatsPer100g: 0.4,
    fiberPer100g: 3.3,
    sugarPer100g: 1.4,
    imageKey: 'meal_lunch',
  },

  // Dinner dishes & light bowls
  {
    nameEn: 'Salmon & Asparagus Plate',
    nameAr: 'عشاء: سلمون مشوي مع كينوا وهليون',
    category: 'meals',
    servingNameEn: '1 plate (340g)',
    servingNameAr: 'طبق واحد (٣٤٠ جم)',
    servingGrams: 340,
    caloriesPer100g: 156,
    proteinPer100g: 12.8,
    carbsPer100g: 11.4,
    fatsPer100g: 6.5,
    fiberPer100g: 2.2,
    sugarPer100g: 1.2,
    imageKey: 'meal_dinner',
  },
  {
    nameEn: 'Baked Atlantic Salmon',
    nameAr: 'عشاء: فيليه سلمون أطلسي مشوي بالليمون',
    category: 'protein',
    servingNameEn: '1 fillet (160g)',
    servingNameAr: 'شريحة فيليه (١٦٠ جم)',
    servingGrams: 160,
    caloriesPer100g: 208,
    proteinPer100g: 20.4,
    carbsPer100g: 0,
    fatsPer100g: 13.4,
    fiberPer100g: 0,
    sugarPer100g: 0,
    imageKey: 'meal_dinner',
  },
  {
    nameEn: 'Grilled Lean Steak & Sweet Potato',
    nameAr: 'عشاء: ستيك لحم مشوي قليل الدهن مع بطاطا حلوة',
    category: 'meals',
    servingNameEn: '1 plate (300g)',
    servingNameAr: 'طبق واحد (٣٠٠ جم)',
    servingGrams: 300,
    caloriesPer100g: 158,
    proteinPer100g: 13.5,
    carbsPer100g: 11.8,
    fatsPer100g: 5.8,
    fiberPer100g: 2.4,
    sugarPer100g: 2.1,
    imageKey: 'food_steak_sweet_potato',
  },
  {
    nameEn: 'Lean Ground Beef (93/7)',
    nameAr: 'لحم بقري مشوي قليل الدهن',
    category: 'protein',
    servingNameEn: '1 portion (150g)',
    servingNameAr: 'حصة (١٥٠ جم)',
    servingGrams: 150,
    caloriesPer100g: 196,
    proteinPer100g: 26,
    carbsPer100g: 0,
    fatsPer100g: 9.5,
    fiberPer100g: 0,
    sugarPer100g: 0,
    imageKey: 'food_steak_sweet_potato',
  },
  {
    nameEn: 'Mediterranean Tuna & Greens Salad',
    nameAr: 'عشاء: سلطة التونة المتوسطية بالخضار والليمون',
    category: 'meals',
    servingNameEn: '1 bowl (280g)',
    servingNameAr: 'طبق سلطة (٢٨٠ جم)',
    servingGrams: 280,
    caloriesPer100g: 112,
    proteinPer100g: 11.4,
    carbsPer100g: 4.8,
    fatsPer100g: 5.1,
    fiberPer100g: 2.2,
    sugarPer100g: 1.8,
    imageKey: 'food_tuna_salad',
  },
  {
    nameEn: 'Canned Tuna in Water',
    nameAr: 'تونة بالماء مصفاة مع خضار',
    category: 'protein',
    servingNameEn: '1 can drained (120g)',
    servingNameAr: 'علبة مصفاة (١٢٠ جم)',
    servingGrams: 120,
    caloriesPer100g: 116,
    proteinPer100g: 25.5,
    carbsPer100g: 0,
    fatsPer100g: 0.8,
    fiberPer100g: 0,
    sugarPer100g: 0,
    imageKey: 'food_tuna_salad',
  },
  {
    nameEn: 'Cooked Quinoa',
    nameAr: 'كينوا مطهوة بالأعشاب',
    category: 'carbs',
    servingNameEn: '1 cup cooked (185g)',
    servingNameAr: 'كوب مطهو (١٨٥ جم)',
    servingGrams: 185,
    caloriesPer100g: 120,
    proteinPer100g: 4.4,
    carbsPer100g: 21.3,
    fatsPer100g: 1.9,
    fiberPer100g: 2.8,
    sugarPer100g: 0.9,
    imageKey: 'meal_dinner',
  },
  {
    nameEn: 'Mixed Green Salad with Lemon',
    nameAr: 'سلطة خضراء طازجة بالليمون وزيت الزيتون',
    category: 'vegetables',
    servingNameEn: '1 bowl (180g)',
    servingNameAr: 'طبق سلطة (١٨٠ جم)',
    servingGrams: 180,
    caloriesPer100g: 28,
    proteinPer100g: 1.4,
    carbsPer100g: 5.2,
    fatsPer100g: 0.3,
    fiberPer100g: 2.1,
    sugarPer100g: 2.2,
    imageKey: 'food_tuna_salad',
  },
  {
    nameEn: 'Fresh Baby Spinach',
    nameAr: 'سبانخ طازجة',
    category: 'vegetables',
    servingNameEn: '2 cups (60g)',
    servingNameAr: 'كوبان (٦٠ جم)',
    servingGrams: 60,
    caloriesPer100g: 23,
    proteinPer100g: 2.9,
    carbsPer100g: 3.6,
    fatsPer100g: 0.4,
    fiberPer100g: 2.2,
    sugarPer100g: 0.4,
    imageKey: 'food_tuna_salad',
  },

  // Healthy Snacks, Fruits, Fats & Beverages
  {
    nameEn: 'Green Avocado Protein Smoothie',
    nameAr: 'سموثي أخضر بالأفوكادو والسبانخ والتوت',
    category: 'beverages',
    servingNameEn: '1 tall glass (320g)',
    servingNameAr: 'كوب طويل (٣٢٠ جم)',
    servingGrams: 320,
    caloriesPer100g: 78,
    proteinPer100g: 4.8,
    carbsPer100g: 7.4,
    fatsPer100g: 3.2,
    fiberPer100g: 2.1,
    sugarPer100g: 3.5,
    imageKey: 'footer_smoothie',
  },
  {
    nameEn: 'Hass Avocado',
    nameAr: 'أفوكادو طازج',
    category: 'healthy_fats',
    servingNameEn: '1/2 avocado (75g)',
    servingNameAr: 'نصف حبة (٧٥ جم)',
    servingGrams: 75,
    caloriesPer100g: 160,
    proteinPer100g: 2,
    carbsPer100g: 8.5,
    fatsPer100g: 14.7,
    fiberPer100g: 6.7,
    sugarPer100g: 0.7,
    imageKey: 'footer_smoothie',
  },
  {
    nameEn: 'Classic Hummus',
    nameAr: 'حمص بالطحينة وزيت الزيتون مع خيار',
    category: 'meals',
    servingNameEn: '1/2 cup (120g)',
    servingNameAr: 'نصف كوب (١٢٠ جم)',
    servingGrams: 120,
    caloriesPer100g: 166,
    proteinPer100g: 7.9,
    carbsPer100g: 14.3,
    fatsPer100g: 9.6,
    fiberPer100g: 6,
    sugarPer100g: 0.3,
    imageKey: 'food_hummus_dates',
  },
  {
    nameEn: 'Medjool Dates',
    nameAr: 'تمر مجهول طازج',
    category: 'fruits',
    servingNameEn: '2 dates (48g)',
    servingNameAr: 'حبتان (٤٨ جم)',
    servingGrams: 48,
    caloriesPer100g: 277,
    proteinPer100g: 1.8,
    carbsPer100g: 75,
    fatsPer100g: 0.2,
    fiberPer100g: 6.7,
    sugarPer100g: 66.5,
    imageKey: 'food_hummus_dates',
  },
  {
    nameEn: 'Crisp Apple',
    nameAr: 'شرائح تفاح طازج',
    category: 'fruits',
    servingNameEn: '1 medium (182g)',
    servingNameAr: 'حبة متوسطة (١٨٢ جم)',
    servingGrams: 182,
    caloriesPer100g: 52,
    proteinPer100g: 0.3,
    carbsPer100g: 13.8,
    fatsPer100g: 0.2,
    fiberPer100g: 2.4,
    sugarPer100g: 10.4,
    imageKey: 'meal_snack',
  },
  {
    nameEn: 'Raw Almonds',
    nameAr: 'لوز وجوز نيء',
    category: 'healthy_fats',
    servingNameEn: '1 handful (28g)',
    servingNameAr: 'حفنة يد (٢٨ جم)',
    servingGrams: 28,
    caloriesPer100g: 579,
    proteinPer100g: 21.2,
    carbsPer100g: 21.6,
    fatsPer100g: 49.9,
    fiberPer100g: 12.5,
    sugarPer100g: 4.4,
    imageKey: 'meal_snack',
  },
  {
    nameEn: 'Fresh Blueberries',
    nameAr: 'توت أزرق طازج',
    category: 'fruits',
    servingNameEn: '1 cup (148g)',
    servingNameAr: 'كوب واحد (١٤٨ جم)',
    servingGrams: 148,
    caloriesPer100g: 57,
    proteinPer100g: 0.7,
    carbsPer100g: 14.5,
    fatsPer100g: 0.3,
    fiberPer100g: 2.4,
    sugarPer100g: 10,
    imageKey: 'meal_breakfast',
  },
  {
    nameEn: 'Banana',
    nameAr: 'موز طازج',
    category: 'fruits',
    servingNameEn: '1 medium (118g)',
    servingNameAr: 'حبة متوسطة (١١٨ جم)',
    servingGrams: 118,
    caloriesPer100g: 89,
    proteinPer100g: 1.1,
    carbsPer100g: 22.8,
    fatsPer100g: 0.3,
    fiberPer100g: 2.6,
    sugarPer100g: 12.2,
    imageKey: 'meal_breakfast',
  },
  {
    nameEn: 'Extra Virgin Olive Oil',
    nameAr: 'زيت زيتون بكر ممتاز',
    category: 'healthy_fats',
    servingNameEn: '1 tbsp (14g)',
    servingNameAr: 'ملعقة كبيرة (١٤ جم)',
    servingGrams: 14,
    caloriesPer100g: 884,
    proteinPer100g: 0,
    carbsPer100g: 0,
    fatsPer100g: 100,
    fiberPer100g: 0,
    sugarPer100g: 0,
    imageKey: 'food_hummus_dates',
  },
  {
    nameEn: 'Banana Oat Protein Pancakes',
    nameAr: 'فطور: بانكيك الشوفان والموز الصحي بالبروتين',
    category: 'meals',
    servingNameEn: '3 pancakes (220g)',
    servingNameAr: '٣ قطع (٢٢٠ جم)',
    servingGrams: 220,
    caloriesPer100g: 157,
    proteinPer100g: 9.1,
    carbsPer100g: 21.8,
    fatsPer100g: 3.6,
    fiberPer100g: 3,
    sugarPer100g: 6.4,
    imageKey: 'food_pancakes_chia',
  },
  {
    nameEn: 'Herb-Grilled Sea Bass & Quinoa',
    nameAr: 'غداء: سمك سيباس مشوي بالأعشاب مع الكينوا',
    category: 'meals',
    servingNameEn: '1 plate (340g)',
    servingNameAr: 'طبق واحد (٣٤٠ جم)',
    servingGrams: 340,
    caloriesPer100g: 127,
    proteinPer100g: 11.8,
    carbsPer100g: 11.5,
    fatsPer100g: 3.8,
    fiberPer100g: 1.8,
    sugarPer100g: 1.2,
    imageKey: 'food_grilled_fish_quinoa',
  },
  {
    nameEn: 'Red Lentil & Vegetable Soup',
    nameAr: 'عشاء: شوربة العدس الأحمر بالخضار والليمون',
    category: 'meals',
    servingNameEn: '1 bowl (330g)',
    servingNameAr: 'وعاء شوربة (٣٣٠ جم)',
    servingGrams: 330,
    caloriesPer100g: 98,
    proteinPer100g: 5.2,
    carbsPer100g: 14.5,
    fatsPer100g: 2.2,
    fiberPer100g: 3.2,
    sugarPer100g: 1.5,
    imageKey: 'food_lentil_veggie_soup',
  },
  {
    nameEn: 'Pomegranate Beetroot Berry Juice',
    nameAr: 'عصير الرمان والشمندر والتوت المضاد للأكسدة',
    category: 'beverages',
    servingNameEn: '1 glass (280ml)',
    servingNameAr: 'كوب متوسط (٢٨٠ مل)',
    servingGrams: 280,
    caloriesPer100g: 50,
    proteinPer100g: 1.1,
    carbsPer100g: 11.1,
    fatsPer100g: 0.2,
    fiberPer100g: 1.8,
    sugarPer100g: 8.2,
    imageKey: 'juice_berry_beet_detox',
  },
  {
    nameEn: 'Citrus Carrot Ginger Turmeric Juice',
    nameAr: 'عصير البرتقال والجزر والزنجبيل والكركم',
    category: 'beverages',
    servingNameEn: '1 glass (260ml)',
    servingNameAr: 'كوب متوسط (٢٦٠ مل)',
    servingGrams: 260,
    caloriesPer100g: 45,
    proteinPer100g: 1,
    carbsPer100g: 10,
    fatsPer100g: 0.2,
    fiberPer100g: 1.5,
    sugarPer100g: 7.3,
    imageKey: 'juice_citrus_ginger_turmeric',
  },
];

let foodsSeedPromise: Promise<void> | null = null;

export async function ensureFoodsSeeded() {
  if (!foodsSeedPromise) {
    foodsSeedPromise = (async () => {
      try {
        const existingRows = await db
          .select({ id: foods.id, nameEn: foods.nameEn, imageKey: foods.imageKey })
          .from(foods)
          .where(eq(foods.source, 'verified'));

        const byName = new Map(existingRows.map((r) => [r.nameEn, r]));

        const toInsert: typeof INITIAL_FOODS = [];
        for (const item of INITIAL_FOODS) {
          const found = byName.get(item.nameEn);
          if (!found) {
            toInsert.push(item);
          } else if (found.imageKey !== item.imageKey) {
            await db
              .update(foods)
              .set({ imageKey: item.imageKey, nameAr: item.nameAr })
              .where(eq(foods.id, found.id));
          }
        }

        if (toInsert.length > 0) {
          await db.insert(foods).values(
            toInsert.map((f) => ({
              ...f,
              source: 'verified',
              isPublic: true,
            }))
          );
        }
      } catch (err) {
        foodsSeedPromise = null;
        throw err;
      }
    })();
  }
  return foodsSeedPromise;
}

export async function getOrCreateUserWithMeta(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = '',
  emailVerifiedFromProvider = false
): Promise<{ user: typeof users.$inferSelect; isNewUser: boolean }> {
  try {
    const cleanEmail = (email || '').trim().toLowerCase();
    const safeProviderName = (displayName || '').trim();
    const safeProviderPhoto = (photoUrl || '').trim();

    const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const existingByEmail =
      existingByUid.length === 0 && cleanEmail && emailVerifiedFromProvider
        ? await db
            .select()
            .from(users)
            .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
            .limit(1)
        : [];

    const existing = existingByUid.length > 0 ? existingByUid : existingByEmail;

    if (existing.length > 0) {
      const current = existing[0];
      // RBAC: Never auto-promote or change role on login; preserve DB-stored role.
      const nextVerified = current.emailVerified || emailVerifiedFromProvider;
      const nextProvider =
        current.passwordHash && (current.authProvider === 'email' || current.authProvider === 'both')
          ? 'both'
          : current.authProvider;
      const safeEmailUpdate =
        cleanEmail && cleanEmail !== current.email
          ? (
              await db
                .select({ id: users.id })
                .from(users)
                .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
                .limit(1)
            ).length === 0
            ? cleanEmail
            : current.email
          : current.email;

      // Preserve any displayName / photoUrl the user already saved — only fill empty fields from Google.
      const nextDisplayName = current.displayName?.trim()
        ? current.displayName
        : safeProviderName || current.displayName;
      const nextPhotoUrl = current.photoUrl?.trim()
        ? current.photoUrl
        : safeProviderPhoto || current.photoUrl;

      const updated = await db.transaction(async (tx) => {
        const rows = await tx
          .update(users)
          .set({
            email: safeEmailUpdate,
            displayName: nextDisplayName,
            photoUrl: nextPhotoUrl,
            role: current.role,
            emailVerified: nextVerified,
            authProvider: nextProvider,
            lastLoginAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();

        // Guarantee satellite profile/goals/preferences rows exist without overwriting saved values
        await tx
          .insert(userProfiles)
          .values({
            userId: current.id,
            gender: 'male',
            age: 28,
            heightCm: 172,
            currentWeightKg: 74,
            targetWeightKg: 70,
            activityLevel: 'moderate',
            goalType: 'lose',
            dietaryPreferences: [],
            allergies: [],
          })
          .onConflictDoNothing();
        await tx
          .insert(nutritionGoals)
          .values({
            userId: current.id,
            dailyCalories: 2000,
            proteinG: 140,
            carbsG: 210,
            fatsG: 65,
            waterMl: 2500,
          })
          .onConflictDoNothing();
        await tx.insert(notificationPreferences).values({ userId: current.id }).onConflictDoNothing();

        return rows[0] ?? current;
      });
      return { user: updated, isNewUser: false };
    }

    // RBAC: Never grant admin automatically (not to first user, not by email match).
    // All newly created accounts start strictly as 'user'.
    // Admin bootstrap must run via the authorized bootstrap flow after email verification.
    const provisionResult = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(users)
        .values({
          uid,
          email: cleanEmail || `${uid}@user.local`,
          displayName: safeProviderName || (cleanEmail ? cleanEmail.split('@')[0] : 'NutriMind User'),
          photoUrl: safeProviderPhoto,
          role: 'user',
          preferredLang: 'ar',
          onboarded: false,
          emailVerified: emailVerifiedFromProvider,
          authProvider: 'google',
          lastLoginAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();

      if (inserted.length === 0) {
        // Another concurrent request created this account first — look up by uid (or verified email) and preserve saved fields
        const existingRaceByUid = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .limit(1);
        const existingRace =
          existingRaceByUid.length > 0
            ? existingRaceByUid
            : cleanEmail && emailVerifiedFromProvider
              ? await tx
                  .select()
                  .from(users)
                  .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
                  .limit(1)
              : [];
        if (existingRace.length > 0) {
          const cur = existingRace[0];
          const updatedRace = await tx
            .update(users)
            .set({
              displayName: cur.displayName?.trim() ? cur.displayName : safeProviderName || cur.displayName,
              photoUrl: cur.photoUrl?.trim() ? cur.photoUrl : safeProviderPhoto || cur.photoUrl,
              emailVerified: cur.emailVerified || emailVerifiedFromProvider,
              lastLoginAt: new Date(),
            })
            .where(eq(users.id, cur.id))
            .returning();
          return { user: updatedRace[0] ?? cur, isNewUser: false };
        }
        throw new Error('Concurrent account creation conflict could not be resolved.');
      }

      const user = inserted[0];

      await tx
        .insert(userProfiles)
        .values({
          userId: user.id,
          gender: 'male',
          age: 28,
          heightCm: 172,
          currentWeightKg: 74,
          targetWeightKg: 70,
          activityLevel: 'moderate',
          goalType: 'lose',
          dietaryPreferences: [],
          allergies: [],
        })
        .onConflictDoNothing();
      await tx
        .insert(nutritionGoals)
        .values({
          userId: user.id,
          dailyCalories: 2000,
          proteinG: 140,
          carbsG: 210,
          fatsG: 65,
          waterMl: 2500,
        })
        .onConflictDoNothing();
      await tx.insert(notificationPreferences).values({ userId: user.id }).onConflictDoNothing();

      return { user, isNewUser: true };
    });

    return provisionResult;
  } catch (error) {
    // Handle concurrent unique email race (23505) safely for verified Google sign-in
    const e = error as { code?: string; cause?: { code?: string } };
    const isUnique = e?.code === '23505' || e?.cause?.code === '23505';
    const cleanEmail = (email || '').trim().toLowerCase();
    const safeProviderName = (displayName || '').trim();
    const safeProviderPhoto = (photoUrl || '').trim();
    if (isUnique) {
      const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
      const existing =
        existingByUid.length > 0
          ? existingByUid
          : cleanEmail && emailVerifiedFromProvider
            ? await db
                .select()
                .from(users)
                .where(sql`lower(btrim(${users.email})) = ${cleanEmail}`)
                .limit(1)
            : [];
      if (existing.length > 0) {
        const cur = existing[0];
        const updated = await db
          .update(users)
          .set({
            lastLoginAt: new Date(),
            emailVerified: cur.emailVerified || emailVerifiedFromProvider,
            photoUrl: cur.photoUrl?.trim() ? cur.photoUrl : safeProviderPhoto || cur.photoUrl,
            displayName: cur.displayName?.trim() ? cur.displayName : safeProviderName || cur.displayName,
            authProvider:
              cur.passwordHash && (cur.authProvider === 'email' || cur.authProvider === 'both')
                ? 'both'
                : cur.authProvider,
          })
          .where(eq(users.id, cur.id))
          .returning();
        return { user: updated[0] ?? cur, isNewUser: false };
      }
    }
    console.error('Failed to get or create user:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = '',
  emailVerifiedFromProvider = false
) {
  const { user } = await getOrCreateUserWithMeta(
    uid,
    email,
    displayName,
    photoUrl,
    emailVerifiedFromProvider
  );
  return user;
}
