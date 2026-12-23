import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  HeartHandshake,
  Mail,
  Moon,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { BrandLogo } from '../components/BrandLogo';
import { Footer } from '../components/Footer';
import { FOOD_IMAGE_MAP } from '../lib/foodVisuals';

export type InfoSlug = '/privacy' | '/terms' | '/guide' | '/about' | '/faq' | '/sources' | '/contact';

export const SCIENTIFIC_SOURCES = [
  {
    org: 'WHO — World Health Organization',
    titleAr: 'إرشادات النظام الغذائي الصحي والتوازن الغذائي',
    titleEn: 'Healthy Diet Fact Sheet & Macronutrient Guidance',
    url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
    scopeAr: 'الدهون والسكريات والألياف والملح والتغذية الوقائية.',
    scopeEn: 'Dietary fat, free sugars, dietary fiber, sodium, and balanced nutrition.',
  },
  {
    org: 'NHS — National Health Service (UK)',
    titleAr: 'دليل تناول الطعام الصحي والترطيب اليومي',
    titleEn: 'Live Well · Eat Well & Hydration Guidelines',
    url: 'https://www.nhs.uk/live-well/eat-well/',
    scopeAr: 'توزيع الطبق الصحي، شرب الماء، والحصص الغذائية المتوازنة.',
    scopeEn: 'Eatwell Guide portions, daily hydration, and practical meal balance.',
  },
  {
    org: 'NICE — National Institute for Health and Care Excellence (NG246)',
    titleAr: 'مؤشر نسبة الخصر إلى الطول (WHtR) للبالغين',
    titleEn: 'NG246 Overweight & Obesity Management (Waist-to-Height Ratio)',
    url: 'https://www.nice.org.uk/guidance/ng246',
    scopeAr: 'تصنيف نسبة الخصر إلى الطول: صحي (<0.50)، مرتفع (0.50–0.59)، مرتفع جدًا (≥0.60).',
    scopeEn: 'Adult WHtR bands: healthy (<0.50), increased (0.50–0.59), high (>=0.60).',
  },
  {
    org: 'CDC — Centers for Disease Control and Prevention',
    titleAr: 'مؤشر كتلة الجسم والوزن الصحي للبالغين',
    titleEn: 'Healthy Weight & Adult BMI Considerations',
    url: 'https://www.cdc.gov/healthy-weight-growth/about/index.html',
    scopeAr: 'التوجيه الصحي للبالغين والفصل بين تقييم البالغين والمراهقين دون ١٨ عامًا.',
    scopeEn: 'Adult BMI framing and separation from under-18 pediatric growth charts.',
  },
  {
    org: 'NIDDK — National Institutes of Health',
    titleAr: 'مخطط وزن الجسم وتقدير احتياج الطاقة',
    titleEn: 'NIDDK Body Weight Planner & Energy Balance Science',
    url: 'https://www.niddk.nih.gov/bwp',
    scopeAr: 'ديناميكية السعرات اليومية وتغيّر الوزن الواقعي مع الوقت.',
    scopeEn: 'Caloric energy balance modeling and sustainable weight-change expectations.',
  },
  {
    org: 'Academy of Nutrition and Dietetics',
    titleAr: 'التغذية المبنية على الأدلة وتنظيم الوجبات',
    titleEn: 'Evidence-Based Nutrition Practice & Meal Planning',
    url: 'https://www.eatright.org/',
    scopeAr: 'تغذية الرياضيين، تنظيم الوجبات، وقراءة الملصقات الغذائية.',
    scopeEn: 'Sports nutrition, balanced meal planning, and label literacy.',
  },
  {
    org: 'USDA FoodData Central',
    titleAr: 'قاعدة بيانات العناصر الغذائية للأطعمة',
    titleEn: 'USDA FoodData Central Reference Composition',
    url: 'https://fdc.nal.usda.gov/',
    scopeAr: 'القيم المرجعية للسعرات والبروتين والكربوهيدرات والدهون والألياف.',
    scopeEn: 'Reference calorie, protein, carbohydrate, fat, and fiber values per 100g.',
  },
  {
    org: 'SFDA — Saudi Food and Drug Authority',
    titleAr: 'الهيئة العامة للغذاء والدواء · البطاقة الغذائية والإرشادات',
    titleEn: 'Saudi Food & Drug Authority — Nutrition Labeling & Guidance',
    url: 'https://www.sfda.gov.sa/',
    scopeAr: 'إرشادات البطاقة الغذائية، السعرات، ومسببات الحساسية للمنتجات المحلية.',
    scopeEn: 'Regional nutrition labeling, calorie transparency, and allergen guidance.',
  },
  {
    org: 'Open Food Facts',
    titleAr: 'قاعدة البيانات المفتوحة للمنتجات المعبأة والباركود',
    titleEn: 'Open Food Facts Packaged Product & Barcode Registry',
    url: 'https://world.openfoodfacts.org/',
    scopeAr: 'استرجاع بيانات المنتجات المعبأة، المكونات، ومسببات الحساسية بالباركود.',
    scopeEn: 'Live barcode product lookup, ingredient lists, and allergen metadata.',
  },
];

