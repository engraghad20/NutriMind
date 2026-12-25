import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ApiError } from '../lib/api';
import { FOOD_IMAGE_MAP } from '../lib/foodVisuals';
import { BrandLogo } from '../components/BrandLogo';
import { getSafeRedirectTarget } from '../App';

type AuthMode = 'signin' | 'signup' | 'reset' | 'confirm_reset';

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function mapAuthError(err: unknown, lang: 'ar' | 'en'): string {
  const isAr = lang === 'ar';

  if (err instanceof ApiError) {
    if (err.code === 'CANCELLED') {
      return '';
    }
    if (err.code === 'TIMEOUT') {
      return isAr
        ? 'انتهت مهلة الاتصال بالخادم. تحقق من الإنترنت وأعد المحاولة.'
        : 'The request timed out. Please check your connection and try again.';
    }
    if (err.code === 'NETWORK_ERROR' || err.status === 0 || err.message === 'OFFLINE') {
      return isAr
        ? 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت وأعد المحاولة.'
        : 'Unable to reach the server. Check your internet connection and try again.';
    }
    if (err.code === 'INVALID_RESPONSE') {
      return isAr
        ? 'استجاب الخادم بصيغة غير متوقعة. يرجى المحاولة مرة أخرى بعد قليل.'
        : 'The server returned an unexpected response. Please try again in a moment.';
    }
    if (err.code === 'EMAIL_ALREADY_EXISTS' || err.status === 409) {
      return isAr
        ? 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
        : 'This email is already registered. Please sign in or reset your password.';
    }
    if (err.code === 'INVALID_CREDENTIALS' || err.status === 401) {
      return isAr
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Incorrect email or password.';
    }
    if (err.status === 403) {
      return isAr
        ? 'تعذر التحقق من أمان الطلب. حدّث الصفحة وأعد المحاولة.'
        : 'Security check failed for this request. Please refresh the page and try again.';
    }
    if (err.status === 404) {
      return isAr
        ? 'خدمة المصادقة غير متوفرة مؤقتاً. يرجى المحاولة بعد قليل.'
        : 'The authentication endpoint is temporarily unavailable. Please try again shortly.';
    }
    if (err.code === 'RESET_TOKEN_INVALID') {
      return isAr
        ? 'رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية. اطلب رابطاً جديداً.'
        : 'This password reset link is invalid or has expired. Please request a new one.';
    }
    if (err.code === 'INVALID_INPUT' || err.status === 400) {
      return isAr
        ? 'تأكد من صحة الاسم الكامل (٢–١٠٠ حرف)، البريد الإلكتروني، وكلمة المرور (٦–١٢٨ حرفاً بدون مسافات فقط).'
        : 'Please check your full name (2–100 chars), email address, and password (6–128 non-whitespace chars).';
    }
    if (err.status === 429) {
      return isAr
        ? 'تم إرسال محاولات كثيرة مؤقتاً. انتظر قليلاً ثم أعد المحاولة.'
        : 'Too many attempts. Please wait a moment before trying again.';
    }
    if (err.status === 502 || err.status === 503 || err.status === 504) {
      return isAr
        ? 'الخدمة مشغولة أو قيد التحديث مؤقتاً. أعد المحاولة بعد لحظات.'
        : 'The service is temporarily busy or restarting. Please try again in a moment.';
    }
    if (err.status >= 500) {
      return isAr
        ? 'حدث خطأ مؤقت في الخادم أثناء معالجة الطلب. يرجى إعادة المحاولة بعد قليل.'
        : 'A temporary server error occurred. Please try again in a moment.';
    }
    if (err.message && !err.message.startsWith('Request failed')) {
      return err.message;
    }
  }

  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';

  if (code) {
    console.warn('[Auth] Provider error:', code, typeof window !== 'undefined' ? window.location.hostname : '');
  }

  if (code.includes('popup-closed-by-user')) {
    return isAr
      ? 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.'
      : 'Sign-in popup was closed before completing.';
  }
  if (code.includes('cancelled-popup-request')) {
    return isAr
      ? 'تم إلغاء طلب تسجيل الدخول السابق. يرجى المحاولة مرة أخرى.'
      : 'The previous sign-in request was cancelled. Please try again.';
  }
  if (code.includes('popup-blocked')) {
    return isAr
      ? 'قام المتصفح بحظر النافذة المنبثقة. اسمح بالنوافذ المنبثقة أو استخدم البريد الإلكتروني.'
      : 'Your browser blocked the popup window. Please allow popups or sign in with email.';
  }
  if (code.includes('unauthorized-domain')) {
    return isAr
      ? 'تسجيل الدخول عبر Google غير مصرّح لهذا النطاق حاليًا. يمكنك إنشاء حساب أو تسجيل الدخول بالبريد الإلكتروني مباشرة.'
      : 'Google Sign-In is not authorized for this domain right now. You can create an account or sign in directly with email and password.';
  }
  if (code.includes('operation-not-allowed')) {
    return isAr
      ? 'خدمة تسجيل الدخول عبر Google غير مفعّلة حاليًا في إعدادات المزوّد. يمكنك المتابعة بالبريد الإلكتروني وكلمة المرور.'
      : 'Google Sign-In is currently disabled in the authentication provider. You can continue with email and password.';
  }
  if (code.includes('web-storage-unsupported')) {
    return isAr
      ? 'المتصفح الحالي يقيّد التخزين المحلي المطلوب لنافذة Google. يمكنك إنشاء حساب بالبريد الإلكتروني مباشرة.'
      : 'Your browser restricts storage required for Google Sign-In. You can register directly with email and password.';
  }
  if (code.includes('app-not-authorized') || code.includes('invalid-api-key')) {
    return isAr
      ? 'إعدادات Google غير متاحة حاليًا. يمكنك إنشاء حساب بالبريد الإلكتروني وكلمة المرور مباشرة.'
      : 'Google Sign-In configuration is unavailable right now. Please continue with email and password.';
  }
  if (code.includes('network-request-failed')) {
    return isAr
      ? 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وأعد المحاولة.'
      : 'Network error while connecting. Please check your internet connection.';
  }
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return isAr
      ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
      : 'Incorrect email or password.';
  }
  if (code.includes('email-already-in-use')) {
    return isAr
      ? 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
      : 'This email is already registered. Please sign in or reset your password.';
  }
  if (code.includes('weak-password')) {
    return isAr
      ? 'كلمة المرور يجب أن تتكون من ٦ أحرف على الأقل.'
      : 'Password must be at least 6 characters long.';
  }
  if (code.includes('invalid-email')) {
    return isAr ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.';
  }
  if (code.includes('too-many-requests')) {
    return isAr
      ? 'تم إرسال محاولات كثيرة مؤقتاً. انتظر قليلاً ثم أعد المحاولة.'
      : 'Too many attempts. Please wait a moment before trying again.';
  }
  return isAr
    ? 'تعذر إتمام عملية المصادقة. تأكد من اتصالك وأعد المحاولة.'
    : 'Unable to authenticate right now. Please try again.';
}

