import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpenCheck, ExternalLink, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  CURATED_CATEGORY_META,
  SCIENTIFIC_SOURCES,
  type CuratedCategory,
  type CuratedMeal,
} from '../data/curatedMeals';
import { useCuratedRecipes } from '../lib/recipesApi';

export function EncyclopediaTableModal({
  open,
  onClose,
  onSelectMeal,
}: {
  open: boolean;
  onClose: () => void;
  onSelectMeal: (meal: CuratedMeal) => void;
}) {
  const { lang } = useApp();
  const isAr = lang === 'ar';
  const curatedMeals = useCuratedRecipes();
  const [category, setCategory] = useState<'all' | CuratedCategory>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return curatedMeals.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.titleAr.toLowerCase().includes(q) ||
        m.titleEn.toLowerCase().includes(q) ||
        m.sourceName.toLowerCase().includes(q)
      );
    });
  }, [category, query, curatedMeals]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'الجدول الغذائي المرجعي' : 'Nutrition Encyclopedia Table'}
        className="fixed inset-0 z-50 bg-[#1C2921]/65 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#F8F6EF] dark:bg-[#111B15] rounded-3xl max-w-6xl w-full overflow-hidden border border-white/70 dark:border-white/10 shadow-[0_32px_90px_-20px_rgba(28,41,33,0.45)] my-auto max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="px-5 sm:px-7 py-5 bg-white dark:bg-[#16241B] border-b border-[#1C2921]/8 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#243D2D] dark:text-[#7BC47F]">
                <BookOpenCheck className="w-4 h-4" />
                <span>
                  {isAr
                    ? 'الجدول الغذائي المرجعي والمصادر العلمية (٧٥ وصفة متكاملة)'
                    : 'Healthy Food & Nutrition Encyclopedia — 75 Recipes & Scientific Sources'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr
                  ? 'ملخص القيم الغذائية لجميع الوجبات والمشروبات (اضغط على أي صف للتفاصيل)'
                  : 'Complete Nutrition Summary Table (Tap any row for full recipe & references)'}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#EFECE4] dark:bg-[#1E3125] text-[#1C2921] dark:text-[#EDF4EF] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Filters */}
          <div className="px-5 sm:px-7 py-4 bg-[#F8F6EF] dark:bg-[#111B15] border-b border-[#1C2921]/8 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 md:pb-0">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  category === 'all'
                    ? 'bg-[#243D2D] dark:bg-[#45B874] text-white'
                    : 'bg-white dark:bg-[#16241B] border border-[#1C2921]/10 dark:border-white/10 text-[#415146] dark:text-[#A9BCB0]'
                }`}
              >
                {isAr ? `الكل (${curatedMeals.length})` : `All (${curatedMeals.length})`}
              </button>
              {CURATED_CATEGORY_META.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    category === cat.id
                      ? 'bg-[#243D2D] dark:bg-[#45B874] text-white'
                      : 'bg-white dark:bg-[#16241B] border border-[#1C2921]/10 dark:border-white/10 text-[#415146] dark:text-[#A9BCB0]'
                  }`}
                >
                  {isAr ? cat.labelAr : cat.labelEn}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#5A695F] dark:text-[#9EB3A5] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isAr ? 'ابحث في الجدول...' : 'Filter table...'}
                className="w-full min-h-[38px] ps-9 pe-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-white dark:bg-[#18251D] text-xs focus:outline-none focus:ring-2 focus:ring-[#243D2D]"
              />
            </div>
          </div>

          {/* Scrollable Body: Summary Table + Official Sources */}
          <div className="p-4 sm:p-7 space-y-6 overflow-y-auto flex-1">
            {/* Mobile-friendly card list (< md) */}
            <div className="md:hidden space-y-2.5">
              {rows.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#18251D] border border-[#1C2921]/8 dark:border-white/10 p-6 text-center text-xs text-[#5A695F] dark:text-[#9EB3A5]">
                  {isAr ? 'لا توجد نتائج مطابقة للبحث.' : 'No matching recipes found.'}
                </div>
              ) : (
                rows.map((item) => {
                  const cat = CURATED_CATEGORY_META.find((c) => c.id === item.category);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectMeal(item)}
                      className="w-full text-start rounded-2xl bg-white dark:bg-[#18251D] border border-[#1C2921]/8 dark:border-white/10 p-3.5 space-y-2.5 hover:bg-[#EDF3EC]/70 dark:hover:bg-[#243D2D]/25 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#1C2921] dark:text-[#EEF5F0] truncate">
                            {isAr ? item.titleAr : item.titleEn}
                          </p>
                          <p className="text-[11px] text-[#5A695F] dark:text-[#9EB3A5]">
                            {isAr ? cat?.labelAr : cat?.labelEn} · {item.servingGrams}g
                          </p>
                        </div>
                        <span className="text-sm font-extrabold text-[#243D2D] dark:text-[#7BC47F] tabular-nums shrink-0">
                          {item.calories} {isAr ? 'سعرة' : 'kcal'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums pt-2 border-t border-[#1C2921]/6 dark:border-white/8">
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'بروتين' : 'Protein'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.proteinG}g</span>
                        </div>
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'كربوهيدرات' : 'Carbs'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.carbsG}g</span>
                        </div>
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'دهون' : 'Fats'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.fatsG}g</span>
                        </div>
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'ألياف' : 'Fiber'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.fiberG}g</span>
                        </div>
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'سكر مضاف' : 'Added Sugar'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.addedSugarG}g</span>
                        </div>
                        <div>
                          <span className="text-[#5A695F] dark:text-[#9EB3A5] block">{isAr ? 'صوديوم' : 'Sodium'}</span>
                          <span className="font-semibold text-[#1C2921] dark:text-[#EEF5F0]">{item.sodiumMg}mg</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Full scientific table (md+) */}
            <div className="hidden md:block rounded-2xl bg-white dark:bg-[#18251D] border border-[#1C2921]/8 dark:border-white/10 overflow-x-auto">
              <table className="w-full text-start text-xs border-collapse min-w-[760px] tabular-nums">
                <thead>
                  <tr className="border-b border-[#1C2921]/10 dark:border-white/10 bg-[#F4F1EA] dark:bg-[#1E2F24] text-[#46564B] dark:text-[#A9BCB0]">
                    <th className="py-3 px-4 text-start font-semibold">
                      {isAr ? 'الوجبة / المشروب' : 'Dish / Drink'}
                    </th>
                    <th className="py-3 px-3 text-start font-semibold">
                      {isAr ? 'القسم' : 'Category'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'الحصة' : 'Serving'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'السعرات' : 'kcal'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'بروتين' : 'Protein'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'كربوهيدرات' : 'Carbs'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'دهون' : 'Fats'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'مشبعة' : 'Sat.'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'غير مشبعة' : 'Unsat.'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'ألياف' : 'Fiber'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'سكر مضاف' : 'Added Sugar'}
                    </th>
                    <th className="py-3 px-3 text-center font-semibold">
                      {isAr ? 'صوديوم' : 'Sodium'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C2921]/6 dark:divide-white/8">
                  {rows.map((item) => {
                    const cat = CURATED_CATEGORY_META.find((c) => c.id === item.category);
                    return (
                      <tr
                        key={item.id}
                        tabIndex={0}
                        role="button"
                        onClick={() => onSelectMeal(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectMeal(item);
                          }
                        }}
                        className="hover:bg-[#EDF3EC]/70 dark:hover:bg-[#243D2D]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#243D2D] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-semibold text-[#1C2921] dark:text-[#EEF5F0]">
                          {isAr ? item.titleAr : item.titleEn}
                        </td>
                        <td className="py-2.5 px-3 text-[#5A695F] dark:text-[#9EB3A5] whitespace-nowrap">
                          {isAr ? cat?.labelAr : cat?.labelEn}
                        </td>
                        <td className="py-2.5 px-3 text-center text-[#5A695F] dark:text-[#9EB3A5]">
                          {item.servingGrams}g
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-[#243D2D] dark:text-[#7BC47F]">
                          {item.calories}
                        </td>
                        <td className="py-2.5 px-3 text-center">{item.proteinG}g</td>
                        <td className="py-2.5 px-3 text-center">{item.carbsG}g</td>
                        <td className="py-2.5 px-3 text-center">{item.fatsG}g</td>
                        <td className="py-2.5 px-3 text-center">{item.saturatedFatG}g</td>
                        <td className="py-2.5 px-3 text-center">
                          {item.unsaturatedFatG !== undefined ? `${item.unsaturatedFatG}g` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center">{item.fiberG}g</td>
                        <td className="py-2.5 px-3 text-center">{item.addedSugarG}g</td>
                        <td className="py-2.5 px-3 text-center">{item.sodiumMg}mg</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Scientific References Registry */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1C2921] dark:text-[#EEF5F0]">
                  {isAr
                    ? 'المراجع العلمية وقواعد البيانات المعتمدة (تم التحقق منها)'
                    : 'Verified Scientific Databases & Institutional Guidelines'}
                </h3>
                <span className="text-xs text-[#5A695F] dark:text-[#9EB3A5]">
                  {isAr
                    ? 'جميع القيم الغذائية تقديرية تعليمية وليست تشخيصًا طبيًا'
                    : 'Educational estimates; not a substitute for clinical medical advice'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {SCIENTIFIC_SOURCES.map((src) => (
                  <a
                    key={src.id}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-2xl bg-white dark:bg-[#15221A] p-4 space-y-1.5 hover:bg-[#EAF1E8]/60 dark:hover:bg-[#192B20] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#243D2D] dark:text-[#7BC47F] leading-snug">
                        {isAr ? src.nameAr : src.nameEn}
                      </p>
                      <ExternalLink className="w-3.5 h-3.5 text-[#5A695F] shrink-0 mt-0.5" />
                    </div>
                    <p className="text-[11px] text-[#5A695F] dark:text-[#9EB3A5] leading-relaxed">
                      {isAr ? src.roleAr : src.roleEn}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
