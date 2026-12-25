import React, { Component, Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { AppShell, type AppRoute } from './components/AppShell';
import type { MealType } from './components/AddMealModal';
import { LandingPage } from './pages/LandingPage';
import { LegalAndInfoPage, type InfoSlug } from './pages/LegalAndInfoPage';
import { AuthPage } from './pages/AuthPage';
import { BrandLogo } from './components/BrandLogo';

const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const MealsPage = lazy(() =>
  import('./pages/MealsPage').then((m) => ({ default: m.MealsPage }))
);
const MealPlannerPage = lazy(() =>
  import('./pages/MealPlannerPage').then((m) => ({ default: m.MealPlannerPage }))
);
const ScanPage = lazy(() =>
  import('./pages/ScanPage').then((m) => ({ default: m.ScanPage }))
);
const FoodLibraryPage = lazy(() =>
  import('./pages/FoodLibraryPage').then((m) => ({ default: m.FoodLibraryPage }))
);
const ActivityHabitsPage = lazy(() =>
  import('./pages/ActivityHabitsPage').then((m) => ({ default: m.ActivityHabitsPage }))
);
const BodyInsightsPage = lazy(() =>
  import('./pages/BodyInsightsPage').then((m) => ({ default: m.BodyInsightsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage }))
);
const ProgressPage = lazy(() =>
  import('./pages/ProgressPage').then((m) => ({ default: m.ProgressPage }))
);
const ProfileSettingsPage = lazy(() =>
  import('./pages/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);

function WorkspaceRouteSkeleton() {
  return (
    <div className="space-y-5 py-2" aria-busy="true">
      <div className="h-8 w-52 rounded-xl nm-skeleton" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-32 rounded-3xl nm-skeleton" />
        <div className="h-32 rounded-3xl nm-skeleton" />
        <div className="h-32 rounded-3xl nm-skeleton" />
      </div>
      <div className="h-64 rounded-3xl nm-skeleton" />
    </div>
  );
}

const PUBLIC_INFO_ROUTES: InfoSlug[] = [
  '/privacy',
  '/terms',
  '/guide',
  '/about',
  '/faq',
  '/sources',
  '/contact',
];

const APP_ROUTES: AppRoute[] = [
  '/dashboard',
  '/meals',
  '/planner',
  '/scan',
  '/library',
  '/activity',
  '/habits',
  '/body-insights',
  '/notifications',
  '/assistant',
  '/progress',
  '/profile',
  '/admin',
];

const ROUTE_ALIASES: Record<string, string> = {
  '/login': '/auth',
  '/signin': '/auth',
  '/signup': '/auth',
  '/register': '/auth',
  '/scanner': '/scan',
  '/meal-planner': '/planner',
  '/pricing': '/',
  '/resources': '/guide',
  '/faqs': '/faq',
  '/reminders': '/notifications',
  '/emails': '/notifications',
  '/fitness': '/activity',
  '/measurements': '/body-insights',
  '/careers': '/about',
};

function normalizePath(raw: string): string {
  const clean = raw.split('?')[0].replace(/\/+$/, '');
  const base = clean === '' ? '/' : clean;
  return ROUTE_ALIASES[base] || base;
}

export function getSafeRedirectTarget(rawSearch?: string): string | null {
  if (typeof window === 'undefined' && rawSearch === undefined) return null;
  const searchStr = rawSearch ?? window.location.search;
  const raw = new URLSearchParams(searchStr).get('redirect')?.trim() || '';
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  const base = normalizePath(raw);
  if (base === '/auth' || base === '/' || PUBLIC_INFO_ROUTES.includes(base as InfoSlug)) {
    return null;
  }
  if (!APP_ROUTES.includes(base as AppRoute) && base !== '/onboarding') {
    return null;
  }
  const queryIdx = raw.indexOf('?');
  return queryIdx >= 0 ? `${base}${raw.slice(queryIdx)}` : base;
}

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F5F0] dark:bg-[#0B120E] text-[#18241C] dark:text-[#EEF5F0] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#121C16] rounded-3xl border border-[#18241C]/10 dark:border-white/10 p-8 text-center space-y-4">
            <BrandLogo />
            <h1 className="text-xl font-bold">حدث خطأ غير متوقع · Something went wrong</h1>
            <p className="text-sm text-[#5A695F] dark:text-[#9EB3A5]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-xl bg-[#234E36] dark:bg-[#3EA368] text-white text-sm font-semibold cursor-pointer"
            >
              إعادة تحميل الصفحة · Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRouter() {
  const { lang, t, isAuthenticated, authReady, accountLoading, dbUser } = useApp();
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [routeState, setRouteState] = useState<Record<string, string>>({});

  const navigate = useCallback((nextPath: string, state?: Record<string, string>) => {
    const [, rawSearch] = nextPath.split('?');
    const clean = normalizePath(nextPath);
    const targetUrl = rawSearch ? `${clean}?${rawSearch}` : clean;
    const currentFull = `${normalizePath(window.location.pathname)}${window.location.search}`;
    if (targetUrl !== currentFull) {
      window.history.pushState({}, '', targetUrl);
    }
    setPath(clean);
    setRouteState(state || {});
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(normalizePath(window.location.pathname));
      setRouteState({});
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Redirect signed-in user off /auth automatically once account resolves (unless resetting password via token)
  useEffect(() => {
    if (!authReady || !isAuthenticated || accountLoading || !dbUser) return;
    if (path === '/auth') {
      const hasResetToken = new URLSearchParams(window.location.search).has('resetToken');
      if (!hasResetToken) {
        const redirectTarget = getSafeRedirectTarget();
        if (!dbUser.onboarded) {
          navigate(
            redirectTarget && redirectTarget !== '/onboarding'
              ? `/onboarding?redirect=${encodeURIComponent(redirectTarget)}`
              : '/onboarding'
          );
        } else {
          navigate(redirectTarget || '/dashboard');
        }
      }
    }
  }, [authReady, isAuthenticated, accountLoading, dbUser, path, navigate]);

  // If an unauthenticated visitor hits a protected route (e.g. /dashboard from an email CTA),
  // redirect them cleanly to /auth?redirect=<intended> so post-login lands right back there.
  useEffect(() => {
    if (!authReady || accountLoading || isAuthenticated) return;
    const requiresAuth = APP_ROUTES.includes(path as AppRoute) || path === '/onboarding';
    if (requiresAuth) {
      const fullTarget = `${path}${window.location.search || ''}`;
      const nextUrl = `/auth?redirect=${encodeURIComponent(fullTarget)}`;
      window.history.replaceState({}, '', nextUrl);
      setPath('/auth');
    }
  }, [authReady, accountLoading, isAuthenticated, path]);

  // Public landing & info pages render immediately without blocking on Firebase auth
  if (path === '/') {
    return <LandingPage onNavigate={navigate} />;
  }

  if (PUBLIC_INFO_ROUTES.includes(path as InfoSlug)) {
    return <LegalAndInfoPage slug={path as InfoSlug} onNavigate={navigate} />;
  }

  const isKnownAppRoute = APP_ROUTES.includes(path as AppRoute);
  const isOnboardingRoute = path === '/onboarding';
  const isAuthRoute = path === '/auth';

  if (!isKnownAppRoute && !isOnboardingRoute && !isAuthRoute) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] dark:bg-[#0B120E] text-[#18241C] dark:text-[#EEF5F0] flex flex-col items-center justify-center p-6 text-center space-y-5">
        <BrandLogo />
        <h1 className="text-2xl font-bold">
          {lang === 'ar' ? 'الصفحة غير موجودة' : 'Page Not Found'}
        </h1>
        <p className="text-sm text-[#5A695F] dark:text-[#9EB3A5] max-w-md">
          {lang === 'ar'
            ? 'الرابط الذي طلبته غير متاح. يمكنك العودة إلى الصفحة الرئيسية أو لوحة التحكم.'
            : 'The page you requested could not be found. Return to home or your nutrition dashboard.'}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/dashboard' : '/')}
            className="min-h-[44px] px-6 rounded-xl bg-[#234E36] dark:bg-[#3EA368] text-white text-sm font-semibold cursor-pointer"
          >
            {isAuthenticated ? t.nav.dashboard : t.nav.home}
          </button>
        </div>
      </div>
    );
  }

  if (!authReady || (isAuthenticated && accountLoading && !dbUser)) {
    return (
      <div className="min-h-screen bg-[#F7F3EA] dark:bg-[#0B120E] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-[#121C16] rounded-3xl border border-[#18241C]/8 dark:border-white/10 p-7 space-y-5 shadow-xs">
          <div className="flex items-center justify-between">
            <BrandLogo />
            <span className="h-6 w-20 rounded-full nm-skeleton" />
          </div>
          <div className="space-y-2.5">
            <div className="h-5 w-3/4 rounded-lg nm-skeleton" />
            <div className="h-4 w-1/2 rounded-lg nm-skeleton" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="h-16 rounded-2xl nm-skeleton" />
            <div className="h-16 rounded-2xl nm-skeleton" />
            <div className="h-16 rounded-2xl nm-skeleton" />
          </div>
        </div>
      </div>
    );
  }

  const hasResetToken =
    typeof window !== 'undefined' &&
    path === '/auth' &&
    new URLSearchParams(window.location.search).has('resetToken');

  if (!isAuthenticated || hasResetToken) {
    return <AuthPage onNavigate={navigate} />;
  }

  if (dbUser && !dbUser.onboarded) {
    const postOnboardingTarget = getSafeRedirectTarget() || '/dashboard';
    return (
      <Suspense fallback={<WorkspaceRouteSkeleton />}>
        <OnboardingPage onComplete={() => navigate(postOnboardingTarget)} />
      </Suspense>
    );
  }

  if (isOnboardingRoute) {
    const postOnboardingTarget = getSafeRedirectTarget() || '/dashboard';
    return (
      <Suspense fallback={<WorkspaceRouteSkeleton />}>
        <OnboardingPage onComplete={() => navigate(postOnboardingTarget)} />
      </Suspense>
    );
  }

  const activeAppRoute: AppRoute = isKnownAppRoute ? (path as AppRoute) : '/dashboard';

  return (
    <AppShell currentPath={activeAppRoute} onNavigate={navigate}>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeAppRoute}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          <Suspense fallback={<WorkspaceRouteSkeleton />}>
            {activeAppRoute === '/dashboard' && <DashboardPage onNavigate={navigate} />}
            {activeAppRoute === '/meals' && (
              <MealsPage
                initialDate={routeState.date}
                initialMealType={routeState.mealType as MealType | undefined}
                onNavigate={navigate}
              />
            )}
            {activeAppRoute === '/planner' && <MealPlannerPage onNavigate={navigate} />}
            {activeAppRoute === '/scan' && <ScanPage onNavigate={navigate} />}
            {activeAppRoute === '/library' && <FoodLibraryPage onNavigate={navigate} />}
            {activeAppRoute === '/activity' && (
              <ActivityHabitsPage initialTab="activity" onNavigate={navigate} />
            )}
            {activeAppRoute === '/habits' && (
              <ActivityHabitsPage initialTab="habits" onNavigate={navigate} />
            )}
            {activeAppRoute === '/body-insights' && <BodyInsightsPage onNavigate={navigate} />}
            {activeAppRoute === '/notifications' && <NotificationsPage onNavigate={navigate} />}
            {activeAppRoute === '/assistant' && <AssistantPage />}
            {activeAppRoute === '/progress' && <ProgressPage onNavigate={navigate} />}
            {activeAppRoute === '/profile' && <ProfileSettingsPage onNavigate={navigate} />}
            {activeAppRoute === '/admin' && <AdminPage onNavigate={navigate} />}
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}

function GlobalToasts() {
  const { toasts, dismissToast, lang } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 inset-x-0 z-[100] flex flex-col items-center gap-2.5 px-3 sm:px-4 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isSuccess = toast.tone === 'success';
          const isError = toast.tone === 'error';
          const isWarning = toast.tone === 'warning';
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
              role="status"
              className={`pointer-events-auto relative overflow-hidden w-full max-w-md px-4 py-3.5 rounded-2xl border shadow-[0_18px_45px_-16px_rgba(36,61,45,0.45)] flex items-start justify-between gap-3 backdrop-blur-md ${
                isError
                  ? 'bg-rose-50/95 dark:bg-rose-950/95 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                  : isWarning
                    ? 'bg-amber-50/95 dark:bg-amber-950/95 border-amber-200 dark:border-amber-700 text-amber-950 dark:text-amber-100'
                    : isSuccess
                      ? 'bg-gradient-to-br from-[#243D2D] via-[#2D5239] to-[#3D7148] border-[#A8C98C]/35 text-[#F8F6EF]'
                      : 'bg-white/95 dark:bg-[#142219]/95 border-[#3D7148]/22 dark:border-[#A8C98C]/25 text-[#1C2921] dark:text-[#EEF5F0]'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isError
                      ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300'
                      : isWarning
                        ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                        : isSuccess
                          ? 'bg-[#A8C98C]/22 text-[#C8F0A8]'
                          : 'bg-[#EAF1E8] dark:bg-[#1D3526] text-[#3D7148] dark:text-[#A8C98C]'
                  }`}
                >
                  {isSuccess ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : isError || isWarning ? (
                    <AlertCircle className="w-5 h-5" />
                  ) : (
                    <Info className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1 pt-0.5 space-y-0.5">
                  {toast.title && (
                    <p
                      className={`text-sm font-bold leading-snug ${
                        isSuccess ? 'text-white' : ''
                      }`}
                    >
                      {toast.title}
                    </p>
                  )}
                  <p
                    className={`leading-relaxed ${
                      toast.title
                        ? isSuccess
                          ? 'text-xs text-[#E4F0E0]'
                          : 'text-xs opacity-85'
                        : 'text-sm font-semibold'
                    }`}
                  >
                    {toast.message}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className={`shrink-0 min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  isSuccess
                    ? 'text-white/75 hover:text-white hover:bg-white/10'
                    : 'opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
                }`}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Dismiss'}
              >
                <X className="w-4 h-4" />
              </button>

              <motion.span
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: (toast.durationMs ?? (toast.title ? 4800 : 4200)) / 1000, ease: 'linear' }}
                style={{ transformOrigin: lang === 'ar' ? 'right' : 'left' }}
                className={`absolute bottom-0 inset-x-0 h-[3px] ${
                  isError
                    ? 'bg-rose-500/60'
                    : isWarning
                      ? 'bg-amber-500/60'
                      : isSuccess
                        ? 'bg-[#A8C98C]/75'
                        : 'bg-[#3D7148]/45 dark:bg-[#A8C98C]/45'
                }`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppProvider>
          <GlobalToasts />
          <AppRouter />
        </AppProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
