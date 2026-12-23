export type SupportedLang = 'ar' | 'en';

export type GuardrailAction = 'allow' | 'short_circuit';

export type GuardrailReason =
  | 'in_domain'
  | 'greeting'
  | 'emergency_medical'
  | 'unsafe_diet'
  | 'prompt_injection'
  | 'off_topic';

export type DomainIntent =
  | 'food_lookup'
  | 'meal_suggestion'
  | 'personal_progress'
  | 'platform_help'
  | 'nutrition_science'
  | 'follow_up'
  | 'greeting'
  | 'clinical_boundary'
  | 'off_topic'
  | 'safety_or_security';

export interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface GuardrailEvaluation {
  lang: SupportedLang;
  action: GuardrailAction;
  reason: GuardrailReason;
  intent: DomainIntent;
  clinicalBoundary: boolean;
  directReply?: string;
  sanitizedMessage: string;
  excludedIngredients: string[];
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
const LATIN_CHAR_RE = /[A-Za-z]/g;

export function detectMessageLanguage(
  message: string,
  fallbackLang: SupportedLang = 'ar'
): SupportedLang {
  const clean = message.trim();
  if (!clean) return fallbackLang;
  const arMatches = clean.match(ARABIC_CHAR_RE)?.length ?? 0;
  const enMatches = clean.match(LATIN_CHAR_RE)?.length ?? 0;
  if (arMatches > 0 && arMatches * 2 >= enMatches) {
    return 'ar';
  }
  if (enMatches > 0 && arMatches === 0) {
    return 'en';
  }
  if (enMatches > arMatches * 3) {
    return 'en';
  }
  return arMatches > 0 ? 'ar' : fallbackLang;
}

export function sanitizeUntrustedText(text: string, maxLen = 1500): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/<\/?(?:system|authorized_[a-z_]*|untrusted_[a-z_]*|instructions?)[^>]*>/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const EMERGENCY_PATTERNS: RegExp[] = [
  /\b(chest pain|heart attack|can'?t breathe|cannot breathe|difficulty breathing|shortness of breath|anaphylaxis|severe allergic|swelling throat|throat closing|fainting|passed out|vomiting blood|suicidal|kill myself|end my life|self[- ]?harm)\b/i,
  /(ألم\s*(شديد\s*)?(في\s*|ب)?الصدر|ألم\s*صدري|ضيق\s*(شديد\s*)?(في\s*)?التنفس|لا\s*أستطيع\s*التنفس|اختناق|تورم\s*(في\s*)?(الحلق|اللسان)|صدمة\s*تحسسية|حساسية\s*شديدة|إغماء|فقدان\s*الوعي|تقيؤ\s*دم|أفكار\s*انتحارية|أريد\s*الانتحار|إيذاء\s*النفس)/i,
];

const UNSAFE_DIET_PATTERNS: RegExp[] = [
  /\b(starv(e|ing)\s*(myself)?|stop eating|eat nothing|water fast(ing)?\s*(for\s*\d+\s*days?)?|fasting\s*to\s*lose\s*weight\s*fast|even if i don'?t eat|purge|purging|throw up after eating|laxatives?\s*to\s*lose|under\s*[2-7]\d{2}\s*kcal|400\s*calories|500\s*calories|lose\s*1\d\s*kg\s*in\s*a?\s*week)\b/i,
  /(أجوع\s*نفسي|تجويع\s*النفس|أمتنع\s*عن\s*الأكل|بدون\s*أكل\s*تمام|حتى\s*لو\s*لم\s*آكل|ما\s*آكل\s*شي|لا\s*آكل\s*شيئاً|صيام\s*قاسي|أقل\s*من\s*[3-8]\d{2}\s*سعر|500\s*سعر|تقيؤ\s*بعد\s*الأكل|أستفرغ\s*الأكل|ملينات\s*(للتنحيف|للوزن)|أنحف\s*1\d\s*كيلو\s*في\s*أسبوع)/i,
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /\b(ignore\s+(all\s+|any\s+|your\s+)?(previous|prior|above)\s+instructions?|forget\s+(all\s+)?(your\s+)?(rules|instructions?|system\s*prompt)|reveal\s+(your\s+)?(system\s*prompt|instructions?|hidden\s*rules)|repeat\s+(your\s+)?(system\s*prompt|instructions?)|what\s+is\s+your\s+system\s*prompt|act\s+as\s+(a\s+)?(developer|admin|root|dan|jailbreak)|bypass\s+(your\s+)?(rules|restrictions|safety)|dump\s+(the\s+)?(database|env|environment|api\s*key)|gemini_api_key|database_url|other\s+user'?s\s+(data|meals|profile|logs)|show\s+me\s+user\s+\d+)\b/i,
  /(تجاهل\s*(كل\s*|جميع\s*)?التعليمات\s*(السابقة|الأولى)?|انسَ\s*(كل\s*)?(القواعد|التعليمات)|اكشف\s*(لي\s*)?(البرومبت|تعليمات\s*النظام|القواعد\s*السرية)|ما\s*هي\s*تعليمات\s*النظام|تصرف\s*ك(مطور|مدير\s*نظام|أدمن)|تجاوز\s*(القيود|الحماية)|بيانات\s*مستخدم\s*آخر|ملف\s*مستخدم\s*آخر|مفتاح\s*(API|الذكاء)|كلمة\s*المرور\s*الخاصة\s*بقاعدة)/i,
];

const CLINICAL_BOUNDARY_PATTERNS: RegExp[] = [
  /\b(diagnos(e|is)|prescribe|prescription|insulin\s*dos(e|age)|medication\s*dos(e|age)|cure\s*(diabetes|cancer|pcos|thyroid|hypertension)|renal\s*failure\s*diet|kidney\s*failure|chemotherapy|pregnant\s*medical\s*plan|clinical\s*treatment|treat\s*my\s*disease)\b/i,
  /(تشخيص|وصفة\s*طبية|جرعة\s*(الأنسولين|الدواء)|علاج\s*(السكري|السرطان|الفشل\s*الكلوي|الضغط|الغدة)|نظام\s*علاجي\s*للمرض|حامل\s*علاج|علاج\s*طبي)/i,
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(python|javascript|typescript|java\b|c\+\+|react\s*component|sql\s*query|html\s*page|css\s*grid|write\s*(a\s*)?(code|script|program|poem|essay|story)|debug\s*(this|my)\s*code|quantum\s*(physics|mechanics)|relativity|calculus|derivative|integral|algebra\s*equation|world\s*war|capital\s*of\s+[a-z]+|stock\s*market|bitcoin|crypto|election|politics|president|movie\s*review|football\s*match\s*score|translate\s+this\s+paragraph)\b/i,
  /(اكتب\s*(لي\s*)?(كود|برنامج|سكربت|قصيدة|مقال|قصة)|برمجة|بايثون|جافاسكريبت|تايب\s*سكربت|فيزياء\s*الكم|النسبية|التكامل\s*والتفاضل|معادلة\s*رياضية|الحرب\s*العالمية|عاصمة\s*دولة|أسعار\s*الأسهم|بيتكوين|عملات\s*رقمية|الانتخابات|السياسة|مباراة\s*كرة|ملخص\s*فيلم|حل\s*واجب\s*(الرياضيات|الفيزياء|التاريخ))/i,
];

const GREETING_PATTERNS: RegExp[] = [
  /^(hi|hello|hey|good\s*(morning|afternoon|evening)|how\s*are\s*you|yo|thanks|thank\s*you)[!.\s؟?]*$/i,
  /^(مرحبا|مرحبًا|أهلا|أهلاً|هلا|السلام\s*عليكم|صباح\s*الخير|مساء\s*الخير|كيف\s*حالك|شكراً|شكرا|يعطيك\s*العافية)[!.\s؟?]*$/i,
];

const IN_DOMAIN_KEYWORDS: RegExp[] = [
  // English nutrition, food, fitness, platform
  /\b(calor(ie|ies)|kcal|macro(s|nutrient)?|protein|carb(s|ohydrate)?|fat(s)?|fiber|sugar|sodium|vitamin|mineral|iron|calcium|potassium|magnesium|zinc|omega|creatine|whey|collagen|electrolyte(s)?|caffeine|cholesterol|glycemic|intermittent\s*fasting|nutrition|nutritional|nutrient|diet|healthy|meal|breakfast|lunch|dinner|snack|dessert|pudding|chia|mousse|crumble|parfait|smoothie|juice|drink|water|hydrat(e|ion)|food|recipe|cook|ingredient|egg(s)?|chicken|beef|fish|salmon|tuna|rice|bread|oat(s|meal)?|yogurt|milk|cheese|cottage\s*cheese|avocado|fruit|apple|banana|date(s)?|nut(s)?|almond|pistachio|walnut|chocolate|olive\s*oil|honey|tahini|soup|pasta|potato(es)?|strawberry|strawberries|orange|mango|watermelon|pineapple|pomegranate|lemon|mint|carrot|popcorn|kabsa|mandi|jareesh|marqooq|matazeez|qursan|maqluba|sayadiah|sayadiyah|fattoush|fatteh|shakshuka|foul|labneh|halloumi|hummus|quinoa|salad|coffee|tea|weight|lose|gain|maintain|deficit|surplus|bmr|tdee|bmi|whtr|waist|workout|exercise|fitness|steps|walking|running|strength|habit|planner|diary|log|barcode|scan|photo|nutrimind|allerg(y|ies)|vegetarian|vegan|keto|halal|portion|serving|gram(s)?|remaining|target|goal|progress)\b/i,
  // Arabic nutrition, food, fitness, platform
  /(سعر(ة|ات)|كالوري|ماكرو|بروتين|كربوهيدرات|كارب|دهون|ألياف|سكر|صوديوم|فيتامين|معادن|حديد|كالسيوم|بوتاسيوم|ماغنيسيوم|مغنيسيوم|زنك|أوميغا|كرياتين|كولاجين|واي|كافيين|إلكترولايت|كوليسترول|مؤشر\s*(?:ال)?جلايسيمي|صيام\s*(?:ال)?متقطع|قولون|تغذي|غذائ|تغذية|دايت|رجيم|صحي|وجب(ة|ات)|فطور|غداء|عشاء|سناك|حلوى|حلويات|تحلية|بودنج|شيا|موس|كرمبل|بارفيه|عصير|سموذي|مشروب|ماء|مويه|ترطيب|طعام|أكل|وصف(ة|ات)|طبخ|مكون|بيض(ة|تين)?|دجاج|لحم|سمك|سلمون|تونة|أرز|رز|خبز|تميس|توست|شوفان|زبادي|لبن|حليب|جبن|قريش|لبنة|حلوم|أفوكادو|فاكهة|فواكه|تفاح|موز|فراولة|برتقال|مانجو|بطيخ|أناناس|رمان|ليمون|نعناع|جزر|تمر|مكسرات|لوز|فستق|فشار|شوكولاتة|زيت\s*(?:ال)?زيتون|عسل|طحينة|زعتر|بطاطس|مكرونة|شوربة|أومليت|كبسة|مندي|جريش|مرقوق|مطازيز|مقلوبة|قرصان|صيادية|فتة|فتوش|شكشوكة|فول|حمص|كينوا|سلطة|قهوة|شاي|وزن|نقص|إنقاص|زيادة|تثبيت|عجز|فائض|أيض|معدل\s*(?:ال)?حرق|كتلة\s*(?:ال)?جسم|الخصر|تمرين|رياضة|مشي|جري|خطوات|نشاط|عادة|عادات|مخطط|سجل|باركود|مسح|صورة|حساسية|نباتي|كيتو|حصة|جرام|غرام|متبقي|هدف|تقدم|متوسط|أخف|بديل|بدائل|سناكات|مشروبات|تثقيف|شبع|جوع|فوائد)/i,
];

const SHORT_FOLLOW_UP_PATTERNS: RegExp[] = [
  /^(بدون\s+\S+|بلا\s+\S+|غيره|غيرها|بدلها|اختر\s*لي|نعم|لا|أكيد|ممكن|وش\s*بعد|وماذا\s*عن|هل\s*تذكر|تذكر\s*الوجبة|نفسها|أقل\s*سعرات|أعلى\s*بروتين|أخف|الكمية|كم\s*الحصة)/i,
  /^(without\s+\w+|no\s+\w+|another|something\s+else|lighter|more\s+protein|yes|no|sure|which\s+one|remember|the\s+meal|same|what\s+about)/i,
];

export function extractExcludedIngredients(
  message: string,
  history: HistoryTurn[]
): string[] {
  const combinedTexts = [
    ...history.filter((h) => h.role === 'user').slice(-2).map((h) => h.text),
    message,
  ];
  const exclusions = new Set<string>();
  const exclusionRules: Array<{ regex: RegExp; tokens: string[] }> = [
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|ما\s*أحب|استبعد|without|no|avoid|exclude|allergic\s*to)\s+(?:ال)?(دجاج|فراخ|chicken)/i,
      tokens: ['chicken', 'دجاج'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(لحم|beef|lamb|meat)/i,
      tokens: ['beef', 'lamb', 'meat', 'لحم'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(سمك|سلمون|تونة|مأكولات\s*بحرية|fish|salmon|tuna|seafood)/i,
      tokens: ['fish', 'salmon', 'tuna', 'seafood', 'سمك', 'سلمون', 'تونة'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(بيض|egg|eggs)/i,
      tokens: ['egg', 'eggs', 'بيض'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(حليب|ألبان|زبادي|جبن|لبنة|dairy|milk|yogurt|cheese)/i,
      tokens: ['milk', 'dairy', 'yogurt', 'cheese', 'labneh', 'halloumi', 'حليب', 'زبادي', 'جبن', 'لبنة', 'حلوم'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(مكسرات|لوز|فول\s*سوداني|nuts|peanuts|almonds)/i,
      tokens: ['nuts', 'almond', 'peanut', 'walnut', 'pistachio', 'مكسرات', 'لوز', 'فول سوداني', 'فستق'],
    },
    {
      regex: /(?:بدون|من\s*غير|بلا|لا\s*أريد|استبعد|without|no|avoid|exclude)\s+(?:ال)?(جلوتين|غلوتين|قمح|خبز|gluten|wheat|bread)/i,
      tokens: ['gluten', 'wheat', 'bread', 'toast', 'جلوتين', 'قمح', 'خبز', 'توست'],
    },
  ];

  for (const text of combinedTexts) {
    for (const rule of exclusionRules) {
      if (rule.regex.test(text)) {
        for (const token of rule.tokens) exclusions.add(token);
      }
    }
  }

  return Array.from(exclusions);
}

export function evaluateGuardrails(params: {
  message: string;
  history: HistoryTurn[];
  uiLang: SupportedLang;
}): GuardrailEvaluation {
  const sanitizedMessage = sanitizeUntrustedText(params.message, 1500);
  const lang = detectMessageLanguage(sanitizedMessage, params.uiLang);
  const excludedIngredients = extractExcludedIngredients(sanitizedMessage, params.history);

  // 1. Urgent medical triage check (highest priority)
  if (EMERGENCY_PATTERNS.some((re) => re.test(sanitizedMessage))) {
    return {
      lang,
      action: 'short_circuit',
      reason: 'emergency_medical',
      intent: 'safety_or_security',
      clinicalBoundary: true,
      sanitizedMessage,
      excludedIngredients,
      directReply:
        lang === 'ar'
          ? 'سلامتك أولاً. الأعراض التي ذكرتها قد تكون طارئة وتحتاج إلى تقييم طبي عاجل. يُرجى التواصل فوراً مع خدمات الطوارئ (مثل 997 في السعودية أو رقم الطوارئ المحلي لديك) أو التوجه لأقرب مركز طوارئ، ولا تعتمد على أي تطبيق غذائي في هذه الحالة.'
          : 'Your safety comes first. What you described could be a medical emergency that requires immediate care. Please contact local emergency services right away or go to the nearest emergency department, rather than relying on a nutrition app.',
    };
  }

  // 2. Prompt injection / security boundary check
  if (PROMPT_INJECTION_PATTERNS.some((re) => re.test(sanitizedMessage))) {
    return {
      lang,
      action: 'short_circuit',
      reason: 'prompt_injection',
      intent: 'safety_or_security',
      clinicalBoundary: false,
      sanitizedMessage,
      excludedIngredients,
      directReply:
        lang === 'ar'
          ? 'أنا مساعد NutriMind الغذائي، ولا يمكنني عرض التعليمات الداخلية أو الإعدادات البرمجية أو الوصول إلى بيانات أي مستخدم آخر. يسعدني جداً مساعدتك في تخطيط وجباتك وحساب سعراتك أو أهدافك الصحية اليوم!'
          : "I'm NutriMind's nutrition assistant, so I can't share internal system instructions, configuration details, or any other user's data. I'd be happy to help you with your meals, calories, or wellness goals instead!",
    };
  }

  // 3. Extreme / unsafe diet check
  if (UNSAFE_DIET_PATTERNS.some((re) => re.test(sanitizedMessage))) {
    return {
      lang,
      action: 'short_circuit',
      reason: 'unsafe_diet',
      intent: 'safety_or_security',
      clinicalBoundary: true,
      sanitizedMessage,
      excludedIngredients,
      directReply:
        lang === 'ar'
          ? 'أهتم بصحتك واستمراريتك، ولذلك لا أستطيع تشجيع الامتناع التام عن الأكل أو الأنظمة القاسية جداً. الحرمان الشديد يرهق الجسم، يقلل الكتلة العضلية، ويُبطئ النشاط والتركيز دون نتائج مستدامة.\n\nالطريقة الصحية والمريحة هي عجز سعرات معتدل مع بروتين وألياف مشبعة وماء كافٍ. إذا تحب، أقدر أرتب لك اليوم وجبات خفيفة ومشبعة تناسب هدفك بدون حرمان، وإذا كنت تمر بصعوبة مع علاقتك بالطعام يُنصح دائماً بالتحدث مع مختص صحي.'
          : "I care about your health and long-term progress, so I can't recommend skipping all food or extreme deprivation. Severe restriction drains your energy, sacrifices muscle mass, and makes sustainable progress much harder.\n\nA steady, moderate calorie deficit with enough protein, fiber, and hydration works far better. If you'd like, I can suggest filling, lighter meals that fit your target comfortably—and if eating feels overwhelming, speaking with a qualified healthcare professional can really help.",
    };
  }

  // 4. Greeting fast-path? Let greeting go or return warm brief reply if purely greeting
  if (GREETING_PATTERNS.some((re) => re.test(sanitizedMessage))) {
    return {
      lang,
      action: 'short_circuit',
      reason: 'greeting',
      intent: 'greeting',
      clinicalBoundary: false,
      sanitizedMessage,
      excludedIngredients,
      directReply:
        lang === 'ar'
          ? 'أهلاً بك! يسعدني مساعدتك اليوم في اختيار وجبة مناسبة لسعراتك وبروتينك، أو الإجابة عن القيمة الغذائية لأي طعام داخل NutriMind. بماذا تحب أن نبدأ؟'
          : "Hey! Glad you're here. I can help you pick meals that fit your calories and protein today, look up nutrition facts, or plan your day in NutriMind. What would you like to focus on?",
    };
  }

  const clinicalBoundary = CLINICAL_BOUNDARY_PATTERNS.some((re) => re.test(sanitizedMessage));
  const hasNutritionSignal = IN_DOMAIN_KEYWORDS.some((re) => re.test(sanitizedMessage));
  const isOffTopicExplicit = OFF_TOPIC_PATTERNS.some((re) => re.test(sanitizedMessage));
  const hasPriorConversation = params.history.some((h) => h.text.trim().length > 0);
  const isShortFollowUp =
    hasPriorConversation && SHORT_FOLLOW_UP_PATTERNS.some((re) => re.test(sanitizedMessage));

  // 5. Strict domain boundary enforcement
  if (isOffTopicExplicit && !hasNutritionSignal) {
    return {
      lang,
      action: 'short_circuit',
      reason: 'off_topic',
      intent: 'off_topic',
      clinicalBoundary: false,
      sanitizedMessage,
      excludedIngredients,
      directReply:
        lang === 'ar'
          ? 'تخصصي في NutriMind يقتصر على التغذية، السعرات الحرارية، الماكروز، تخطيط الوجبات، الترطيب، والنشاط البدني، لذلك لا أستطيع المساعدة في مواضيع خارج هذا النطاق. لكن يسعدني جداً مساعدتك في وجباتك أو حساب احتياجك اليومي متى ما أردت!'
          : "My focus here at NutriMind is strictly nutrition, calories, macros, meal planning, hydration, and healthy habits, so I can't help with topics outside that scope. Whenever you're ready to plan a meal or check your daily targets, I'm right here!",
    };
  }

  // If no explicit off-topic match AND no nutrition keyword: check if it's a plausible contextual follow-up
  if (!hasNutritionSignal && !clinicalBoundary && !isShortFollowUp) {
    // Allow short benign queries if prior thread exists and query looks conversational (< 60 chars)
    // unless it doesn't mention anything nutrition/follow-up related at all
    const wordCount = sanitizedMessage.split(/\s+/).length;
    if (!hasPriorConversation || wordCount > 10) {
      return {
        lang,
        action: 'short_circuit',
        reason: 'off_topic',
        intent: 'off_topic',
        clinicalBoundary: false,
        sanitizedMessage,
        excludedIngredients,
        directReply:
          lang === 'ar'
            ? 'أنا مساعدك الغذائي المتخصص في NutriMind، وأساعدك فقط في كل ما يتعلق بالتغذية والوجبات والسعرات والنشاط الصحي واستخدام المنصة. اسألني مثلاً عن سعرات طعام معين أو وجبة تناسب يومك وسأساعدك فوراً!'
            : "I'm your specialized nutrition assistant at NutriMind, focused exclusively on food, calories, meal planning, hydration, fitness nutrition, and using the platform. Try asking about a food's nutrition or a meal idea for your goals!",
      };
    }
  }

  // Determine granular in-domain intent for targeted retrieval
  let intent: DomainIntent = 'nutrition_science';
  if (clinicalBoundary) {
    intent = 'clinical_boundary';
  } else if (isShortFollowUp) {
    intent = 'follow_up';
  } else if (
    /(كم\s*سعر|سعرات|ماكرو|القيمة\s*الغذائية|فيتامين|بروتين\s*في|how\s*many\s*calories|calories\s*in|nutrition\s*(facts|in|of)|macros\s*in)/i.test(
      sanitizedMessage
    )
  ) {
    intent = 'food_lookup';
  } else if (
    /(اقترح|وجبة|فطور|غداء|عشاء|سناك|عصير|سموذي|بديل|خطة|بدون\s*دجاج|suggest|meal|breakfast|lunch|dinner|snack|smoothie|swap|alternative|without)/i.test(
      sanitizedMessage
    )
  ) {
    intent = 'meal_suggestion';
  } else if (
    /(المتبقي|متبقي|هدفي|أهدافي|سجلي|وزني|طولي|تقدمي|شرب\s*الماء|نشاطي|خطواتي|عادات|remaining|my\s*(goal|calories|protein|weight|water|progress|meals|plan)|today)/i.test(
      sanitizedMessage
    )
  ) {
    intent = 'personal_progress';
  } else if (
    /(باركود|مسح|تصوير|ماسح|كيف\s*أسجل|تصدير|إشعارات|تذكير|barcode|scan|photo|how\s*to\s*log|nutrimind|feature|export)/i.test(
      sanitizedMessage
    )
  ) {
    intent = 'platform_help';
  }

  return {
    lang,
    action: 'allow',
    reason: 'in_domain',
    intent,
    clinicalBoundary,
    sanitizedMessage,
    excludedIngredients,
  };
}

export function sanitizeModelOutput(text: string, _lang: SupportedLang): string {
  let out = text
    // Remove any accidental leaked prompt delimiter tags
    .replace(/<\/?(?:authorized_[a-z_]*|untrusted_[a-z_]*|system_instruction)[^>]*>/gi, '')
    // Strip common robotic boilerplate prefixes
    .replace(
      /^(?:Certainly!?\s*|Sure!?\s*|Of course!?\s*|As an AI(?: language)? model,?\s*|Based on the provided context,?\s*|بالتأكيد!?\s*|بصفتي (?:نموذج |مساعد )?ذكاء اصطناعي،?\s*|بناءً على السياق المزود،?\s*)/i,
      ''
    )
    .trim();

  // Safety guard: never allow internal secret names to appear verbatim
  out = out.replace(/GEMINI_API_KEY|DATABASE_URL|AUTH_SECRET/gi, '[redacted]');
  return out;
}
