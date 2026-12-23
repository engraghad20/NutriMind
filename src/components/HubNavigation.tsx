import {
  Activity,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  LineChart,
  Ruler,
  ScanLine,
  ShieldCheck,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { HubSubnav } from './ui/WorkspacePrimitives';

export function NutritionHubNav({
  activePath,
  onNavigate,
}: {
  activePath: '/meals' | '/library' | '/planner' | '/scan';
  onNavigate?: (path: string) => void;
}) {
  const { lang, t } = useApp();
  const isAr = lang === 'ar';

  return (
    <HubSubnav
      activePath={activePath}
      onNavigate={onNavigate}
      ariaLabel={isAr ? 'تنقل قسم التغذية' : 'Nutrition hub navigation'}
      items={[
        {
          path: '/meals',
          label: isAr ? 'اليومية والوصفات' : 'Diary & Recipes',
          icon: UtensilsCrossed,
        },
        {
          path: '/library',
          label: t.nav.library,
          icon: BookOpen,
        },
        {
          path: '/planner',
          label: t.nav.planner,
          icon: CalendarDays,
        },
        {
          path: '/scan',
          label: t.nav.scan,
          icon: ScanLine,
        },
      ]}
    />
  );
}

export function ProgressHubNav({
  activePath,
  onNavigate,
}: {
  activePath: '/progress' | '/body-insights' | '/activity' | '/habits';
  onNavigate?: (path: string) => void;
}) {
  const { lang, t } = useApp();
  const isAr = lang === 'ar';

  return (
    <HubSubnav
      activePath={activePath}
      onNavigate={onNavigate}
      ariaLabel={isAr ? 'تنقل قسم التقدم' : 'Progress hub navigation'}
      items={[
        {
          path: '/progress',
          label: isAr ? 'التحليلات والوزن' : 'Analytics & Weight',
          icon: LineChart,
        },
        {
          path: '/body-insights',
          label: isAr ? 'قياسات الجسم' : 'Body Insights',
          icon: Ruler,
        },
        {
          path: '/activity',
          label: isAr ? 'النشاط البدني' : 'Activity',
          icon: Activity,
        },
        {
          path: '/habits',
          label: isAr ? 'العادات الصحية' : 'Habits',
          icon: Award,
        },
      ]}
    />
  );
}

export function AccountHubNav({
  activePath,
  onNavigate,
}: {
  activePath: '/profile' | '/notifications' | '/admin';
  onNavigate?: (path: string) => void;
}) {
  const { lang, t, dbUser, unreadNotifications } = useApp();
  const isAr = lang === 'ar';

  const items = [
    {
      path: '/profile',
      label: isAr ? 'الملف والأهداف' : 'Profile & Settings',
      icon: User,
    },
    {
      path: '/notifications',
      label: isAr ? 'التنبيهات والتذكيرات' : 'Reminders & Alerts',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    ...(dbUser?.role === 'admin'
      ? [
          {
            path: '/admin',
            label: t.nav.admin,
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <HubSubnav
      activePath={activePath}
      onNavigate={onNavigate}
      ariaLabel={isAr ? 'تنقل الحساب' : 'Account hub navigation'}
      items={items}
    />
  );
}
