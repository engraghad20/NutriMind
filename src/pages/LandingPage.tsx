import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Droplets,
  ExternalLink,
  Flame,
  Globe,
  Menu,
  Moon,
  ScanLine,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { saveCalcDraft, savePendingAiPrompt } from '../lib/calcDraft';
import { localTodayIso } from '../lib/date';
import { FOOD_IMAGE_MAP } from '../lib/foodVisuals';
import {
  calculateNutritionMetrics,
  type ActivityLevel,
  type Gender,
  type GoalType,
} from '../lib/nutritionCalc';
import {
  CURATED_CATEGORY_META,
  type CuratedCategory,
  type CuratedMeal,
} from '../data/curatedMeals';
import { useCuratedRecipes } from '../lib/recipesApi';
import { SAUDI_DESSERT_MEALS } from '../data/saudiDesserts';
import { BrandLogo } from '../components/BrandLogo';
import { CommunityExperience } from '../components/CommunityExperience';
import { FoodImage } from '../components/FoodImage';
import { Footer3D } from '../components/Footer3D';
import { RecipeDetailModal } from '../components/RecipeDetailModal';
import { EncyclopediaTableModal } from '../components/EncyclopediaTableModal';
import { FAQ_ITEMS, SCIENTIFIC_SOURCES } from './LegalAndInfoPage';
const CAMP_01_HERO_IMG = '/assets/opt/camp_01_hero.webp';
const CAMP_02_DASHBOARD_IMG = '/assets/opt/camp_02_dashboard.webp';
const CAMP_03_DIARY_IMG = '/assets/opt/camp_03_diary.webp';
const CAMP_04_ASSISTANT_IMG = '/assets/opt/camp_04_assistant.webp';
const CAMP_05_PLANNER_IMG = '/assets/opt/camp_05_planner.webp';
const CAMP_06_PROGRESS_IMG = '/assets/opt/camp_06_progress.webp';
const CAMP_07_BRAND_IMG = '/assets/opt/camp_07_brand.webp';

interface HeroSpecimen {
  id: string;
  image: string;
  titleAr: string;
  titleEn: string;
  tagAr: string;
  tagEn: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  altAr: string;
  altEn: string;
}

const HERO_SPECIMENS: HeroSpecimen[] = [
  {
    id: 'bowl',
    image: FOOD_IMAGE_MAP.meal_hero,
    titleAr: 'وعاء التوازن الغذائي المتكامل',
    titleEn: 'Balanced Nourish Chicken Bowl',
    tagAr: 'وجبة متكاملة',
    tagEn: 'Balanced Plate',
    kcal: 510,
    proteinG: 42,
    carbsG: 46,
    fatsG: 16,
    fiberG: 9,
    altAr: 'وعاء غذائي متكامل يحتوي على دجاج مشوي وأفوكادو وتوت طازج وخضراوات',
    altEn: 'Balanced nourish bowl with grilled chicken, avocado, berries, cherry tomatoes, and fresh greens',
  },
  {
    id: 'kabsa',
    image: FOOD_IMAGE_MAP.food_chicken_kabsa,
    titleAr: 'كبسة الدجاج المتوازنة',
    titleEn: 'Balanced Saudi Chicken Kabsa',
    tagAr: 'مطبخ سعودي أصيل',
    tagEn: 'Curated Saudi Classic',
    kcal: 560,
    proteinG: 39,
    carbsG: 64,
    fatsG: 14,
    fiberG: 5,
    altAr: 'طبق كبسة دجاج سعودي محضر بطريقة متوازنة مع أرز بسمتي وتوابل طبيعية',
    altEn: 'Balanced Saudi chicken kabsa plated with basmati rice and roasted aromatics',
  },
  {
    id: 'avocado',
    image: FOOD_IMAGE_MAP.food_eggs_avocado,
    titleAr: 'توست البيض والأفوكادو',
    titleEn: 'Avocado & Soft Egg Sourdough',
    tagAr: 'فطور غني بالدهون الصحية',
    tagEn: 'Nutrient-Dense Breakfast',
    kcal: 390,
    proteinG: 21,
    carbsG: 31,
    fatsG: 20,
    fiberG: 7,
    altAr: 'فطور صحي من البيض والأفوكادو على خبز محمص',
    altEn: 'Poached eggs with fresh sliced avocado and seeds on toasted whole-grain bread',
  },
];

