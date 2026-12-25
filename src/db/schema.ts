import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').default('').notNull(),
    photoUrl: text('photo_url').default('').notNull(),
    role: text('role').default('user').notNull(), // 'user' | 'admin'
    preferredLang: text('preferred_lang').default('ar').notNull(), // 'ar' | 'en'
    onboarded: boolean('onboarded').default(false).notNull(),
    passwordHash: text('password_hash'),
    emailVerified: boolean('email_verified').default(false).notNull(),
    authProvider: text('auth_provider').default('google').notNull(), // 'google' | 'email' | 'both'
    tokenVersion: integer('token_version').default(1).notNull(),
    emailVerifyTokenHash: text('email_verify_token_hash'),
    emailVerifyExpiresAt: timestamp('email_verify_expires_at'),
    pendingEmail: text('pending_email'),
    emailChangeTokenHash: text('email_change_token_hash'),
    emailChangeExpiresAt: timestamp('email_change_expires_at'),
    passwordResetTokenHash: text('password_reset_token_hash'),
    passwordResetExpiresAt: timestamp('password_reset_expires_at'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_unique_idx').on(table.email),
    uniqueIndex('users_email_lower_unique_idx').on(sql`lower(btrim(${table.email}))`),
    check('users_role_check', sql`${table.role} IN ('user', 'admin')`),
    check(
      'users_admin_verified_check',
      sql`${table.role} <> 'admin' OR ${table.emailVerified} = TRUE`
    ),
  ]
);

