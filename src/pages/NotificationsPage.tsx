import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  Droplets,
  Globe,
  MailCheck,
  Sparkles,
  Trash2,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { playNotificationSound } from '../lib/notificationSounds';
import { PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { AccountHubNav } from '../components/HubNavigation';

interface NotificationPrefs {
  timezone: string;
  quietStart: string;
  quietEnd: string;
  browserPushEnabled: boolean;
  pushRemindersEnabled: boolean;
  pushActivityEnabled: boolean;
  pushImportantEnabled: boolean;
  emailDigestEnabled: boolean;
  emailDigestFreq: 'daily' | 'weekly' | 'off';
  emailSecurityEnabled: boolean;
  emailAccountEnabled: boolean;
  emailRemindersEnabled: boolean;
  emailUpdatesEnabled: boolean;
  waterEnabled: boolean;
  waterIntervalMin: number;
  waterStart: string;
  waterEnd: string;
  mealRemindersEnabled: boolean;
  breakfastTime: string;
  lunchTime: string;
  dinnerTime: string;
  snackTime: string;
  activityReminderEnabled: boolean;
  activityTime: string;
  habitReminderEnabled: boolean;
  habitTime: string;
  motivationalEnabled: boolean;
  activeDays: string[];
}

interface NotificationRow {
  id: number;
  type: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  actionRoute: string;
  isRead: boolean;
  scheduledFor: string;
  createdAt: string;
}

const WEEKDAYS = [
  { id: 'sat', ar: 'السبت', en: 'Sat' },
  { id: 'sun', ar: 'الأحد', en: 'Sun' },
  { id: 'mon', ar: 'الإثنين', en: 'Mon' },
  { id: 'tue', ar: 'الثلاثاء', en: 'Tue' },
  { id: 'wed', ar: 'الأربعاء', en: 'Wed' },
  { id: 'thu', ar: 'الخميس', en: 'Thu' },
  { id: 'fri', ar: 'الجمعة', en: 'Fri' },
];

const COMMON_TIMEZONES = [
  { id: 'Asia/Riyadh', ar: 'الرياض (Asia/Riyadh)', en: 'Riyadh (Asia/Riyadh)' },
  { id: 'Asia/Dubai', ar: 'دبي (Asia/Dubai)', en: 'Dubai (Asia/Dubai)' },
  { id: 'Asia/Kuwait', ar: 'الكويت (Asia/Kuwait)', en: 'Kuwait (Asia/Kuwait)' },
  { id: 'Asia/Qatar', ar: 'الدوحة (Asia/Qatar)', en: 'Doha (Asia/Qatar)' },
  { id: 'Asia/Bahrain', ar: 'البحرين (Asia/Bahrain)', en: 'Bahrain (Asia/Bahrain)' },
  { id: 'Africa/Cairo', ar: 'القاهرة (Africa/Cairo)', en: 'Cairo (Africa/Cairo)' },
  { id: 'Asia/Amman', ar: 'عمّان (Asia/Amman)', en: 'Amman (Asia/Amman)' },
  { id: 'Europe/London', ar: 'لندن (Europe/London)', en: 'London (Europe/London)' },
  { id: 'America/New_York', ar: 'نيويورك (America/New_York)', en: 'New York (America/New_York)' },
  { id: 'UTC', ar: 'التوقيت العالمي (UTC)', en: 'UTC' },
];

type InboxFilter = 'all' | 'unread' | 'reminders' | 'important';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { lang, showToast, refreshNotifications, soundEnabled, setSoundEnabled } = useApp();
  const isAr = lang === 'ar';

  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [feed, setFeed] = useState<NotificationRow[]>([]);
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [vapidConfigured, setVapidConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [subscribingPush, setSubscribingPush] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );

  const loadAll = useCallback(async () => {
    try {
      const [prefRes, feedRes, pushKeyRes] = await Promise.all([
        apiFetch<{
          preferences: NotificationPrefs;
          activePushSubscriptions?: number;
        }>('/api/notifications/preferences'),
        apiFetch<{ notifications: NotificationRow[]; unreadCount: number }>('/api/notifications'),
        apiFetch<{ configured: boolean; publicKey: string | null }>('/api/push/public-key').catch(() => ({
          configured: false,
          publicKey: null,
        })),
      ]);
      setPrefs(prefRes.preferences);
      setFeed(feedRes.notifications);
      setVapidConfigured(Boolean(pushKeyRes.configured));
      setVapidPublicKey(pushKeyRes.publicKey);

      if (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const existingSub = await reg.pushManager.getSubscription();
          setPushSubscribed(Boolean(existingSub));
        } catch {
          setPushSubscribed(Boolean((prefRes.activePushSubscriptions || 0) > 0));
        }
      }
    } catch {
      showToast(isAr ? 'تعذر تحميل إعدادات التنبيهات.' : 'Unable to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAr, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSavingPrefs(true);
    try {
      await apiFetch('/api/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify(prefs),
      });
      showToast(isAr ? 'تم حفظ جدول التذكيرات وتفضيلاتك بنجاح.' : 'Reminder schedule & preferences saved.');
      await refreshNotifications();
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر حفظ التفضيلات.' : 'Unable to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleEnableBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast(
        isAr ? 'هذا المتصفح لا يدعم تنبيهات الجهاز.' : 'Device alerts are not supported in this browser.',
        'info'
      );
      return;
    }
    setSubscribingPush(true);
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPerm(result);
      if (result !== 'granted') {
        showToast(isAr ? 'لم يتم السماح بالتنبيهات في المتصفح.' : 'Notification permission was not granted.', 'info');
        return;
      }

      if (vapidConfigured && vapidPublicKey && 'serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        const sub =
          existing ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
          }));
        const json = sub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          await apiFetch('/api/push/subscribe', {
            method: 'POST',
            body: JSON.stringify({
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            }),
          });
          setPushSubscribed(true);
        }
      }

      if (prefs) {
        setPrefs({ ...prefs, browserPushEnabled: true });
      }
      await apiFetch('/api/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ browserPushEnabled: true }),
      }).catch(() => {});

      showToast(
        isAr ? 'تم تفعيل تنبيهات الجهاز لهذا المتصفح بنجاح.' : 'Device alerts are now enabled for this browser.'
      );
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر تفعيل تنبيهات الجهاز حاليًا.' : 'Unable to enable device alerts.', 'error');
    } finally {
      setSubscribingPush(false);
    }
  };

  const handleUnsubscribePush = async () => {
    setSubscribingPush(true);
    try {
      let endpoint = '';
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }
      await apiFetch('/api/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
      });
      await apiFetch('/api/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ browserPushEnabled: false }),
      }).catch(() => {});
      setPushSubscribed(false);
      if (prefs) setPrefs({ ...prefs, browserPushEnabled: false });
      showToast(isAr ? 'تم إيقاف تنبيهات الجهاز لهذا المتصفح مؤقتًا.' : 'Device alerts paused for this browser.', 'info');
    } catch {
      showToast(isAr ? 'تعذر إيقاف التنبيهات.' : 'Unable to pause device alerts.', 'error');
    } finally {
      setSubscribingPush(false);
    }
  };

  const handleSendTestNotification = async (type: 'water' | 'meal' | 'activity') => {
    try {
      const created = await apiFetch<NotificationRow>('/api/notifications/test', {
        method: 'POST',
        body: JSON.stringify({ type }),
      });
      if (pushSubscribed && vapidConfigured) {
        await apiFetch('/api/push/test', { method: 'POST' }).catch(() => {});
      }
      showToast(isAr ? created.titleAr : created.titleEn, 'info');
      if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
        try {
          new window.Notification(isAr ? created.titleAr : created.titleEn, {
            body: isAr ? created.bodyAr : created.bodyEn,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // ignore
        }
      }
      await refreshNotifications();
      await loadAll();
    } catch {
      showToast(isAr ? 'تعذر إرسال التنبيه التجريبي.' : 'Unable to send test reminder.', 'error');
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await refreshNotifications();
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تحديث حالة التنبيه.'
            : 'Unable to update notification status.',
        'error'
      );
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      await refreshNotifications();
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تحديد جميع التنبيهات كمقروءة.'
            : 'Unable to mark notifications as read.',
        'error'
      );
    }
  };

  const handleDeleteNotif = async (id: number) => {
    try {
      await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      await refreshNotifications();
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر حذف التنبيه.'
            : 'Unable to delete notification.',
        'error'
      );
    }
  };

  const toggleDay = (dayId: string) => {
    if (!prefs) return;
    const next = prefs.activeDays.includes(dayId)
      ? prefs.activeDays.filter((d) => d !== dayId)
      : [...prefs.activeDays, dayId];
    setPrefs({ ...prefs, activeDays: next });
  };

  const handleDetectTimezone = () => {
    if (!prefs) return;
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) {
        setPrefs({ ...prefs, timezone: detected });
        showToast(isAr ? `تم ضبط المنطقة الزمنية: ${detected}` : `Detected timezone: ${detected}`, 'info');
      }
    } catch {
      // ignore
    }
  };

  const filteredFeed = useMemo(() => {
    return feed.filter((n) => {
      if (inboxFilter === 'unread') return !n.isRead;
      if (inboxFilter === 'reminders')
        return (
          n.type === 'water' ||
          n.type === 'meal' ||
          n.type === 'habit' ||
          n.type === 'plan_review' ||
          n.type === 'remaining_meals'
        );
      if (inboxFilter === 'important')
        return (
          n.type === 'activity' ||
          n.type === 'system' ||
          n.type === 'security' ||
          n.type === 'progress_summary' ||
          n.type === 'return_reminder'
        );
      return true;
    });
  }, [feed, inboxFilter]);

  const deviceAlertsActive = browserPerm === 'granted' && (pushSubscribed || Boolean(prefs?.browserPushEnabled));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'الجدولة والتنبيهات الذكية' : 'Smart Reminders & Quiet Hours'}
        title={isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts'}
        subtitle={
          isAr
            ? 'نظّم مواعيد شرب الماء والوجبات الصحية والحركة، واختر ما يناسبك من التذكيرات بكل هدوء ووضوح.'
            : 'Schedule gentle hydration, meal, and movement reminders, and choose your preferred notification channels.'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSendTestNotification('water')}
              className="min-h-[42px] px-4 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Droplets className="w-4 h-4" />
              <span>{isAr ? 'تجربة تذكير الماء' : 'Test Water Alert'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSendTestNotification('meal')}
              className="min-h-[42px] px-4 rounded-xl bg-[#EAF1E8] dark:bg-[#162B1F] border border-[#243D2D]/16 dark:border-[#45B874]/30 text-[#243D2D] dark:text-[#7BC47F] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Utensils className="w-4 h-4" />
              <span>{isAr ? 'تجربة تذكير وجبة' : 'Test Meal Alert'}</span>
            </button>
          </div>
        }
      />

      <AccountHubNav activePath="/notifications" onNavigate={onNavigate} />

      {/* Notification Sound + Optional Email Status Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard elevated className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#A8C98C] flex items-center justify-center shrink-0">
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr ? 'أصوات الإشعارات الاختيارية' : 'Optional Notification Chimes'}
              </h2>
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] leading-relaxed">
                {soundEnabled
                  ? isAr
                    ? 'الأصوات الهادئة مفعّلة لرسائل النجاح والتذكيرات داخل المتصفح بعد تفاعلك.'
                    : 'Gentle Web Audio chimes are enabled for success toasts and reminders after interaction.'
                  : isAr
                    ? 'الأصوات مكتومة حاليًا. يمكنك تفعيل نغمة خفيفة عند النجاح أو التذكيرات.'
                    : 'Chimes are muted. Enable gentle audio feedback for actions and reminders.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playNotificationSound('reminder', { force: true });
                showToast({
                  title: isAr ? 'نورتنا في NutriMind! 💚' : 'Sound Preview 💚',
                  message: isAr
                    ? 'هكذا سيظهر إشعار النجاح الأخضر مع الصوت الخفيف.'
                    : 'This is how your green toast notification and soft chime feel.',
                  tone: 'success',
                  sound: 'none',
                });
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 text-xs font-semibold text-[#243D2D] dark:text-[#A8C98C] hover:bg-[#F8F6EF] dark:hover:bg-[#15221A] cursor-pointer"
            >
              {isAr ? 'تجربة الصوت' : 'Test Chime'}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                  : 'bg-[#EEF4EC] dark:bg-[#193022] text-[#243D2D] dark:text-[#A8C98C]'
              }`}
            >
              {soundEnabled
                ? isAr
                  ? 'مفعّل'
                  : 'Enabled'
                : isAr
                  ? 'تفعيل'
                  : 'Enable'}
            </button>
          </div>
        </SectionCard>

        <SectionCard className="p-5 flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#F8F6EF] dark:bg-[#16241B] text-[#3D7148] dark:text-[#A8C98C] flex items-center justify-center shrink-0">
            <MailCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {isAr ? 'وضع الإشعارات الفورية داخل المنصة' : 'In-App Notification Mode'}
            </h2>
            <p className="text-xs text-[#5B6B60] dark:text-[#92A799] leading-relaxed">
              {isAr
                ? 'تم إيقاف رسائل البريد الاختيارية (الترحيب، الدخول، التذكيرات، والملخصات) واستبدالها بإشعارات فورية داخل NutriMind. تبقى رسائل الأمان الأساسية فقط (مثل إعادة تعيين كلمة المرور) مهيأة عند ربط خادم SMTP.'
                : 'Optional outbound emails (welcome, login, reminders, and digests) are paused and replaced with instant in-app alerts. Essential security emails (such as password reset) remain configured when valid SMTP is connected.'}
            </p>
          </div>
        </SectionCard>
      </div>

      {/* Device Alerts Card */}
      <SectionCard elevated className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#EAF1E8] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
              {isAr ? 'تنبيهات الجهاز والمتصفح' : 'Device & Browser Alerts'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5B6B60] dark:text-[#92A799] leading-relaxed">
              {deviceAlertsActive
                ? isAr
                  ? 'تنبيهات هذا الجهاز مفعّلة — ستصلك تذكيرات الماء والوجبات حسب جدولك وساعات الهدوء.'
                  : 'Device alerts are active — your hydration and meal reminders arrive according to your schedule and quiet hours.'
                : browserPerm === 'denied'
                  ? isAr
                    ? 'تنبيهات المتصفح موقفة من إعدادات جهازك، وتبقى التنبيهات داخل المنصة فعّالة دائمًا.'
                    : 'Browser alerts are blocked in device settings. In-app reminders remain active.'
                  : isAr
                    ? 'فعّل التنبيهات لتصلك تذكيرات شرب الماء والوجبات في وقتها دون الحاجة لفتح الصفحة.'
                    : 'Enable device alerts to receive hydration and meal nudges right on time.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {browserPerm !== 'unsupported' && !deviceAlertsActive && browserPerm !== 'denied' && (
            <button
              type="button"
              disabled={subscribingPush}
              onClick={handleEnableBrowserNotifications}
              className="min-h-[44px] px-5 rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              {subscribingPush
                ? isAr
                  ? 'جاري التفعيل...'
                  : 'Enabling...'
                : isAr
                  ? 'تفعيل تنبيهات الجهاز'
                  : 'Enable Device Alerts'}
            </button>
          )}
          {deviceAlertsActive && (
            <button
              type="button"
              disabled={subscribingPush}
              onClick={handleUnsubscribePush}
              className="min-h-[44px] px-4 rounded-xl border border-[#1C2921]/12 dark:border-white/14 text-xs sm:text-sm font-semibold text-[#5B6B60] dark:text-[#92A799] hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] cursor-pointer transition-colors"
            >
              {isAr ? 'إيقاف مؤقت لهذا الجهاز' : 'Pause on This Device'}
            </button>
          )}
        </div>
      </SectionCard>

      {loading && !prefs ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 h-96 rounded-3xl nm-skeleton" />
          <div className="lg:col-span-6 h-96 rounded-3xl nm-skeleton" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Flattened Reminder Schedule */}
          {prefs && (
            <form
              onSubmit={handleSavePrefs}
              className="lg:col-span-6 min-w-0 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8.5 dark:border-white/9 p-5 sm:p-6 shadow-[0_12px_32px_-20px_rgba(28,41,33,0.1)] dark:shadow-none"
            >
              <div className="pb-4 border-b border-[#1C2921]/8 dark:border-white/8">
                <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                  <span>{isAr ? 'جدول التذكيرات اليومي' : 'Daily Reminder Schedule'}</span>
                </h2>
              </div>

              <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8">
                {/* Timezone Selector */}
                <div className="py-4 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold inline-flex items-center gap-1.5 text-[#1C2921] dark:text-[#EDF4EF]">
                      <Globe className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                    <span>{isAr ? 'المنطقة الزمنية' : 'Your Timezone'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectTimezone}
                    className="min-h-[38px] px-2 rounded-lg text-xs font-semibold text-[#1F4731] dark:text-[#7BC47F] hover:underline cursor-pointer"
                  >
                    {isAr ? 'تحديد تلقائي' : 'Auto-detect'}
                  </button>
                </div>
                <select
                  value={COMMON_TIMEZONES.some((tz) => tz.id === prefs.timezone) ? prefs.timezone : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      setPrefs({ ...prefs, timezone: e.target.value });
                    }
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-white dark:bg-[#111B15] text-xs sm:text-sm text-[#16211A] dark:text-[#EDF4EF]"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {isAr ? tz.ar : tz.en}
                    </option>
                  ))}
                  {!COMMON_TIMEZONES.some((tz) => tz.id === prefs.timezone) && (
                    <option value="custom">{prefs.timezone}</option>
                  )}
                </select>
              </div>

                {/* Water */}
                <div className="py-4 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm font-bold inline-flex items-center gap-2 text-[#1C2921] dark:text-[#EDF4EF]">
                      <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>{isAr ? 'تذكيرات شرب الماء' : 'Water Hydration Reminders'}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.waterEnabled}
                      onChange={(e) => setPrefs({ ...prefs, waterEnabled: e.target.checked })}
                      className="w-5 h-5 accent-[#243D2D] dark:accent-[#45B874]"
                    />
                  </label>

                  {prefs.waterEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'التكرار' : 'Every'}
                        </label>
                        <select
                          value={prefs.waterIntervalMin}
                          onChange={(e) => setPrefs({ ...prefs, waterIntervalMin: Number(e.target.value) })}
                          className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-[#1C2921] dark:text-[#EDF4EF]"
                        >
                          <option value={60}>{isAr ? 'كل ساعة' : '60 min'}</option>
                          <option value={90}>{isAr ? 'كل ٩٠ دقيقة' : '90 min'}</option>
                          <option value={120}>{isAr ? 'كل ساعتين' : '2 hours'}</option>
                          <option value={180}>{isAr ? 'كل ٣ ساعات' : '3 hours'}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'من الساعة' : 'From'}
                        </label>
                        <input
                          type="time"
                          value={prefs.waterStart}
                          onChange={(e) => setPrefs({ ...prefs, waterStart: e.target.value })}
                          className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'إلى الساعة' : 'Until'}
                        </label>
                        <input
                          type="time"
                          value={prefs.waterEnd}
                          onChange={(e) => setPrefs({ ...prefs, waterEnd: e.target.value })}
                          className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Meals */}
                <div className="py-4 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm font-bold inline-flex items-center gap-2 text-[#1C2921] dark:text-[#EDF4EF]">
                      <Utensils className="w-4 h-4 text-[#3D7148] dark:text-[#7BC47F]" />
                      <span>{isAr ? 'تذكيرات الوجبات الصحية' : 'Healthy Meal Reminders'}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.mealRemindersEnabled}
                      onChange={(e) => setPrefs({ ...prefs, mealRemindersEnabled: e.target.checked })}
                      className="w-5 h-5 accent-[#243D2D] dark:accent-[#45B874]"
                    />
                  </label>

                  {prefs.mealRemindersEnabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'الفطور' : 'Breakfast'}
                        </label>
                        <input
                          type="time"
                          value={prefs.breakfastTime}
                          onChange={(e) => setPrefs({ ...prefs, breakfastTime: e.target.value })}
                          className="w-full min-h-[42px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'الغداء' : 'Lunch'}
                        </label>
                        <input
                          type="time"
                          value={prefs.lunchTime}
                          onChange={(e) => setPrefs({ ...prefs, lunchTime: e.target.value })}
                          className="w-full min-h-[42px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'سناك' : 'Snack'}
                        </label>
                        <input
                          type="time"
                          value={prefs.snackTime}
                          onChange={(e) => setPrefs({ ...prefs, snackTime: e.target.value })}
                          className="w-full min-h-[42px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'العشاء' : 'Dinner'}
                        </label>
                        <input
                          type="time"
                          value={prefs.dinnerTime}
                          onChange={(e) => setPrefs({ ...prefs, dinnerTime: e.target.value })}
                          className="w-full min-h-[42px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Activity + Habits + Motivation */}
                <div className="py-4 space-y-3 text-xs sm:text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-semibold cursor-pointer text-[#1C2921] dark:text-[#EDF4EF]">
                      <input
                        type="checkbox"
                        checked={prefs.activityReminderEnabled}
                        onChange={(e) => setPrefs({ ...prefs, activityReminderEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                      />
                      <Activity className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                      <span>{isAr ? 'تذكير الحركة والرياضة' : 'Movement Check-in'}</span>
                    </label>
                    <input
                      type="time"
                      value={prefs.activityTime}
                      onChange={(e) => setPrefs({ ...prefs, activityTime: e.target.value })}
                      className="min-h-[40px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-semibold cursor-pointer text-[#1C2921] dark:text-[#EDF4EF]">
                      <input
                        type="checkbox"
                        checked={prefs.habitReminderEnabled}
                        onChange={(e) => setPrefs({ ...prefs, habitReminderEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                      />
                      <Check className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                      <span>{isAr ? 'مراجعة العادات الصحية' : 'Evening Habit Review'}</span>
                    </label>
                    <input
                      type="time"
                      value={prefs.habitTime}
                      onChange={(e) => setPrefs({ ...prefs, habitTime: e.target.value })}
                      className="min-h-[40px] px-2 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer text-[#1C2921] dark:text-[#EDF4EF]">
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>{isAr ? 'رسائل تشجيعية يومية هادئة' : 'Calm Daily Motivation'}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.motivationalEnabled}
                      onChange={(e) => setPrefs({ ...prefs, motivationalEnabled: e.target.checked })}
                      className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                    />
                  </label>
                </div>

                {/* Quiet Hours & Active Days */}
                <div className="py-4 space-y-3 text-xs sm:text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                        {isAr ? 'بداية ساعات الهدوء' : 'Quiet Hours Start'}
                      </label>
                      <input
                        type="time"
                        value={prefs.quietStart}
                        onChange={(e) => setPrefs({ ...prefs, quietStart: e.target.value })}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs sm:text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                        {isAr ? 'نهاية ساعات الهدوء' : 'Quiet Hours End'}
                      </label>
                      <input
                        type="time"
                        value={prefs.quietEnd}
                        onChange={(e) => setPrefs({ ...prefs, quietEnd: e.target.value })}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs sm:text-sm nm-num text-[#1C2921] dark:text-[#EDF4EF]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1.5">
                      {isAr ? 'الأيام النشطة' : 'Active Days'}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((d) => {
                        const active = prefs.activeDays.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleDay(d.id)}
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white border-transparent'
                                : 'bg-[#FBF9F4] dark:bg-[#15221A] border-[#1C2921]/10 dark:border-white/10 text-[#5B6B60] dark:text-[#92A799]'
                            }`}
                          >
                            {isAr ? d.ar : d.en}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Device Alert Categories */}
                <div className="py-4 space-y-2.5 text-xs sm:text-sm">
                  <div className="font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                    <span>{isAr ? 'فئات التنبيهات على الجهاز' : 'Device Alert Categories'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <label className="flex items-center justify-between gap-2 cursor-pointer min-h-[38px] px-3 rounded-xl bg-[#FBF9F4] dark:bg-[#15221A] text-[#1C2921] dark:text-[#EDF4EF]">
                      <span>{isAr ? 'الماء والوجبات' : 'Water & Meals'}</span>
                      <input
                        type="checkbox"
                        checked={prefs.pushRemindersEnabled}
                        onChange={(e) => setPrefs({ ...prefs, pushRemindersEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer min-h-[38px] px-3 rounded-xl bg-[#FBF9F4] dark:bg-[#15221A] text-[#1C2921] dark:text-[#EDF4EF]">
                      <span>{isAr ? 'الحركة والنشاط' : 'Movement'}</span>
                      <input
                        type="checkbox"
                        checked={prefs.pushActivityEnabled}
                        onChange={(e) => setPrefs({ ...prefs, pushActivityEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer min-h-[38px] px-3 rounded-xl bg-[#FBF9F4] dark:bg-[#15221A] text-[#1C2921] dark:text-[#EDF4EF]">
                      <span>{isAr ? 'التنبيهات المهمة' : 'Important'}</span>
                      <input
                        type="checkbox"
                        checked={prefs.pushImportantEnabled}
                        onChange={(e) => setPrefs({ ...prefs, pushImportantEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[#243D2D] dark:accent-[#45B874]"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingPrefs}
                  className="w-full min-h-[46px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] dark:hover:bg-[#387F57] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {savingPrefs
                    ? isAr
                      ? 'جاري الحفظ...'
                      : 'Saving...'
                    : isAr
                      ? 'حفظ التفضيلات'
                      : 'Save Preferences'}
                </button>
              </div>
            </form>
          )}

          {/* Right Column: Notification Inbox */}
          <SectionCard elevated className="lg:col-span-6 min-w-0 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
                <span>{isAr ? 'سجل التنبيهات الواردة' : 'Notification Inbox'}</span>
              </h2>
              {feed.some((n) => !n.isRead) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F] inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>{isAr ? 'تحديد الكل كمقروء' : 'Mark all read'}</span>
                </button>
              )}
            </div>

            <SegmentedControl
              size="sm"
              value={inboxFilter}
              onChange={setInboxFilter}
              options={[
                { id: 'all', label: isAr ? 'الكل' : 'All' },
                { id: 'unread', label: isAr ? 'غير مقروء' : 'Unread' },
                { id: 'reminders', label: isAr ? 'التذكيرات' : 'Reminders' },
                { id: 'important', label: isAr ? 'المهمة' : 'Important' },
              ]}
            />

            <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-[680px] overflow-y-auto">
              {filteredFeed.length === 0 ? (
                <p className="text-sm text-[#5B6B60] dark:text-[#92A799] py-10 text-center leading-relaxed">
                  {isAr
                    ? 'لا توجد تنبيهات في هذا القسم حاليًا. يمكنك تجربة تنبيه الماء أو الوجبة من الأعلى.'
                    : 'No notifications here right now. You can try a test water or meal reminder above.'}
                </p>
              ) : (
                filteredFeed.map((n) => (
                  <div
                    key={n.id}
                    className={`py-3.5 px-2.5 rounded-xl transition-colors ${
                      n.isRead
                        ? 'opacity-80'
                        : 'bg-[#EAF1E8]/55 dark:bg-[#162B1F]/65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!n.isRead) handleMarkRead(n.id);
                          onNavigate(n.actionRoute || '/dashboard');
                        }}
                        className="text-start flex-1 min-w-0 cursor-pointer"
                      >
                        <p className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                          {isAr ? n.titleAr : n.titleEn}
                        </p>
                        <p className="text-xs text-[#415146] dark:text-[#C5D5CA] mt-1 leading-relaxed">
                          {isAr ? n.bodyAr : n.bodyEn}
                        </p>
                        <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-1.5 nm-num">
                          {n.scheduledFor ? `${n.scheduledFor} · ` : ''}
                          {new Date(n.createdAt).toLocaleDateString(isAr ? 'ar-SA' : 'en-US')}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            aria-label={isAr ? 'تحديد كمقروء' : 'Mark read'}
                            className="min-w-[40px] min-h-[40px] rounded-xl text-[#243D2D] dark:text-[#7BC47F] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteNotif(n.id)}
                          aria-label={isAr ? 'حذف' : 'Delete'}
                          className="min-w-[40px] min-h-[40px] rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
