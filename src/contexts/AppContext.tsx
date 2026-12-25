import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, getLocalAuthToken, setLocalAuthToken } from '../lib/api';
import { translations, type Lang } from '../lib/i18n';
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled as persistSoundEnabled,
  type NotificationSoundKind,
} from '../lib/notificationSounds';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: 'user' | 'admin';
  preferredLang: Lang;
  onboarded: boolean;
  emailVerified?: boolean;
  authProvider?: string;
  hasPassword?: boolean;
  pendingEmail?: string | null;
  createdAt?: string;
}

export interface UserProfile {
  gender: string;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  activityLevel: string;
  goalType: string;
  dietaryPreferences: string[];
  allergies: string[];
  unitSystem?: 'metric' | 'imperial';
  notes?: string;
  healthNote?: string;
}

export interface NutritionGoals {
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  waterMl: number;
}

export interface ToastItem {
  id: number;
  title?: string;
  message: string;
  tone: 'success' | 'error' | 'info' | 'warning';
  sound?: NotificationSoundKind | 'none';
  durationMs?: number;
}

export type ToastPayload =
  | string
  | {
      title?: string;
      message: string;
      tone?: 'success' | 'error' | 'info' | 'warning';
      sound?: NotificationSoundKind | 'none';
      durationMs?: number;
    };

export type Theme = 'light' | 'dark';

interface AppContextValue {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  t: (typeof translations)['ar'] | (typeof translations)['en'];
  setLang: (next: Lang) => void;
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  authReady: boolean;
  accountLoading: boolean;
  dbUser: DbUser | null;
  profile: UserProfile | null;
  goals: NutritionGoals | null;
  unreadNotifications: number;
  applyAccountSnapshot: (snapshot: {
    user?: DbUser | null;
    profile?: UserProfile | null;
    goals?: NutritionGoals | null;
  }) => void;
  refreshAccount: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  confirmResetPassword: (token: string, newPassword: string) => Promise<void>;
  resendVerificationEmail: () => Promise<{ sent: boolean; status: string; provider: string; errorMessage: string | null }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  requestEmailChange: (newEmail: string, currentPassword?: string) => Promise<{ pendingEmail: string; emailDelivery: { status: string; provider: string; errorMessage: string | null } }>;
  cancelEmailChange: () => Promise<void>;
  logout: (options?: { silent?: boolean }) => Promise<void>;
  isOnline: boolean;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  showToast: (payload: ToastPayload, tone?: 'success' | 'error' | 'info' | 'warning') => void;
  toasts: ToastItem[];
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'nutrimind_lang';
const THEME_STORAGE_KEY = 'nutrimind_theme';

function getSafeFirstName(displayName?: string | null): string {
  const raw = String(displayName || '').trim();
  if (!raw || raw.includes('@') || /^https?:\/\//i.test(raw)) return '';
  const first = raw.split(/\s+/)[0] || '';
  if (first.length < 2 || first.length > 32) return '';
  return first.replace(/[<>&"'`]/g, '');
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'ar') return saved;
    }
    return 'ar';
  });

  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [localAuthenticated, setLocalAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [goals, setGoals] = useState<NutritionGoals | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => isNotificationSoundEnabled());
  const recentToastRef = useRef<Map<string, number>>(new Map());
  const langRef = useRef(lang);
  langRef.current = lang;
  const firebaseReadyRef = useRef(false);
  const localReadyRef = useRef(false);
  const redirectReadyRef = useRef(false);
  const googleSignInInFlightRef = useRef(false);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const localSessionActiveRef = useRef(false);