export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  gender: text('gender').default('male').notNull(), // 'male' | 'female' | 'other'
  age: integer('age').default(28).notNull(),
  heightCm: real('height_cm').default(172).notNull(),
  currentWeightKg: real('current_weight_kg').default(74).notNull(),
  targetWeightKg: real('target_weight_kg').default(70).notNull(),
  activityLevel: text('activity_level').default('moderate').notNull(), // 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete'
  goalType: text('goal_type').default('lose').notNull(), // 'lose' | 'maintain' | 'gain'
  dietaryPreferences: jsonb('dietary_preferences').$type<string[]>().default([]).notNull(),
  allergies: jsonb('allergies').$type<string[]>().default([]).notNull(),
  unitSystem: text('unit_system').default('metric').notNull(), // 'metric' | 'imperial'
  notes: text('notes').default('').notNull(),
  healthNote: text('health_note').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const nutritionGoals = pgTable('nutrition_goals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  dailyCalories: integer('daily_calories').default(2000).notNull(),
  proteinG: integer('protein_g').default(140).notNull(),
  carbsG: integer('carbs_g').default(210).notNull(),
  fatsG: integer('fats_g').default(65).notNull(),
  waterMl: integer('water_ml').default(2500).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const foods = pgTable(
  'foods',
  {
    id: serial('id').primaryKey(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    category: text('category').notNull(), // 'protein' | 'carbs' | 'fruits' | 'vegetables' | 'dairy' | 'healthy_fats' | 'meals' | 'beverages'
    servingNameEn: text('serving_name_en').default('100g').notNull(),
    servingNameAr: text('serving_name_ar').default('١٠٠ جم').notNull(),
    servingGrams: real('serving_grams').default(100).notNull(),
    caloriesPer100g: real('calories_per_100g').notNull(),
    proteinPer100g: real('protein_per_100g').notNull(),
    carbsPer100g: real('carbs_per_100g').notNull(),
    fatsPer100g: real('fats_per_100g').notNull(),
    fiberPer100g: real('fiber_per_100g').default(0).notNull(),
    sugarPer100g: real('sugar_per_100g').default(0).notNull(),
    imageKey: text('image_key').default('meal_lunch').notNull(),
    source: text('source').default('verified').notNull(), // 'verified' | 'user'
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    isPublic: boolean('is_public').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('foods_category_idx').on(table.category),
    index('foods_name_en_idx').on(table.nameEn),
    index('foods_name_ar_idx').on(table.nameAr),
  ]
);

export const products = pgTable('products', {
  barcode: text('barcode').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  brand: text('brand').default('').notNull(),
  imageUrl: text('image_url').default('').notNull(),
  servingSize: text('serving_size').default('').notNull(),
  servingGrams: real('serving_grams'),
  caloriesPer100g: real('calories_per_100g'),
  proteinPer100g: real('protein_per_100g'),
  carbsPer100g: real('carbs_per_100g'),
  fatsPer100g: real('fats_per_100g'),
  fiberPer100g: real('fiber_per_100g'),
  sugarPer100g: real('sugar_per_100g'),
  sodiumPer100g: real('sodium_per_100g'),
  caloriesPerServing: real('calories_per_serving'),
  proteinPerServing: real('protein_per_serving'),
  carbsPerServing: real('carbs_per_serving'),
  fatsPerServing: real('fats_per_serving'),
  ingredients: text('ingredients').default('').notNull(),
  allergens: text('allergens').default('').notNull(),
  nutriScore: text('nutri_score').default('').notNull(),
  source: text('source').default('openfoodfacts').notNull(), // 'openfoodfacts' | 'user'
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  cachedAt: timestamp('cached_at').defaultNow().notNull(),
});

export const mealEntries = pgTable(
  'meal_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner' | 'snack'
    foodId: integer('food_id').references(() => foods.id, { onDelete: 'set null' }),
    productBarcode: text('product_barcode').references(() => products.barcode, { onDelete: 'set null' }),
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    quantityGrams: real('quantity_grams').default(100).notNull(),
    servingsCount: real('servings_count').default(1).notNull(),
    calories: real('calories').notNull(),
    proteinG: real('protein_g').notNull(),
    carbsG: real('carbs_g').notNull(),
    fatsG: real('fats_g').notNull(),
    fiberG: real('fiber_g').default(0).notNull(),
    sugarG: real('sugar_g').default(0).notNull(),
    imageKey: text('image_key').default('meal_lunch').notNull(),
    recipeId: text('recipe_id'),
    imageUrl: text('image_url'),
    sourceType: text('source_type').default('library').notNull(), // 'library' | 'barcode' | 'ai_photo' | 'ai_assistant' | 'manual' | 'planner'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('meal_entries_user_date_idx').on(table.userId, table.logDate)]
);

export const waterLogs = pgTable(
  'water_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    amountMl: integer('amount_ml').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('water_logs_user_date_idx').on(table.userId, table.logDate)]
);

export const mealPlanItems = pgTable(
  'meal_plan_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    planDate: text('plan_date').notNull(), // YYYY-MM-DD
    mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner' | 'snack'
    foodId: integer('food_id').references(() => foods.id, { onDelete: 'set null' }),
    productBarcode: text('product_barcode').references(() => products.barcode, { onDelete: 'set null' }),
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    quantityGrams: real('quantity_grams').default(150).notNull(),
    calories: real('calories').notNull(),
    proteinG: real('protein_g').notNull(),
    carbsG: real('carbs_g').notNull(),
    fatsG: real('fats_g').notNull(),
    imageKey: text('image_key').default('meal_lunch').notNull(),
    recipeId: text('recipe_id'),
    imageUrl: text('image_url'),
    isLogged: boolean('is_logged').default(false).notNull(),
    isLocked: boolean('is_locked').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('meal_plan_items_user_date_idx').on(table.userId, table.planDate)]
);

export const favoriteFoods = pgTable(
  'favorite_foods',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    foodId: integer('food_id').references(() => foods.id, { onDelete: 'cascade' }),
    productBarcode: text('product_barcode').references(() => products.barcode, { onDelete: 'cascade' }),
    recipeId: text('recipe_id').references(() => recipes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('favorite_foods_user_idx').on(table.userId),
    uniqueIndex('favorite_foods_user_food_uidx').on(table.userId, table.foodId),
    uniqueIndex('favorite_foods_user_barcode_uidx').on(table.userId, table.productBarcode),
    uniqueIndex('favorite_foods_user_recipe_uidx').on(table.userId, table.recipeId),
  ]
);

export const weightLogs = pgTable(
  'weight_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    weightKg: real('weight_kg').notNull(),
    note: text('note').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('weight_logs_user_date_idx').on(table.userId, table.logDate)]
);