export const FAQ_ITEMS = [
  {
    qAr: 'ما هي NutriMind؟',
    qEn: 'What is NutriMind?',
    aAr: 'NutriMind مشروع تقني تجريبي وتعليمي يساعد على تنظيم الوجبات واستكشاف البيانات الغذائية من خلال أدوات رقمية وتقنيات الذكاء الاصطناعي.',
    aEn: 'NutriMind is an experimental and educational digital project designed to help organize meals and explore nutrition data using modern web tools and AI technologies.',
  },
  {
    qAr: 'هل NutriMind منصة طبية؟',
    qEn: 'Is NutriMind a medical platform?',
    aAr: 'لا. المنصة ليست أداة تشخيص أو علاج طبي، ولا تغني عن استشارة الطبيب أو أخصائي التغذية المؤهل، خصوصًا لمن لديهم حالات صحية أو احتياجات غذائية خاصة.',
    aEn: 'No. NutriMind is not a medical diagnostic or treatment tool and does not replace advice from a qualified physician or registered dietitian, especially for medical conditions or specialized dietary needs.',
  },
  {
    qAr: 'كيف يتم حساب احتياجي اليومي من السعرات؟',
    qEn: 'How are daily calorie needs estimated?',
    aAr: 'تعتمد التقديرات على البيانات التي يدخلها المستخدم مثل العمر والطول والوزن ومستوى النشاط والهدف الغذائي، باستخدام معادلة Mifflin-St Jeor لتقدير معدل الأيض الأساسي (BMR) وضربه في معامل النشاط لتقدير الاحتياج اليومي للطاقة (TDEE). وللمستخدمين دون ١٨ عامًا تُوقف تلقائيًا أهداف عجز السعرات الخاصة بالبالغين.',
    aEn: 'Estimates use the details you enter—age, height, weight, activity level, and goal—applying the Mifflin-St Jeor equation for Basal Metabolic Rate (BMR) multiplied by an activity factor for Total Daily Energy Expenditure (TDEE). Adult calorie-deficit targets are automatically paused for users under 18.',
  },
  {
    qAr: 'هل نتائج السعرات والعناصر الغذائية دقيقة 100%؟',
    qEn: 'Are calorie and nutrient values 100% exact?',
    aAr: 'لا. النتائج تقديرية وقد تختلف بحسب دقة البيانات المدخلة ومصدر المعلومات الغذائية وطريقة تحضير الطعام وحجم الحصة. يُنصح بمراجعة القيم قبل الاعتماد عليها.',
    aEn: 'No. All values are estimates and may vary based on user inputs, reference database sources, preparation methods, and portion sizes. Please review figures before relying on them.',
  },
  {
    qAr: 'كيف يعمل تحليل الطعام بالذكاء الاصطناعي؟',
    qEn: 'How does AI food photo analysis work?',
    aAr: 'عند رفع صورة وجبة، تُرسل عبر خادم المنصة إلى خدمة Google Gemini API للتعرف على الطعام وتقدير المكونات والقيم الغذائية المحتملة، مع مطابقة مرجعية عند توفرها. تعتمد النتائج على وضوح الصورة ومكونات الطبق وتبقى تقديرات أولية قابلة للتعديل.',
    aEn: 'When you upload a meal photo, it is sent through the backend to the Google Gemini API to identify the dish and estimate probable ingredients and nutrition, cross-checked against catalog records where available. Results depend on image clarity and remain editable estimates.',
  },
  {
    qAr: 'هل يمكن أن يتعرف النظام على جميع الأطعمة؟',
    qEn: 'Can the system recognize every food item?',
    aAr: 'ليس بالضرورة. قد لا يتعرف النظام على بعض الأطعمة أو المكونات غير الظاهرة أو طرق الطهي والزيوت المضافة، وقد يقدم تقديرات غير مكتملة. يُنصح دائمًا بمراجعة النتيجة وتعديلها عند الحاجة.',
    aEn: 'Not necessarily. Some dishes, hidden ingredients, cooking oils, or preparation methods may not be recognized accurately and estimates can be incomplete. Always review and adjust results as needed.',
  },
  {
    qAr: 'كيف يعمل ماسح الباركود؟',
    qEn: 'How does the barcode scanner work?',
    aAr: 'تتيح الأداة قراءة باركود المنتجات المعبأة عبر الكاميرا أو رفع صورة باركود أو إدخال الرقم يدويًا، ثم البحث عن بيانات المنتج في قاعدة Open Food Facts المفتوحة. وتعتمد النتائج على توفر المنتج وصحة بياناته في المصدر.',
    aEn: 'The scanner reads packaged food barcodes via live camera, uploaded barcode image, or manual entry, then queries the Open Food Facts registry. Results depend on product availability and source data accuracy.',
  },
  {
    qAr: 'ماذا أفعل إذا لم يظهر المنتج عند مسح الباركود؟',
    qEn: 'What if a scanned product is not found?',
    aAr: 'يمكنك استخدام البحث بالاسم عن المنتجات، أو إدخال القيم الغذائية للمنتج يدويًا من الملصق الغذائي وحفظه للاستخدام لاحقًا دون اختلاق أي أرقام.',
    aEn: 'You can search for products by name or manually enter the nutrition facts from the product label and save it for later use—no nutrition figures are fabricated.',
  },
  {
    qAr: 'هل يمكن تعديل خطة الوجبات؟',
    qEn: 'Can I customize my meal plan?',
    aAr: 'نعم. يدعم مخطط الوجبات الوضع اليدوي والوضع الذكي (ليوم أو ٧ أيام أو ٣٠ يومًا)، مع إمكانية إضافة وجبات، استبدال وجبة محددة، تثبيت وجبة أو إلغاء تثبيتها لحفظها عند إعادة التوليد، نسخ يوم كامل، حذف الوجبات، أو تسجيلها في السجل اليومي.',
    aEn: 'Yes. The meal planner supports manual and smart generation modes (1, 7, or 30 days). You can add meals, replace a single slot, lock or unlock meals to keep them during regeneration, copy a day, delete items, or log planned meals to your diary.',
  },
  {
    qAr: 'هل تمنع المنصة تكرار الوجبات؟',
    qEn: 'Does NutriMind prevent duplicate meals?',
    aAr: 'تعمل المنصة على تنويع الوجبات وتدوير مصادر البروتين قدر الإمكان وفق الإعدادات والتفضيلات والحساسيات المدخلة، لكن لا يُعد منع التكرار مضمونًا في جميع الحالات، خصوصًا في الخطط الطويلة أو عند ضيق الخيارات المتاحة.',
    aEn: 'The planner rotates meals and protein sources based on your preferences and allergies, but avoiding repetition cannot be guaranteed in every case—especially for longer plans or narrow dietary filters.',
  },
  {
    qAr: 'هل يمكن استخدام المنصة على الجوال والكمبيوتر؟',
    qEn: 'Does NutriMind work on mobile and desktop?',
    aAr: 'يمكن استخدام المنصة عبر المتصفح على الأجهزة التي يدعمها التصميم الحالي. قد تختلف بعض الوظائف مثل تشغيل الكاميرا أو إشعارات المتصفح بحسب نوع الجهاز والمتصفح والأذونات الممنوحة، ولا تزال تجربة الكاميرا والإشعارات على الأجهزة الفعلية بحاجة إلى اختبار ميداني مستقل.',
    aEn: 'NutriMind runs in modern browsers on mobile and desktop layouts. Features such as live camera scanning and browser alerts depend on device, browser, and granted permissions; real physical-device camera and push delivery testing remains pending.',
  },
  {
    qAr: 'هل بياناتي الشخصية والغذائية خاصة؟',
    qEn: 'Are my personal and nutrition records private?',
    aAr: 'تُربط السجلات بحساب المستخدم وتُفصل بين الحسابات وفق بنية قاعدة البيانات الحالية. ومع ذلك، تعتمد بعض الميزات على خدمات خارجية لمعالجة البيانات (مثل Google Gemini API لتحليل الصور والمساعد الذكي، وOpen Food Facts للباركود، وFirebase للمصادقة الاختيارية عبر Google). يُنصح بمراجعة سياسة الخصوصية قبل إدخال بيانات حساسة.',
    aEn: 'Account records are scoped to your user account in the database. Certain features rely on external services—such as the Google Gemini API for AI features, Open Food Facts for barcodes, and Firebase Authentication for optional Google sign-in. Please review the Privacy Policy before entering sensitive information.',
  },
  {
    qAr: 'هل ترسل المنصة رسائل بريد إلكتروني أو تذكيرات؟',
    qEn: 'Does NutriMind send emails or reminders?',
    aAr: 'تتوفر التذكيرات الداخلية داخل المنصة، كما تتوفر إعدادات اختيارية لإشعارات المتصفح (Web Push) عند منح الإذن، لكن وصول إشعارات المتصفح بعد إغلاق التطبيق لم يُتحقق منه على أجهزة فعلية بعد. أما رسائل البريد التسويقية والاختيارية والتذكيرات البريدية فهي معطلة حاليًا، ووصول رسائل أمان الحساب عبر البريد الخارجي غير مؤكد في بيئة الاختبار الحالية حتى استكمال إعداد مزود SMTP إنتاجي.',
    aEn: 'In-app reminders are available, and optional browser push alerts (Web Push) can be enabled with permission, though closed-browser delivery on physical devices has not yet been independently verified. Optional/marketing and reminder emails are currently disabled, and external inbox delivery for account-security emails is not yet verified in this preview environment pending production SMTP configuration.',
  },
  {
    qAr: 'هل يمكنني حذف حسابي أو تصدير بياناتي؟',
    qEn: 'Can I export my data or delete my account?',
    aAr: 'نعم. من صفحة الملف الشخصي والإعدادات يمكنك تنزيل نسخة JSON تشمل بياناتك الأساسية (الحساب، الملف الغذائي، الأهداف، الوجبات، الماء، الخطط، الوزن، النشاط، القياسات، العادات، وتفضيلات الإشعارات)، ولا تشمل حاليًا سجل تحليلات الذكاء الاصطناعي أو سجل المسح أو المفضلة أو اشتراكات Push أو الوصفات المخصصة. كما يتوفر خيار حذف الحساب للحسابات العادية (مع استثناء حساب الإدارة الرئيسي)، ولا يشمل هذا الوعد ضمان الحذف من أي نسخ احتياطية خارجية أو لدى مزودي الخدمات الخارجيين.',
    aEn: 'Yes. From Profile & Settings you can download a JSON export covering core records (account, profile, goals, meals, water, plans, weight, activity, body measurements, habits, and notification preferences); it does not currently include AI analyses, scan history, favorites, push subscriptions, or custom recipes. Self-service account deletion is available for standard accounts (the primary admin account is protected), without guaranteeing removal from external backups or third-party providers.',
  },
  {
    qAr: 'هل NutriMind مشروع نهائي؟',
    qEn: 'Is NutriMind a finished commercial product?',
    aAr: 'لا. NutriMind مشروع تجريبي وتعليمي قيد التطوير، وقد تُضاف ميزات جديدة أو تُعدّل أو تتوقف بعض الوظائف خلال مراحل الاختبار والتطوير.',
    aEn: 'No. NutriMind is an experimental and educational project under active development. Features may be added, modified, or discontinued during testing and iteration.',
  },
];