function getInitialMode(): AuthMode {
  if (typeof window === 'undefined') return 'signin';
  const params = new URLSearchParams(window.location.search);
  const token = params.get('resetToken')?.trim() || '';
  if (token.length >= 16) return 'confirm_reset';
  const modeParam = params.get('mode')?.trim().toLowerCase();
  if (modeParam === 'signup' || modeParam === 'register') return 'signup';
  if (modeParam === 'reset') return 'reset';
  if (window.location.pathname === '/signup' || window.location.pathname === '/register') {
    return 'signup';
  }
  return 'signin';
}

export function AuthPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const {
    lang,
    setLang,
    theme,
    toggleTheme,
    t,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendResetEmail,
    confirmResetPassword,
  } = useApp();

  const prefersReducedMotion = useReducedMotion();
  const fieldIdPrefix = useId().replace(/:/g, '');
  const [resetToken, setResetToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('resetToken')?.trim() || '';
  });
  const [mode, setMode] = useState<AuthMode>(() => getInitialMode());
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirm?: string;
  }>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('resetToken')?.trim() || '';
    if (token.length >= 16) {
      setResetToken(token);
      setMode('confirm_reset');
      return;
    }
    const modeParam = params.get('mode')?.trim().toLowerCase();
    if (modeParam === 'signup' || modeParam === 'register') {
      setMode('signup');
    } else if (modeParam === 'reset') {
      setMode('reset');
    }
  }, []);

  const redirectTarget =
    typeof window !== 'undefined' ? getSafeRedirectTarget(window.location.search) : null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccessMsg(null);
    setFieldErrors({});
    if (typeof window !== 'undefined' && next !== 'confirm_reset') {
      const nextParams = new URLSearchParams();
      if (next === 'signup') nextParams.set('mode', 'signup');
      else if (next === 'reset') nextParams.set('mode', 'reset');
      if (redirectTarget) nextParams.set('redirect', redirectTarget);
      const qs = nextParams.toString();
      window.history.replaceState({}, '', qs ? `/auth?${qs}` : '/auth');
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const isAr = lang === 'ar';

  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, labelAr: '', labelEn: '' };
    let score = 0;
    if (password.length >= 6) score += 1;
    if (password.length >= 10) score += 1;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
    if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
    if (score <= 1) return { score: 1, labelAr: 'كافية (٦+ أحرف)', labelEn: 'Fair (6+ chars)' };
    if (score === 2) return { score: 2, labelAr: 'متوسطة', labelEn: 'Good' };
    if (score === 3) return { score: 3, labelAr: 'قوية', labelEn: 'Strong' };
    return { score: 4, labelAr: 'قوية جدًا', labelEn: 'Very Strong' };
  }, [password]);

  const visualScene = useMemo(() => {
    if (mode === 'signup') {
      return {
        image: FOOD_IMAGE_MAP.food_chicken_kabsa,
        titleAr: 'ابنِ روتينًا غذائيًا متوازنًا يناسب حياتك.',
        titleEn: 'Build a balanced nutrition routine tailored to your life.',
        descAr:
          'ابدأ بحساب احتياجك الفعلي من السعرات والبروتين والماء، ونظّم وجباتك الأسبوعية مع مكتبة تضم ٩٠ وصفة سعودية وعالمية.',
        descEn:
          'Start with calibrated Mifflin-St Jeor calorie, protein, and hydration targets paired with 90 curated Saudi and global recipes.',
      };
    }
    if (mode === 'reset' || mode === 'confirm_reset') {
      return {
        image: FOOD_IMAGE_MAP.juice_berry_beet_detox,
        titleAr: 'استعد الوصول إلى حسابك بأمان وثقة.',
        titleEn: 'Restore access to your account securely.',
        descAr:
          'نرسل رابط تحقق مشفّرًا صالحًا لفترة محدودة إلى بريدك الإلكتروني مع إبطال أي جلسات سابقة فور تحديث كلمة المرور.',
        descEn:
          'A time-limited cryptographic reset link is dispatched to your email, and previous sessions are revoked immediately upon update.',
      };
    }
    return {
      image: FOOD_IMAGE_MAP.meal_hero,
      titleAr: 'رحلتك نحو حياة أكثر صحة تبدأ من هنا.',
      titleEn: 'Your journey to healthier living starts here.',
      descAr:
        'خطّط وجباتك، افهم احتياجات جسمك، وتابع تقدمك مع تجربة تغذية ذكية مصممة لك.',
      descEn:
        'Plan your meals, understand your body’s needs, and track your progress with an intelligent nutrition experience designed for you.',
    };
  }, [mode]);

  const validateForm = (): boolean => {
    const nextErrors: typeof fieldErrors = {};

    if (mode === 'signup') {
      const trimmedName = displayName.trim();
      if (trimmedName.length < 2) {
        nextErrors.name = isAr
          ? 'يرجى إدخال الاسم الكامل (حرفان على الأقل).'
          : 'Please enter your full name (at least 2 characters).';
      } else if (trimmedName.length > 100) {
        nextErrors.name = isAr
          ? 'الاسم الكامل يجب ألا يتجاوز ١٠٠ حرف.'
          : 'Full name must be 100 characters or fewer.';
      }
    }

    if (mode !== 'confirm_reset') {
      const trimmedEmail = email.trim();
      if (!trimmedEmail) {
        nextErrors.email = isAr ? 'يرجى إدخال البريد الإلكتروني.' : 'Email address is required.';
      } else if (trimmedEmail.length > 160 || !EMAIL_FORMAT_REGEX.test(trimmedEmail)) {
        nextErrors.email = isAr
          ? 'صيغة البريد الإلكتروني غير صحيحة (مثال: name@domain.com).'
          : 'Please enter a valid email address.';
      }
    }

    if (mode !== 'reset') {
      if (!password) {
        nextErrors.password = isAr ? 'يرجى إدخال كلمة المرور.' : 'Password is required.';
      } else if (mode === 'signup' && password.trim().length < 6) {
        nextErrors.password = isAr
          ? 'كلمة المرور يجب أن تتكون من ٦ أحرف فعلية على الأقل (ليست مسافات فقط).'
          : 'Password must contain at least 6 non-whitespace characters.';
      } else if (password.length < 6) {
        nextErrors.password = isAr
          ? 'كلمة المرور يجب أن تكون ٦ أحرف على الأقل.'
          : 'Password must be at least 6 characters.';
      } else if (password.length > 128) {
        nextErrors.password = isAr
          ? 'كلمة المرور يجب ألا تتجاوز ١٢٨ حرفاً.'
          : 'Password must be 128 characters or fewer.';
      }
    }

    if (mode === 'confirm_reset' && password !== confirmPassword) {
      nextErrors.confirm = isAr ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleGoogleSignIn = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setSuccessMsg(null);
    setFieldErrors({});
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      if (mapped) setError(mapped);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setSuccessMsg(null);

    if (!validateForm()) return;

    submittingRef.current = true;
    setLoading(true);
    try {
      if (mode === 'confirm_reset') {
        await confirmResetPassword(resetToken, password);
        const dest = getSafeRedirectTarget() || '/dashboard';
        window.history.replaceState({}, '', dest);
        onNavigate(dest);
      } else if (mode === 'reset') {
        await sendResetEmail(email);
        setSuccessMsg(
          isAr
            ? 'إذا كان البريد مسجلاً لدينا، فقد تم إرسال رابط استعادة كلمة المرور إليه. تفحص صندوق الوارد أو الرسائل غير المرغوب فيها.'
            : 'If an account matches this email, a password reset link has been sent. Please check your inbox or spam folder.'
        );
      } else if (mode === 'signup') {
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password, rememberMe);
      }
    } catch (err) {
      setError(mapAuthError(err, lang));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const nameInputId = `${fieldIdPrefix}-name`;
  const emailInputId = `${fieldIdPrefix}-email`;
  const passwordInputId = `${fieldIdPrefix}-password`;
  const confirmInputId = `${fieldIdPrefix}-confirm`;
  const rememberInputId = `${fieldIdPrefix}-remember`;

  return (
    <div className="min-h-screen bg-[#F8F6EF] dark:bg-[#09100C] text-[#1C2921] dark:text-[#EDF4EF] grid grid-cols-1 lg:grid-cols-12 transition-colors duration-300">
      {/* LEFT SECTION — EDITORIAL BRAND EXPERIENCE */}
      <aside
        className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-[#13291C] dark:bg-[#08130D] text-[#EDF4EF] flex-col justify-between p-10 xl:p-14 border-e border-[#243D2D]/15 dark:border-white/10"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 12%, rgba(168, 201, 140, 0.14), transparent 52%), radial-gradient(circle at 86% 88%, rgba(61, 113, 72, 0.18), transparent 48%)',
        }}
      >
        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label={isAr ? 'العودة إلى الرئيسية' : 'Go to NutriMind home'}
            className="cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-[#A8C98C]"
          >
            <BrandLogo light size="lg" />
          </button>
          <span className="text-xs font-medium text-[#A8C98C]/90">
            {mode === 'signup'
              ? isAr
                ? 'حساب جديد'
                : 'New Member'
              : mode === 'reset' || mode === 'confirm_reset'
                ? isAr
                  ? 'استعادة آمنة'
                  : 'Secure Recovery'
                : isAr
                  ? 'بوابة الأعضاء'
                  : 'Member Portal'}
          </span>
        </div>

        <div className="relative z-10 my-auto py-8 space-y-7 max-w-xl">
          <motion.div
            key={mode}
            initial={prefersReducedMotion ? false : { opacity: 0.85, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            <h2 className="text-[28px] xl:text-[34px] font-bold leading-[1.28] text-white tracking-tight">
              {isAr ? visualScene.titleAr : visualScene.titleEn}
            </h2>
            <p className="text-sm xl:text-[15px] text-white/78 leading-relaxed max-w-lg">
              {isAr ? visualScene.descAr : visualScene.descEn}
            </p>
          </motion.div>

          {/* Authentic NutriMind Visual Showcase Surface */}
          <div className="rounded-[24px] overflow-hidden border border-white/12 bg-[#0D1E14]/90 shadow-[0_32px_72px_-28px_rgba(0,0,0,0.65)]">
            <div className="relative h-60 xl:h-68 bg-[#183524] overflow-hidden">
              <img
                src={visualScene.image}
                width={1280}
                height={714}
                alt={isAr ? visualScene.titleAr : visualScene.titleEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover select-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D1E14] via-[#0D1E14]/25 to-transparent"
              />
            </div>

            <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-white/10 px-4 py-4 text-xs">
              <div className="px-2">
                <p className="text-white/55">{isAr ? 'مكتبة الأطباق' : 'Curated Menu'}</p>
                <p className="font-semibold text-[#A8C98C] mt-1 nm-num">
                  {isAr ? '90 وصفة متكاملة' : '90 Recipes'}
                </p>
              </div>
              <div className="px-2">
                <p className="text-white/55">{isAr ? 'حساب الاحتياج' : 'Energy Engine'}</p>
                <p className="font-semibold text-[#A8C98C] mt-1 nm-mono">Mifflin-St Jeor</p>
              </div>
              <div className="px-2">
                <p className="text-white/55">{isAr ? 'التحليل الذكي' : 'Smart Tools'}</p>
                <p className="font-semibold text-[#A8C98C] mt-1">
                  {isAr ? 'باركود + ذكاء اصطناعي' : 'Barcode + AI'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5 pt-5 border-t border-white/12 text-xs text-white/65">
          <span>{isAr ? 'تتبع يومي للسعرات والماكروز' : 'Daily Macro Tracking'}</span>
          <span aria-hidden="true">·</span>
          <span>{isAr ? 'تخطيط أسبوعي ذكي' : 'Weekly Meal Planner'}</span>
          <span aria-hidden="true">·</span>
          <span>{isAr ? 'خصوصية كاملة وتصدير JSON' : 'Private JSON Export'}</span>
        </div>
      </aside>

      {/* RIGHT SECTION — AUTHENTICATION WORKSPACE */}
      <div className="lg:col-span-6 flex flex-col justify-between min-h-screen px-4 py-5 sm:px-8 sm:py-7 lg:px-12 xl:px-16">
        <header className="w-full max-w-[460px] mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline min-h-[42px] cursor-pointer whitespace-nowrap shrink-0"
          >
            <BackIcon className="w-4 h-4" />
            <span>{t.nav.home}</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl bg-white dark:bg-[#111B15] border border-[#243D2D]/12 dark:border-white/12 text-[#243D2D] dark:text-[#7BC47F] hover:border-[#243D2D]/35 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#111B15] border border-[#243D2D]/12 dark:border-white/12 text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:border-[#243D2D]/35 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
          </div>
        </header>

        <main className="w-full max-w-[460px] mx-auto my-6 sm:my-8 space-y-5">
          {/* Mobile Brand Header — keeps the authentication form immediately visible above the fold */}
          <div className="lg:hidden flex items-center justify-between gap-3 px-1">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="cursor-pointer rounded-xl"
              aria-label={isAr ? 'العودة إلى الرئيسية' : 'Go to NutriMind home'}
            >
              <BrandLogo />
            </button>
            <span className="text-xs font-medium text-[#3D7148] dark:text-[#7BC47F]">
              {isAr ? 'منصة التغذية الذكية' : 'Smart Nutrition'}
            </span>
          </div>

          <section
            aria-label={isAr ? 'نموذج المصادقة' : 'Authentication Form'}
            className="bg-white dark:bg-[#111B15] rounded-[28px] border border-[#243D2D]/10 dark:border-white/10 p-6 sm:p-8 shadow-[0_24px_60px_-30px_rgba(24,42,30,0.16)] dark:shadow-none space-y-6"
          >
            {/* Mode Selector / Back Button */}
            {mode === 'signin' || mode === 'signup' ? (
              <div
                role="tablist"
                aria-label={isAr ? 'وضع المصادقة' : 'Authentication mode'}
                className="grid grid-cols-2 p-1 rounded-xl bg-[#F2EFE6] dark:bg-[#16231B] border border-[#243D2D]/8 dark:border-white/8 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-[#243D2D] text-[#1C2921] dark:text-white shadow-xs'
                      : 'text-[#526257] dark:text-[#A4B7AA] hover:text-[#1C2921] dark:hover:text-white'
                  }`}
                >
                  {isAr ? 'تسجيل الدخول' : 'Sign In'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#243D2D] text-[#1C2921] dark:text-white shadow-xs'
                      : 'text-[#526257] dark:text-[#A4B7AA] hover:text-[#1C2921] dark:hover:text-white'
                  }`}
                >
                  {isAr ? 'إنشاء حساب' : 'Create Account'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline min-h-[38px] cursor-pointer"
              >
                <BackIcon className="w-3.5 h-3.5" />
                <span>{isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}</span>
              </button>
            )}

            {/* Editorial Heading & Welcoming Copy */}
            <motion.div
              key={mode}
              initial={prefersReducedMotion ? false : { opacity: 0.86, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-1.5"
            >
              <p className="text-xs font-semibold text-[#3D7148] dark:text-[#7BC47F]">
                {mode === 'confirm_reset'
                  ? isAr
                    ? 'حماية الحساب'
                    : 'Account Security'
                  : mode === 'reset'
                    ? isAr
                      ? 'نسيت كلمة المرور؟'
                      : 'Password Recovery'
                    : mode === 'signup'
                      ? isAr
                        ? 'أهلاً بك في NutriMind'
                        : 'Get Started with NutriMind'
                      : isAr
                        ? 'مرحبًا بعودتك!'
                        : 'Welcome back!'}
              </p>
              <h1 className="text-2xl sm:text-[26px] font-bold text-[#1C2921] dark:text-[#EDF4EF] tracking-tight">
                {mode === 'confirm_reset'
                  ? isAr
                    ? 'تعيين كلمة مرور جديدة'
                    : 'Set New Password'
                  : mode === 'reset'
                    ? isAr
                      ? 'استعادة كلمة المرور'
                      : 'Reset Your Password'
                    : mode === 'signup'
                      ? isAr
                        ? 'أنشئ حسابك الجديد'
                        : 'Create Your Account'
                      : isAr
                        ? 'سجّل الدخول إلى حسابك'
                        : 'Sign in to your account'}
              </h1>
              <p className="text-xs sm:text-sm text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
                {mode === 'confirm_reset'
                  ? isAr
                    ? 'أدخل كلمة المرور الجديدة لحسابك (٦ أحرف على الأقل).'
                    : 'Enter a new password for your account (minimum 6 characters).'
                  : mode === 'reset'
                    ? isAr
                      ? 'أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور.'
                      : 'Enter your account email and we will send a secure password reset link.'
                    : mode === 'signup'
                      ? isAr
                        ? 'أنشئ حساباً شخصياً لحفظ سعراتك ووجباتك اليومية ومخططك الأسبوعي بأمان.'
                        : 'Create a personal account to save your daily calories, food diary, and weekly meal plan.'
                      : isAr
                        ? 'تابع رحلتك الصحية وأدر أهدافك الغذائية بكل سهولة.'
                        : 'Continue your health journey and manage your nutrition goals effortlessly.'}
              </p>
            </motion.div>

            {redirectTarget && (
              <div
                role="status"
                className="p-3.5 rounded-xl bg-[#EEF4EC] dark:bg-[#162B1F] border border-[#243D2D]/15 dark:border-[#45B874]/25 text-xs text-[#1E3B28] dark:text-[#C5E4CB] font-medium flex items-center gap-2.5"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 text-[#243D2D] dark:text-[#7BC47F]" />
                <span>
                  {isAr
                    ? 'سجّل الدخول للمتابعة مباشرة إلى الصفحة المطلوبة.'
                    : 'Sign in or create an account to continue to your workspace.'}
                </span>
              </div>
            )}

            {error && (
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 font-medium flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </motion.div>
            )}

            {successMsg && (
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                role="status"
                className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </motion.div>
            )}

            <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor={nameInputId}
                    className="block text-xs font-semibold text-[#435449] dark:text-[#C2D3C8] mb-1.5"
                  >
                    {isAr ? 'الاسم الكامل' : 'Full Name'}
                  </label>
                  <div
                    className={`flex items-center gap-2.5 min-h-[48px] px-3.5 rounded-xl border bg-[#FCFBF7] dark:bg-[#15221A] transition-all duration-150 ${
                      fieldErrors.name
                        ? 'border-red-400 dark:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20'
                        : 'border-[#243D2D]/14 dark:border-white/14 focus-within:border-[#243D2D] dark:focus-within:border-[#45B874] focus-within:ring-2 focus-within:ring-[#243D2D]/15 dark:focus-within:ring-[#45B874]/20'
                    }`}
                  >
                    <User className="w-4 h-4 text-[#5D6E63] dark:text-[#869B8E] shrink-0" />
                    <input
                      id={nameInputId}
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={100}
                      value={displayName}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? `${nameInputId}-err` : undefined}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                      }}
                      placeholder={isAr ? 'مثال: رغد' : 'e.g. Raghad'}
                      className="flex-1 min-w-0 bg-transparent text-sm text-[#1C2921] dark:text-[#EDF4EF] placeholder:text-[#8A9A8F] focus:outline-none"
                    />
                  </div>
                  {fieldErrors.name && (
                    <p id={`${nameInputId}-err`} className="mt-1.5 text-[11px] text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
              )}

              {mode !== 'confirm_reset' && (
                <div>
                  <label
                    htmlFor={emailInputId}
                    className="block text-xs font-semibold text-[#435449] dark:text-[#C2D3C8] mb-1.5"
                  >
                    {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                  </label>
                  <div
                    className={`flex items-center gap-2.5 min-h-[48px] px-3.5 rounded-xl border bg-[#FCFBF7] dark:bg-[#15221A] transition-all duration-150 ${
                      fieldErrors.email
                        ? 'border-red-400 dark:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20'
                        : 'border-[#243D2D]/14 dark:border-white/14 focus-within:border-[#243D2D] dark:focus-within:border-[#45B874] focus-within:ring-2 focus-within:ring-[#243D2D]/15 dark:focus-within:ring-[#45B874]/20'
                    }`}
                  >
                    <Mail className="w-4 h-4 text-[#5D6E63] dark:text-[#869B8E] shrink-0" />
                    <input
                      id={emailInputId}
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      required
                      maxLength={160}
                      value={email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? `${emailInputId}-err` : undefined}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder="name@example.com"
                      dir="ltr"
                      className={`flex-1 min-w-0 bg-transparent text-sm text-[#1C2921] dark:text-[#EDF4EF] placeholder:text-[#8A9A8F] focus:outline-none ${
                        isAr ? 'text-right' : 'text-left'
                      }`}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p id={`${emailInputId}-err`} className="mt-1.5 text-[11px] text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              )}

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor={passwordInputId}
                      className="block text-xs font-semibold text-[#435449] dark:text-[#C2D3C8]"
                    >
                      {mode === 'confirm_reset'
                        ? isAr
                          ? 'كلمة المرور الجديدة'
                          : 'New Password'
                        : isAr
                          ? 'كلمة المرور'
                          : 'Password'}
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="min-h-[30px] px-1 inline-flex items-center text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline cursor-pointer"
                      >
                        {isAr ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                      </button>
                    )}
                  </div>
                  <div
                    className={`flex items-center gap-2.5 min-h-[48px] ps-3.5 pe-1.5 rounded-xl border bg-[#FCFBF7] dark:bg-[#15221A] transition-all duration-150 ${
                      fieldErrors.password
                        ? 'border-red-400 dark:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20'
                        : 'border-[#243D2D]/14 dark:border-white/14 focus-within:border-[#243D2D] dark:focus-within:border-[#45B874] focus-within:ring-2 focus-within:ring-[#243D2D]/15 dark:focus-within:ring-[#45B874]/20'
                    }`}
                  >
                    <KeyRound className="w-4 h-4 text-[#5D6E63] dark:text-[#869B8E] shrink-0" />
                    <input
                      id={passwordInputId}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? `${passwordInputId}-err` : undefined}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                      }}
                      placeholder="••••••••"
                      dir="ltr"
                      className={`flex-1 min-w-0 bg-transparent text-sm text-[#1C2921] dark:text-[#EDF4EF] placeholder:text-[#8A9A8F] focus:outline-none ${
                        isAr ? 'text-right' : 'text-left'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-pressed={showPassword}
                      aria-label={
                        showPassword
                          ? isAr
                            ? 'إخفاء كلمة المرور'
                            : 'Hide password'
                          : isAr
                            ? 'إظهار كلمة المرور'
                            : 'Show password'
                      }
                      className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#5D6E63] dark:text-[#869B8E] hover:text-[#1C2921] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p id={`${passwordInputId}-err`} className="mt-1.5 text-[11px] text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.password}
                    </p>
                  )}

                  {(mode === 'signup' || mode === 'confirm_reset') && password.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((lvl) => (
                          <div
                            key={lvl}
                            className={`h-1 rounded-full transition-colors ${
                              passwordStrength.score >= lvl
                                ? passwordStrength.score >= 3
                                  ? 'bg-[#24784D] dark:bg-[#45B874]'
                                  : passwordStrength.score === 2
                                    ? 'bg-amber-500'
                                    : 'bg-orange-500'
                                : 'bg-[#E2DDD0] dark:bg-[#1E2E24]'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#5D6E63] dark:text-[#92A799]">
                        <span>{isAr ? passwordStrength.labelAr : passwordStrength.labelEn}</span>
                        <span className="inline-flex items-center gap-1">
                          {password.length >= 6 && (
                            <Check className="w-3 h-3 text-[#24784D] dark:text-[#45B874]" />
                          )}
                          {isAr ? '٦ أحرف فأكثر' : '6+ characters'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {mode === 'signin' && (
                <div className="flex items-center justify-between pt-0.5">
                  <label
                    htmlFor={rememberInputId}
                    className="inline-flex items-center gap-2.5 text-xs font-medium text-[#435449] dark:text-[#C2D3C8] cursor-pointer select-none min-h-[36px]"
                  >
                    <input
                      id={rememberInputId}
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-[#243D2D]/30 accent-[#243D2D] dark:accent-[#45B874] cursor-pointer"
                    />
                    <span>{isAr ? 'تذكرني على هذا الجهاز' : 'Remember me'}</span>
                  </label>
                </div>
              )}

              {mode === 'confirm_reset' && (
                <div>
                  <label
                    htmlFor={confirmInputId}
                    className="block text-xs font-semibold text-[#435449] dark:text-[#C2D3C8] mb-1.5"
                  >
                    {isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
                  </label>
                  <div
                    className={`flex items-center gap-2.5 min-h-[48px] px-3.5 rounded-xl border bg-[#FCFBF7] dark:bg-[#15221A] transition-all duration-150 ${
                      fieldErrors.confirm
                        ? 'border-red-400 dark:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20'
                        : 'border-[#243D2D]/14 dark:border-white/14 focus-within:border-[#243D2D] dark:focus-within:border-[#45B874] focus-within:ring-2 focus-within:ring-[#243D2D]/15 dark:focus-within:ring-[#45B874]/20'
                    }`}
                  >
                    <KeyRound className="w-4 h-4 text-[#5D6E63] dark:text-[#869B8E] shrink-0" />
                    <input
                      id={confirmInputId}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      maxLength={128}
                      value={confirmPassword}
                      aria-invalid={Boolean(fieldErrors.confirm)}
                      aria-describedby={fieldErrors.confirm ? `${confirmInputId}-err` : undefined}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (fieldErrors.confirm) setFieldErrors((p) => ({ ...p, confirm: undefined }));
                      }}
                      placeholder="••••••••"
                      dir="ltr"
                      className={`flex-1 min-w-0 bg-transparent text-sm text-[#1C2921] dark:text-[#EDF4EF] placeholder:text-[#8A9A8F] focus:outline-none ${
                        isAr ? 'text-right' : 'text-left'
                      }`}
                    />
                  </div>
                  {fieldErrors.confirm && (
                    <p id={`${confirmInputId}-err`} className="mt-1.5 text-[11px] text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.confirm}
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                aria-busy={loading}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#243D2D] hover:bg-[#1B3022] active:scale-[0.995] dark:bg-[#45B874] dark:hover:bg-[#3EA368] text-white dark:text-[#07140D] text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-65 transition-all duration-150 cursor-pointer shadow-[0_10px_24px_-12px_rgba(36,61,45,0.55)]"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>
                  {loading
                    ? mode === 'signup'
                      ? isAr
                        ? 'جاري إنشاء الحساب...'
                        : 'Creating account...'
                      : mode === 'reset'
                        ? isAr
                          ? 'جاري إرسال الرابط...'
                          : 'Sending link...'
                        : mode === 'confirm_reset'
                          ? isAr
                            ? 'جاري حفظ كلمة المرور...'
                            : 'Saving password...'
                          : t.auth.signingIn
                    : mode === 'confirm_reset'
                      ? isAr
                        ? 'حفظ كلمة المرور والدخول'
                        : 'Save New Password & Sign In'
                      : mode === 'reset'
                        ? isAr
                          ? 'إرسال رابط الاستعادة'
                          : 'Send Reset Link'
                        : mode === 'signup'
                          ? isAr
                            ? 'إنشاء الحساب والبدء'
                            : 'Create Account & Start'
                          : isAr
                            ? 'تسجيل الدخول'
                            : 'Sign In'}
                </span>
              </button>
            </form>

            {(mode === 'signin' || mode === 'signup') && (
              <>
                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[#243D2D]/10 dark:border-white/10" />
                  <span className="shrink-0 mx-3 text-xs text-[#5D6E63] dark:text-[#869B8E]">
                    {isAr ? 'أو' : 'or'}
                  </span>
                  <div className="flex-grow border-t border-[#243D2D]/10 dark:border-white/10" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#FCFBF7] dark:bg-[#15221A] hover:bg-[#F3F0E6] dark:hover:bg-[#192B20] border border-[#243D2D]/14 dark:border-white/14 text-[#1C2921] dark:text-[#EDF4EF] text-sm font-semibold flex items-center justify-center gap-3 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>{t.auth.googleBtn}</span>
                </button>

                <p className="text-center text-xs text-[#526257] dark:text-[#A4B7AA] pt-1">
                  {mode === 'signin' ? (
                    <>
                      {isAr ? 'ليس لديك حساب؟ ' : 'New to NutriMind? '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline cursor-pointer"
                      >
                        {isAr ? 'أنشئ حسابًا جديدًا' : 'Create an account'}
                      </button>
                    </>
                  ) : (
                    <>
                      {isAr ? 'لديك حساب بالفعل؟ ' : 'Already have an account? '}
                      <button
                        type="button"
                        onClick={() => switchMode('signin')}
                        className="font-semibold text-[#243D2D] dark:text-[#7BC47F] hover:underline cursor-pointer"
                      >
                        {isAr ? 'سجّل الدخول' : 'Sign in'}
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </section>

          <div className="px-2 space-y-2 text-xs text-[#526257] dark:text-[#A4B7AA] leading-relaxed">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#243D2D] dark:text-[#7BC47F] shrink-0" />
              <span>
                {isAr
                  ? 'اتصال مشفّر وجلسة محمية مع تحكم كامل ببياناتك.'
                  : 'Encrypted session with full control over your nutrition records.'}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#243D2D] dark:text-[#7BC47F] shrink-0 mt-0.5" />
              <span>{t.auth.privacyNote}</span>
            </div>
          </div>
        </main>

        <footer className="w-full max-w-[460px] mx-auto text-xs text-[#5D6E63] dark:text-[#869B8E] px-2">
          {t.footer.rights}
        </footer>
      </div>
    </div>
  );
}