export const aiAnalyses = pgTable(
  'ai_analyses',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    analysisType: text('analysis_type').notNull(), // 'food_vision' | 'assistant'
    promptOrSummary: text('prompt_or_summary').notNull(),
    resultJson: jsonb('result_json').$type<Record<string, unknown>>().notNull(),
    confidence: text('confidence').default('medium').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_analyses_user_idx').on(table.userId)]
);

export const scanHistory = pgTable(
  'scan_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    scanType: text('scan_type').notNull(), // 'barcode' | 'food_photo'
    barcode: text('barcode'),
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    calories: real('calories').notNull(),
    proteinG: real('protein_g').notNull(),
    carbsG: real('carbs_g').notNull(),
    fatsG: real('fats_g').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('scan_history_user_idx').on(table.userId)]
);

export const recipes = pgTable(
  'recipes',
  {
    id: text('id').primaryKey(), // e.g. 'bf-01', 'ln-01', 'dn-01', 'sn-01', 'jc-01'
    category: text('category').notNull(), // 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'juice'
    diaryMealType: text('diary_meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner' | 'snack'
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    taglineAr: text('tagline_ar').notNull(),
    taglineEn: text('tagline_en').notNull(),
    benefitAr: text('benefit_ar').notNull(),
    benefitEn: text('benefit_en').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    cookMinutes: integer('cook_minutes').notNull(),
    servingsCount: integer('servings_count').default(1).notNull(),
    servingAr: text('serving_ar').notNull(),
    servingEn: text('serving_en').notNull(),
    servingGrams: real('serving_grams').notNull(),
    calories: real('calories').notNull(),
    proteinG: real('protein_g').notNull(),
    carbsG: real('carbs_g').notNull(),
    fatsG: real('fats_g').notNull(),
    saturatedFatG: real('saturated_fat_g').notNull(),
    unsaturatedFatG: real('unsaturated_fat_g'),
    fiberG: real('fiber_g').notNull(),
    sugarG: real('sugar_g').notNull(),
    addedSugarG: real('added_sugar_g').notNull(),
    sodiumMg: real('sodium_mg').notNull(),
    cholesterolMg: real('cholesterol_mg').notNull(),
    calciumMg: real('calcium_mg'),
    ironMg: real('iron_mg'),
    potassiumMg: real('potassium_mg'),
    magnesiumMg: real('magnesium_mg'),
    vitaminAMcg: real('vitamin_a_mcg'),
    vitaminCMg: real('vitamin_c_mg'),
    vitaminDMcg: real('vitamin_d_mcg'),
    drinkKind: text('drink_kind'),
    isModifiedLighter: boolean('is_modified_lighter').default(false).notNull(),
    sourceName: text('source_name').notNull(),
    sourceUrl: text('source_url').notNull(),
    calculationNoteAr: text('calculation_note_ar').notNull(),
    calculationNoteEn: text('calculation_note_en').notNull(),
    ingredientsAr: jsonb('ingredients_ar').$type<string[]>().notNull(),
    ingredientsEn: jsonb('ingredients_en').$type<string[]>().notNull(),
    stepsAr: jsonb('steps_ar').$type<string[]>().notNull(),
    stepsEn: jsonb('steps_en').$type<string[]>().notNull(),
    imageKey: text('image_key').unique(),
    imageUrl: text('image_url').unique(),
    imageThumbUrl: text('image_thumb_url').unique(),
    imageFilename: text('image_filename'),
    imageStatus: text('image_status').default('pending').notNull(), // 'pending' | 'uploading' | 'completed' | 'failed'
    imagePrompt: text('image_prompt').default('').notNull(),
    imageFormat: text('image_format').default('').notNull(),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    imageByteSize: integer('image_byte_size'),
    imageSha256: text('image_sha256').unique(),
    imageNeedsReview: boolean('image_needs_review').default(false).notNull(),
    imageUpdatedAt: timestamp('image_updated_at'),
    imageGenerationError: text('image_generation_error'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    isPublic: boolean('is_public').default(true).notNull(),
    recipeOrigin: text('recipe_origin').default('verified_catalog').notNull(), // 'verified_catalog' | 'user_custom' | 'ai_generated'
    verificationStatus: text('verification_status').default('calculated_from_references').notNull(), // 'calculated_from_references' | 'db_calculated' | 'partially_estimated' | 'user_entered'
    allergens: jsonb('allergens').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('recipes_category_idx').on(table.category),
    index('recipes_image_status_idx').on(table.imageStatus),
    index('recipes_owner_idx').on(table.createdByUserId),
  ]
);

export const imageGenerationJobs = pgTable(
  'image_generation_jobs',
  {
    id: serial('id').primaryKey(),
    recipeId: text('recipe_id')
      .references(() => recipes.id, { onDelete: 'cascade' })
      .notNull(),
    batchId: text('batch_id').notNull(),
    status: text('status').default('pending').notNull(), // 'pending' | 'generating' | 'uploading' | 'completed' | 'failed'
    attempts: integer('attempts').default(0).notNull(),
    maxAttempts: integer('max_attempts').default(4).notNull(),
    promptUsed: text('prompt_used').default('').notNull(),
    modelUsed: text('model_used').default('gemini-3.1-flash-lite-image').notNull(),
    errorMessage: text('error_message'),
    nextRetryAt: timestamp('next_retry_at'),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('image_jobs_recipe_idx').on(table.recipeId),
    index('image_jobs_status_idx').on(table.status),
    index('image_jobs_batch_idx').on(table.batchId),
  ]
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    activityType: text('activity_type').notNull(), // 'walking' | 'running' | 'cycling' | 'swimming' | 'strength' | 'yoga' | 'stretching' | 'home_workout' | 'other'
    durationMin: integer('duration_min').notNull(),
    intensity: text('intensity').default('moderate').notNull(), // 'light' | 'moderate' | 'vigorous'
    steps: integer('steps'),
    note: text('note').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('activity_logs_user_date_idx').on(table.userId, table.logDate)]
);

export const bodyMeasurements = pgTable(
  'body_measurements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    heightCm: real('height_cm').notNull(),
    waistCm: real('waist_cm').notNull(),
    hipCm: real('hip_cm'),
    chestCm: real('chest_cm'),
    armCm: real('arm_cm'),
    thighCm: real('thigh_cm'),
    whtr: real('whtr').notNull(),
    note: text('note').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('body_measurements_user_date_idx').on(table.userId, table.logDate)]
);

