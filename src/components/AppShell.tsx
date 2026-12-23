import React, { useEffect, useState } from 'react';
import {
  Bell,
  Sparkles,
  ChevronRight,
  Globe,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Moon,
  ScanLine,
  Sun,
  User,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { BrandLogo } from './BrandLogo';

export type AppRoute =
  | '/dashboard'
  | '/meals'
  | '/planner'
  | '/scan'
  | '/library'
  | '/activity'
  | '/habits'
  | '/body-insights'
  | '/notifications'
  | '/assistant'
  | '/progress'
  | '/profile'
  | '/admin';

interface NavHubItem {
  path: AppRoute;
  matchPaths: AppRoute[];
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AppShell({
  currentPath,
  onNavigate,
  children,
}: {
  currentPath: AppRoute;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}) {
  const {
    lang,
    setLang,
    theme,
    toggleTheme,
    t,
    dbUser,
    logout,
    isOnline,
    unreadNotifications,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAr = lang === 'ar';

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

  // Consolidated 5 Primary Product Hubs (keeps all 13 routes cleanly grouped)
  const navHubs: NavHubItem[] = [
    {
      path: '/dashboard',
      matchPaths: ['/dashboard'],
      label: t.nav.dashboard,
      mobileLabel: isAr ? 'الرئيسية' : 'Home',
      icon: LayoutDashboard,
    },
    {
      path: '/meals',
      matchPaths: ['/meals', '/library', '/planner', '/scan'],
      label: isAr ? 'التغذية والوجبات' : 'Nutrition',
      mobileLabel: isAr ? 'التغذية' : 'Nutrition',
      icon: UtensilsCrossed,
    },
    {
      path: '/progress',
      matchPaths: ['/progress', '/body-insights', '/activity', '/habits'],
      label: isAr ? 'التقدم واللياقة' : 'Progress',
      mobileLabel: isAr ? 'التقدم' : 'Progress',
      icon: LineChart,
    },
    {
      path: '/assistant',
      matchPaths: ['/assistant'],
      label: t.nav.assistant,
      mobileLabel: isAr ? 'المساعد' : 'Assistant',
      icon: Sparkles,
    },
    {
      path: '/profile',
      matchPaths: ['/profile', '/notifications', '/admin'],
      label: isAr ? 'الملف والإعدادات' : 'Profile & Settings',
      mobileLabel: isAr ? 'الحساب' : 'Profile',
      icon: User,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
  ];

  const isNavActive = (item: NavHubItem) => item.matchPaths.includes(currentPath);

  const routeTitles: Record<AppRoute, string> = {
    '/dashboard': t.nav.dashboard,
    '/meals': isAr ? 'اليومية والوصفات' : 'Diary & Recipes',
    '/library': t.nav.library,
    '/planner': t.nav.planner,
    '/scan': t.nav.scan,
    '/progress': t.nav.progress,
    '/body-insights': isAr ? 'قياسات الجسم' : 'Body Insights',
    '/activity': isAr ? 'النشاط البدني' : 'Activity & Workouts',
    '/habits': isAr ? 'العادات الصحية' : 'Healthy Habits',
    '/assistant': t.nav.assistant,
    '/profile': isAr ? 'الملف والإعدادات' : 'Profile & Settings',
    '/notifications': isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts',
    '/admin': t.nav.admin,
  };

  const currentLabel = routeTitles[currentPath] ?? t.brand;

  return (
    <div className="min-h-screen bg-[#F8F7F1] dark:bg-[#08120E] text-[#202923] dark:text-[#EEF3EF] flex flex-col md:flex-row overflow-x-clip">
      {/* Tablet Compact Icon Rail (768px - 1023px) */}
      <aside
        aria-label="Tablet navigation"
        className="hidden md:flex lg:hidden w-[74px] shrink-0 flex-col items-center bg-[#FFFFFF] dark:bg-[#0B1611] border-e border-[#E9EAE3] dark:border-white/9 sticky top-0 h-screen py-4 justify-between"
      >
        <div className="flex flex-col items-center gap-4 w-full px-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            title={t.brand}
            aria-label={t.brand}
            className="w-10 h-10 rounded-xl bg-[#1F4731] dark:bg-[#45B874] text-white dark:text-[#07140D] font-bold text-xs tracking-tight flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.03]"
          >
            NM
          </button>

          <nav className="flex flex-col items-center gap-1.5 w-full py-1">
            {navHubs.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => onNavigate(item.path)}
                  title={item.label}
                  aria-label={item.label}
                  className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#E5EFE3] dark:bg-[#193022] text-[#1F4731] dark:text-[#7BC47F]'
                      : 'text-[#5B6B60] dark:text-[#92A799] hover:bg-[#EFECE4] dark:hover:bg-[#15221A] hover:text-[#16211A] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  {item.badge && (
                    <span className="absolute top-1.5 end-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5 px-2">
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            className="w-10 h-9 rounded-xl flex items-center justify-center text-[#5B6B60] dark:text-[#92A799] hover:bg-[#EFECE4] dark:hover:bg-[#15221A] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            title={lang === 'ar' ? 'English' : 'العربية'}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="w-10 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-[#1F4731] dark:text-[#7BC47F] hover:bg-[#EFECE4] dark:hover:bg-[#15221A] cursor-pointer"
          >
            {lang === 'ar' ? 'EN' : 'ع'}
          </button>
          <button
            type="button"
            onClick={() => logout().then(() => onNavigate('/'))}
            title={t.nav.signOut}
            aria-label={t.nav.signOut}
            className="w-10 h-9 rounded-xl flex items-center justify-center text-[#5B6B60] dark:text-[#92A799] hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Desktop Editorial Sidebar (1024px+) */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col bg-[#FFFFFF] dark:bg-[#0B1611] border-e border-[#E9EAE3] dark:border-white/9 sticky top-0 h-screen">
        <div className="px-5 h-16 border-b border-[#E9EAE3] dark:border-white/9 flex items-center justify-between">
          <button type="button" onClick={() => onNavigate('/')} className="text-start cursor-pointer">
            <BrandLogo />
          </button>
        </div>

        <nav className="flex-1 px-3.5 py-6 space-y-1 overflow-y-auto" aria-label="Main navigation">
          <p className="px-3.5 pb-2 text-[11px] font-semibold text-[#778078] dark:text-[#7E9687] tracking-wide">
            {isAr ? 'مساحة العمل' : 'Workspace'}
          </p>
          {navHubs.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`group relative w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-[#DCEBDD]/75 dark:bg-[#163024] text-[#102D22] dark:text-[#A9C98D] font-semibold'
                    : 'text-[#4E5951] dark:text-[#A9BCB0] hover:bg-[#F8F7F1] dark:hover:bg-[#13231C] hover:text-[#102D22] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                      active
                        ? 'text-[#102D22] dark:text-[#A9C98D]'
                        : 'text-[#778078] dark:text-[#8CA395] group-hover:text-[#102D22] dark:group-hover:text-white'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-[11px] font-bold flex items-center justify-center nm-num">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#16211A]/8 dark:border-white/9 space-y-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-[#415146] dark:text-[#A9BCB0] hover:bg-[#EFECE4] dark:hover:bg-[#15221A] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 shrink-0 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 shrink-0" />
              )}
              <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-[#415146] dark:text-[#A9BCB0] hover:bg-[#EFECE4] dark:hover:bg-[#15221A] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              <Globe className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => logout().then(() => onNavigate('/'))}
            aria-label={t.nav.signOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5B6B60] dark:text-[#92A799] hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t.nav.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Compact Mobile Top Bar (44px — keeps combined mobile chrome strictly <= 15%) */}
        <header className="md:hidden sticky top-0 z-30 h-11 bg-[#FAF8F4]/92 dark:bg-[#0D1611]/92 backdrop-blur-md border-b border-[#16211A]/8 dark:border-white/9 px-2 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-[#16211A] dark:text-[#EDF4EF] cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <span className="text-xs sm:text-sm font-semibold text-[#202923] dark:text-[#EEF3EF] truncate px-1 min-w-0">
            {currentLabel}
          </span>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/scan')}
              aria-label={t.nav.scan}
              className="min-h-[38px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#102D22] dark:text-[#A9C98D] cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/notifications')}
              aria-label={isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts'}
              className="relative min-h-[38px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#102D22] dark:text-[#A9C98D] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 end-1 min-w-[14px] h-[14px] px-1 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              className="min-h-[38px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#102D22] dark:text-[#A9C98D] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="min-h-[34px] min-w-[36px] px-2 rounded-lg border border-[#E9EAE3] dark:border-white/14 text-[11px] font-semibold text-[#102D22] dark:text-[#A9C98D] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'ar' ? 'EN' : 'ع'}
            </button>
          </div>
        </header>

        {/* Tablet & Desktop Top Utility Bar */}
        <header className="hidden md:flex h-16 px-6 lg:px-8 border-b border-[#E9EAE3] dark:border-white/9 bg-[#F8F7F1]/92 dark:bg-[#08120E]/92 backdrop-blur-md sticky top-0 z-20 items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#202923] dark:text-[#EEF3EF] truncate">
            <span>{currentLabel}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/notifications')}
              aria-label={isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts'}
              title={isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts'}
              className="relative min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EAE3] dark:border-white/10 bg-white dark:bg-[#0E1A15] text-[#102D22] dark:text-[#A9C98D] flex items-center justify-center hover:bg-[#DCEBDD]/45 dark:hover:bg-[#13231C] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/scan')}
              className="min-h-[38px] px-4 rounded-xl bg-[#102D22] hover:bg-[#245B43] dark:bg-[#66C48C] dark:hover:bg-[#7DD19F] text-white dark:text-[#08120E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{t.nav.scan}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              className="flex items-center gap-2 ps-1.5 pe-2.5 py-1 rounded-xl hover:bg-[#EFEFE9] dark:hover:bg-[#13231C] transition-colors cursor-pointer"
            >
              {dbUser?.photoUrl ? (
                <img
                  src={dbUser.photoUrl}
                  alt={dbUser.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-[#E9EAE3] dark:border-white/15"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-xs font-semibold flex items-center justify-center">
                  {(dbUser?.displayName || dbUser?.email || 'R').slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className="hidden lg:inline text-xs font-semibold text-[#202923] dark:text-[#EEF3EF] max-w-[130px] truncate">
                {dbUser?.displayName || dbUser?.email}
              </span>
            </button>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div
            role="status"
            className="mx-4 sm:mx-8 mt-4 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm flex items-center gap-2.5"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t.common.offlineBanner}</span>
          </div>
        )}

        <main className="flex-1 max-w-6xl 2xl:max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-7">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom 5-Hub Navigation Bar (52px + safe area) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0B1510]/95 backdrop-blur-md border-t border-[#E9EAE3] dark:border-white/10 min-h-[52px] nm-safe-bottom px-1 grid grid-cols-5 items-center"
      >
        {navHubs.map((hub) => {
          const Icon = hub.icon;
          const active = isNavActive(hub);
          return (
            <button
              key={hub.path}
              type="button"
              onClick={() => onNavigate(hub.path)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[44px] gap-0.5 cursor-pointer ${
                active ? 'text-[#102D22] dark:text-[#A9C98D] font-semibold' : 'text-[#5B655D] dark:text-[#9CB0A3]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="text-[10px] leading-tight truncate max-w-[60px]">{hub.mobileLabel}</span>
              {hub.badge && (
                <span className="absolute top-1.5 end-3 min-w-[14px] h-[14px] px-1 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {hub.badge > 9 ? '9+' : hub.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Mobile Drawer Menu (Full 5-Hub + Quick Sub-Links) */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'قائمة التنقل' : 'Navigation menu'}
          className="md:hidden fixed inset-0 z-50 flex"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#F8F7F1] dark:bg-[#0B1510] h-full p-5 nm-safe-bottom flex flex-col justify-between shadow-xl overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E9EAE3] dark:border-white/10">
                <BrandLogo />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t.common.cancel}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#5B655D] dark:text-[#9CB0A3]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {navHubs.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        onNavigate(item.path);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        active
                          ? 'bg-[#DCEBDD]/80 dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D] font-semibold'
                          : 'text-[#4E5951] dark:text-[#A9BBB0]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        {item.badge && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E] text-[10px] font-bold flex items-center justify-center tabular-nums">
                            {item.badge}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 opacity-40 rtl:rotate-180" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                logout().then(() => onNavigate('/'));
              }}
              className="mt-4 min-h-[44px] w-full flex items-center gap-2.5 px-3.5 rounded-xl text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 font-medium shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.nav.signOut}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
