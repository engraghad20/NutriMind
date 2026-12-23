import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, MessageCircle, Radio } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

export const NUTRIMIND_TELEGRAM_CHANNEL_URL = 'https://t.me/NutriMindOfficial';
export const NUTRIMIND_TELEGRAM_GROUP_URL = 'https://t.me/NutriMind0';

type ActiveSpace = 'channel' | 'group' | null;

function TelegramMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21.5 3.5 2.5 11l7 2.5L19 6l-6.5 9.5 6.5 4.5 2.5-16.5Z" />
    </svg>
  );
}

/**
 * Abstract architectural diagram illustrating the two distinct spaces:
 * - One directional wave line representing the curated broadcast channel.
 * - Three intersecting open rings representing shared conversation & support.
 * Uses pure geometric brand tokens with zero cartoon styling or fabricated metrics.
 */
function CommunityArchitectureDiagram({
  activeSpace,
  reducedMotion,
  isAr,
}: {
  activeSpace: ActiveSpace;
  reducedMotion: boolean | null;
  isAr: boolean;
}) {
  const channelActive = activeSpace === 'channel';
  const groupActive = activeSpace === 'group';
  const dimmed = activeSpace !== null;

  return (
    <div
      className="relative mt-8 pt-6 border-t border-[#E9EAE3] dark:border-white/10"
      aria-hidden="true"
    >
      <div
        dir="ltr"
        className="flex items-center justify-between gap-4 text-[11px] font-medium text-[#536258] dark:text-[#9EB1A5] mb-4"
      >
        <span
          className="inline-flex items-center gap-1.5 transition-opacity duration-300"
          style={{ opacity: groupActive ? 0.45 : 1 }}
        >
          <span className="nm-mono text-[10px]">01</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span dir={isAr ? 'rtl' : 'ltr'}>
            {isAr ? 'مسار البث (القناة)' : 'Broadcast stream'}
          </span>
        </span>
        <span
          className="inline-flex items-center gap-1.5 transition-opacity duration-300"
          style={{ opacity: channelActive ? 0.45 : 1 }}
        >
          <span className="nm-mono text-[10px]">02</span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span dir={isAr ? 'rtl' : 'ltr'}>
            {isAr ? 'مسار الحوار (المجموعة)' : 'Shared dialogue'}
          </span>
        </span>
      </div>

      <svg
        viewBox="0 0 420 124"
        fill="none"
        className="w-full h-auto overflow-visible"
        role="presentation"
      >
        {/* Subtle editorial baseline grid */}
        <line
          x1="0"
          y1="62"
          x2="420"
          y2="62"
          stroke="currentColor"
          className="text-[#243D2D]/10 dark:text-white/10"
          strokeWidth="1"
          strokeDasharray="3 5"
        />

        {/* Space 01: Curated Broadcast Channel (concentric signal arcs from left node) */}
        <g
          className="transition-opacity duration-300"
          style={{ opacity: dimmed && !channelActive ? 0.35 : 1 }}
        >
          <motion.path
            d="M44 62 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0"
            className="fill-[#102D22] dark:fill-[#A9C98D]"
            animate={
              reducedMotion
                ? undefined
                : { scale: channelActive ? 1.25 : 1 }
            }
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: '44px 62px' }}
          />
          <motion.path
            d="M66 36 A36 36 0 0 1 66 88"
            className="stroke-[#245B43] dark:stroke-[#A9C98D]"
            strokeWidth={channelActive ? 2.2 : 1.5}
            strokeLinecap="round"
            initial={false}
            animate={
              reducedMotion
                ? undefined
                : { x: channelActive ? 3 : 0, opacity: channelActive ? 1 : 0.78 }
            }
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M84 22 A58 58 0 0 1 84 102"
            className="stroke-[#245B43]/70 dark:stroke-[#A9C98D]/70"
            strokeWidth={channelActive ? 1.9 : 1.3}
            strokeLinecap="round"
            initial={false}
            animate={
              reducedMotion
                ? undefined
                : { x: channelActive ? 5 : 0, opacity: channelActive ? 0.95 : 0.56 }
            }
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M104 10 A80 80 0 0 1 104 114"
            className="stroke-[#A9C98D] dark:stroke-[#66C48C]/60"
            strokeWidth={channelActive ? 1.6 : 1.15}
            strokeLinecap="round"
            initial={false}
            animate={
              reducedMotion
                ? undefined
                : { x: channelActive ? 7 : 0, opacity: channelActive ? 0.9 : 0.45 }
            }
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
          <text
            x="44"
            y="112"
            textAnchor="middle"
            className="fill-[#245B43] dark:fill-[#A9C98D] text-[10px]"
            style={{ fontFamily: '"IBM Plex Mono", monospace' }}
          >
            01
          </text>
        </g>

        {/* Quiet bridge connector */}
        <line
          x1="158"
          y1="62"
          x2="232"
          y2="62"
          className="stroke-[#245B43]/25 dark:stroke-white/20"
          strokeWidth="1"
        />
        <circle
          cx="195"
          cy="62"
          r="2.5"
          className="fill-[#A9C98D] dark:fill-[#66C48C]"
        />

        {/* Space 02: Living Community Group (interlocking balanced orbits) */}
        <g
          className="transition-opacity duration-300"
          style={{ opacity: dimmed && !groupActive ? 0.35 : 1 }}
        >
          <motion.circle
            cx="296"
            cy="56"
            r="34"
            className="stroke-[#245B43] dark:stroke-[#A9C98D]"
            strokeWidth={groupActive ? 2.1 : 1.4}
            fill="none"
            animate={
              reducedMotion
                ? undefined
                : { cx: groupActive ? 292 : 296 }
            }
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.circle
            cx="336"
            cy="56"
            r="34"
            className="stroke-[#102D22] dark:stroke-[#66C48C]"
            strokeWidth={groupActive ? 2.1 : 1.4}
            fill="none"
            animate={
              reducedMotion
                ? undefined
                : { cx: groupActive ? 340 : 336 }
            }
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.circle
            cx="316"
            cy="74"
            r="30"
            className="stroke-[#A9C98D] dark:stroke-[#A9C98D]/80"
            strokeWidth={groupActive ? 2 : 1.3}
            fill="none"
            animate={
              reducedMotion
                ? undefined
                : { cy: groupActive ? 78 : 74 }
            }
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />
          <circle
            cx="316"
            cy="61"
            r="3.2"
            className="fill-[#102D22] dark:fill-[#DCEBDD]"
          />
          <text
            x="386"
            y="112"
            textAnchor="middle"
            className="fill-[#245B43] dark:fill-[#A9C98D] text-[10px]"
            style={{ fontFamily: '"IBM Plex Mono", monospace' }}
          >
            02
          </text>
        </g>
      </svg>

      <p className="mt-3 text-xs leading-relaxed text-[#536258] dark:text-[#9EB1A5]">
        {activeSpace === 'channel'
          ? isAr
            ? 'القناة الرسمية مخصّصة للمحتوى المنتقى والتحديثات الهادئة التي تصلك بوضوح ودون تشتيت.'
            : 'The official channel is a calm broadcast for curated insights and platform updates.'
          : activeSpace === 'group'
            ? isAr
              ? 'المجموعة مساحة تفاعلية مفتوحة للحوار، وتبادل التجارب، والتشجيع المتبادل بين الأعضاء.'
              : 'The group is an open table for conversation, shared experiences, and steady encouragement.'
            : isAr
              ? 'مساحتان متكاملتان على تيليجرام: واحدة للمتابعة الهادئة، وأخرى للتفاعل والصحبة الصحية.'
              : 'Two complementary spaces on Telegram — one for calm reading, one for shared momentum.'}
      </p>
    </div>
  );
}