export const habitDefinitions = pgTable(
  'habit_definitions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    habitKey: text('habit_key').notNull(),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    category: text('category').default('wellness').notNull(), // 'hydration' | 'nutrition' | 'movement' | 'sleep' | 'wellness'
    isDefault: boolean('is_default').default(false).notNull(),
    active: boolean('active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('habit_definitions_user_idx').on(table.userId)]
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    habitId: integer('habit_id')
      .references(() => habitDefinitions.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    completed: boolean('completed').default(true).notNull(),
    note: text('note').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('habit_logs_user_date_idx').on(table.userId, table.logDate),
    uniqueIndex('habit_logs_user_habit_date_uidx').on(table.userId, table.habitId, table.logDate),
  ]
);

export const notificationPreferences = pgTable('notification_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  timezone: text('timezone').default('Asia/Riyadh').notNull(),
  quietStart: text('quiet_start').default('22:30').notNull(),
  quietEnd: text('quiet_end').default('07:00').notNull(),
  browserPushEnabled: boolean('browser_push_enabled').default(false).notNull(),
  pushRemindersEnabled: boolean('push_reminders_enabled').default(true).notNull(),
  pushActivityEnabled: boolean('push_activity_enabled').default(true).notNull(),
  pushImportantEnabled: boolean('push_important_enabled').default(true).notNull(),
  emailDigestEnabled: boolean('email_digest_enabled').default(true).notNull(),
  emailDigestFreq: text('email_digest_freq').default('daily').notNull(), // 'daily' | 'weekly' | 'off'
  emailSecurityEnabled: boolean('email_security_enabled').default(true).notNull(),
  emailAccountEnabled: boolean('email_account_enabled').default(true).notNull(),
  emailRemindersEnabled: boolean('email_reminders_enabled').default(true).notNull(),
  emailUpdatesEnabled: boolean('email_updates_enabled').default(true).notNull(),
  waterEnabled: boolean('water_enabled').default(true).notNull(),
  waterIntervalMin: integer('water_interval_min').default(120).notNull(),
  waterStart: text('water_start').default('08:00').notNull(),
  waterEnd: text('water_end').default('21:00').notNull(),
  mealRemindersEnabled: boolean('meal_reminders_enabled').default(true).notNull(),
  breakfastTime: text('breakfast_time').default('08:30').notNull(),
  lunchTime: text('lunch_time').default('13:30').notNull(),
  dinnerTime: text('dinner_time').default('20:00').notNull(),
  snackTime: text('snack_time').default('17:00').notNull(),
  activityReminderEnabled: boolean('activity_reminder_enabled').default(true).notNull(),
  activityTime: text('activity_time').default('18:00').notNull(),
  habitReminderEnabled: boolean('habit_reminder_enabled').default(true).notNull(),
  habitTime: text('habit_time').default('21:00').notNull(),
  motivationalEnabled: boolean('motivational_enabled').default(true).notNull(),
  activeDays: jsonb('active_days').$type<string[]>().default(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'water' | 'meal' | 'activity' | 'habit' | 'motivation' | 'email' | 'system'
    dedupeKey: text('dedupe_key').default('').notNull(),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    bodyAr: text('body_ar').notNull(),
    bodyEn: text('body_en').notNull(),
    actionRoute: text('action_route').default('/dashboard').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    scheduledFor: text('scheduled_for').default('').notNull(),
    channel: text('channel').default('in_app').notNull(), // 'in_app' | 'browser' | 'email'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_read_idx').on(table.userId, table.isRead),
    index('notifications_user_dedupe_idx').on(table.userId, table.dedupeKey),
  ]
);

export const emailLogs = pgTable(
  'email_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recipientEmail: text('recipient_email').notNull(),
    emailType: text('email_type').notNull(), // 'welcome' | 'email_verification' | 'password_reset' | 'password_changed' | 'login_security_alert' | 'email_changed' | 'daily_summary' | 'weekly_summary' | 'hydration_reminder' | 'meal_reminder' | 'goal_progress' | 'platform_update' | 'test_digest'
    category: text('category').default('reminders').notNull(), // 'security' | 'account' | 'reminders' | 'updates'
    idempotencyKey: text('idempotency_key').default('').notNull(),
    subject: text('subject').notNull(),
    htmlBody: text('html_body').notNull(),
    textBody: text('text_body').notNull(),
    status: text('status').default('preview').notNull(), // 'sent' | 'preview' | 'failed'
    provider: text('provider').default('outbox_preview').notNull(), // 'resend' | 'smtp' | 'outbox_preview'
    providerMessageId: text('provider_message_id'),
    attempts: integer('attempts').default(1).notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('email_logs_user_idx').on(table.userId),
    index('email_logs_user_idempotency_idx').on(table.userId, table.idempotencyKey),
  ]
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent').default('').notNull(),
    active: boolean('active').default(true).notNull(),
    lastUsedAt: timestamp('last_used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('push_subscriptions_user_idx').on(table.userId)]
);

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // 'user' | 'model'
    text: text('text').notNull(),
    verifiedSuggestions: jsonb('verified_suggestions')
      .$type<Array<Record<string, unknown>>>()
      .default([])
      .notNull(),
    lang: text('lang').default('ar').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_messages_user_idx').on(table.userId, table.id)]
);

