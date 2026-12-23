import { useState } from 'react';
import { AlertTriangle, PackageSearch, Search } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';

interface SearchedProduct {
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  imageUrl: string;
  servingSize: string;
  servingGrams: number | null;
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatsPer100g: number | null;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  caloriesPerServing: number | null;
  proteinPerServing: number | null;
  carbsPerServing: number | null;
  fatsPerServing: number | null;
  ingredients: string;
  allergens: string;
  nutriScore: string;
  resultOrigin?: 'openfoodfacts' | 'local_cache';
}

export function ProductSearchPanel({
  onSelectProduct,
}: {
  onSelectProduct: (product: SearchedProduct) => void;
}) {
  const { lang } = useApp();
  const isAr = lang === 'ar';
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchedProduct[]>([]);
  const [searched, setSearched] = useState(false);
  const [upstreamNote, setUpstreamNote] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (clean.length < 2) return;
    setLoading(true);
    setSearched(true);
    setUpstreamNote(null);
    try {
      const res = await apiFetch<{
        products: SearchedProduct[];
        upstreamUnavailable: boolean;
        sourceNote: string;
      }>(`/api/products/search?q=${encodeURIComponent(clean)}`);
      setResults(res.products || []);
      if (res.upstreamUnavailable) {
        setUpstreamNote(
          isAr
            ? 'البحث الحي في Open Food Facts متوقف مؤقتًا؛ نعرض لك فقط المنتجات المحفوظة والموثقة في قاعدة بيانات NutriMind.'
            : res.sourceNote
        );
      }
    } catch {
      setResults([]);
      setUpstreamNote(
        isAr
          ? 'تعذر البحث الآن. يمكنك استخدام مسح الباركود المباشر أو إدخال المنتج يدويًا.'
          : 'Search unavailable right now. Use direct barcode scan or manual entry.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/10 dark:border-white/10 p-5 space-y-4">
      <div className="flex items-center gap-2">
        <PackageSearch className="w-5 h-5 text-[#3D7148] dark:text-[#7BC47F]" />
        <h3 className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
          {isAr ? 'ابحث باسم المنتج أو العلامة التجارية' : 'Search by Product Name or Brand'}
        </h3>
      </div>
      <form onSubmit={handleSearch} className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isAr ? 'مثال: Nutella أو زبادي يوناني...' : 'e.g. Nutella, Greek yogurt...'}
          className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#F8F6EF] dark:bg-[#0B120E] border border-[#1C2921]/12 dark:border-white/12 text-sm"
        />
        <button
          type="submit"
          disabled={loading || query.trim().length < 2}
          className="min-h-[42px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? '...' : isAr ? 'بحث' : 'Search'}</span>
        </button>
      </form>

      {upstreamNote && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-600/30 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{upstreamNote}</span>
        </div>
      )}

      {results.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
          {results.map((p) => (
            <button
              key={p.barcode}
              type="button"
              onClick={() => onSelectProduct(p)}
              className="text-start p-3 rounded-2xl bg-[#F8F6EF] dark:bg-[#0B120E] hover:bg-[#EEF4EC] dark:hover:bg-[#16271C] border border-[#1C2921]/8 dark:border-white/10 transition-colors cursor-pointer space-y-1"
            >
              <p className="text-xs font-bold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                {isAr ? p.nameAr || p.nameEn : p.nameEn || p.nameAr}
              </p>
              <p className="text-[11px] text-[#5A695F] dark:text-[#9EB3A5] nm-num">
                {p.brand ? `${p.brand} · ` : ''}
                {p.caloriesPer100g !== null ? `${p.caloriesPer100g} kcal/100g` : isAr ? 'سعرات غير متوفرة' : 'No kcal data'}
              </p>
              {p.allergens && (
                <p className="text-[10px] text-amber-700 dark:text-amber-300 truncate">
                  {isAr ? `مسببات حساسية: ${p.allergens}` : `Allergens: ${p.allergens}`}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      {searched && !loading && results.length === 0 && !upstreamNote && (
        <p className="text-xs text-[#6B7A70] dark:text-[#869B8E]">
          {isAr
            ? 'لا توجد نتائج مطابقة. لم نُضف أي بيانات غير مؤكدة؛ يمكنك مسح الباركود أو إدخال المنتج يدويًا.'
            : 'No matching products found. No data was fabricated—scan the barcode or add it manually.'}
        </p>
      )}
    </div>
  );
}
