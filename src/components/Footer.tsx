import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { BrandLogo } from './BrandLogo';
import {
  NUTRIMIND_TELEGRAM_CHANNEL_URL,
  NUTRIMIND_TELEGRAM_GROUP_URL,
} from './CommunityExperience';

export function Footer({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const { lang, t } = useApp();
  const isAr = lang === 'ar';
  const prefersReducedMotion = useReducedMotion();

  const socialLinks = [
    {
      name: 'Instagram',
      href: 'https://www.instagram.com/raghad_alshawafy?avpt=dTNhZDRoMml4MGs=',
      svg: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      ),
    },
    {
      name: 'X (Twitter)',
      href: 'https://x.com/RaghadAlshawafy',
      svg: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
          <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
          <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
        </svg>
      ),
    },
    {
      name: 'LinkedIn',
      href: 'https://www.linkedin.com/in/raghad-alshawafy?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      svg: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect width="4" height="12" x="2" y="9" />
          <circle cx="4" cy="4" r="2" />
        </svg>
      ),
    },
  ];

  return (
    <footer className="mt-16 pb-8 pt-4">
      <div className="max-w-[1380px] mx-auto px-3.5 sm:px-6 lg:px-10">
        <div className="relative rounded-[28px] sm:rounded-[34px] overflow-hidden bg-gradient-to-b from-[#243D2D] via-[#1B3123] to-[#122017] text-white border border-[#1C2921]/10 dark:border-white/10">
          <div className="relative z-10 pt-10 sm:pt-12 lg:pt-14 pb-5 px-5 sm:px-10 lg:px-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
              {/* Brand Column */}
              <div className="lg:col-span-5 space-y-4">
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="text-start cursor-pointer"
                >
                  <BrandLogo light layout="stacked" />
                </button>
                <p className="text-sm text-white/80 leading-relaxed max-w-xs">
                  {isAr ? t.footer.desc : 'A smarter, calmer architecture for daily nutrition and wellness.'}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {socialLinks.map((item) => (
                    <motion.a
                      key={item.name}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                      aria-label={item.name}
                      title={item.name}
                      className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 flex items-center justify-center text-white/85 hover:text-white transition-colors cursor-pointer"
                    >
                      {item.svg}
                    </motion.a>
                  ))}
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/75">
                  <a
                    href={NUTRIMIND_TELEGRAM_CHANNEL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#A9C98D] transition-colors min-h-[36px]"
                  >
                    <span>{isAr ? 'قناة تيليجرام الرسمية' : 'Telegram Channel'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  </a>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <a
                    href={NUTRIMIND_TELEGRAM_GROUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#A9C98D] transition-colors min-h-[36px]"
                  >
                    <span>{isAr ? 'مجتمع NutriMind' : 'NutriMind Community'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {/* 3-Column Platform & Support Navigation */}
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-6 sm:gap-8 text-sm">
                <div>
                  <h3 className="text-xs font-semibold tracking-[0.04em] text-white/65 mb-3">
                    {isAr ? 'المنصة' : 'Platform'}
                  </h3>
                  <ul className="space-y-1 text-white/82">
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/dashboard')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.dashboard : 'Dashboard'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/meals')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.meals : 'Daily Meals'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/planner')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.planner : 'Meal Planner'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/scan')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.scan : 'Food Scanner'}
                      </button>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold tracking-[0.04em] text-white/65 mb-3">
                    {isAr ? 'الأدوات' : 'Tools'}
                  </h3>
                  <ul className="space-y-1 text-white/82">
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/assistant')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.assistant : 'AI Assistant'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/library')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.library : 'Food Library'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/progress')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.nav.progress : 'Progress'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/guide')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.footer.guide : 'Nutrition Guide'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/sources')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? 'المصادر العلمية' : 'Scientific Sources'}
                      </button>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold tracking-[0.04em] text-white/65 mb-3">
                    {isAr ? 'الدعم' : 'Support'}
                  </h3>
                  <ul className="space-y-1 text-white/82">
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/about')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? 'عن NutriMind' : 'About'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/faq')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? 'الأسئلة الشائعة' : 'FAQ'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/contact')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {t.footer.contact}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/privacy')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.footer.privacy : 'Privacy'}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => onNavigate('/terms')}
                        className="hover:text-white transition-colors text-start cursor-pointer min-h-[38px] flex items-center"
                      >
                        {isAr ? t.footer.terms : 'Terms'}
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="mt-8 sm:mt-10 pt-5 border-t border-white/12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-white/75">
              <span>
                {isAr
                  ? '© 2026 NutriMind · مشروع رقمي تعليمي وتجريبي · لا يغني عن الاستشارة الطبية.'
                  : '© 2026 NutriMind · Educational & experimental project · Not medical advice.'}
              </span>
              <span className="font-medium text-white/95 nm-editorial-serif italic text-sm">
                {isAr ? t.footer.motto : 'Eat well. Live better.'}
              </span>
            </div>
          </div>

          <div className="relative w-full pt-2">
            <img
              src="/assets/opt/footer_berry_banner.webp"
              width={1400}
              height={481}
              alt={
                isAr
                  ? 'عصير أخضر صحي مع وعاء التوت الطازج والأفوكادو وأوراق خضراء'
                  : 'Green smoothie glass with fresh berry bowl, halved avocado, and botanical leaves'
              }
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-auto object-contain object-bottom block select-none pointer-events-none"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