export const userAchievements = pgTable(
  'user_achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    badgeKey: text('badge_key').notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_achievements_user_badge_uidx').on(table.userId, table.badgeKey)]
);

export const rbacAuditLogs = pgTable(
  'rbac_audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
    targetEmail: text('target_email'),
    action: text('action').notNull(),
    previousRole: text('previous_role'),
    newRole: text('new_role'),
    outcome: text('outcome').notNull(), // 'allowed' | 'denied' | 'error'
    reason: text('reason'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('rbac_audit_logs_created_idx').on(table.createdAt),
    index('rbac_audit_logs_action_idx').on(table.action),
  ]
);

export const userSubscriptions = pgTable(
  'user_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    planTier: text('plan_tier').default('free').notNull(), // 'free' | 'premium' | 'pro'
    status: text('status').default('active').notNull(), // 'active' | 'trialing' | 'inactive'
    provider: text('provider').default('none').notNull(), // 'none' | 'stripe' | 'paddle' | 'moyasar'
    externalCustomerId: text('external_customer_id'),
    externalSubscriptionId: text('external_subscription_id'),
    aiRecipesUsedThisMonth: integer('ai_recipes_used_this_month').default(0).notNull(),
    usageMonthKey: text('usage_month_key').default('').notNull(), // YYYY-MM
    currentPeriodEnd: timestamp('current_period_end'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check('user_subscriptions_tier_check', sql`${table.planTier} IN ('free', 'premium', 'pro')`),
    check('user_subscriptions_status_check', sql`${table.status} IN ('active', 'trialing', 'inactive')`),
  ]
);

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    bucketKey: text('bucket_key').primaryKey(),
    count: integer('count').default(1).notNull(),
    windowExpiresAt: timestamp('window_expires_at').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('rate_limit_buckets_expires_idx').on(table.windowExpiresAt)]
);