const DOC_CONTENT = {
  ar: {
    '/privacy': {
      title: 'سياسة الخصوصية',
      updated: 'آخر تحديث: ديسمبر ٢٠٢٦ · نسخة تجريبية قيد التطوير',
      sections: [
        {
          heading: '1. مقدمة',
          body: 'توضح هذه السياسة كيفية تعامل NutriMind مع المعلومات التي قد يتم جمعها أو معالجتها عند استخدام المنصة.\nنظرًا لأن المشروع لا يزال في مرحلة التجربة والتطوير، فقد تتغير بعض الوظائف وآليات معالجة البيانات مع تقدم العمل.',
        },
        {
          heading: '2. المعلومات التي قد تتم معالجتها',
          body: 'تعتمد المعلومات المعالجة على الميزات التي تستخدمها فعليًا، وتشمل:\n• معلومات الحساب وتسجيل الدخول (البريد الإلكتروني، اسم العرض، كلمة مرور مجزأة عبر scrypt أو معرّف وصورة الحساب عند اختيار تسجيل الدخول عبر Google).\n• البيانات التي تدخلها لإنشاء ملفك الغذائي: العمر، الجنس لأغراض حساب الأيض، الطول، الوزن الحالي والمستهدف، مستوى النشاط، الهدف الغذائي، التفضيلات، والحساسيات الغذائية.\n• السجلات التي تضيفها: الوجبات اليومية، استهلاك الماء، خطط الوجبات، قراءات الوزن، النشاط البدني، قياسات الجسم، العادات، وتفضيلات التذكيرات.\n• الصور التي ترفعها لتحليل الطعام بالذكاء الاصطناعي، وملخصات التحليل النصية والرقمية الناتجة عنها.\n• بيانات الباركود والمنتجات التي تبحث عنها أو تضيفها يدويًا.\n• رسائل نموذج التواصل، وبيانات اشتراك إشعارات المتصفح (Web Push) فقط إذا فعّلتها.\n• المعلومات التقنية الضرورية لتشغيل المنصة وحمايتها من الإساءة (مثل ملف تعريف ارتباط الجلسة وعنوان IP مؤقتًا في الذاكرة لتحديد معدل الطلبات).',
        },
        {
          heading: '3. كيف تُستخدم المعلومات؟',
          body: 'قد تُستخدم المعلومات التي يقدمها المستخدم من أجل:\n• تشغيل الميزات الأساسية للمنصة.\n• إنشاء تقديرات غذائية وخطط وجبات.\n• حفظ البيانات المرتبطة بالحساب عند توفر هذه الوظيفة.\n• تحليل صور الطعام عند استخدام الميزة.\n• البحث عن معلومات المنتجات الغذائية.\n• تحسين تجربة الاستخدام واختبار وظائف المشروع.',
        },
        {
          heading: '4. معالجة الصور والذكاء الاصطناعي',
          body: 'عند رفع صورة وجبة لتحليلها، يُرسل محتوى الصورة عبر خادم المنصة إلى واجهة Google Gemini API لمعالجتها وتقدير المكونات والقيم الغذائية المحتملة. تحفظ قاعدة بيانات NutriMind نتيجة التحليل النصية والرقمية (مثل اسم الطبق والتقديرات الغذائية) وليس ملف الصورة الخام نفسه.\nنظرًا لأن المعالجة تتم عبر مزود خدمة خارجي (Google Gemini)، لا تتحكم NutriMind في سياسات الاحتفاظ أو المعالجة الداخلية لدى ذلك المزود، ولا تدّعي أن المزود يحذف الصور فورًا أو لا يحتفظ بها. يُنصح بعدم رفع صور تتضمن أشخاصًا أو معلومات خاصة أو مستندات حساسة.',
        },
        {
          heading: '5. مشاركة البيانات مع الخدمات الخارجية',
          body: 'تعتمد بعض ميزات NutriMind على خدمات خارجية متصلة فعليًا في الكود، وذلك للأغراض الموضحة أدناه:\n• Google Gemini API: لتحليل صور الطعام، وتشغيل المساعد الغذائي الذكي، واقتراح الوصفات.\n• Open Food Facts: للبحث عن بيانات المنتجات المعبأة ومعلوماتها بالباركود أو الاسم.\n• Firebase Authentication: فقط عند اختيار المستخدم تسجيل الدخول باستخدام حساب Google.\n• مزود البريد الإلكتروني (SMTP): عند تهيئته لإرسال رسائل أمان الحساب (رسائل البريد التسويقية والاختيارية معطلة حاليًا).\n• خدمة إشعارات المتصفح (Web Push): فقط إذا وافق المستخدم صراحةً على تفعيل تنبيهات الجهاز.\n• بنية قاعدة البيانات (PostgreSQL) والاستضافة المشغلة للمنصة.',
        },
        {
          heading: '6. تخزين البيانات وحمايتها',
          body: 'تستخدم NutriMind البنية التقنية المتاحة لتشغيل المنصة وإدارة البيانات المرتبطة بها.\nيتم العمل على حماية المعلومات من الوصول أو الاستخدام غير المصرح به، إلا أنه لا يمكن ضمان أمان مطلق لأي نظام تقني.',
        },
        {
          heading: '7. الاحتفاظ بالبيانات وحذفها',
          body: 'تُحفظ البيانات المرتبطة بالحساب داخل قاعدة البيانات طالما استمر وجود الحساب أو إلى حين حذف السجل أو الحساب. لا توجد مدة احتفاظ تلقائية محددة أو موثقة قانونيًا في هذه المرحلة التجريبية.\nيتوفر خيار حذف الحساب للحسابات العادية من صفحة الملف الشخصي والإعدادات، ويؤدي إلى حذف سجل المستخدم والسجلات المرتبطة به في قاعدة البيانات وفق العلاقات المفعّلة (مع استثناء حساب الإدارة الرئيسي). لا يشمل ذلك أي ضمان بالحذف الفوري من النسخ الاحتياطية الخارجية أو من أنظمة مزودي الخدمات الخارجيين.',
        },
        {
          heading: '8. حقوق المستخدم',
          body: 'استنادًا إلى الإمكانيات الفعلية المتاحة حاليًا في المنصة، يمكنك تعديل بيانات ملفك وسجلاتك الغذائية، وتنزيل نسخة JSON تشمل البيانات الأساسية (الحساب، الملف، الأهداف، الوجبات، الماء، الخطط، الوزن، النشاط، القياسات، العادات، وتفضيلات الإشعارات)، وحذف حسابك العادي من الإعدادات. لا يشمل ملف التصدير الحالي سجل تحليلات الذكاء الاصطناعي أو سجل المسح أو الوصفات المفضلة أو الوصفات المخصصة أو اشتراكات Push.\nيُراعى في صياغة هذه المبادئ الوعي بمتطلبات حماية البيانات الشخصية بما فيها نظام حماية البيانات الشخصية في المملكة العربية السعودية ولوائحه، إلا أن هذا المشروع التجريبي لا يدّعي التوافق القانوني الكامل أو الاعتماد الرسمي دون مراجعة قانونية مختصة.',
        },
        {
          heading: '9. ملفات تعريف الارتباط والتقنيات المشابهة',
          body: 'تستخدم المنصة ملف تعريف ارتباط جلسة أساسيًا واحدًا (nm_session) من نوع HttpOnly للحفاظ على تسجيل الدخول بأمان (مع تفعيل Secure وSameSite=None وPartitioned عبر HTTPS).\nكما تستخدم التخزين المحلي في المتصفح (localStorage) فقط لحفظ تفضيلات واجهة غير حساسة مثل اللغة (عربي/إنجليزي)، الوضع الليلي أو الفاتح، تفضيل صوت التنبيهات، ومسودات الحاسبة والمساعد وقائمة المشتريات. لا يتم تخزين رمز المصادقة داخل localStorage.',
        },
        {
          heading: '10. تحديث سياسة الخصوصية',
          body: 'قد يتم تحديث هذه السياسة عند تطوير المنصة أو تغيير طريقة معالجة البيانات. وسيتم نشر النسخة المحدثة في هذه الصفحة.',
        },
      ],
    },
    '/terms': {
      title: 'شروط الاستخدام',
      updated: 'آخر تحديث: ديسمبر ٢٠٢٦ · نسخة تجريبية قيد التطوير',
      sections: [
        {
          heading: '1. مقدمة',
          body: 'مرحبًا بك في NutriMind.\nNutriMind مشروع تقني تجريبي وتعليمي قيد التطوير، يهدف إلى تقديم تجربة رقمية تساعد على تنظيم الوجبات واستكشاف البيانات الغذائية باستخدام التقنيات الحديثة والذكاء الاصطناعي.\nباستخدامك للمنصة، فإنك تقر باطلاعك على هذه الشروط وفهمك لطبيعة المشروع التجريبية.',
        },
        {
          heading: '2. طبيعة الخدمة',
          body: 'تُقدَّم NutriMind لأغراض التجربة والتطوير والتعلم. وقد تتضمن بعض الميزات أو النتائج أو الأدوات وظائف تجريبية قابلة للتعديل أو التحسين أو الإيقاف.\nلا يُضمن استمرار توفر جميع الميزات أو عملها دون انقطاع خلال مرحلة التطوير.',
        },
        {
          heading: '3. إخلاء المسؤولية الطبية',
          body: 'المعلومات والتقديرات الغذائية التي تقدمها NutriMind مخصصة للتوعية والتنظيم الغذائي العام، ولا تُعد تشخيصًا طبيًا أو علاجًا أو توصية طبية متخصصة.\nلا تغني نتائج المنصة عن استشارة طبيب أو أخصائي تغذية مؤهل، خصوصًا عند وجود حالات صحية أو احتياجات غذائية خاصة.\nلا تعتمد على تقديرات السعرات أو العناصر الغذائية أو تحليل صور الطعام لاتخاذ قرارات طبية.',
        },
        {
          heading: '4. دقة البيانات والنتائج',
          body: 'قد تختلف دقة المعلومات الغذائية والتقديرات الناتجة عن أدوات المنصة بحسب البيانات المدخلة ومصادر المعلومات ومدى وضوح الصور وتوفر بيانات المنتجات.\nقد لا تتعرف أدوات الذكاء الاصطناعي على جميع مكونات الطعام أو الكميات بصورة صحيحة.\nينبغي مراجعة النتائج والتحقق منها قبل الاعتماد عليها.',
        },
        {
          heading: '5. مسؤولية المستخدم',
          body: 'يلتزم المستخدم بإدخال معلومات صحيحة عند استخدام المنصة، والمحافظة على بيانات تسجيل الدخول الخاصة به، وعدم استخدام المنصة بطريقة تضر بها أو تعطل وظائفها أو تؤثر في تجربة المستخدمين الآخرين.',
        },
        {
          heading: '6. الاستخدام المقبول',
          body: 'يُمنع استخدام المنصة في أي نشاط غير قانوني، أو محاولة الوصول غير المصرح به إلى الأنظمة أو البيانات، أو استغلال الثغرات، أو تعطيل الخدمات، أو إساءة استخدام الأدوات المتاحة.',
        },
        {
          heading: '7. التعديلات والتطوير',
          body: 'نظرًا لأن NutriMind مشروع قيد التطوير، فقد يتم تحديث المحتوى أو الميزات أو آليات العمل من وقت لآخر بهدف تحسين التجربة.',
        },
        {
          heading: '8. حدود المسؤولية',
          body: 'تُقدَّم هذه النسخة التجريبية كما هي لأغراض التعلم والاختبار دون ضمانات صريحة أو ضمنية بشأن الدقة التامة أو التوفر المستمر أو الملاءمة لغرض طبي أو تجاري محدد. وبقدر ما يسمح به النظام المعمول به، يتحمل المستخدم مسؤولية مراجعة النتائج قبل الاعتماد عليها أو اتخاذ أي قرار بناءً عليها.',
        },
        {
          heading: '9. التواصل',
          body: 'لا يتضمن المشروع حاليًا بريدًا إلكترونيًا رسميًا معتمدًا أو عنوانًا تجاريًا مسجلًا. ويمكن إرسال الملاحظات عبر نموذج التواصل داخل المنصة عند توفره، مع العلم بأن إشعارات البريد الخارجي غير مؤكدة في بيئة الاختبار الحالية.',
        },
      ],
    },
    '/guide': {
      title: 'دليل التغذية السريع',
      updated: 'أساسيات متوازنة لكل يوم · ٢٠٢٦',
      sections: [
        {
          heading: 'فهم السعرات الحرارية وتوازن الطاقة',
          body: 'يعتمد احتياجك اليومي على معدل الأيض الأساسي ومستوى نشاطك البدني. عجز معتدل بمقدار ٣٠٠–٥٠٠ سعرة يوميًا يدعم خسارة الوزن تدريجيًا للبالغين دون إرهاق، بينما يدعم الفائض المعتدل مع تمارين المقاومة بناء الكتلة العضلية.',
        },
        {
          heading: 'توزيع البروتين والكربوهيدرات والدهون',
          body: 'يساعد البروتين الكافي على الشبع وحماية العضلات. الكربوهيدرات المعقدة تمدك بالطاقة والألياف، والدهون الصحية تدعم الهرمونات وامتصاص الفيتامينات.',
        },
        {
          heading: 'قراءة ملصقات المنتجات الغذائية',
          body: 'انتبه دائمًا للفرق بين القيم الغذائية لكل ١٠٠ جم والقيم لكل حصة واحدة (Serving)، وتحقق من الألياف والسكريات المضافة ومسببات الحساسية.',
        },
      ],
    },
  },
  en: {
    '/privacy': {
      title: 'Privacy Policy',
      updated: 'Last updated: December 2026 · Experimental version in development',
      sections: [
        {
          heading: '1. Introduction',
          body: 'This policy explains how NutriMind handles information that may be collected or processed when you use the platform.\nBecause the project is still experimental and under development, some features and data-handling mechanisms may evolve over time.',
        },
        {
          heading: '2. Information That May Be Processed',
          body: 'Depending on the features you actually use, information may include:\n• Account and sign-in details (email, display name, scrypt-hashed password, or optional Google account identifier and photo URL).\n• Profile details entered for nutrition estimates: age, sex for metabolic equation calculation, height, current and target weight, activity level, goal, preferences, and allergies.\n• Records you log: meals, water intake, meal plans, weight entries, activity logs, body measurements, habits, and reminder preferences.\n• Food photos uploaded for AI estimation and the resulting text/numeric analysis summaries.\n• Barcode queries and packaged product details you search or enter manually.\n• Contact form messages, and browser push subscription metadata only if you opt in.\n• Essential technical data required to operate and protect the platform (such as the session cookie and temporary in-memory IP keys for rate limiting).',
        },
        {
          heading: '3. How Information May Be Used',
          body: 'User-provided information may be used to:\n• Operate core platform features.\n• Generate nutrition estimates and meal plans.\n• Save data associated with your account where available.\n• Analyze food photos when you use that feature.\n• Look up packaged food information.\n• Improve usability and test project features.',
        },
        {
          heading: '4. Food Photo & AI Processing',
          body: 'When you upload a meal photo for analysis, the image payload is sent through the backend to the Google Gemini API to identify the dish and estimate probable ingredients and nutrition. NutriMind stores the resulting text/numeric summary—not the raw uploaded image file.\nBecause processing occurs via an external provider (Google Gemini), NutriMind does not control that provider’s internal retention or processing policies and does not claim immediate deletion or zero retention by the provider. Avoid uploading photos containing people, private items, or sensitive documents.',
        },
        {
          heading: '5. External Services Used',
          body: 'Certain features rely on external services actually integrated in the codebase:\n• Google Gemini API: food photo estimation, AI nutrition assistant, and recipe generation.\n• Open Food Facts: packaged food lookup by barcode or name.\n• Firebase Authentication: only when you choose optional Google sign-in.\n• SMTP mail server: when configured for account-security emails (optional/marketing emails are currently disabled).\n• Web Push browser service: only if you explicitly enable device alerts.\n• PostgreSQL database and hosting infrastructure powering the app.',
        },
        {
          heading: '6. Data Storage & Security',
          body: 'NutriMind uses the available technical infrastructure to operate the platform and manage associated data.\nReasonable effort is made to help protect information from unauthorized access or misuse; however, absolute security cannot be guaranteed for any technical system.',
        },
        {
          heading: '7. Data Retention & Deletion',
          body: 'Account-related data remains in the database while the account exists or until a record or account is deleted. No legally formalized automatic retention period is defined during this experimental phase.\nStandard accounts can trigger self-service account deletion from Profile & Settings, deleting the user record and cascading database rows (the primary admin account is protected). This does not guarantee immediate removal from external backups or third-party service providers.',
        },
        {
          heading: '8. User Rights',
          body: 'Based on currently implemented features, you can edit your profile and nutrition logs, download a JSON export of core records (account, profile, goals, meals, water, plans, weight, activity, body measurements, habits, and notification preferences), and delete a standard account from Settings. The current JSON export does not include AI analyses, scan history, favorites, custom recipes, or push subscriptions.\nThis policy is written with awareness of personal data protection principles—including the Saudi Personal Data Protection Law (PDPL) and its regulations—without claiming full legal compliance or official certification absent specialized legal review.',
        },
        {
          heading: '9. Cookies & Similar Technologies',
          body: 'NutriMind uses one essential HttpOnly session cookie (nm_session) to maintain authenticated sessions (with Secure, SameSite=None, and Partitioned flags on HTTPS).\nBrowser localStorage is used strictly for non-sensitive preferences and drafts (language, theme, optional sound toggle, calculator/AI drafts, and grocery checklist). Auth tokens are never stored in localStorage.',
        },
        {
          heading: '10. Policy Updates',
          body: 'This policy may be updated as the platform evolves or as data-handling practices change. The updated version will be posted on this page.',
        },
      ],
    },
    '/terms': {
      title: 'Terms of Service',
      updated: 'Last updated: December 2026 · Experimental version in development',
      sections: [
        {
          heading: '1. Introduction',
          body: 'Welcome to NutriMind.\nNutriMind is an experimental and educational digital project under development, aimed at helping users organize meals and explore nutrition data using modern technology and AI.\nBy using the platform, you acknowledge that you have read these terms and understand the project’s experimental nature.',
        },
        {
          heading: '2. Nature of the Service',
          body: 'NutriMind is provided for experimentation, development, and learning. Some features, outputs, or tools may be experimental and subject to modification, improvement, or discontinuation.\nUninterrupted availability of all features is not guaranteed during development.',
        },
        {
          heading: '3. Medical Disclaimer',
          body: 'Information and nutrition estimates provided by NutriMind are for general awareness and meal organization only and do not constitute medical diagnosis, treatment, or professional clinical advice.\nPlatform outputs do not replace consultation with a qualified physician or registered dietitian, especially if you have medical conditions or special dietary needs.\nDo not rely on calorie/macro estimates or food photo analysis to make medical decisions.',
        },
        {
          heading: '4. Data & Output Accuracy',
          body: 'The accuracy of nutrition data and estimates may vary depending on user inputs, source databases, image clarity, and product data availability.\nAI tools may fail to recognize all ingredients or portion sizes accurately.\nAlways review and verify outputs before relying on them.',
        },
        {
          heading: '5. User Responsibility',
          body: 'Users are responsible for providing accurate inputs, safeguarding their sign-in credentials, and avoiding use that harms the platform, disrupts its operation, or negatively affects other users.',
        },
        {
          heading: '6. Acceptable Use',
          body: 'Using the platform for unlawful activity, attempting unauthorized access to systems or data, exploiting vulnerabilities, disrupting services, or abusing available tools is strictly prohibited.',
        },
        {
          heading: '7. Updates & Development',
          body: 'Because NutriMind is under active development, content, features, and workflows may be updated from time to time to improve the experience.',
        },
        {
          heading: '8. Limitation of Liability',
          body: 'This experimental build is provided as-is for learning and testing, without express or implied warranties of complete accuracy, uninterrupted availability, or fitness for a specific medical or commercial purpose. To the extent permitted by applicable law, users remain responsible for reviewing outputs before relying on them.',
        },
        {
          heading: '9. Contact',
          body: 'This project does not currently list a verified official support email or registered corporate address. Feedback may be submitted through the in-platform contact form when available; external email notifications are not guaranteed in the current test environment.',
        },
      ],
    },
    '/guide': {
      title: 'Practical Nutrition Guide',
      updated: 'Balanced daily fundamentals · 2026',
      sections: [
        {
          heading: 'Understanding Calories & Energy Balance',
          body: 'Your daily target reflects your Basal Metabolic Rate plus activity level. For adults, a moderate 300–500 kcal deficit supports sustainable fat loss, while a modest surplus paired with strength training supports muscle gain.',
        },
        {
          heading: 'Balancing Protein, Carbs & Fats',
          body: 'Adequate protein supports satiety and muscle recovery; complex carbohydrates fuel daily training and focus; healthy fats support hormone health and vitamin absorption.',
        },
        {
          heading: 'Reading Packaged Food Labels',
          body: 'Always distinguish between per-100g values and per-serving values, and inspect fiber, added sugars, and allergens.',
        },
      ],
    },
  },
} as const;