export function CommunityExperience() {
  const { lang } = useApp();
  const isAr = lang === 'ar';
  const prefersReducedMotion = useReducedMotion();
  const [activeSpace, setActiveSpace] = useState<ActiveSpace>(null);

  const channelTopics = isAr
    ? ['محتوى صحي وأفكار عملية', 'نصائح وتوعية متزنة', 'أخبار وتحديثات NutriMind']
    : ['Practical nutrition notes', 'Balanced everyday guidance', 'NutriMind updates'];

  const groupTopics = isAr
    ? ['نقاشات وتبادل تجارب', 'تحديات صحية ومحفّزة', 'مشاركة الوجبات والإنجازات الصغيرة']
    : ['Open discussions & experiences', 'Encouraging health challenges', 'Shared meals & small wins'];

  const revealProps = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 'some' as const },
          transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section
      id="community"
      aria-labelledby="community-heading"
      className="relative scroll-mt-24 py-20 sm:py-24 lg:py-28 border-t border-[#E9EAE3] dark:border-white/10"
    >
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
          {/* A. Editorial Narrative & Abstract Connection Architecture */}
          <motion.div
            {...revealProps(0)}
            className="lg:col-span-5 lg:sticky lg:top-28"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[#245B43] dark:text-[#A9C98D] mb-5">
              <span>{isAr ? 'مجتمع NutriMind' : 'NutriMind Community'}</span>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#536258] dark:text-[#9EB1A5]">
                <TelegramMark className="w-3.5 h-3.5" />
                {isAr ? 'تيليجرام' : 'Telegram'}
              </span>
            </div>

            <h2
              id="community-heading"
              className={`font-semibold text-[#102D22] dark:text-[#EEF3EF] ${
                isAr
                  ? 'text-[clamp(1.95rem,3.4vw,3.1rem)] leading-[1.28]'
                  : 'text-[clamp(2rem,3.5vw,3.2rem)] leading-[1.08] tracking-[-0.025em]'
              }`}
            >
              {isAr ? (
                <>
                  رحلتك الصحية
                  <br />
                  ما تحتاج تكون لحالك.
                </>
              ) : (
                <>
                  Your health journey
                  <br />
                  doesn’t need to be{' '}
                  <span className="nm-editorial-serif italic font-normal text-[#245B43] dark:text-[#A9C98D]">
                    solo.
                  </span>
                </>
              )}
            </h2>

            <p className="mt-5 text-[15px] sm:text-base leading-[1.85] text-[#3D4C42] dark:text-[#BFCFC4] max-w-[46ch]">
              {isAr
                ? 'تحب تتعلم أكثر عن التغذية؟ تحتاج دفعة تحفيز بين فترة وفترة؟ أو ودك تشارك إنجازاتك وتجاربك مع أشخاص يشاركونك نفس الاهتمام؟ جهّزنا لك مساحة تجمعنا على حب الصحة والحركة والحياة المتوازنة. تعال نكمل الرحلة مع بعض.'
                : 'Curious to learn more about everyday nutrition? Looking for a steady nudge when momentum dips? Or hoping to share meals, lessons, and small wins with people on the same wavelength? We built a calm space around food, movement, and balanced living. Come continue the journey together.'}
            </p>

            <CommunityArchitectureDiagram
              activeSpace={activeSpace}
              reducedMotion={prefersReducedMotion}
              isAr={isAr}
            />
          </motion.div>

          {/* B & C. Dual-Plane Architectural Destinations (Always Visible, Distinct Roles) */}
          <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6">
            {/* B. Official Channel — Deep Forest Sanctuary Plane */}
            <motion.article
              {...revealProps(0.08)}
              onMouseEnter={() => setActiveSpace('channel')}
              onMouseLeave={() => setActiveSpace(null)}
              onFocus={() => setActiveSpace('channel')}
              onBlur={() => setActiveSpace(null)}
              className="group relative rounded-[24px] sm:rounded-[28px] bg-[#102D22] dark:bg-[#0F241B] text-white border border-[#102D22] dark:border-white/12 p-6 sm:p-8 lg:p-9 transition-transform duration-300 hover:-translate-y-0.5"
            >
              {/* Subtle top hairline shimmer accent */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 sm:inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#A9C98D]/45 to-transparent"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#A9C98D]">
                  <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="nm-mono text-[11px] opacity-85">01</span>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span>{isAr ? 'القناة الرسمية' : 'Official channel'}</span>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="text-[#D2DFD6] font-normal">
                    {isAr ? 'محتوى وتحديثات' : 'Curated broadcast'}
                  </span>
                </div>

                <span
                  dir="ltr"
                  className="nm-mono text-[11px] text-[#B8CBBF] tracking-[0.01em]"
                >
                  @NutriMindOfficial
                </span>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 space-y-3">
                  <h3
                    dir="ltr"
                    className={`text-2xl sm:text-[1.7rem] font-semibold tracking-[-0.02em] text-white ${
                      isAr ? 'text-right' : 'text-left'
                    }`}
                  >
                    NutriMind | Official
                  </h3>
                  <p className="text-[14.5px] sm:text-[15px] leading-[1.8] text-[#E4ECE6]">
                    {isAr
                      ? 'مكانك للمحتوى الصحي المفيد، والأفكار الجديدة، والنصائح، وآخر أخبار وتحديثات NutriMind.'
                      : 'Your space for thoughtful nutrition notes, fresh everyday ideas, balanced guidance, and the latest NutriMind updates.'}
                  </p>
                </div>

                <div className="md:col-span-5 md:border-s md:border-white/12 md:ps-6">
                  <p className="text-[11px] font-medium text-[#A9C98D] mb-2.5">
                    {isAr ? 'ما ستجده في القناة' : 'Inside the channel'}
                  </p>
                  <ul className="divide-y divide-white/10 text-[13px] text-[#D7E4DB]">
                    {channelTopics.map((topic) => (
                      <li key={topic} className="py-2 first:pt-0 last:pb-0">
                        {topic}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-7 pt-5 border-t border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <a
                  href={NUTRIMIND_TELEGRAM_CHANNEL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    isAr
                      ? 'اكتشف قناتنا NutriMind Official على تيليجرام (يفتح في نافذة جديدة)'
                      : 'Explore our NutriMind Official channel on Telegram (opens in a new tab)'
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[#A9C98D] hover:bg-[#BAD6A1] active:scale-[0.99] text-[#102D22] text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A9C98D]"
                >
                  <span>{isAr ? 'اكتشف قناتنا' : 'Explore our channel'}</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </a>

                <span className="inline-flex items-center gap-1.5 text-xs text-[#B8CBBF]">
                  <TelegramMark className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'يفتح في تطبيق تيليجرام' : 'Opens in Telegram'}</span>
                </span>
              </div>
            </motion.article>

            {/* C. Community Group — Warm Ivory & Soft Mint Living Plane */}
            <motion.article
              {...revealProps(0.14)}
              onMouseEnter={() => setActiveSpace('group')}
              onMouseLeave={() => setActiveSpace(null)}
              onFocus={() => setActiveSpace('group')}
              onBlur={() => setActiveSpace(null)}
              className="group relative rounded-[24px] sm:rounded-[28px] bg-gradient-to-br from-[#FFFFFF] via-[#FFFFFF] to-[#EFF5EE] dark:from-[#12221A] dark:via-[#112019] dark:to-[#162920] text-[#102D22] dark:text-[#EEF3EF] border border-[#DCE5D9] dark:border-white/12 p-6 sm:p-8 lg:p-9 transition-transform duration-300 hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#245B43] dark:text-[#A9C98D]">
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="nm-mono text-[11px] opacity-85">02</span>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span>{isAr ? 'المجموعة التفاعلية' : 'Community group'}</span>
                  <span aria-hidden="true" className="opacity-40">
                    ·
                  </span>
                  <span className="text-[#4E5D53] dark:text-[#BFCFC4] font-normal">
                    {isAr ? 'حوار وتجارب وتحديات' : 'Shared dialogue'}
                  </span>
                </div>

                <span
                  dir="ltr"
                  className="nm-mono text-[11px] text-[#4E5D53] dark:text-[#9EB1A5] tracking-[0.01em]"
                >
                  @NutriMind0
                </span>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 space-y-3">
                  <h3
                    dir="ltr"
                    className={`text-2xl sm:text-[1.7rem] font-semibold tracking-[-0.02em] text-[#102D22] dark:text-[#EEF3EF] ${
                      isAr ? 'text-right' : 'text-left'
                    }`}
                  >
                    NutriMind Community
                  </h3>
                  <p className="text-[14.5px] sm:text-[15px] leading-[1.8] text-[#3A4940] dark:text-[#C9D7CE]">
                    {isAr
                      ? 'هنا المساحة اللي نشارك فيها تجاربنا، ونتناقش، ونتحدى بعض، ونحتفل بكل خطوة صغيرة نحو حياة صحية أفضل.'
                      : 'The welcoming space where we share real experiences, swap ideas, take on friendly challenges, and celebrate every small step toward healthier living.'}
                  </p>
                </div>

                <div className="md:col-span-5 md:border-s md:border-[#DCE5D9] dark:md:border-white/12 md:ps-6">
                  <p className="text-[11px] font-medium text-[#245B43] dark:text-[#A9C98D] mb-2.5">
                    {isAr ? 'ما يحدث داخل المجموعة' : 'How we show up'}
                  </p>
                  <ul className="divide-y divide-[#E4EBE1] dark:divide-white/10 text-[13px] text-[#324138] dark:text-[#D1DFD6]">
                    {groupTopics.map((topic) => (
                      <li key={topic} className="py-2 first:pt-0 last:pb-0">
                        {topic}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-7 pt-5 border-t border-[#E4EBE1] dark:border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <a
                  href={NUTRIMIND_TELEGRAM_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    isAr
                      ? 'كن جزءاً من مجتمعنا NutriMind Community على تيليجرام (يفتح في نافذة جديدة)'
                      : 'Become part of NutriMind Community on Telegram (opens in a new tab)'
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[#102D22] hover:bg-[#193F30] dark:bg-[#DCEBDD] dark:hover:bg-[#E7F2E8] active:scale-[0.99] text-white dark:text-[#102D22] text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245B43] dark:focus-visible:outline-[#A9C98D]"
                >
                  <span>{isAr ? 'كن جزءاً من مجتمعنا' : 'Be part of our community'}</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </a>

                <span className="inline-flex items-center gap-1.5 text-xs text-[#4E5D53] dark:text-[#9EB1A5]">
                  <TelegramMark className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'يفتح في تطبيق تيليجرام' : 'Opens in Telegram'}</span>
                </span>
              </div>
            </motion.article>

            {/* D. Warm Closing Message */}
            <motion.div
              {...revealProps(0.2)}
              className="mt-1 pt-5 border-t border-[#E9EAE3] dark:border-white/10 flex flex-col sm:flex-row sm:items-baseline justify-between gap-3"
            >
              <p className="text-[14px] leading-[1.75] text-[#3D4C42] dark:text-[#BFCFC4] max-w-[58ch]">
                {isAr ? (
                  <>
                    <span dir="ltr">NutriMind</span> ليست مجرد أداة لحساب السعرات أو ترتيب الوجبات، بل أسلوب حياة متوازن نتعلّمه ونستمر فيه معاً بهدوء ووضوح.
                  </>
                ) : (
                  'NutriMind is more than a place to count calories or arrange meals — it is a calmer way to build lasting habits alongside people who care about the same things.'
                )}
              </p>
              <span className="shrink-0 text-[11px] font-medium text-[#5B655D] dark:text-[#8EA195]">
                {isAr ? 'روابط خارجية مباشرة إلى تيليجرام' : 'Direct links to Telegram'}
              </span>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