export const emailIdempotencyClaims = pgTable(
  'email_idempotency_claims',
  {
    claimKey: text('claim_key').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').default('claimed').notNull(), // 'claimed' | 'sent' | 'failed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('email_idempotency_claims_user_idx').on(table.userId)]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  goals: one(nutritionGoals, {
    fields: [users.id],
    references: [nutritionGoals.userId],
  }),
  notificationPreferences: one(notificationPreferences, {
    fields: [users.id],
    references: [notificationPreferences.userId],
  }),
  mealEntries: many(mealEntries),
  waterLogs: many(waterLogs),
  mealPlanItems: many(mealPlanItems),
  favoriteFoods: many(favoriteFoods),
  weightLogs: many(weightLogs),
  activityLogs: many(activityLogs),
  bodyMeasurements: many(bodyMeasurements),
  habitDefinitions: many(habitDefinitions),
  habitLogs: many(habitLogs),
  notifications: many(notifications),
  emailLogs: many(emailLogs),
  pushSubscriptions: many(pushSubscriptions),
  aiAnalyses: many(aiAnalyses),
  scanHistory: many(scanHistory),
  aiMessages: many(aiMessages),
  userAchievements: many(userAchievements),
  subscription: one(userSubscriptions, {
    fields: [users.id],
    references: [userSubscriptions.userId],
  }),
}));

export const mealEntriesRelations = relations(mealEntries, ({ one }) => ({
  user: one(users, { fields: [mealEntries.userId], references: [users.id] }),
  food: one(foods, { fields: [mealEntries.foodId], references: [foods.id] }),
  product: one(products, { fields: [mealEntries.productBarcode], references: [products.barcode] }),
}));

export const recipesRelations = relations(recipes, ({ many }) => ({
  imageJobs: many(imageGenerationJobs),
}));

export const imageGenerationJobsRelations = relations(imageGenerationJobs, ({ one }) => ({
  recipe: one(recipes, { fields: [imageGenerationJobs.recipeId], references: [recipes.id] }),
}));
