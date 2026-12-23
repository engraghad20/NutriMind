import { useEffect, useState } from 'react';
import { Check, Crown } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';

interface PlanEntry {
  tier: 'free' | 'premium' | 'pro';
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  monthlyPriceLabelAr: string;
  monthlyPriceLabelEn: string;
  featuresAr: string[];
  featuresEn: string[];
}

interface PlansResponse {
  billingActive: boolean;
  currentPlan: {
    tier: 'free' | 'premium' | 'pro';
    aiRecipesUsedThisMonth: number;
    limits: {
      aiRecipesPerMonth: number;
      maxPlanDays: number;
    };
  };
  plans: PlanEntry[];
}

export function SubscriptionPlansCard() {
  const { lang } = useApp();
  const isAr = lang === 'ar';
  const [data, setData] = useState<PlansResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<PlansResponse>('/api/plans')
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  if (!data) return null;

  return (
    <section className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#3D7148] dark:text-[#7BC47F]" />
            <span>{isAr ? 'خطة الحساب والمزايا المستقبلية' : 'Account Plan & Future Tiers'}</span>
          </h2>
          <p className="text-xs text-[#5A695F] dark:text-[#9EB3A5]">
            {isAr
              ? 'جميع المزايا متاحة حاليًا بدون أي رسوم؛ بوابة الدفع غير مفعّلة بعد.'
              : 'No payment provider is active yet—this architecture prepares NutriMind for future plans with zero charges.'}
          </p>
        </div>
        <div className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-[#EEF4EC] dark:bg-[#18291E] text-[#243D2D] dark:text-[#A8F0AC] nm-num">
          {isAr
            ? `استخدام الوصفات الذكية هذا الشهر: ${data.currentPlan.aiRecipesUsedThisMonth} / ${data.currentPlan.limits.aiRecipesPerMonth}`
            : `AI recipes used this month: ${data.currentPlan.aiRecipesUsedThisMonth} / ${data.currentPlan.limits.aiRecipesPerMonth}`}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {data.plans.map((plan) => {
          const active = plan.tier === data.currentPlan.tier;
          return (
            <div
              key={plan.tier}
              className={`p-4 rounded-2xl border space-y-3 ${
                active
                  ? 'bg-[#EEF4EC] dark:bg-[#16271C] border-[#3D7148] dark:border-[#45B874]'
                  : 'bg-[#F8F6EF] dark:bg-[#0B120E] border-[#1C2921]/10 dark:border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                  {isAr ? plan.nameAr : plan.nameEn}
                </h3>
                {active && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]">
                    {isAr ? 'الحالية' : 'Current'}
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-[#3D7148] dark:text-[#8EE0A2]">
                {isAr ? plan.monthlyPriceLabelAr : plan.monthlyPriceLabelEn}
              </p>
              <ul className="space-y-1.5 text-xs text-[#3A4A40] dark:text-[#C5D5CA]">
                {(isAr ? plan.featuresAr : plan.featuresEn).slice(0, 4).map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#3D7148] dark:text-[#7BC47F]" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