export function LegalAndInfoPage({
  slug,
  onNavigate,
}: {
  slug: InfoSlug;
  onNavigate: (path: string) => void;
}) {
  const { lang, setLang, theme, toggleTheme, t, isAuthenticated, dbUser, showToast } = useApp();
  const isAr = lang === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [contactName, setContactName] = useState(dbUser?.displayName || '');
  const [contactEmail, setContactEmail] = useState(dbUser?.email || '');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [sendingContact, setSendingContact] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactDeliveryStatus, setContactDeliveryStatus] = useState<'sent' | 'preview' | 'failed' | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  useEffect(() => {
    if (dbUser?.displayName) {
      setContactName((prev) => prev || dbUser.displayName);
    }
    if (dbUser?.email) {
      setContactEmail((prev) => prev || dbUser.email);
    }
  }, [dbUser?.displayName, dbUser?.email]);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSent(false);
    setContactDeliveryStatus(null);
    setSendingContact(true);
    try {
      const resp = await apiFetch<{
        ok: boolean;
        id: number;
        emailDelivery?: { status?: 'sent' | 'preview' | 'failed' };
      }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          subject: contactSubject.trim(),
          message: contactMessage.trim(),
        }),
      });
      const deliveryStatus = resp.emailDelivery?.status ?? 'preview';
      setContactSent(true);
      setContactDeliveryStatus(deliveryStatus);
      setContactSubject('');
      setContactMessage('');
      showToast(t.contact.sentSuccess, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.contact.sendFailed;
      setContactError(msg);
      showToast(msg, 'error');
    } finally {
      setSendingContact(false);
    }
  };

  const renderHeader = () => (
    <header className="sticky top-0 z-30 border-b border-[#1C2921]/8 dark:border-white/10 bg-[#F8F6EF]/90 dark:bg-[#09100C]/90 backdrop-blur-xl">
      <div className="max-w-[1340px] w-full mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-[68px] flex items-center justify-between gap-2">
        <button type="button" onClick={() => onNavigate('/')} className="cursor-pointer shrink-0">
          <BrandLogo size="sm" className="sm:hidden" />
          <BrandLogo className="hidden sm:inline-flex" />
        </button>

        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#4F5F54] dark:text-[#A4B7AA]">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer"
          >
            {isAr ? 'الرئيسية' : 'Home'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/guide')}
            className={`hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer ${
              slug === '/guide' ? 'text-[#243D2D] dark:text-[#7BC47F] font-semibold' : ''
            }`}
          >
            {t.footer.guide}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/sources')}
            className={`hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer ${
              slug === '/sources' ? 'text-[#243D2D] dark:text-[#7BC47F] font-semibold' : ''
            }`}
          >
            {isAr ? 'المصادر العلمية' : 'Sources'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/faq')}
            className={`hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer ${
              slug === '/faq' ? 'text-[#243D2D] dark:text-[#7BC47F] font-semibold' : ''
            }`}
          >
            {isAr ? 'الأسئلة الشائعة' : 'FAQ'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/about')}
            className={`hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer ${
              slug === '/about' ? 'text-[#243D2D] dark:text-[#7BC47F] font-semibold' : ''
            }`}
          >
            {isAr ? 'عن المنصة' : 'About'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/contact')}
            className={`hover:text-[#1C2921] dark:hover:text-white transition-colors cursor-pointer ${
              slug === '/contact' ? 'text-[#243D2D] dark:text-[#7BC47F] font-semibold' : ''
            }`}
          >
            {t.footer.contact}
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-[#1C2921]/10 dark:border-white/12 bg-white dark:bg-[#111B15] text-[#243D2D] dark:text-[#7BC47F] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setLang(isAr ? 'en' : 'ar')}
            className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-[#1C2921]/10 dark:border-white/12 bg-white dark:bg-[#111B15] text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] cursor-pointer"
          >
            {isAr ? 'EN' : 'عربي'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label={t.common.back}
            className="min-h-[38px] px-3 sm:px-4 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BackIcon className="w-4 h-4" />
            <span className="hidden sm:inline">{t.common.back}</span>
          </button>
        </div>
      </div>
    </header>
  );

  if (slug === '/about') {
    return (
      <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col transition-colors duration-300">
        {renderHeader()}
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
          <section className="rounded-3xl bg-white dark:bg-[#111B15] border border-[#1C2921]/8 dark:border-white/10 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? 'مشروع رقمي تعليمي وتجريبي · ٢٠٢٦'
                    : 'Educational & Experimental Digital Project · 2026'}
                </span>
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                {isAr
                  ? 'نجمع بين علم التغذية الدقيق والتصميم الرقمي الهادئ.'
                  : 'Precision nutrition science paired with calm, editorial design.'}
              </h1>
              <p className="text-sm sm:text-base text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed">
                {isAr
                  ? 'NutriMind مشروع رقمي تعليمي وتجريبي صُمّم ليمنح كل مستخدم تجربة يومية واضحة لحساب السعرات والماكروز وتخطيط الوجبات ومتابعة النشاط والعادات الصحية دون تعقيد، مع الإشارة الدائمة إلى أن جميع الأرقام تقديرية ولا تغني عن استشارة مختص صحي.'
                  : 'NutriMind is an educational and experimental digital project built to make calorie tracking, meal planning, hydration reminders, and smart barcode or photo analysis calm and transparent. All outputs are informational estimates and do not replace licensed medical or dietetic care.'}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/auth')}
                  className="min-h-[44px] px-5 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-sm font-semibold cursor-pointer"
                >
                  {isAuthenticated ? t.landing.openApp : t.landing.getStarted}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/sources')}
                  className="min-h-[44px] px-5 rounded-xl border border-[#1C2921]/14 dark:border-white/15 bg-[#FBF9F4] dark:bg-[#16241B] text-sm font-semibold cursor-pointer"
                >
                  {isAr ? 'المصادر العلمية' : 'Scientific Sources'}
                </button>
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden bg-[#FBF9F4] dark:bg-[#16241B]">
                <img
                  src={FOOD_IMAGE_MAP.meal_hero}
                  alt="NutriMind healthy bowl"
                  referrerPolicy="no-referrer"
                  className="w-full h-64 sm:h-72 object-cover"
                />
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: ShieldCheck,
                title: isAr ? 'حسابات علمية دقيقة' : 'Science-Backed Equations',
                desc: isAr
                  ? 'معادلات Mifflin-St Jeor مع توزيع متوازن للسعرات والماكروز وضوابط حماية ١٨+.'
                  : 'Mifflin-St Jeor metabolic calculations with balanced macro distribution and 18+ safety checks.',
              },
              {
                icon: Award,
                title: isAr ? '٧٥ وصفة واقعية متكاملة' : '75 Curated Recipes',
                desc: isAr
                  ? 'أطباق فطور وغداء وعشاء وسناك وعصائر بصور ومكونات دقيقة.'
                  : 'Balanced everyday meals and fresh juices with step-by-step preparation.',
              },
              {
                icon: HeartHandshake,
                title: isAr ? 'خصوصية وتحفيز مستمر' : 'Privacy-First & Motivating',
                desc: isAr
                  ? 'بياناتك محفوظة لك وحدك مع إمكانية التصدير والحذف الفوري وتذكيرات ذكية لطيفة.'
                  : 'Your personal logs belong solely to you, with instant export, deletion, and gentle reminders.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 p-6 space-y-3"
                >
                  <div className="w-11 h-11 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {item.title}
                  </h2>
                  <p className="text-sm text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </section>
        </main>
        <Footer onNavigate={onNavigate} />
      </div>
    );
  }

  if (slug === '/faq') {
    return (
      <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col transition-colors duration-300">
        {renderHeader()}
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="space-y-2 pb-4 border-b border-[#1C2921]/10 dark:border-white/10">
            <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
              {isAr ? 'دليل الاستخدام' : 'Clarity & Trust'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {isAr ? 'الأسئلة الشائعة حول NutriMind' : 'Frequently Asked Questions'}
            </h1>
            <p className="text-sm text-[#4F5F54] dark:text-[#A4B7AA]">
              {isAr
                ? 'إجابات واضحة عن الحسابات الغذائية، السلامة للعمر، التذكيرات، والخصوصية.'
                : 'Clear answers on nutrition calculations, age safeguards, smart reminders, and privacy.'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 divide-y divide-[#1C2921]/8 dark:divide-white/8 overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.qEn}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-start font-semibold text-sm sm:text-base cursor-pointer hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] transition-colors"
                  >
                    <span>{isAr ? item.qAr : item.qEn}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[#243D2D] dark:text-[#7BC47F] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 sm:px-6 pb-4 text-sm text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed">
                      {isAr ? item.aAr : item.aEn}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </main>
        <Footer onNavigate={onNavigate} />
      </div>
    );
  }

  if (slug === '/sources') {
    return (
      <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col transition-colors duration-300">
        {renderHeader()}
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="space-y-2 pb-4 border-b border-[#1C2921]/10 dark:border-white/10">
            <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
              {isAr ? 'المرجعية العلمية' : 'Evidence & References'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {isAr ? 'المصادر والمراجع العلمية المعتمدة' : 'Scientific & Nutrition Sources'}
            </h1>
            <p className="text-sm text-[#4F5F54] dark:text-[#A4B7AA]">
              {isAr
                ? 'تستند معادلات NutriMind (مشروع تعليمي وتجريبي) وتصنيفات القيم الغذائية وقياسات الجسم إلى المراجع الصحية الدولية الموثوقة التالية، وهي للاستخدام التثقيفي ولا تغني عن الرعاية الطبية.'
                : 'NutriMind (an educational and experimental project) draws its equations, nutrient references, and adult body insights from these recognized public health and food composition references. For educational use only.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SCIENTIFIC_SOURCES.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 p-5 space-y-2 hover:border-[#243D2D]/35 dark:hover:border-[#45B874]/40 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#243D2D] dark:text-[#7BC47F]">
                    {src.org}
                  </span>
                  <ExternalLink className="w-4 h-4 text-[#6B7A70] dark:text-[#869B8E] group-hover:text-[#243D2D] dark:group-hover:text-[#7BC47F] shrink-0" />
                </div>
                <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                  {isAr ? src.titleAr : src.titleEn}
                </h2>
                <p className="text-xs text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed">
                  {isAr ? src.scopeAr : src.scopeEn}
                </p>
                <p
                  className="text-[11px] nm-mono text-[#3D7148] dark:text-[#7BC47F] truncate pt-1"
                  dir="ltr"
                >
                  {src.url}
                </p>
              </a>
            ))}
          </div>

          <section className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 p-6 space-y-3">
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {isAr ? 'منهجية الحساب وموثوقية البيانات' : 'Calculation Methodology & Data Transparency'}
            </h2>
            <ul className="space-y-2 text-xs text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed list-disc ps-5">
              <li>
                {isAr
                  ? 'معادلة أتواتر للطاقة: نتحقق من اتساق السعرات مع الماكروز (4 للبروتين، 4 للكربوهيدرات، 9 للدهون).'
                  : 'Atwater energy check: calorie totals are cross-checked against macros (4 kcal/g protein & carbs, 9 kcal/g fat).'}
              </li>
              <li>
                {isAr
                  ? 'المصادر الموثقة مقابل الذكاء الاصطناعي: تُحسب الوصفات المولّدة والمخصصة بمطابقة المكونات مع قاعدة بيانات NutriMind (المستندة إلى USDA وSFDA) ولا نثق بأرقام الماكروز التي يخترعها الذكاء الاصطناعي.'
                  : 'Verified DB vs AI limits: generated and custom recipes compute nutrition deterministically by matching ingredients against NutriMind database records—AI-invented macro estimates are never silently stored as verified facts.'}
              </li>
              <li>
                {isAr
                  ? 'الأطعمة غير الموجودة: عند غياب منتج في Open Food Facts أو مكون غير مطابق في قاعدة البيانات، نعرض ذلك بوضوح ولا نختلق أي قيمة غذائية.'
                  : 'Missing data honesty: when a barcode product or ingredient is absent from reference registries, NutriMind labels it transparently instead of fabricating numbers.'}
              </li>
            </ul>
          </section>
        </main>
        <Footer onNavigate={onNavigate} />
      </div>
    );
  }

  if (slug === '/contact') {
    return (
      <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col transition-colors duration-300">
        {renderHeader()}
        <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
              <Mail className="w-3.5 h-3.5" />
              <span>{t.footer.contact}</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t.contact.title}</h1>
            <p className="text-sm text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed">
              {t.contact.subtitle}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 p-6 sm:p-8 space-y-5">
            {contactSent && (
              <div className="p-4 rounded-2xl bg-[#EEF4EC] dark:bg-[#162C1E] border border-[#243D2D]/15 dark:border-[#45B874]/30 text-sm text-[#243D2D] dark:text-[#A8DFAC] flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>
                  {contactDeliveryStatus === 'sent'
                    ? isAr
                      ? 'شكرًا لتواصلك! تم حفظ رسالتك وإرسال إشعار بها إلى فريق الدعم عبر البريد الإلكتروني.'
                      : 'Thank you! Your message was saved and an email notification was sent to our support team.'
                    : isAr
                      ? 'شكرًا لتواصلك! تم حفظ رسالتك بنجاح في لوحة الإدارة لمراجعة فريق الدعم.'
                      : 'Thank you! Your message was saved in the support inbox for our team to review.'}
                </span>
              </div>
            )}

            {contactError && (
              <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200">
                {contactError}
              </div>
            )}

            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4F5F54] dark:text-[#A4B7AA] mb-1.5">
                    {t.contact.nameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#F8F6EF] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4F5F54] dark:text-[#A4B7AA] mb-1.5">
                    {t.contact.emailLabel}
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={180}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    dir="ltr"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#F8F6EF] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4F5F54] dark:text-[#A4B7AA] mb-1.5">
                  {t.contact.subjectLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#F8F6EF] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4F5F54] dark:text-[#A4B7AA] mb-1.5">
                  {t.contact.messageLabel}
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={3000}
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#F8F6EF] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
                />
              </div>

              <button
                type="submit"
                disabled={sendingContact}
                className="w-full min-h-[46px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{sendingContact ? t.common.loading : t.contact.sendBtn}</span>
              </button>
            </form>
          </div>
        </main>
        <Footer onNavigate={onNavigate} />
      </div>
    );
  }

  const doc = DOC_CONTENT[lang][slug as '/privacy' | '/terms' | '/guide'];

  return (
    <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] flex flex-col transition-colors duration-300">
      {renderHeader()}

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/10 p-6 sm:p-10 space-y-8">
          <div className="border-b border-[#1C2921]/8 dark:border-white/10 pb-6">
            <p className="text-xs nm-num text-[#6B7A70] dark:text-[#869B8E] mb-2">{doc.updated}</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
              {doc.title}
            </h1>
          </div>

          <div className="space-y-6">
            {doc.sections.map((sec) => (
              <section key={sec.heading} className="space-y-2">
                <h2 className="text-lg font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
                  {sec.heading}
                </h2>
                <p className="text-sm sm:text-base text-[#4F5F54] dark:text-[#A4B7AA] leading-relaxed whitespace-pre-line">
                  {sec.body}
                </p>
              </section>
            ))}
          </div>
        </div>
      </main>

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