  const dir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';
  const isAuthenticated = Boolean(firebaseUser || localAuthenticated);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  }, [lang, dir]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Silently register background Web Push Service Worker (never prompts for permission on load)
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setSoundEnabledState(enabled);
    persistSoundEnabled(enabled);
    if (enabled) {
      playNotificationSound('success', { force: true });
    }
  }, []);

  const showToast = useCallback(
    (payload: ToastPayload, fallbackTone: 'success' | 'error' | 'info' | 'warning' = 'success') => {
      const normalized =
        typeof payload === 'string'
          ? { message: payload, tone: fallbackTone, title: undefined, sound: undefined, durationMs: 4200 }
          : {
              title: payload.title,
              message: payload.message,
              tone: payload.tone ?? fallbackTone,
              sound: payload.sound,
              durationMs: payload.durationMs ?? (payload.title ? 4800 : 4200),
            };

      const dedupeKey = `${normalized.tone}:${normalized.title || ''}:${normalized.message}`;
      const now = Date.now();
      const lastShown = recentToastRef.current.get(dedupeKey) ?? 0;
      if (now - lastShown < 1800) return;
      recentToastRef.current.set(dedupeKey, now);
      if (recentToastRef.current.size > 40) {
        for (const [k, ts] of recentToastRef.current) {
          if (now - ts > 10000) recentToastRef.current.delete(k);
        }
      }

      const id = now + Math.floor(Math.random() * 1000);
      setToasts((prev) => [
        ...prev.slice(-2),
        {
          id,
          title: normalized.title,
          message: normalized.message,
          tone: normalized.tone,
          sound: normalized.sound,
          durationMs: normalized.durationMs,
        },
      ]);

      if (normalized.sound !== 'none') {
        const inferredSound: NotificationSoundKind =
          normalized.sound ??
          (normalized.tone === 'error' || normalized.tone === 'warning'
            ? 'alert'
            : normalized.tone === 'info'
              ? 'reminder'
              : 'success');
        playNotificationSound(inferredSound);
      }

      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, normalized.durationMs);
    },
    []
  );

  const showWelcomeToast = useCallback(
    (displayName?: string | null) => {
      const isAr = langRef.current === 'ar';
      const firstName = getSafeFirstName(displayName);
      showToast({
        title: isAr ? 'يا هلا والله! نوّرت NutriMind 💚' : firstName ? `Welcome to NutriMind, ${firstName}!` : 'Welcome to NutriMind!',
        message: isAr
          ? firstName
            ? `يا هلا والله ${firstName}! تم إنشاء حسابك بنجاح، سعيدين بانضمامك معنا وبداية رحلتك الصحية.`
            : 'يا هلا والله! تم إنشاء حسابك بنجاح، سعيدين بانضمامك معنا وبداية رحلتك الصحية.'
          : firstName
            ? `Hey ${firstName}! Your account is ready — excited to start your healthy journey together.`
            : 'Your account is ready — excited to start your healthy journey together.',
        tone: 'success',
        sound: 'success',
        durationMs: 5600,
      });
    },
    [showToast]
  );

  const showReturningToast = useCallback(
    (displayName?: string | null) => {
      const isAr = langRef.current === 'ar';
      const firstName = getSafeFirstName(displayName);
      showToast({
        title: isAr ? 'نورتينا من جديد، يا هلا بك! 💚' : firstName ? `Welcome back, ${firstName}!` : 'Welcome back!',
        message: isAr
          ? firstName
            ? `نورتينا من جديد يا هلا بك ${firstName}! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.`
            : 'نورتينا من جديد، يا هلا بك! تم تسجيل دخولك بنجاح، يلا نكمل يومك الصحي.'
          : firstName
            ? `So good to see you again, ${firstName}! Ready to keep your healthy day going?`
            : 'So good to see you again! Ready to keep your healthy day going?',
        tone: 'success',
        sound: 'success',
        durationMs: 5000,
      });
    },
    [showToast]
  );

  const refreshNotifications = useCallback(async () => {
    if (!auth.currentUser && !getLocalAuthToken()) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await apiFetch<{
        newlyCreated: Array<{
          id: number;
          titleAr: string;
          titleEn: string;
          bodyAr: string;
          bodyEn: string;
          channel: string;
        }>;
        unreadCount: number;
      }>('/api/notifications/tick', { method: 'POST' });

      setUnreadNotifications(res.unreadCount);

      if (res.newlyCreated.length > 0) {
        const first = res.newlyCreated[0];
        const isAr = langRef.current === 'ar';
        const title = isAr ? first.titleAr : first.titleEn;
        const body = isAr ? first.bodyAr : first.bodyEn;
        showToast({
          title,
          message: body,
          tone: 'info',
          sound: 'reminder',
        });

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted' &&
          first.channel === 'browser'
        ) {
          try {
            new window.Notification(title, {
              body,
              icon: '/pwa-192x192.png',
            });
          } catch {
            // ignore environments blocking Notification constructor
          }
        }
      }
    } catch {
      // silent background reminder tick
    }
  }, [showToast]);

  const applyAccountSnapshot = useCallback(
    (snapshot: {
      user?: DbUser | null;
      profile?: UserProfile | null;
      goals?: NutritionGoals | null;
    }) => {
      if (snapshot.user !== undefined) {
        setDbUser(snapshot.user);
        if (snapshot.user?.preferredLang === 'ar' || snapshot.user?.preferredLang === 'en') {
          setLangState(snapshot.user.preferredLang);
        }
      }
      if (snapshot.profile !== undefined) setProfile(snapshot.profile);
      if (snapshot.goals !== undefined) setGoals(snapshot.goals);
    },
    []
  );

  const clearAccountState = useCallback(() => {
    setLocalAuthToken(null);
    setLocalAuthenticated(false);
    localSessionActiveRef.current = false;
    setDbUser(null);
    setProfile(null);
    setGoals(null);
    setUnreadNotifications(0);
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!auth.currentUser && !getLocalAuthToken()) {
      clearAccountState();
      return;
    }
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }
    const promise = (async () => {
      setAccountLoading(true);
      try {
        const data = await apiFetch<{
          user: DbUser;
          profile: UserProfile | null;
          goals: NutritionGoals | null;
        }>('/api/me');
        applyAccountSnapshot(data);
      } catch (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: number }).status)
            : 0;
        if (status === 401) {
          clearAccountState();
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
          }
          return;
        }
        console.error('Failed to refresh account:', err);
      } finally {
        setAccountLoading(false);
        inFlightRefreshRef.current = null;
      }
    })();
    inFlightRefreshRef.current = promise;
    return promise;
  }, [applyAccountSnapshot, clearAccountState]);

  // Coordinate Firebase auth state + redirect result + HttpOnly local session cookie bootstrap cleanly
  useEffect(() => {
    let active = true;

    const markReadyIfAllSettled = () => {
      if (active && firebaseReadyRef.current && localReadyRef.current && redirectReadyRef.current) {
        setAuthReady(true);
      }
    };

    // 1. Check first-party HttpOnly session cookie (never attaches Firebase token)
    apiFetch<{ authenticated: boolean; authEvent?: string; token: string | null; user: DbUser | null }>(
      '/api/auth/session',
      { method: 'POST', skipAuth: true }
    )
      .then(async (res) => {
        if (!active) return;
        if (res.authenticated && res.token) {
          setLocalAuthToken(res.token);
          setLocalAuthenticated(true);
          localSessionActiveRef.current = true;
          if (res.user) setDbUser(res.user);
          await refreshAccount();
          refreshNotifications().catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        localReadyRef.current = true;
        markReadyIfAllSettled();
      });

    // 2. Complete Google Sign-In redirect fallback if popup was blocked on mobile/restricted browsers
    getRedirectResult(auth)
      .then(async (cred) => {
        if (!active || !cred?.user) return;
        googleSignInInFlightRef.current = true;
        try {
          setLocalAuthToken(null);
          setLocalAuthenticated(false);
          localSessionActiveRef.current = false;
          const idToken = await cred.user.getIdToken();
          const syncRes = await apiFetch<{
            ok: boolean;
            authEvent: 'signup_success' | 'login_success';
            isNewUser: boolean;
            user: DbUser;
            profile?: UserProfile | null;
            goals?: NutritionGoals | null;
          }>('/api/auth/google-session', {
            method: 'POST',
            skipAuth: true,
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (!active) return;
          setFirebaseUser(cred.user);
          applyAccountSnapshot(syncRes);
          refreshNotifications().catch(() => {});
          if (syncRes.authEvent === 'signup_success') {
            showWelcomeToast(syncRes.user?.displayName || cred.user.displayName);
          } else if (syncRes.authEvent === 'login_success') {
            showReturningToast(syncRes.user?.displayName || cred.user.displayName);
          }
        } catch (syncErr) {
          console.error('Google redirect sync failed:', syncErr);
          await signOut(auth).catch(() => {});
          clearAccountState();
        } finally {
          googleSignInInFlightRef.current = false;
        }
      })
      .catch(() => {})
      .finally(() => {
        redirectReadyRef.current = true;
        markReadyIfAllSettled();
      });

    // 3. Listen to Firebase Google Sign-In auth state
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      firebaseReadyRef.current = true;
      if (user) {
        // Avoid racing against interactive signInWithGoogle() / redirect calling /api/auth/google-session
        if (!googleSignInInFlightRef.current) {
          await refreshAccount();
          refreshNotifications().catch(() => {});
        }
      } else if (!getLocalAuthToken() && !localSessionActiveRef.current) {
        setDbUser(null);
        setProfile(null);
        setGoals(null);
        setUnreadNotifications(0);
      }
      markReadyIfAllSettled();
    });

    // Fallback safeguard: never block /auth indefinitely if Firebase SDK stalls in restricted networks/webviews
    const firebaseFallbackTimer = window.setTimeout(() => {
      if (active) {
        firebaseReadyRef.current = true;
        redirectReadyRef.current = true;
        markReadyIfAllSettled();
      }
    }, 3000);

    return () => {
      active = false;
      window.clearTimeout(firebaseFallbackTimer);
      unsub();
    };
  }, [applyAccountSnapshot, clearAccountState, refreshAccount, refreshNotifications, showWelcomeToast, showReturningToast]);

  // Background smart reminder evaluation every 90 seconds while signed in
  useEffect(() => {
    if (!dbUser) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshNotifications().catch(() => {});
      }
    }, 90000);
    return () => window.clearInterval(id);
  }, [dbUser, refreshNotifications]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    if (auth.currentUser || getLocalAuthToken()) {
      apiFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLang: next }),
      }).catch(() => {});
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (googleSignInInFlightRef.current) return;
    googleSignInInFlightRef.current = true;
    try {
      let cred;
      try {
        cred = await signInWithPopup(auth, googleAuthProvider);
      } catch (popupErr: unknown) {
        const code =
          typeof popupErr === 'object' && popupErr !== null && 'code' in popupErr
            ? String((popupErr as { code?: string }).code)
            : '';
        if (code.includes('popup-blocked')) {
          await signInWithRedirect(auth, googleAuthProvider);
          return;
        }
        throw popupErr;
      }

      setLocalAuthToken(null);
      setLocalAuthenticated(false);
      localSessionActiveRef.current = false;
      let syncRes: {
        ok: boolean;
        authEvent: 'signup_success' | 'login_success';
        isNewUser: boolean;
        user: DbUser;
        profile?: UserProfile | null;
        goals?: NutritionGoals | null;
      };
      try {
        const idToken = await cred.user.getIdToken();
        syncRes = await apiFetch<{
          ok: boolean;
          authEvent: 'signup_success' | 'login_success';
          isNewUser: boolean;
          user: DbUser;
          profile?: UserProfile | null;
          goals?: NutritionGoals | null;
        }>('/api/auth/google-session', {
          method: 'POST',
          skipAuth: true,
          headers: { Authorization: `Bearer ${idToken}` },
        });
      } catch (syncErr) {
        await signOut(auth).catch(() => {});
        clearAccountState();
        throw syncErr;
      }

      setFirebaseUser(cred.user);
      applyAccountSnapshot(syncRes);
      if (syncRes.profile === undefined || syncRes.goals === undefined) {
        await refreshAccount();
      }
      refreshNotifications().catch(() => {});

      if (syncRes.authEvent === 'signup_success') {
        showWelcomeToast(syncRes.user?.displayName || cred.user.displayName);
      } else if (syncRes.authEvent === 'login_success') {
        showReturningToast(syncRes.user?.displayName || cred.user.displayName);
      }
    } finally {
      googleSignInInFlightRef.current = false;
    }
  }, [applyAccountSnapshot, clearAccountState, refreshAccount, refreshNotifications, showWelcomeToast, showReturningToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      const res = await apiFetch<{
        authEvent?: string;
        isNewUser?: boolean;
        token: string;
        user: DbUser;
        profile?: UserProfile | null;
        goals?: NutritionGoals | null;
      }>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          password,
          preferredLang: langRef.current,
          rememberMe,
        }),
      });
      setLocalAuthToken(res.token);
      setLocalAuthenticated(true);
      localSessionActiveRef.current = true;
      applyAccountSnapshot(res);
      if (res.profile === undefined || res.goals === undefined) {
        await refreshAccount();
      }
      refreshNotifications().catch(() => {});

      if (res.authEvent === 'login_success') {
        showReturningToast(res.user?.displayName);
      }
    },
    [applyAccountSnapshot, refreshAccount, refreshNotifications, showReturningToast]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      const cleanName = displayName.trim();
      const res = await apiFetch<{
        authEvent?: string;
        isNewUser?: boolean;
        token: string;
        user: DbUser;
        profile?: UserProfile | null;
        goals?: NutritionGoals | null;
      }>('/api/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          password,
          displayName: cleanName,
          preferredLang: langRef.current,
        }),
      });
      setLocalAuthToken(res.token);
      setLocalAuthenticated(true);
      localSessionActiveRef.current = true;
      applyAccountSnapshot(res);
      if (res.profile === undefined || res.goals === undefined) {
        await refreshAccount();
      }
      refreshNotifications().catch(() => {});

      if (res.authEvent === 'signup_success') {
        showWelcomeToast(res.user?.displayName || cleanName);
      }
    },
    [applyAccountSnapshot, refreshAccount, refreshNotifications, showWelcomeToast]
  );

  const sendResetEmail = useCallback(async (email: string) => {
    await apiFetch('/api/auth/password-reset', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email: email.trim(), lang: langRef.current }),
    });
  }, []);

  const confirmResetPassword = useCallback(
    async (token: string, newPassword: string) => {
      const res = await apiFetch<{ ok: boolean; token: string; user: DbUser }>(
        '/api/auth/password-reset/confirm',
        {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ token: token.trim(), newPassword }),
        }
      );
      setLocalAuthToken(res.token);
      setLocalAuthenticated(true);
      setDbUser(res.user);
      await refreshAccount();
      const isAr = langRef.current === 'ar';
      showToast(
        isAr
          ? 'تم تحديث كلمة المرور وتسجيل دخولك بنجاح.'
          : 'Password updated and signed in successfully.',
        'success'
      );
    },
    [refreshAccount, showToast]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser && !getLocalAuthToken()) {
      throw new Error('Not authenticated');
    }
    return apiFetch<{ sent: boolean; status: string; provider: string; errorMessage: string | null }>(
      '/api/auth/verification-email',
      {
        method: 'POST',
      }
    );
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    if (getLocalAuthToken()) {
      const res = await apiFetch<{ ok: boolean; token?: string; user?: DbUser }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        }
      );
      if (res.token) setLocalAuthToken(res.token);
      if (res.user) setDbUser(res.user);
      return;
    }
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Not authenticated');
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    await apiFetch('/api/auth/events/password-changed', { method: 'POST' }).catch(() => {});
  }, []);

  const requestEmailChange = useCallback(async (newEmail: string, currentPassword?: string) => {
    const res = await apiFetch<{
      ok: boolean;
      pendingEmail: string;
      user: DbUser;
      emailDelivery: { status: string; provider: string; errorMessage: string | null };
    }>('/api/auth/change-email/request', {
      method: 'POST',
      body: JSON.stringify({ newEmail: newEmail.trim(), currentPassword }),
    });
    if (res.user) setDbUser(res.user);
    return { pendingEmail: res.pendingEmail, emailDelivery: res.emailDelivery };
  }, []);

  const cancelEmailChange = useCallback(async () => {
    const res = await apiFetch<{ ok: boolean; user: DbUser }>('/api/auth/change-email/cancel', {
      method: 'POST',
    });
    if (res.user) setDbUser(res.user);
  }, []);

  const logout = useCallback(
    async (options?: { silent?: boolean }) => {
      const currentLocalToken = getLocalAuthToken();
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        skipAuth: true,
        headers: currentLocalToken ? { Authorization: `Bearer ${currentLocalToken}` } : undefined,
      }).catch(() => {});
      clearAccountState();
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }

      if (!options?.silent) {
        const isAr = langRef.current === 'ar';
        showToast({
          title: isAr ? 'تم تسجيل الخروج' : 'Signed Out',
          message: isAr
            ? 'تم تسجيل خروجك بنجاح. نراك قريبًا!'
            : 'You have signed out successfully. See you soon!',
          tone: 'success',
          sound: 'success',
          durationMs: 4200,
        });
      }
    },
    [clearAccountState, showToast]
  );

  return (
    <AppContext.Provider
      value={{
        lang,
        dir,
        t: translations[lang],
        setLang,
        theme,
        setTheme,
        toggleTheme,
        firebaseUser,
        isAuthenticated,
        authReady,
        accountLoading,
        dbUser,
        profile,
        goals,
        unreadNotifications,
        applyAccountSnapshot,
        refreshAccount,
        refreshNotifications,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendResetEmail,
        confirmResetPassword,
        resendVerificationEmail,
        changePassword,
        requestEmailChange,
        cancelEmailChange,
        logout,
        isOnline,
        soundEnabled,
        setSoundEnabled,
        showToast,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