export function LandingPage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const { lang, setLang, theme, toggleTheme, t, isAuthenticated, refreshAccount, showToast } =
    useApp();
  const isAr = lang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;
  const prefersReducedMotion = useReducedMotion();
  const coreCuratedMeals = useCuratedRecipes();
  const curatedMeals = useMemo(() => {
    const ids = new Set(coreCuratedMeals.map((m) => m.id));
    const extras = SAUDI_DESSERT_MEALS.filter((d) => !ids.has(d.id));
    return [...coreCuratedMeals, ...extras];
  }, [coreCuratedMeals]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [recipesMenuOpen, setRecipesMenuOpen] = useState(false);
  const [heroSpecimenIdx, setHeroSpecimenIdx] = useState(0);
  const [activeArchitectureIdx, setActiveArchitectureIdx] = useState(0);
  const [mealFilter, setMealFilter] = useState<'all' | CuratedCategory>('all');
  const [mealQuery, setMealQuery] = useState('');
  const [showAllFiltered, setShowAllFiltered] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(16);
  const [selectedRecipe, setSelectedRecipe] = useState<CuratedMeal | null>(null);
  const [encyclopediaOpen, setEncyclopediaOpen] = useState(false);
  const [savingCalc, setSavingCalc] = useState(false);
  const [loggingRecipe, setLoggingRecipe] = useState(false);
  const [navScrolled, setNavScrolled] = useState(false);
  const [activeNavSection, setActiveNavSection] = useState<
    'hero' | 'architecture' | 'calculator' | 'recipes'
  >('hero');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const mealSearchInputRef = useRef<HTMLInputElement | null>(null);

  const { scrollY, scrollYProgress } = useScroll();
  const smoothScrollProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 26,
    restDelta: 0.001,
  });

  useMotionValueEvent(scrollY, 'change', (latest) => {
    const isNowScrolled = latest > 18;
    setNavScrolled((prev) => (prev === isNowScrolled ? prev : isNowScrolled));
  });

  useEffect(() => {
    const sections: Array<{
      id: string;
      key: 'hero' | 'architecture' | 'calculator' | 'recipes';
    }> = [
      { id: 'hero-spotlight', key: 'hero' },
      { id: 'experience-architecture', key: 'architecture' },
      { id: 'calorie-calculator', key: 'calculator' },
      { id: 'meals-rails', key: 'recipes' },
    ];
    const updateActive = () => {
      const marker = window.scrollY + 220;
      let current: 'hero' | 'architecture' | 'calculator' | 'recipes' = 'hero';
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.offsetTop <= marker) {
          current = s.key;
        }
      }
      setActiveNavSection(current);
    };
    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    return () => window.removeEventListener('scroll', updateActive);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  // Live Mifflin-St Jeor Calorie & Macro Studio state
  const [calcGoal, setCalcGoal] = useState<GoalType>('lose');
  const [calcGender, setCalcGender] = useState<Gender>('male');
  const [calcAge, setCalcAge] = useState<number>(27);
  const [calcHeight, setCalcHeight] = useState<number>(174);
  const [calcWeight, setCalcWeight] = useState<number>(78);
  const [calcActivity, setCalcActivity] = useState<ActivityLevel>('moderate');

  // Interactive AI Nutrition Assistant preview state
  const [assistantPreviewIdx, setAssistantPreviewIdx] = useState<number>(0);
  const [assistantDraft, setAssistantDraft] = useState('');

  // Subtle 3D tilt parallax on hero plate stage
  const heroX = useMotionValue(0.5);
  const heroY = useMotionValue(0.5);
  const springX = useSpring(heroX, { stiffness: 110, damping: 20 });
  const springY = useSpring(heroY, { stiffness: 110, damping: 20 });
  const stageRotateX = useTransform(springY, [0, 1], [3, -3]);
  const stageRotateY = useTransform(springX, [0, 1], [-4, 4]);

  const handleStagePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    heroX.set((e.clientX - rect.left) / rect.width);
    heroY.set((e.clientY - rect.top) / rect.height);
  };

  const handleStagePointerLeave = () => {
    heroX.set(0.5);
    heroY.set(0.5);
  };

  const calcResult = useMemo(
    () =>
      calculateNutritionMetrics({
        gender: calcGender,
        age: calcAge,
        heightCm: calcHeight,
        currentWeightKg: calcWeight,
        activityLevel: calcActivity,
        goalType: calcGoal,
      }),
    [calcGender, calcAge, calcHeight, calcWeight, calcActivity, calcGoal]
  );

  const macroRatio = useMemo(() => {
    const pCal = calcResult.proteinG * 4;
    const cCal = calcResult.carbsG * 4;
    const fCal = calcResult.fatsG * 9;
    const sum = Math.max(1, pCal + cCal + fCal);
    const proteinPct = Math.round((pCal / sum) * 100);
    const carbsPct = Math.round((cCal / sum) * 100);
    const fatsPct = Math.max(0, 100 - proteinPct - carbsPct);
    return { proteinPct, carbsPct, fatsPct };
  }, [calcResult]);

  const filteredGridMeals = useMemo(() => {
    const q = mealQuery.trim().toLowerCase();
    if (mealFilter === 'all' && !q) {
      if (showAllFiltered) return curatedMeals;
      const preview: CuratedMeal[] = [];
      for (const cat of CURATED_CATEGORY_META) {
        const items = curatedMeals.filter(
          (m) => m.category === cat.id && m.imageStatus === 'ready'
        );
        const take =
          cat.id === 'breakfast' || cat.id === 'lunch' || cat.id === 'juice' ? 2 : 1;
        preview.push(...items.slice(0, take));
      }
      if (preview.length < 8) {
        const seen = new Set(preview.map((p) => p.id));
        for (const m of curatedMeals) {
          if (!seen.has(m.id)) {
            preview.push(m);
            seen.add(m.id);
          }
          if (preview.length >= 8) break;
        }
      }
      return preview.slice(0, 8);
    }

    return curatedMeals.filter((m) => {
      if (mealFilter !== 'all' && m.category !== mealFilter) return false;
      if (!q) return true;
      return (
        m.titleAr.toLowerCase().includes(q) ||
        m.titleEn.toLowerCase().includes(q) ||
        m.ingredientsAr.some((i) => i.toLowerCase().includes(q)) ||
        m.ingredientsEn.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [curatedMeals, mealFilter, mealQuery, showAllFiltered]);

  const visibleMeals = useMemo(() => {
    if (mealQuery.trim() !== '') return filteredGridMeals.slice(0, visibleLimit);
    if (showAllFiltered) return filteredGridMeals.slice(0, visibleLimit);
    return filteredGridMeals.slice(0, 8);
  }, [filteredGridMeals, mealQuery, showAllFiltered, visibleLimit]);

  const handleSaveCalculatorTargets = async () => {
    const targetWeight =
      calcGoal === 'lose'
        ? Math.max(40, calcWeight - 5)
        : calcGoal === 'gain'
          ? calcWeight + 4
          : calcWeight;

    if (isAuthenticated) {
      setSavingCalc(true);
      try {
        await apiFetch('/api/me', {
          method: 'PATCH',
          body: JSON.stringify({
            recalculateGoals: true,
            profile: {
              goalType: calcGoal,
              gender: calcGender,
              age: calcAge,
              heightCm: calcHeight,
              currentWeightKg: calcWeight,
              targetWeightKg: targetWeight,
              activityLevel: calcActivity,
            },
          }),
        });
        await refreshAccount();
        showToast(t.profile.savedToast);
        onNavigate('/dashboard');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Unable to save targets', 'error');
      } finally {
        setSavingCalc(false);
      }
    } else {
      saveCalcDraft({
        goalType: calcGoal,
        gender: calcGender,
        age: calcAge,
        heightCm: calcHeight,
        currentWeightKg: calcWeight,
        targetWeightKg: targetWeight,
        activityLevel: calcActivity,
      });
      showToast(
        isAr
          ? 'تم حفظ أهدافك مؤقتًا — أكمل إنشاء حسابك أو تسجيل الدخول لتطبيقها.'
          : 'Targets saved! Create an account or sign in to apply them to your plan.',
        'info'
      );
      onNavigate('/auth?mode=signup');
    }
  };

  const assistantPrompts = [
    {
      label: isAr ? 'اقترح وجبة غنية بالبروتين' : 'Suggest a high-protein meal',
      reply: isAr
        ? 'دجاج مشوي مع الأرز والخضار — ٤٨٠ سعرة · ٤٤ جم بروتين · ٥٢ جم كربوهيدرات.'
        : 'Grilled Chicken & Rice Bowl — 480 kcal · 44g Protein · 52g Carbs · 9g Fat.',
    },
    {
      label: isAr ? 'رتّب وجباتي لليوم' : 'Plan my meals for the day',
      reply: isAr
        ? 'الفطور: شكشوكة بالبيض · الغداء: كبسة دجاج متوازنة · العشاء: سلطة سيزر بالدجاج.'
        : 'Breakfast: Shakshuka · Lunch: Balanced Chicken Kabsa · Dinner: Chicken Caesar Salad.',
    },
    {
      label: isAr ? 'اقترح بديلًا صحيًا للسناك' : 'Find healthier snack swaps',
      reply: isAr
        ? 'استبدل الحلويات بتمر مع اللوز أو زبادي يوناني بالتوت (١٨٠–٢٢٠ سعرة).'
        : 'Swap pastries for Dates & Almonds or Greek Yogurt with Berries (180–220 kcal).',
    },
  ];

  const architectureChapters = [
    {
      num: '01',
      title: isAr ? 'رفيقك الذكي للتغذية' : 'Your AI Nutrition Companion.',
      desc: isAr
        ? 'تغذية أذكى وعادات أصح وحياة متزنة في منصة واحدة عبر سطح المكتب والجوال.'
        : 'Smarter Nutrition. Healthier Habits. Better You — unified across desktop and mobile.',
      highlightLabel: isAr ? 'الهوية الرئيسية للمنتج' : '01 · Hero Campaign',
      metric: isAr ? 'تجربة متكاملة' : 'Desktop & Mobile',
      subMetric: isAr ? 'سعرات · وصفات · مساعد ذكي · تحليلات' : 'Calories · Recipes · AI Assistant · Progress',
      image: CAMP_01_HERO_IMG,
      ctaLabel: isAr ? 'ابدأ رحلتك الآن' : 'Start Free Today',
      action: () => onNavigate(isAuthenticated ? '/dashboard' : '/auth?mode=signup'),
    },
    {
      num: '02',
      title: isAr ? 'يومك بوضوح تام' : 'Your Day, Clearly.',
      desc: isAr
        ? 'السعرات والماكروز والترطيب في مشهد يومي هادئ محسوب علميًا وفق Mifflin-St Jeor.'
        : 'Calories, macros and hydration — all in one view calibrated to your goals.',
      highlightLabel: isAr ? 'لوحة التغذية اليومية' : '02 · Daily Dashboard',
      metric: `${calcResult.dailyCalories.toLocaleString()} ${t.common.kcal}`,
      subMetric: `P ${calcResult.proteinG}g · C ${calcResult.carbsG}g · F ${calcResult.fatsG}g`,
      image: CAMP_02_DASHBOARD_IMG,
      ctaLabel: isAr ? 'جرّب الحاسبة الآن' : 'Configure Your Targets',
      action: () => scrollToSection('calorie-calculator'),
    },
    {
      num: '03',
      title: isAr ? 'كل وجبة بكل بساطة' : 'Every Meal, Made Simple.',
      desc: isAr
        ? 'سجّل وجباتك بالجرام وتصفح ٩٠ وصفة سعودية وعالمية مصوّرة بقيم غذائية موثقة.'
        : 'Log meals in grams and explore 90 photographed Saudi & global recipes with instant macros.',
      highlightLabel: isAr ? 'سجل الطعام والمكتبة' : '03 · Food Diary & Recipes',
      metric: isAr ? '٩٠ وصفة موثّقة' : '90 Verified Recipes',
      subMetric: isAr ? 'فطور · غداء · عشاء · سناك · عصائر · حلويات' : 'Breakfast · Lunch · Dinner · Snacks · Drinks · Desserts',
      image: CAMP_03_DIARY_IMG,
      ctaLabel: isAr ? 'استكشف مكتبة الوجبات' : 'Explore Meal Library',
      action: () => scrollToSection('meals-rails'),
    },
    {
      num: '04',
      title: isAr ? 'توجيه أذكى في أي وقت' : 'Smarter Guidance, Anytime.',
      desc: isAr
        ? 'مساعد غذائي ذكي يقرأ أهدافك اليومية ويقترح وجبات موثقة مطابقة لسعراتك وبروتينك.'
        : 'Personalized AI meal suggestions matched directly to your remaining calories and verified catalog.',
      highlightLabel: isAr ? 'المساعد الغذائي الذكي' : '04 · AI Nutrition Assistant',
      metric: isAr ? 'توصيات موثّقة' : 'Verified Meal Matches',
      subMetric: isAr ? 'سياق شخصي اختياري وتكامل مباشر مع السجل' : 'Optional live context with 1-tap diary logging',
      image: CAMP_04_ASSISTANT_IMG,
      ctaLabel: isAr ? 'جرّب المساعد الذكي' : 'Try AI Assistant',
      action: () => onNavigate(isAuthenticated ? '/assistant' : '/auth?mode=signup'),
    },
    {
      num: '05',
      title: isAr ? 'خطّط أفضل. كل أذكى.' : 'Plan Better. Eat Smarter.',
      desc: isAr
        ? 'اختر وجباتك بنفسك أو ولّد جدولًا أسبوعيًا متنوعًا من السبت إلى الجمعة تلقائيًا.'
        : 'Choose every meal freely or generate a varied Saturday-to-Friday week calibrated to your macros.',
      highlightLabel: isAr ? 'مخطط الوجبات الأسبوعي' : '05 · Weekly Meal Planner',
      metric: isAr ? 'تخطيط ٧ أيام' : 'Sat–Fri Planning',
      subMetric: isAr ? 'توزيع متوازن مع قائمة مشتريات تلقائية' : 'Balanced daily totals & smart grocery list',
      image: CAMP_05_PLANNER_IMG,
      ctaLabel: isAr ? 'افتح مخطط الوجبات' : 'Open Meal Planner',
      action: () => onNavigate(isAuthenticated ? '/planner' : '/auth?mode=signup'),
    },
    {
      num: '06',
      title: isAr ? 'شاهد تقدمك الفعلي' : 'See Your Progress.',
      desc: isAr
        ? 'حلقات الالتزام ومنحنى الوزن وملخص السعرات من سجلاتك الحقيقية بدون أي أرقام وهمية.'
        : 'Consistency rings, weight trend curves, and calorie adherence built exclusively from your saved logs.',
      highlightLabel: isAr ? 'التحليلات والاستمرارية' : '06 · Progress & Analytics',
      metric: isAr ? 'تحليل ٣٠ يومًا' : '100% Real Data',
      subMetric: isAr ? 'سلسلة استمرارية مرنة وإنجازات محفزة' : 'Flexible streak tracking & calm motivation',
      image: CAMP_06_PROGRESS_IMG,
      ctaLabel: isAr ? 'تابع رحلتك الآن' : 'Track Your Progress',
      action: () => onNavigate(isAuthenticated ? '/progress' : '/auth?mode=signup'),
    },
    {
      num: '07',
      title: isAr ? 'ابدأ رحلتك الصحية اليوم' : 'Start Your Healthier Journey.',
      desc: isAr
        ? 'ثلاث شاشات متكاملة ترافقك يوميًا بواجهة عربية RTL وإنجليزية LTR هادئة وواضحة.'
        : 'Your AI Nutrition Companion — designed for calm daily consistency in both Arabic RTL and English LTR.',
      highlightLabel: isAr ? 'حملة الهوية الكاملة' : '07 · Brand Campaign',
      metric: isAr ? 'عربي RTL · English' : 'Bilingual Experience',
      subMetric: isAr ? 'جوال · تابلت · سطح مكتب' : 'Mobile · Tablet · Desktop',
      image: CAMP_07_BRAND_IMG,
      ctaLabel: isAr ? 'أنشئ حسابك المجاني' : 'Create Free Account',
      action: () => onNavigate(isAuthenticated ? '/dashboard' : '/auth?mode=signup'),
    },
  ];

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const focusRecipeSearch = () => {
    setMobileMenuOpen(false);
    setRecipesMenuOpen(false);
    scrollToSection('meals-rails');
    window.setTimeout(() => {
      mealSearchInputRef.current?.focus();
    }, 450);
  };

  const activeSpecimen = HERO_SPECIMENS[heroSpecimenIdx];
  const activeChapter = architectureChapters[activeArchitectureIdx];

  const ringRadius = 58;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const proteinArc = (macroRatio.proteinPct / 100) * ringCircumference;
  const carbsArc = (macroRatio.carbsPct / 100) * ringCircumference;
  const fatsArc = Math.max(0, ringCircumference - proteinArc - carbsArc);

  return (
    <div className="min-h-screen bg-[#F8F7F1] dark:bg-[#08120E] text-[#202923] dark:text-[#EEF3EF] flex flex-col transition-colors duration-300">
      {/* ====================================================================
          3-ZONE ARCHITECTURAL HEADER
         ==================================================================== */}
      <header
        className={`sticky top-0 z-40 w-full transition-colors duration-300 border-b ${
          navScrolled
            ? 'bg-[#F8F6EF]/92 dark:bg-[#09100C]/92 backdrop-blur-xl border-[#243D2D]/10 dark:border-white/10'
            : 'bg-[#F8F6EF]/80 dark:bg-[#09100C]/80 backdrop-blur-md border-transparent'
        }`}
      >
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="relative max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 h-15 sm:h-[68px] flex items-center justify-between gap-4 sm:gap-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          >
            <motion.div
              style={{
                scaleX: prefersReducedMotion ? 0 : smoothScrollProgress,
                transformOrigin: isAr ? 'right center' : 'left center',
              }}
              className={`h-full w-full bg-[#243D2D] dark:bg-[#45B874] transition-opacity duration-300 ${
                navScrolled ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          {/* Zone 1: Brand Mark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="shrink-0 whitespace-nowrap cursor-pointer rounded-xl"
          >
            <BrandLogo size="sm" className="sm:hidden" />
            <BrandLogo className="hidden sm:inline-flex" />
          </button>

          {/* Zone 2: Clean 4-Link Editorial Nav */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-7 text-[13.5px] font-medium text-[#4F5F54] dark:text-[#A4B7AA]"
          >
            <button
              type="button"
              onClick={() => scrollToSection('experience-architecture')}
              className={`relative py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNavSection === 'architecture'
                  ? 'text-[#1C2921] dark:text-white font-semibold'
                  : 'hover:text-[#1C2921] dark:hover:text-white'
              }`}
            >
              <span>{isAr ? 'المنصة' : 'Platform'}</span>
              {activeNavSection === 'architecture' && (
                <motion.span
                  layoutId="landingNavActiveUnderline"
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#243D2D] dark:bg-[#45B874]"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('calorie-calculator')}
              className={`relative py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNavSection === 'calculator'
                  ? 'text-[#1C2921] dark:text-white font-semibold'
                  : 'hover:text-[#1C2921] dark:hover:text-white'
              }`}
            >
              <span>{isAr ? 'الحاسبة' : 'Calculator'}</span>
              {activeNavSection === 'calculator' && (
                <motion.span
                  layoutId="landingNavActiveUnderline"
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#243D2D] dark:bg-[#45B874]"
                />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setRecipesMenuOpen((o) => !o)}
                className={`relative inline-flex items-center gap-1 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNavSection === 'recipes'
                    ? 'text-[#1C2921] dark:text-white font-semibold'
                    : 'hover:text-[#1C2921] dark:hover:text-white'
                }`}
              >
                <span>{isAr ? 'الوصفات' : 'Recipes'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    recipesMenuOpen ? 'rotate-180' : ''
                  }`}
                />
                {activeNavSection === 'recipes' && (
                  <motion.span
                    layoutId="landingNavActiveUnderline"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#243D2D] dark:bg-[#45B874]"
                  />
                )}
              </button>

              <AnimatePresence>
                {recipesMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.16 }}
                    className="absolute top-full mt-2 start-0 w-56 rounded-2xl bg-white dark:bg-[#111B15] border border-[#243D2D]/10 dark:border-white/12 shadow-xl p-1.5 z-50"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMealFilter('all');
                        setRecipesMenuOpen(false);
                        scrollToSection('meals-rails');
                      }}
                      className="w-full text-start px-3 py-2 rounded-xl text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF] hover:bg-[#F3EFE6] dark:hover:bg-[#1A2920] cursor-pointer"
                    >
                      {isAr
                        ? `كل الوصفات (${curatedMeals.length})`
                        : `All Recipes (${curatedMeals.length})`}
                    </button>
                    {CURATED_CATEGORY_META.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setMealFilter(cat.id);
                          setRecipesMenuOpen(false);
                          scrollToSection('meals-rails');
                        }}
                        className="w-full text-start px-3 py-2 rounded-xl text-xs font-medium text-[#4F5F54] dark:text-[#A4B7AA] hover:bg-[#F3EFE6] dark:hover:bg-[#1A2920] hover:text-[#1C2921] dark:hover:text-white cursor-pointer"
                      >
                        {isAr ? cat.labelAr : cat.labelEn}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/guide')}
              className="py-2 hover:text-[#1C2921] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAr ? 'الدليل' : 'Guide'}
            </button>
          </nav>

          {/* Zone 3: Calm Utilities + Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-[#4F5F54] dark:text-[#C5D5CA] hover:bg-[#EFECE3] dark:hover:bg-[#16241B] transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setLang(isAr ? 'en' : 'ar')}
                aria-label={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
                className="h-9 px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-semibold text-[#4F5F54] dark:text-[#C5D5CA] hover:bg-[#EFECE3] dark:hover:bg-[#16241B] transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{isAr ? 'EN' : 'ع'}</span>
              </button>
            </div>

            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigate('/auth')}
                className="hidden md:inline-flex items-center min-h-[38px] px-3 text-xs sm:text-sm font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.landing.signIn}
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/auth?mode=signup')}
              className="min-h-[38px] sm:min-h-[40px] px-4 sm:px-5 rounded-xl bg-[#243D2D] hover:bg-[#1B3022] dark:bg-[#45B874] dark:hover:bg-[#3EA368] text-white dark:text-[#07140D] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <span>{isAuthenticated ? t.landing.openApp : isAr ? 'ابدأ مجانًا' : 'Get Started'}</span>
              <ArrowIcon className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden w-9 h-9 inline-flex items-center justify-center rounded-xl border border-[#243D2D]/10 dark:border-white/10 text-[#1C2921] dark:text-[#EDF4EF] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={isAr ? 'القائمة الرئيسية' : 'Main menu'}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="lg:hidden border-t border-[#243D2D]/10 dark:border-white/10 bg-[#FBF9F4] dark:bg-[#0D1611] px-4 py-4 space-y-1 max-h-[82vh] overflow-y-auto"
            >
              {[
                {
                  label: isAr ? 'بنية المنصة' : 'Platform Overview',
                  action: () => scrollToSection('experience-architecture'),
                },
                {
                  label: isAr ? 'حاسبة السعرات' : 'Calorie Calculator',
                  action: () => scrollToSection('calorie-calculator'),
                },
                {
                  label: isAr ? 'موسوعة الوصفات (٩٠)' : 'Recipe Encyclopedia (90)',
                  action: () => scrollToSection('meals-rails'),
                },
                {
                  label: isAr ? 'الدليل الغذائي' : 'Nutrition Guide',
                  action: () => {
                    setMobileMenuOpen(false);
                    onNavigate('/guide');
                  },
                },
                {
                  label: isAr ? 'المصادر العلمية' : 'Scientific Sources',
                  action: () => {
                    setMobileMenuOpen(false);
                    onNavigate('/sources');
                  },
                },
                {
                  label: isAr ? 'الأسئلة الشائعة' : 'FAQ',
                  action: () => {
                    setMobileMenuOpen(false);
                    onNavigate('/faq');
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="flex items-center w-full text-start min-h-[42px] text-sm font-medium text-[#1C2921] dark:text-[#EDF4EF] cursor-pointer"
                >
                  {item.label}
                </button>
              ))}

              <div className="pt-3 mt-2 border-t border-[#243D2D]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={focusRecipeSearch}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#16241B] border border-[#243D2D]/10 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{isAr ? 'بحث' : 'Search'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#16241B] border border-[#243D2D]/10 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-3.5 h-3.5" />
                    ) : (
                      <Moon className="w-3.5 h-3.5" />
                    )}
                    <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang(isAr ? 'en' : 'ar')}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#16241B] border border-[#243D2D]/10 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{isAr ? 'EN' : 'عربي'}</span>
                  </button>
                </div>

                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onNavigate('/auth');
                    }}
                    className="min-h-[38px] px-3 text-sm font-semibold text-[#243D2D] dark:text-[#7BC47F] cursor-pointer"
                  >
                    {t.landing.signIn}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">
        {/* ==================================================================
            ACT 1 — ASYMMETRIC LUXURY EDITORIAL HERO & 3D CULINARY SPECIMEN
           ================================================================== */}
        <section
          id="hero-spotlight"
          className="relative nm-light-grid border-b border-[#243D2D]/8 dark:border-white/8"
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-20 space-y-10 lg:space-y-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left Typography & Conversion Column */}
              <div className="lg:col-span-6 space-y-6">
                <motion.p
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="text-xs sm:text-[13px] font-semibold text-[#245B43] dark:text-[#A9C98D]"
                >
                  {isAr
                    ? 'Your AI Nutrition Companion · تغذية مبنية على العلم'
                    : 'Your AI Nutrition Companion · Science-Backed Wellness'}
                </motion.p>

                <motion.h1
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.52, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
                  className={`font-bold text-[#1C2921] dark:text-[#EDF4EF] ${
                    isAr
                      ? 'leading-[1.3] tracking-normal'
                      : 'leading-[1.03] tracking-[-0.03em]'
                  }`}
                  style={{
                    fontSize: isAr
                      ? 'clamp(2.3rem, 4.4vw, 3.9rem)'
                      : 'clamp(2.65rem, 5vw, 4.4rem)',
                  }}
                >
                  {isAr ? (
                    <>
                      <span className="block">تغذية ذكية.</span>
                      <span className="block mt-1">
                        لحياة <span className="text-[#3D7148] dark:text-[#7BC47F]">أكثر صحة</span> واتزانًا.
                      </span>
                    </>
                  ) : (
                    <>
                      Eat Smart.
                      <br />
                      Live{' '}
                      <span className="nm-editorial-serif font-normal italic text-[#3D7148] dark:text-[#7BC47F]">
                        Healthier.
                      </span>
                    </>
                  )}
                </motion.h1>

                <motion.p
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.48, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                  className="text-base sm:text-[17px] text-[#435449] dark:text-[#B4C7BA] leading-relaxed max-w-xl"
                >
                  {isAr
                    ? 'تتبّع سعراتك وبروتينك بمعادلة Mifflin-St Jeor، امسح الباركود أو صوّر طبقك، وخطّط وجبات أسبوعك من ٩٠ وصفة عربية وعالمية موثقة.'
                    : 'Track calories, plan meals, scan packaged barcodes or dish photos, and reach your goals with calm, evidence-based precision.'}
                </motion.p>

                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-wrap items-center gap-3 pt-1"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(isAuthenticated ? '/dashboard' : '/auth?mode=signup')
                    }
                    className="min-h-[50px] px-7 py-3 rounded-2xl bg-[#243D2D] hover:bg-[#1B3022] dark:bg-[#45B874] dark:hover:bg-[#3EA368] text-white dark:text-[#07140D] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-[0_14px_28px_-14px_rgba(36,61,45,0.45)]"
                  >
                    <span>
                      {isAuthenticated
                        ? t.landing.openApp
                        : isAr
                          ? 'ابدأ مجانًا اليوم'
                          : 'Start Free Today'}
                    </span>
                    <ArrowIcon className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => scrollToSection('calorie-calculator')}
                    className="min-h-[50px] px-6 py-3 rounded-2xl bg-white dark:bg-[#111B15] hover:bg-[#FBF9F4] dark:hover:bg-[#16241B] border border-[#243D2D]/14 dark:border-white/14 text-[#1C2921] dark:text-[#EDF4EF] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span>{isAr ? 'احسب احتياجك' : 'Try Calculator'}</span>
                  </button>
                </motion.div>

                <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5D6E63] dark:text-[#92A799]">
                  <span>Mifflin-St Jeor</span>
                  <span>·</span>
                  <span>WHO &amp; NICE NG246</span>
                  <span>·</span>
                  <span>Open Food Facts</span>
                </div>
              </div>

              {/* Right Organic 3D Culinary Showcase */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                onMouseMove={handleStagePointerMove}
                onMouseLeave={handleStagePointerLeave}
                className="lg:col-span-6 nm-perspective"
              >
                <motion.div
                  style={
                    prefersReducedMotion
                      ? undefined
                      : { rotateX: stageRotateX, rotateY: stageRotateY }
                  }
                  className="nm-preserve-3d rounded-[32px] bg-[#162B1F] dark:bg-[#0E1A13] nm-specimen-grid border border-[#243D2D]/12 dark:border-white/10 text-[#EDF4EF] overflow-hidden shadow-[0_32px_70px_-30px_rgba(22,38,28,0.48)]"
                >
                  {/* Visual Plate Frame */}
                  <div className="relative h-[240px] sm:h-[310px] bg-gradient-to-br from-[#203D2C] via-[#15291D] to-[#0D1A12] p-4 sm:p-6 flex items-center justify-center">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeSpecimen.id}
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.985 }}
                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full h-full flex items-center justify-center"
                      >
                        <img
                          src={activeSpecimen.image}
                          width={1280}
                          height={714}
                          loading="eager"
                          decoding="sync"
                          fetchPriority="high"
                          alt={isAr ? activeSpecimen.altAr : activeSpecimen.altEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain rounded-2xl select-none"
                        />
                      </motion.div>
                    </AnimatePresence>

                    {/* Dish Switcher Tabs floating cleanly along bottom */}
                    <div className="absolute bottom-3 inset-x-4 flex items-center justify-center gap-1.5">
                      {HERO_SPECIMENS.map((item, idx) => {
                        const active = idx === heroSpecimenIdx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setHeroSpecimenIdx(idx)}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold backdrop-blur-md transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-[#162B1F]'
                                : 'bg-black/40 text-white/80 hover:bg-black/60'
                            }`}
                          >
                            {isAr ? item.tagAr : item.tagEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Unboxed Hairline Macro Ledger */}
                  <div className="p-5 sm:p-6 space-y-4 border-t border-white/10">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-base sm:text-lg font-bold text-white truncate">
                        {isAr ? activeSpecimen.titleAr : activeSpecimen.titleEn}
                      </h2>
                      <span className="nm-num text-sm sm:text-base font-bold text-[#A8C98C] shrink-0">
                        {activeSpecimen.kcal} {t.common.kcal}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 divide-x rtl:divide-x-reverse divide-white/12 text-center pt-3 border-t border-white/10">
                      <div className="px-1">
                        <p className="text-[11px] text-white/65">{t.common.protein}</p>
                        <p className="text-sm sm:text-base font-bold text-white mt-0.5 nm-mono">
                          {activeSpecimen.proteinG}g
                        </p>
                      </div>
                      <div className="px-1">
                        <p className="text-[11px] text-white/65">{t.common.carbs}</p>
                        <p className="text-sm sm:text-base font-bold text-white mt-0.5 nm-mono">
                          {activeSpecimen.carbsG}g
                        </p>
                      </div>
                      <div className="px-1">
                        <p className="text-[11px] text-white/65">{t.common.fats}</p>
                        <p className="text-sm sm:text-base font-bold text-white mt-0.5 nm-mono">
                          {activeSpecimen.fatsG}g
                        </p>
                      </div>
                      <div className="px-1">
                        <p className="text-[11px] text-white/65">{t.common.fiber}</p>
                        <p className="text-sm sm:text-base font-bold text-white mt-0.5 nm-mono">
                          {activeSpecimen.fiberG}g
                        </p>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            </div>

            {/* 4-Column Hairline Value Strip (Zero Nested Boxes) */}
            <div className="pt-8 border-t border-[#243D2D]/10 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse divide-[#243D2D]/10 dark:divide-white/10">
              {[
                {
                  icon: Flame,
                  title: isAr ? 'تتبع السعرات بسهولة' : 'Track Nutrition Effortlessly',
                  desc: isAr
                    ? 'حلقات تقدم واضحة للبروتين والكربوهيدرات والدهون والماء.'
                    : 'Clear daily progress for energy, protein, carbs, fats, and water.',
                },
                {
                  icon: CalendarDays,
                  title: isAr ? 'تخطيط وجبات ذكي' : 'Plan Your Meals Intelligently',
                  desc: isAr
                    ? 'مخطط من السبت إلى الجمعة وقائمة تسوق مصنفة تلقائيًا.'
                    : 'Saturday-to-Friday planner with auto-grouped grocery lists.',
                },
                {
                  icon: ScanLine,
                  title: isAr ? 'مسح الباركود والأطباق' : 'Scan & Analyze Any Food',
                  desc: isAr
                    ? 'دعم Open Food Facts المباشر وتحليل صور الأطباق بوضوح.'
                    : 'Live Open Food Facts barcodes and editable AI dish recognition.',
                },
                {
                  icon: Sparkles,
                  title: isAr ? 'تحقيق أهدافك بثبات' : 'Reach Your Goals Faster',
                  desc: isAr
                    ? 'مساعد ذكي سياقي ومتابعة مستمرة بدون تعقيد أو حرمان.'
                    : 'Contextual AI coaching and longitudinal tracking without stress.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="py-4 sm:py-2 sm:px-6 first:sm:ps-0 last:sm:pe-0 space-y-1.5"
                  >
                    <div className="inline-flex items-center gap-2 text-[#243D2D] dark:text-[#7BC47F]">
                      <Icon className="w-4 h-4 shrink-0" />
                      <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                        {feat.title}
                      </h2>
                    </div>
                    <p className="text-xs text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
                      {feat.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ==================================================================
            ACT 2 — STUDIO ARCHITECTURE & SCANNER SHOWCASE
           ================================================================== */}
        <motion.section
          id="experience-architecture"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20 space-y-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#243D2D]/10 dark:border-white/10">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
                {t.landing.workflowEyebrow}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                {t.landing.workflowTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/guide')}
              className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline self-start sm:self-end cursor-pointer"
            >
              {isAr ? 'اقرأ الدليل الغذائي ←' : 'Read the nutrition guide →'}
            </button>
          </div>

          <div
            id="scanner-showcase"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
          >
            {/* Left Clean Interactive Chapters */}
            <div className="lg:col-span-5 divide-y divide-[#E9EAE3] dark:divide-white/10 border-y border-[#E9EAE3] dark:border-white/10 flex flex-col justify-between">
              {architectureChapters.map((ch, idx) => {
                const active = idx === activeArchitectureIdx;
                return (
                  <button
                    key={ch.num}
                    type="button"
                    onClick={() => setActiveArchitectureIdx(idx)}
                    className={`w-full text-start py-3 px-4 transition-colors cursor-pointer flex items-start gap-3.5 ${
                      active
                        ? 'bg-white dark:bg-[#0E1A15] shadow-[inset_3px_0_0_#102D22] dark:shadow-[inset_3px_0_0_#66C48C]'
                        : 'hover:bg-white/60 dark:hover:bg-[#0E1A15]/50'
                    }`}
                  >
                    <span
                      className={`nm-mono text-xs font-semibold pt-0.5 shrink-0 ${
                        active
                          ? 'text-[#102D22] dark:text-[#66C48C]'
                          : 'text-[#5B655D] dark:text-[#869B8E]'
                      }`}
                    >
                      {ch.num}
                    </span>
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <h3 className="text-sm sm:text-[15px] font-bold text-[#202923] dark:text-[#EEF3EF]">
                        {ch.title}
                      </h3>
                      <p className="text-xs text-[#5B655D] dark:text-[#A9BBB0] leading-relaxed line-clamp-2">
                        {ch.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Studio 3D Device Canvas */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 overflow-hidden flex flex-col justify-between shadow-[0_18px_46px_-28px_rgba(16,45,34,0.16)] dark:shadow-none">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeChapter.num}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="flex flex-col justify-between h-full"
                >
                  <div className="aspect-[16/9] w-full bg-[#EFECE3] dark:bg-[#13231C] overflow-hidden">
                    <img
                      src={activeChapter.image}
                      alt={activeChapter.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-t border-[#E9EAE3] dark:border-white/8">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#245B43] dark:text-[#A9C98D]">
                        {activeChapter.highlightLabel}
                      </p>
                      <p className="text-xl sm:text-2xl font-bold text-[#102D22] dark:text-white nm-num">
                        {activeChapter.metric}
                      </p>
                      <p className="text-xs text-[#5B655D] dark:text-[#A9BBB0]">
                        {activeChapter.subMetric}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={activeChapter.action}
                      className="min-h-[42px] px-4.5 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] hover:bg-[#243D2D] dark:hover:bg-[#45B874] text-[#243D2D] dark:text-[#7BC47F] hover:text-white dark:hover:text-[#07140D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      <span>{activeChapter.ctaLabel}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </motion.section>

        {/* ==================================================================
            ACT 3 — PRECISION NUTRITION TELEMETRY STUDIO (#calorie-calculator)
           ================================================================== */}
        <motion.section
          id="calorie-calculator"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 pb-14 lg:pb-20"
        >
          <div className="rounded-3xl bg-white dark:bg-[#111B15] border border-[#243D2D]/10 dark:border-white/10 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Calculator Controls */}
            <div className="lg:col-span-7 p-6 sm:p-9 lg:p-11 space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
                  {isAr ? 'حاسبة السعرات والماكروز' : 'Metabolic Telemetry Studio'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                  {isAr ? 'احسب احتياجك اليومي في ثوانٍ' : 'Calculate your daily target in seconds'}
                </h2>
                <p className="text-sm text-[#526257] dark:text-[#A4B7AA]">
                  {isAr
                    ? 'نتائج فورية مبنية على معادلة Mifflin-St Jeor لتحديد السعرات والبروتين والماء المناسبين لجسمك.'
                    : 'Instant science-backed targets for calories, macros, and hydration tailored to your goal.'}
                </p>
              </div>

              {/* Goal Switch */}
              <div className="grid grid-cols-3 gap-1.5 bg-[#EFECE3]/85 dark:bg-[#16241B] p-1 rounded-xl border border-[#243D2D]/8 dark:border-white/8">
                {(
                  [
                    { id: 'lose', ar: 'خسارة وزن', en: 'Lose Weight' },
                    { id: 'maintain', ar: 'تثبيت الوزن', en: 'Maintain' },
                    { id: 'gain', ar: 'بناء عضل', en: 'Build Muscle' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setCalcGoal(g.id)}
                    className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      calcGoal === g.id
                        ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                        : 'text-[#526257] dark:text-[#A4B7AA] hover:text-[#1C2921] dark:hover:text-white'
                    }`}
                  >
                    {isAr ? g.ar : g.en}
                  </button>
                ))}
              </div>

              {/* Biometric Inputs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                    {isAr ? 'الجنس' : 'Gender'}
                  </label>
                  <select
                    value={calcGender}
                    onChange={(e) => setCalcGender(e.target.value as Gender)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#243D2D]"
                  >
                    <option value="male">{isAr ? 'ذكر' : 'Male'}</option>
                    <option value="female">{isAr ? 'أنثى' : 'Female'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                    {isAr ? 'العمر' : 'Age'}
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={95}
                    value={calcAge}
                    onChange={(e) => setCalcAge(Number(e.target.value) || 25)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm font-medium nm-mono focus:outline-none focus:ring-2 focus:ring-[#243D2D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                    {isAr ? 'الطول (سم)' : 'Height (cm)'}
                  </label>
                  <input
                    type="number"
                    min={120}
                    max={230}
                    value={calcHeight}
                    onChange={(e) => setCalcHeight(Number(e.target.value) || 170)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm font-medium nm-mono focus:outline-none focus:ring-2 focus:ring-[#243D2D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                    {isAr ? 'الوزن (كجم)' : 'Weight (kg)'}
                  </label>
                  <input
                    type="number"
                    min={35}
                    max={250}
                    value={calcWeight}
                    onChange={(e) => setCalcWeight(Number(e.target.value) || 70)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#16241B] text-sm font-medium nm-mono focus:outline-none focus:ring-2 focus:ring-[#243D2D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#526257] dark:text-[#A4B7AA] mb-1.5">
                  {isAr ? 'مستوى النشاط الأسبوعي' : 'Weekly Activity Level'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'sedentary', ar: 'خامل', en: 'Sedentary' },
                      { id: 'light', ar: 'خفيف', en: 'Light' },
                      { id: 'moderate', ar: 'متوسط', en: 'Moderate' },
                      { id: 'active', ar: 'نشط', en: 'Active' },
                      { id: 'athlete', ar: 'رياضي', en: 'Athlete' },
                    ] as const
                  ).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setCalcActivity(act.id)}
                      className={`min-h-[40px] px-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        calcActivity === act.id
                          ? 'bg-[#EEF4EC] dark:bg-[#1A3324] border-[#243D2D] dark:border-[#45B874] text-[#243D2D] dark:text-[#7BC47F]'
                          : 'border-[#243D2D]/10 dark:border-white/10 text-[#526257] dark:text-[#A4B7AA] hover:border-[#243D2D]/25'
                      }`}
                    >
                      {isAr ? act.ar : act.en}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Clean Hairline-Divided Telemetry Output */}
            <div className="lg:col-span-5 bg-[#162D1F] dark:bg-[#0D1A12] text-[#EDF4EF] p-6 sm:p-9 lg:p-10 flex flex-col justify-between gap-6 border-t lg:border-t-0 lg:border-s border-[#243D2D]/10 dark:border-white/10">
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#A8C98C]">
                      {isAr ? 'الهدف اليومي المقترح' : 'Recommended Daily Target'}
                    </p>
                    <p className="text-4xl sm:text-[44px] font-bold text-white nm-num mt-1.5 leading-none">
                      {calcResult.dailyCalories.toLocaleString()}{' '}
                      <span className="text-sm font-medium text-[#A8C98C]">{t.common.kcal}</span>
                    </p>
                  </div>

                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
                      <circle
                        cx="70"
                        cy="70"
                        r={ringRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="11"
                      />
                      <circle
                        cx="70"
                        cy="70"
                        r={ringRadius}
                        fill="none"
                        stroke="#60A5FA"
                        strokeWidth="11"
                        strokeDasharray={`${proteinArc} ${ringCircumference}`}
                        strokeDashoffset={0}
                        className="transition-all duration-300"
                      />
                      <circle
                        cx="70"
                        cy="70"
                        r={ringRadius}
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="11"
                        strokeDasharray={`${carbsArc} ${ringCircumference}`}
                        strokeDashoffset={-proteinArc}
                        className="transition-all duration-300"
                      />
                      <circle
                        cx="70"
                        cy="70"
                        r={ringRadius}
                        fill="none"
                        stroke="#A78BFA"
                        strokeWidth="11"
                        strokeDasharray={`${fatsArc} ${ringCircumference}`}
                        strokeDashoffset={-(proteinArc + carbsArc)}
                        className="transition-all duration-300"
                      />
                    </svg>
                    <Flame className="w-5 h-5 text-[#A8C98C] absolute" />
                  </div>
                </div>

                {/* Hairline Macro Breakdown */}
                <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-white/12 py-3 border-y border-white/12 text-center">
                  <div className="px-2">
                    <p className="text-[11px] text-sky-300">{t.common.protein}</p>
                    <p className="text-base font-bold text-white mt-0.5 nm-mono">
                      {calcResult.proteinG}g
                    </p>
                    <p className="text-[10px] text-white/55 nm-mono">{macroRatio.proteinPct}%</p>
                  </div>
                  <div className="px-2">
                    <p className="text-[11px] text-amber-300">{t.common.carbs}</p>
                    <p className="text-base font-bold text-white mt-0.5 nm-mono">
                      {calcResult.carbsG}g
                    </p>
                    <p className="text-[10px] text-white/55 nm-mono">{macroRatio.carbsPct}%</p>
                  </div>
                  <div className="px-2">
                    <p className="text-[11px] text-purple-300">{t.common.fats}</p>
                    <p className="text-base font-bold text-white mt-0.5 nm-mono">
                      {calcResult.fatsG}g
                    </p>
                    <p className="text-[10px] text-white/55 nm-mono">{macroRatio.fatsPct}%</p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-white/80">
                  <span className="inline-flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-300" />
                    {isAr ? 'الماء:' : 'Water:'}{' '}
                    <span className="nm-num">
                      {(calcResult.waterMl / 1000).toFixed(1)} {t.common.liters}
                    </span>
                  </span>
                  <span dir="ltr" className="nm-mono">
                    BMR {calcResult.bmr} · TDEE {calcResult.tdee}
                  </span>
                </div>

                {calcResult.adultOnlyNotice && (
                  <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-400/35 text-[11px] text-amber-100 leading-relaxed">
                    {isAr
                      ? 'حماية لعمر أقل من ١٨ عامًا: تم إيقاف أهداف عجز السعرات الخاصة بالبالغين لدعم النمو السليم. يُرجى استشارة طبيب أو أخصائي تغذية.'
                      : 'Under-18 Safety Guard: Adult calorie-deficit targets are paused to support healthy growth. Please consult a clinician or registered dietitian.'}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-[11px] leading-relaxed text-white/65">
                  {isAr
                    ? 'تقدير تثقيفي مبني على معادلة Mifflin-St Jeor ومعاملات النشاط القياسية (ليس تشخيصًا طبيًا).'
                    : 'Educational estimate based on Mifflin-St Jeor and standard activity factors (not medical advice).'}
                </p>

                <button
                  type="button"
                  disabled={savingCalc}
                  onClick={handleSaveCalculatorTargets}
                  className="w-full min-h-[48px] rounded-xl bg-[#45B874] hover:bg-[#3CA868] disabled:opacity-60 text-[#07140D] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>
                    {savingCalc
                      ? t.common.saving
                      : isAuthenticated
                        ? isAr
                          ? 'تطبيق الأهداف على حسابي'
                          : 'Apply Targets to My Plan'
                        : isAr
                          ? 'احفظ أهدافك وابدأ التتبع'
                          : 'Save Targets & Start Tracking'}
                  </span>
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </motion.section>

        {/* ==================================================================
            ACT 4 — 75-DISH CULINARY & NUTRITION ENCYCLOPEDIA (#meals-rails)
           ================================================================== */}
        <motion.section
          id="meals-rails"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.08 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-18 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-[#243D2D]/10 dark:border-white/10">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
                {isAr ? 'المكتبة الغذائية الكاملة' : 'Culinary & Nutrition Encyclopedia'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                {isAr
                  ? 'موسوعة الوجبات الصحية والعصائر'
                  : 'Healthy Meals & Fresh Juices Encyclopedia'}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#526257] dark:text-[#A4B7AA]">
                <p>
                  {isAr
                    ? '٩٠ وصفة متكاملة وموثقة علميًا (SFDA و USDA) — اضغط على أي طبق للتفاصيل الكاملة.'
                    : '90 documented recipes (SFDA & USDA) — tap any dish for ingredients and macro scaling.'}
                </p>
                <button
                  type="button"
                  onClick={() => setEncyclopediaOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <BookOpenCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'الجدول الغذائي والمراجع العلمية' : 'Nutrition Table & Sources'}</span>
                </button>
              </div>
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-4 h-4 text-[#5D6E63] dark:text-[#869B8E] absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={mealSearchInputRef}
                value={mealQuery}
                onChange={(e) => setMealQuery(e.target.value)}
                placeholder={isAr ? 'ابحث عن وجبة أو مكون...' : 'Search recipes or ingredients...'}
                className="w-full min-h-[44px] ps-10 pe-4 rounded-xl border border-[#243D2D]/12 dark:border-white/12 bg-white dark:bg-[#111B15] text-sm placeholder:text-[#5D6E63] dark:placeholder:text-[#7D9485] focus:outline-none focus:ring-2 focus:ring-[#243D2D] dark:focus:ring-[#45B874]"
              />
            </div>
          </div>

          {/* Sleek Underline Category Tabs */}
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar border-b border-[#243D2D]/8 dark:border-white/9">
            <button
              type="button"
              onClick={() => {
                setMealFilter('all');
                setMealQuery('');
                setShowAllFiltered(false);
              }}
              className={`relative pb-2.5 pt-1 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                mealFilter === 'all'
                  ? 'text-[#243D2D] dark:text-[#7BC47F]'
                  : 'text-[#5D6E63] dark:text-[#A4B7AA] hover:text-[#1C2921] dark:hover:text-white'
              }`}
            >
              <span>{isAr ? 'مختارات متوازنة' : 'Featured Mix'}</span>
              {mealFilter === 'all' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#243D2D] dark:bg-[#45B874]" />
              )}
            </button>
            {CURATED_CATEGORY_META.map((cat) => {
              const active = mealFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setMealFilter(cat.id);
                    setShowAllFiltered(false);
                  }}
                  className={`relative pb-2.5 pt-1 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#243D2D] dark:text-[#7BC47F]'
                      : 'text-[#5D6E63] dark:text-[#A4B7AA] hover:text-[#1C2921] dark:hover:text-white'
                  }`}
                >
                  <span>{isAr ? cat.labelAr : cat.labelEn}</span>
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#243D2D] dark:bg-[#45B874]" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {visibleMeals.map((meal) => (
                <button
                  key={meal.id}
                  type="button"
                  onClick={() => setSelectedRecipe(meal)}
                  className="group rounded-2xl bg-white dark:bg-[#111B15] border border-[#243D2D]/8 dark:border-white/10 overflow-hidden text-start hover:border-[#243D2D]/35 dark:hover:border-[#45B874]/40 nm-card-3d cursor-pointer flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-[#243D2D]"
                >
                  <div className="aspect-[4/3] w-full bg-[#EFECE3] dark:bg-[#16241B] overflow-hidden">
                    <FoodImage
                      src={meal.imageUrl}
                      thumbSrc={meal.imageThumbUrl}
                      width={meal.imageWidth}
                      height={meal.imageHeight}
                      imageKey={meal.imageKey}
                      imageStatus={meal.imageStatus}
                      category={meal.category}
                      alt={isAr ? meal.titleAr : meal.titleEn}
                      className="w-full h-full"
                      imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="p-4 space-y-1.5 w-full">
                    <h3 className="text-sm sm:text-[15px] font-bold text-[#1C2921] dark:text-[#EDF4EF] leading-snug line-clamp-1 group-hover:text-[#243D2D] dark:group-hover:text-[#7BC47F] transition-colors">
                      {isAr ? meal.titleAr : meal.titleEn}
                    </h3>
                    <p className="text-xs text-[#526257] dark:text-[#A4B7AA] truncate nm-num">
                      {meal.calories} {t.common.kcal} · {meal.proteinG}g {t.common.protein} ·{' '}
                      {meal.prepMinutes} {isAr ? 'د' : 'min'}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {visibleMeals.length === 0 && (
              <p className="text-sm text-[#526257] dark:text-[#A4B7AA] text-center py-8">
                {t.common.noData}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {showAllFiltered && visibleMeals.length < filteredGridMeals.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 16)}
                  className="min-h-[42px] px-5 rounded-xl border border-[#243D2D]/15 dark:border-white/15 bg-white dark:bg-[#111B15] hover:bg-[#FBF9F4] dark:hover:bg-[#16241B] text-xs sm:text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] transition-colors cursor-pointer"
                >
                  {isAr
                    ? `تحميل المزيد (${filteredGridMeals.length - visibleMeals.length})`
                    : `Load more (${filteredGridMeals.length - visibleMeals.length})`}
                </button>
              )}

              {mealQuery.trim() === '' &&
                ((mealFilter === 'all' && !showAllFiltered) ||
                  (mealFilter !== 'all' && filteredGridMeals.length > 8)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAllFiltered((prev) => !prev);
                      setVisibleLimit(16);
                    }}
                    className="min-h-[42px] px-5 rounded-xl border border-[#243D2D]/15 dark:border-white/15 bg-white dark:bg-[#111B15] hover:bg-[#FBF9F4] dark:hover:bg-[#16241B] text-xs sm:text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] transition-colors cursor-pointer"
                  >
                    {showAllFiltered
                      ? isAr
                        ? 'عرض عدد أقل'
                        : 'Show fewer'
                      : mealFilter === 'all'
                        ? isAr
                          ? `عرض كل الوصفات (${curatedMeals.length})`
                          : `Show all ${curatedMeals.length} recipes`
                        : isAr
                          ? `عرض كل القسم (${filteredGridMeals.length})`
                          : `Show all ${filteredGridMeals.length} in category`}
                  </button>
                )}

              <button
                type="button"
                onClick={() => onNavigate(isAuthenticated ? '/meals' : '/auth?mode=signup')}
                className="min-h-[42px] px-5 rounded-xl bg-[#243D2D] hover:bg-[#1B3022] dark:bg-[#45B874] dark:hover:bg-[#3EA368] text-white dark:text-[#07140D] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isAr ? 'افتح سجل اليوم والوصفات' : 'Open Diary & Full Recipes'}</span>
                <ArrowIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </motion.section>

        {/* ==================================================================
            ACT 5 — AI ASSISTANT & 7-DAY PLANNER DUO (#smart-tools)
           ================================================================== */}
        <section
          id="smart-tools"
          className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 pb-14 lg:pb-18 space-y-7"
        >
          <div className="space-y-1.5 pb-5 border-b border-[#243D2D]/10 dark:border-white/10">
            <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
              {isAr ? 'المساعد الذكي ومخطط الأسبوع' : 'Contextual AI & Weekly Planning'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
              {isAr
                ? 'مرافقة يومية تفهم سعراتك ومخزون مطبخك'
                : 'Daily intelligence synced to your targets'}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* AI Nutrition Assistant Showcase */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#111B15] border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#EEF4EC] dark:bg-[#16241B]">
                    <img
                      src={FOOD_IMAGE_MAP.assistant_robot_3d}
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      alt="AI Assistant"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                      {t.nav.assistant}
                    </h3>
                    <p className="text-xs text-[#526257] dark:text-[#A4B7AA]">
                      {isAr
                        ? 'مرتبط بملفك الغذائي ومكتبة الوصفات'
                        : 'Grounded in your targets and recipe library'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? '/assistant' : '/auth?mode=signup')}
                  className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline whitespace-nowrap cursor-pointer"
                >
                  {isAr ? 'فتح المحادثة ←' : 'Open chat →'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                <div className="sm:col-span-7 space-y-2.5">
                  <div className="space-y-2">
                    {assistantPrompts.map((chip, idx) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setAssistantPreviewIdx(idx)}
                        className={`w-full text-start px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium border transition-colors cursor-pointer ${
                          assistantPreviewIdx === idx
                            ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] border-transparent'
                            : 'bg-[#FBF9F4] dark:bg-[#16241B] text-[#1C2921] dark:text-[#EDF4EF] border-[#243D2D]/8 dark:border-white/10 hover:border-[#243D2D]/30'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={assistantPreviewIdx}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className="rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] px-4 py-3 text-xs text-[#243D2D] dark:text-[#A8F0AC] leading-relaxed"
                    >
                      {assistantPrompts[assistantPreviewIdx].reply}
                    </motion.div>
                  </AnimatePresence>
                </div>

                <div className="sm:col-span-5 flex justify-center sm:justify-end">
                  <img
                    src={FOOD_IMAGE_MAP.assistant_robot_3d}
                    width={480}
                    height={480}
                    alt="NutriMind 3D AI Assistant"
                    loading="lazy"
                    decoding="async"
                    className="w-40 h-40 sm:w-44 sm:h-44 object-cover rounded-2xl"
                  />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (assistantDraft.trim()) {
                    savePendingAiPrompt(assistantDraft);
                  }
                  onNavigate(isAuthenticated ? '/assistant' : '/auth?mode=signup');
                }}
                className="flex items-center gap-2 bg-[#FBF9F4] dark:bg-[#16241B] rounded-xl p-1.5 ps-4 border border-[#243D2D]/10 dark:border-white/10"
              >
                <input
                  value={assistantDraft}
                  onChange={(e) => setAssistantDraft(e.target.value)}
                  placeholder={isAr ? 'اسأل عن أي وجبة أو بديل صحي...' : 'Ask anything...'}
                  className="flex-1 min-w-0 bg-transparent text-sm placeholder:text-[#5D6E63] focus:outline-none min-h-[38px]"
                />
                <button
                  type="submit"
                  aria-label={t.assistant.send}
                  className="w-9 h-9 rounded-lg bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* 7-Day Meal Planner Preview */}
            <div className="lg:col-span-5 rounded-3xl bg-[#162D1F] dark:bg-[#112419] text-white border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#A8C98C]">
                  <CalendarDays className="w-4 h-4" />
                  <span>{isAr ? 'السبت إلى الجمعة' : 'Saturday – Friday Planner'}</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-bold leading-snug">
                  {isAr ? 'مخطط وجبات الأسبوع وقائمة المشتريات' : 'Weekly Meal Planner & Grocery List'}
                </h3>
                <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                  {isAr
                    ? 'رتّب الفطور والغداء والعشاء والسناكات والمشروبات على أيام الأسبوع مع تنبيهات التنويع واستخراج قائمة مشتريات مصنفة جاهزة للنسخ.'
                    : 'Organize breakfast, lunch, dinner, snacks, and drinks across all 7 days with smart variety checks and an auto-grouped grocery checklist.'}
                </p>
              </div>

              <div className="space-y-1 border-t border-white/12 pt-4 text-xs">
                {[
                  {
                    day: isAr ? 'السبت' : 'Sat',
                    meal: isAr ? 'شكشوكة بالبيض · كبسة دجاج' : 'Egg Shakshuka · Chicken Kabsa',
                    kcal: '1,680 kcal',
                  },
                  {
                    day: isAr ? 'الأحد' : 'Sun',
                    meal: isAr ? 'شوفان بالتوت · سمك مشوي وكينوا' : 'Berry Oats · Grilled Fish & Quinoa',
                    kcal: '1,740 kcal',
                  },
                  {
                    day: isAr ? 'الإثنين' : 'Mon',
                    meal: isAr ? 'لبنة بالزعتر · مندي دجاج متوازن' : 'Labneh & Zaatar · Chicken Mandi',
                    kcal: '1,710 kcal',
                  },
                ].map((row) => (
                  <div
                    key={row.day}
                    className="flex items-center justify-between gap-2 py-2.5 border-b border-white/10 last:border-b-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[#A8C98C] font-semibold w-12 shrink-0">
                        {row.day}
                      </span>
                      <span className="text-white/90 truncate">{row.meal}</span>
                    </div>
                    <span className="nm-mono text-white/70 shrink-0">{row.kcal}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onNavigate(isAuthenticated ? '/planner' : '/auth?mode=signup')}
                className="min-h-[44px] px-5 rounded-xl bg-white text-[#162D1F] hover:bg-[#F8F6EF] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isAr ? 'افتح مخطط الأسبوع' : 'Open Weekly Planner'}</span>
                <ArrowIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* ==================================================================
            ACT 6 — AUDIENCE, FAQ & SCIENTIFIC SOURCES (#faq, #sources)
           ================================================================== */}
        <section
          id="faq"
          className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 pb-8 space-y-12"
        >
          {/* Editorial Audience Row */}
          <div className="border-y border-[#243D2D]/10 dark:border-white/10 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse divide-[#243D2D]/10 dark:divide-white/10">
            {[
              {
                title: isAr ? 'الرياضيون وبناء العضل' : 'Athletes & Strength',
                desc: isAr
                  ? 'توزيع بروتين يومي محسوب ومؤشرات نشاط بدني.'
                  : 'Protein distribution calibrated to activity levels and workout history.',
              },
              {
                title: isAr ? 'إنقاص أو تثبيت الوزن' : 'Sustainable Weight Goals',
                desc: isAr
                  ? 'عجز أو فائض سعرات آمن بدون حرمان أو أهداف قاسية.'
                  : 'Safe calorie targets paired with flexible consistency tracking.',
              },
              {
                title: isAr ? 'منظمو الوجبات اليومية' : 'Daily Meal Organizers',
                desc: isAr
                  ? 'مخطط أسبوعي كامل وقائمة مشتريات من ٩٠ وصفة.'
                  : 'Saturday-to-Friday planning and categorized grocery lists.',
              },
              {
                title: isAr ? 'الوعي بالملصقات الغذائية' : 'Label-Conscious Shoppers',
                desc: isAr
                  ? 'فحص الباركود والمكونات ومسببات الحساسية بالثواني.'
                  : 'Instant Open Food Facts barcode checks and allergen clarity.',
              },
            ].map((aud) => (
              <div
                key={aud.title}
                className="py-4 sm:py-0 sm:px-6 first:sm:ps-0 last:sm:pe-0 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-[#243D2D] dark:text-[#7BC47F]">
                  <Check className="w-4 h-4 shrink-0" />
                  <h3 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {aud.title}
                  </h3>
                </div>
                <p className="text-xs text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
                  {aud.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* FAQ Accordion (Clean White Surface) */}
            <div className="lg:col-span-7 bg-white dark:bg-[#111B15] rounded-3xl border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-8 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#243D2D]/8 dark:border-white/8">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {isAr ? 'أسئلة شائعة' : 'Frequently Asked Questions'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#526257] dark:text-[#A4B7AA] mt-0.5">
                    {isAr
                      ? 'كل ما يهمك حول الدقة العلمية والتذكيرات والخصوصية.'
                      : 'Clear answers about nutrition science, reminders, and privacy.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/faq')}
                  className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAr ? 'عرض الكل' : 'View all'}
                </button>
              </div>

              <div className="divide-y divide-[#243D2D]/8 dark:divide-white/8">
                {FAQ_ITEMS.slice(0, 4).map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.qEn} className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="w-full py-2 flex items-center justify-between gap-3 text-start text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] cursor-pointer"
                      >
                        <span>{isAr ? item.qAr : item.qEn}</span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-[#243D2D] dark:text-[#7BC47F] transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="pb-2 text-xs sm:text-sm text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
                          {isAr ? item.aAr : item.aEn}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Scientific Sources Ledger (Hairline List — Zero Nested Boxes) */}
            <div
              id="sources"
              className="lg:col-span-5 bg-white dark:bg-[#111B15] rounded-3xl border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-8 space-y-4"
            >
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#243D2D]/8 dark:border-white/8">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {isAr ? 'المصادر العلمية' : 'Scientific Sources'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#526257] dark:text-[#A4B7AA] mt-0.5">
                    {isAr
                      ? 'مراجع دولية موثوقة بدون ادعاءات مبالغ فيها.'
                      : 'Trusted public health & food databases.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/sources')}
                  className="text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAr ? 'كافة المصادر' : 'All 8 sources'}
                </button>
              </div>

              <div className="divide-y divide-[#243D2D]/8 dark:divide-white/8">
                {SCIENTIFIC_SOURCES.slice(0, 6).map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 flex items-center justify-between gap-3 hover:opacity-80 transition-opacity"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#243D2D] dark:text-[#7BC47F] truncate">
                        {src.org}
                      </p>
                      <p className="text-[11px] text-[#526257] dark:text-[#A4B7AA] truncate mt-0.5">
                        {isAr ? src.titleAr : src.titleEn}
                      </p>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#5D6E63] dark:text-[#869B8E] shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        <CommunityExperience />
      </main>

      <Footer3D onNavigate={onNavigate} />

      <RecipeDetailModal
        meal={selectedRecipe}
        onClose={() => setSelectedRecipe(null)}
        adding={loggingRecipe}
        onAddToLog={async (scaledMeal) => {
          if (!isAuthenticated) {
            setSelectedRecipe(null);
            onNavigate('/auth?mode=signup');
            return;
          }
          setLoggingRecipe(true);
          try {
            await apiFetch('/api/meals', {
              method: 'POST',
              body: JSON.stringify({
                logDate: localTodayIso(),
                mealType: scaledMeal.diaryMealType,
                recipeId: scaledMeal.id,
                titleEn: scaledMeal.titleEn,
                titleAr: scaledMeal.titleAr,
                quantityGrams: scaledMeal.servingGrams,
                servingsCount: 1,
                calories: scaledMeal.calories,
                proteinG: scaledMeal.proteinG,
                carbsG: scaledMeal.carbsG,
                fatsG: scaledMeal.fatsG,
                fiberG: scaledMeal.fiberG,
                sugarG: scaledMeal.sugarG,
                imageUrl: scaledMeal.imageUrl || undefined,
                imageKey: scaledMeal.imageKey ?? undefined,
                sourceType: 'library',
              }),
            });
            setSelectedRecipe(null);
            showToast(t.meals.addedSuccess);
          } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Unable to log meal', 'error');
          } finally {
            setLoggingRecipe(false);
          }
        }}
      />

      <EncyclopediaTableModal
        open={encyclopediaOpen}
        onClose={() => setEncyclopediaOpen(false)}
        onSelectMeal={(meal) => {
          setEncyclopediaOpen(false);
          setSelectedRecipe(meal);
        }}
      />
    </div>
  );
}
