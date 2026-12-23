import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  AlertTriangle,
  Barcode,
  CalendarPlus,
  Camera,
  CheckCircle2,
  History,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  StopCircle,
  Upload,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ApiError, apiFetch } from '../lib/api';
import { localTodayIso } from '../lib/date';
import { FoodImage } from '../components/FoodImage';
import { NoticeBanner, PageHeader, SectionCard } from '../components/ui/WorkspacePrimitives';
import { NutritionHubNav } from '../components/HubNavigation';
import { ProductSearchPanel } from '../components/ProductSearchPanel';
import type { MealType } from '../components/AddMealModal';

interface ProductResult {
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
}

interface AiFoodResult {
  isFood: boolean;
  dishNameEn: string;
  dishNameAr: string;
  ingredients: Array<{
    nameEn: string;
    nameAr: string;
    estimatedGrams: number;
    certainty?: 'recognized' | 'uncertain';
    catalogMatched?: boolean;
  }>;
  estimatedGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
  sugarG: number;
  confidence: 'high' | 'medium' | 'low';
  suggestedMealType: MealType;
  disclaimerEn: string;
  disclaimerAr: string;
  uncertaintyNoteEn?: string;
  uncertaintyNoteAr?: string;
  verificationStatus?: 'catalog_cross_checked' | 'visual_estimate';
  matchedCatalogTitleEn?: string;
  matchedCatalogTitleAr?: string;
  atwaterReconciled?: boolean;
}

interface ScanHistoryRow {
  id: number;
  scanType: string;
  barcode: string | null;
  titleEn: string;
  titleAr: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  createdAt: string;
}

async function compressImageFile(file: File): Promise<{ base64: string; mimeType: 'image/jpeg' }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return { base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function ScanPage({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
} = {}) {
  const { lang, t, showToast } = useApp();
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<'barcode' | 'photo'>('barcode');

  // Barcode state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const decodedOnceRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [product, setProduct] = useState<ProductResult | null>(null);
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [basis, setBasis] = useState<'per100g' | 'perServing'>('per100g');
  const [portions, setPortions] = useState(1);
  const [selectedMealType, setSelectedMealType] = useState<MealType>('snack');
  const [targetDate, setTargetDate] = useState(() => localTodayIso());

  // Manual product creation fallback
  const [manualProdName, setManualProdName] = useState('');
  const [manualProdNameAr, setManualProdNameAr] = useState('');
  const [manualProdBrand, setManualProdBrand] = useState('');
  const [manualProdServingGrams, setManualProdServingGrams] = useState(100);
  const [manualProdKcal, setManualProdKcal] = useState(200);
  const [manualProdProt, setManualProdProt] = useState(6);
  const [manualProdCarbs, setManualProdCarbs] = useState(25);
  const [manualProdFats, setManualProdFats] = useState(8);

  // AI Food photo state
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoNote, setPhotoNote] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiFoodResult | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGrams, setEditGrams] = useState(250);
  const [editKcal, setEditKcal] = useState(0);
  const [editProt, setEditProt] = useState(0);
  const [editCarbs, setEditCarbs] = useState(0);
  const [editFats, setEditFats] = useState(0);
  const [aiMacrosEditedManually, setAiMacrosEditedManually] = useState(false);
  const [savingMeal, setSavingMeal] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  const [history, setHistory] = useState<ScanHistoryRow[]>([]);

  const loadHistory = async () => {
    try {
      const res = await apiFetch<{ history: ScanHistoryRow[] }>('/api/scans/history');
      setHistory(res.history);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
    return () => {
      controlsRef.current?.stop();
    };
  }, []);

  const stopCamera = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  };

  const lookupBarcode = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setBarcodeLoading(true);
    setBarcodeError(null);
    setNotFoundBarcode(null);
    setProduct(null);
    try {
      const res = await apiFetch<{ found: boolean; product: ProductResult }>(
        `/api/products/barcode/${encodeURIComponent(clean)}`
      );
      setProduct(res.product);
      setBasis(res.product.caloriesPerServing !== null ? 'perServing' : 'per100g');
      setPortions(1);
      await loadHistory();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFoundBarcode(clean);
      } else if (err instanceof ApiError && err.status === 0) {
        setBarcodeError(t.common.offlineBanner);
      } else {
        setBarcodeError(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر الوصول إلى قاعدة بيانات المنتجات حاليًا. حاول مرة أخرى.'
              : 'Could not reach the food product database. Please try again.'
        );
      }
    } finally {
      setBarcodeLoading(false);
    }
  };

  const startBarcodeCamera = async () => {
    stopCamera();
    decodedOnceRef.current = false;
    setCameraDenied(false);
    setBarcodeError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraDenied(true);
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) {
      setCameraDenied(true);
      return;
    }

    const reader = new BrowserMultiFormatReader();
    const onDecode = (result: { getText: () => string } | undefined) => {
      if (result && !decodedOnceRef.current) {
        decodedOnceRef.current = true;
        const text = result.getText();
        stopCamera();
        setManualBarcode(text);
        void lookupBarcode(text);
      }
    };

    try {
      setCameraActive(true);
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoEl,
        onDecode
      );
      controlsRef.current = controls;
    } catch {
      try {
        if (!videoRef.current) {
          setCameraActive(false);
          setCameraDenied(true);
          return;
        }
        const controls = await reader.decodeFromConstraints(
          { video: true },
          videoRef.current,
          onDecode
        );
        controlsRef.current = controls;
      } catch {
        setCameraActive(false);
        setCameraDenied(true);
      }
    }
  };

  const handleBarcodeImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setBarcodeLoading(true);
    setBarcodeError(null);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      const code = result.getText();
      setManualBarcode(code);
      await lookupBarcode(code);
    } catch {
      setBarcodeError(
        isAr
          ? 'لم نتمكن من قراءة باركود واضح من هذه الصورة. جرب إدخال الرقم يدويًا.'
          : 'No readable barcode detected in that image. Try entering the number manually.'
      );
    } finally {
      URL.revokeObjectURL(url);
      setBarcodeLoading(false);
    }
  };

  const handleSaveManualProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notFoundBarcode || !manualProdName.trim()) return;
    setBarcodeLoading(true);
    try {
      const res = await apiFetch<{ product: ProductResult }>('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          barcode: notFoundBarcode,
          nameEn: manualProdName.trim(),
          nameAr: manualProdNameAr.trim() || manualProdName.trim(),
          brand: manualProdBrand.trim(),
          servingGrams: Math.max(1, Number(manualProdServingGrams) || 100),
          caloriesPer100g: manualProdKcal,
          proteinPer100g: manualProdProt,
          carbsPer100g: manualProdCarbs,
          fatsPer100g: manualProdFats,
        }),
      });
      setProduct(res.product);
      setNotFoundBarcode(null);
      setBasis('per100g');
      showToast(t.profile.savedToast);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save product', 'error');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleAddProductToMeal = async () => {
    if (!product) return;
    setSavingMeal(true);
    try {
      const useServing = basis === 'perServing' && product.caloriesPerServing !== null;
      const unitKcal = useServing ? product.caloriesPerServing ?? 0 : product.caloriesPer100g ?? 0;
      const unitProt = useServing ? product.proteinPerServing ?? 0 : product.proteinPer100g ?? 0;
      const unitCarbs = useServing ? product.carbsPerServing ?? 0 : product.carbsPer100g ?? 0;
      const unitFats = useServing ? product.fatsPerServing ?? 0 : product.fatsPer100g ?? 0;
      const unitGrams = useServing ? product.servingGrams || 100 : 100;

      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          logDate: targetDate,
          mealType: selectedMealType,
          productBarcode: product.barcode,
          titleEn: product.nameEn,
          titleAr: product.nameAr,
          quantityGrams: Math.round(unitGrams * portions),
          servingsCount: portions,
          calories: Math.round(unitKcal * portions),
          proteinG: Math.round(unitProt * portions * 10) / 10,
          carbsG: Math.round(unitCarbs * portions * 10) / 10,
          fatsG: Math.round(unitFats * portions * 10) / 10,
          imageKey: `meal_${selectedMealType}`,
          sourceType: 'barcode',
        }),
      });
      showToast(t.meals.addedSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add meal', 'error');
    } finally {
      setSavingMeal(false);
    }
  };

  const handlePlanProduct = async () => {
    if (!product) return;
    setSavingPlan(true);
    try {
      const useServing = basis === 'perServing' && product.caloriesPerServing !== null;
      const unitKcal = useServing ? product.caloriesPerServing ?? 0 : product.caloriesPer100g ?? 0;
      const unitProt = useServing ? product.proteinPerServing ?? 0 : product.proteinPer100g ?? 0;
      const unitCarbs = useServing ? product.carbsPerServing ?? 0 : product.carbsPer100g ?? 0;
      const unitFats = useServing ? product.fatsPerServing ?? 0 : product.fatsPer100g ?? 0;
      const unitGrams = useServing ? product.servingGrams || 100 : 100;

      await apiFetch('/api/planner', {
        method: 'POST',
        body: JSON.stringify({
          planDate: targetDate,
          mealType: selectedMealType,
          productBarcode: product.barcode,
          titleEn: product.nameEn,
          titleAr: product.nameAr,
          quantityGrams: Math.round(unitGrams * portions),
          calories: Math.round(unitKcal * portions),
          proteinG: Math.round(unitProt * portions * 10) / 10,
          carbsG: Math.round(unitCarbs * portions * 10) / 10,
          fatsG: Math.round(unitFats * portions * 10) / 10,
          imageKey: `meal_${selectedMealType}`,
        }),
      });
      showToast(t.meals.addedToPlanSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to plan meal', 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleFoodPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setAiError(
        isAr
          ? 'صيغة الصورة غير مدعومة. يرجى اختيار صورة JPEG أو PNG أو WebP.'
          : 'Unsupported image format. Please choose a JPEG, PNG, or WebP photo.'
      );
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setAiError(
        isAr
          ? 'حجم الصورة كبير جداً (الحد الأقصى ١٠ ميجابايت). يرجى اختيار صورة أصغر.'
          : 'Image file is too large (maximum 10 MB). Please choose a smaller photo.'
      );
      e.target.value = '';
      return;
    }
    setPhotoFile(file);
    setAiResult(null);
    setAiError(null);
    setAiMacrosEditedManually(false);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleAnalyzeFood = async () => {
    if (!photoFile) return;
    setAnalyzing(true);
    setAiError(null);
    setAiResult(null);
    try {
      const { base64, mimeType } = await compressImageFile(photoFile);
      const res = await apiFetch<{ analysis: AiFoodResult }>('/api/ai/analyze-food', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          lang,
          note: photoNote.trim() || undefined,
        }),
      });
      const a = res.analysis;
      setAiResult(a);
      setEditTitle(isAr ? a.dishNameAr : a.dishNameEn);
      setEditGrams(a.estimatedGrams);
      setEditKcal(a.calories);
      setEditProt(a.proteinG);
      setEditCarbs(a.carbsG);
      setEditFats(a.fatsG);
      setAiMacrosEditedManually(false);
      setSelectedMealType(a.suggestedMealType);
      await loadHistory();
    } catch (err: unknown) {
      if (err instanceof ApiError && (err.status === 503 || err.code === 'AI_NOT_CONFIGURED')) {
        setAiError(t.assistant.aiNotConfigured);
      } else if (err instanceof ApiError && err.status === 429) {
        setAiError(t.assistant.aiRateLimit);
      } else if (err instanceof ApiError && err.status === 0) {
        setAiError(t.common.offlineBanner);
      } else {
        setAiError(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر تحليل الصورة حاليًا. جرب صورة أوضح أو أضف الوجبة يدويًا.'
              : 'Unable to analyze food photo right now. Please retry or add manually.'
        );
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddAiMeal = async () => {
    if (!aiResult) return;
    setSavingMeal(true);
    try {
      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          logDate: targetDate,
          mealType: selectedMealType,
          titleEn: editTitle || aiResult.dishNameEn,
          titleAr: editTitle || aiResult.dishNameAr,
          quantityGrams: editGrams,
          servingsCount: 1,
          calories: editKcal,
          proteinG: editProt,
          carbsG: editCarbs,
          fatsG: editFats,
          fiberG: aiResult.fiberG,
          sugarG: aiResult.sugarG,
          imageKey: `meal_${selectedMealType}`,
          sourceType: 'ai_photo',
        }),
      });
      showToast(t.meals.addedSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save meal', 'error');
    } finally {
      setSavingMeal(false);
    }
  };

  const handlePlanAiMeal = async () => {
    if (!aiResult) return;
    setSavingPlan(true);
    try {
      await apiFetch('/api/planner', {
        method: 'POST',
        body: JSON.stringify({
          planDate: targetDate,
          mealType: selectedMealType,
          titleEn: editTitle || aiResult.dishNameEn,
          titleAr: editTitle || aiResult.dishNameAr,
          quantityGrams: editGrams,
          calories: editKcal,
          proteinG: editProt,
          carbsG: editCarbs,
          fatsG: editFats,
          imageKey: `meal_${selectedMealType}`,
        }),
      });
      showToast(t.meals.addedToPlanSuccess);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to plan meal', 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const prodUnitKcal =
    basis === 'perServing' && product?.caloriesPerServing !== null
      ? (product?.caloriesPerServing ?? null)
      : (product?.caloriesPer100g ?? null);
  const prodUnitProt =
    basis === 'perServing' && product?.proteinPerServing !== null
      ? (product?.proteinPerServing ?? null)
      : (product?.proteinPer100g ?? null);
  const prodUnitCarbs =
    basis === 'perServing' && product?.carbsPerServing !== null
      ? (product?.carbsPerServing ?? null)
      : (product?.carbsPer100g ?? null);
  const prodUnitFats =
    basis === 'perServing' && product?.fatsPerServing !== null
      ? (product?.fatsPerServing ?? null)
      : (product?.fatsPer100g ?? null);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'الفحص الغذائي الفوري' : 'Optical Barcode & AI Recognition'}
        title={t.scan.title}
        subtitle={t.scan.subtitle}
        actions={
          <div className="inline-flex bg-[#EFECE3] dark:bg-[#15221A] border border-[#1C2921]/8 dark:border-white/9 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('barcode');
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                mode === 'barcode'
                  ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                  : 'text-[#5B6B60] dark:text-[#92A799] hover:text-[#1C2921] dark:hover:text-[#EDF4EF]'
              }`}
            >
              <Barcode className="w-4 h-4" />
              <span>{t.scan.modeBarcode}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('photo');
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                mode === 'photo'
                  ? 'bg-[#243D2D] dark:bg-[#45B874] text-white dark:text-[#07140D]'
                  : 'text-[#5B6B60] dark:text-[#92A799] hover:text-[#1C2921] dark:hover:text-[#EDF4EF]'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>{t.scan.modePhoto}</span>
            </button>
          </div>
        }
      />

      <NutritionHubNav activePath="/scan" onNavigate={onNavigate} />

      <NoticeBanner icon={Info} tone="neutral">
        {mode === 'barcode'
          ? isAr
            ? 'ماسح الباركود يقرأ أرقام المنتجات المعلبة (EAN / UPC) مباشرة أو من صورة الغلاف عبر قاعدة بيانات Open Food Facts مع التمييز بين القيمة لكل ١٠٠ جم ولكل حصة، وإمكانية الإدخال اليدوي عند عدم توفر المنتج.'
            : 'Barcode lookup reads packaged food labels (EAN/UPC) via camera, barcode photo, or manual entry using Open Food Facts (100g vs. serving basis), with manual fallback if unlisted.'
          : isAr
            ? 'تحليل صورة الطبق يقدم تقديرًا بصريًا أوليًا للمكونات والكمية بالذكاء الاصطناعي (JPEG/PNG/WebP). يمكنك مراجعة الاسم والوزن والسعرات وتعديلها قبل الحفظ في سجل اليوم.'
            : 'AI photo recognition provides an approximate visual estimate of dish ingredients and portions (JPEG/PNG/WebP). Review and edit weight or macros before saving to your diary.'}
      </NoticeBanner>

      {mode === 'barcode' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Optical Viewfinder + Manual Lookup + Product Search */}
          <div className="lg:col-span-6 space-y-4">
          <SectionCard elevated className="p-5 sm:p-6 space-y-4">
            <div className="relative rounded-2xl bg-[#09100C] border border-[#16211A]/20 dark:border-white/10 overflow-hidden aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />

              {/* Crisp optical sage-emerald corner reticle */}
              <div className="absolute inset-6 sm:inset-7 pointer-events-none">
                <span className="absolute top-0 start-0 w-7 h-7 border-t-2 border-s-2 border-[#A9C98D] rounded-ss-lg" />
                <span className="absolute top-0 end-0 w-7 h-7 border-t-2 border-e-2 border-[#A9C98D] rounded-se-lg" />
                <span className="absolute bottom-0 start-0 w-7 h-7 border-b-2 border-s-2 border-[#A9C98D] rounded-es-lg" />
                <span className="absolute bottom-0 end-0 w-7 h-7 border-b-2 border-e-2 border-[#A9C98D] rounded-ee-lg" />
                {cameraActive && (
                  <div className="absolute inset-x-0 bottom-2 flex justify-center">
                    <span className="text-[11px] font-medium text-[#EEF3EF] bg-[#08120E]/82 border border-white/10 px-3 py-1 rounded-lg">
                      {t.scan.scanningFrameHint}
                    </span>
                  </div>
                )}
              </div>

              {!cameraActive && (
                <div className="relative z-10 text-center p-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#162B1F] border border-[#45B874]/30 text-[#7BC47F] flex items-center justify-center mx-auto">
                    <Barcode className="w-6 h-6" />
                  </div>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={startBarcodeCamera}
                      className="min-h-[44px] px-5 rounded-xl bg-[#45B874] hover:bg-[#38A162] text-[#09100C] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{t.scan.startCamera}</span>
                    </button>
                    <label className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-[#EDF4EF] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>{t.scan.uploadBarcodeImg}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBarcodeImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              {cameraActive && (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 end-3 min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>{t.scan.stopCamera}</span>
                </button>
              )}
            </div>

            {cameraDenied && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-600/35 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-semibold">{t.scan.cameraDeniedTitle}</p>
                <p>{t.scan.cameraDeniedDesc}</p>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupBarcode(manualBarcode.replace(/\s+/g, ''));
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5B6B60] dark:text-[#92A799] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={manualBarcode}
                  onChange={(e) => setManualBarcode(e.target.value)}
                  placeholder={t.scan.manualBarcodePlaceholder}
                  className="w-full min-h-[44px] ps-10 pe-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-mono"
                />
              </div>
              <button
                type="submit"
                disabled={barcodeLoading}
                className="min-h-[44px] px-5 rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                {barcodeLoading ? t.common.loading : t.scan.lookupBarcode}
              </button>
            </form>

            {/* Quick Live Barcode Samples for instant Open Food Facts verification */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-[#5B6B60] dark:text-[#92A799]">
                {isAr ? 'تجربة فورية:' : 'Try live:'}
              </span>
              {[
                { code: '3017620422003', labelAr: 'نوتيلا (3017620422003)', labelEn: 'Nutella · 3017620422003' },
                { code: '5449000000996', labelAr: 'كوكاكولا (5449000000996)', labelEn: 'Coca-Cola · 5449000000996' },
                { code: '8076809513753', labelAr: 'مكرونة باريلا (8076809513753)', labelEn: 'Barilla Pasta · 8076809513753' },
              ].map((sample) => (
                <button
                  key={sample.code}
                  type="button"
                  onClick={() => {
                    setManualBarcode(sample.code);
                    lookupBarcode(sample.code);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#FAF8F4] dark:bg-[#15221A] border border-[#16211A]/10 dark:border-white/10 hover:border-[#1F4731]/35 dark:hover:border-[#45B874]/40 text-[11px] font-medium text-[#1F4731] dark:text-[#7BC47F] nm-num transition-colors cursor-pointer"
                >
                  {isAr ? sample.labelAr : sample.labelEn}
                </button>
              ))}
            </div>

            {barcodeError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
                <span>{barcodeError}</span>
                {manualBarcode.trim() && (
                  <button
                    type="button"
                    onClick={() => lookupBarcode(manualBarcode.replace(/\s+/g, ''))}
                    className="min-h-[32px] px-3 rounded-lg bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{t.common.retry}</span>
                  </button>
                )}
              </div>
            )}
          </SectionCard>
            <ProductSearchPanel
              onSelectProduct={(p) => {
                setProduct(p);
                setNotFoundBarcode(null);
                setBarcodeError(null);
                setBasis(p.caloriesPerServing !== null ? 'perServing' : 'per100g');
                setPortions(1);
              }}
            />
          </div>

          {/* Product Result / Not Found Panel */}
          <div className="lg:col-span-6 space-y-4">
            {barcodeLoading && (
              <SectionCard className="p-6 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl nm-skeleton shrink-0" />
                  <div className="flex-1 space-y-2.5">
                    <div className="h-5 w-2/3 rounded-lg nm-skeleton" />
                    <div className="h-3.5 w-1/2 rounded-lg nm-skeleton" />
                  </div>
                </div>
                <div className="h-10 rounded-xl nm-skeleton" />
                <div className="h-20 rounded-2xl nm-skeleton" />
              </SectionCard>
            )}

            {notFoundBarcode && !barcodeLoading && (
              <form
                onSubmit={handleSaveManualProduct}
                className="bg-white dark:bg-[#111B15] rounded-2xl border border-[#16211A]/8.5 dark:border-white/9 p-6 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
                      {t.scan.notFoundTitle}
                    </h2>
                    <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-1 nm-num">
                      {t.scan.notFoundDesc} · <span dir="ltr" className="nm-mono">{notFoundBarcode}</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    value={manualProdName}
                    onChange={(e) => setManualProdName(e.target.value)}
                    placeholder={isAr ? 'اسم المنتج (بالإنجليزية أو العام)' : 'Product Name (EN)'}
                    className="col-span-2 sm:col-span-1 min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                  />
                  <input
                    value={manualProdNameAr}
                    onChange={(e) => setManualProdNameAr(e.target.value)}
                    placeholder={isAr ? 'الاسم بالعربية (اختياري)' : 'Arabic Name (Optional)'}
                    className="col-span-2 sm:col-span-1 min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                  />
                  <input
                    value={manualProdBrand}
                    onChange={(e) => setManualProdBrand(e.target.value)}
                    placeholder={isAr ? 'العلامة التجارية' : 'Brand'}
                    className="col-span-2 sm:col-span-1 min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
                  />
                  <div>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={manualProdServingGrams}
                      onChange={(e) => setManualProdServingGrams(Number(e.target.value) || 100)}
                      aria-label={isAr ? 'حجم الحصة (جم)' : 'Serving size (g)'}
                      placeholder={isAr ? 'حجم الحصة (جم)' : 'Serving size (g)'}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5B6B60] dark:text-[#92A799] mb-1">
                      {t.common.calories} / 100g
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={manualProdKcal}
                      onChange={(e) => setManualProdKcal(Number(e.target.value) || 0)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5B6B60] dark:text-[#92A799] mb-1">
                      {t.common.protein} / 100g
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualProdProt}
                      onChange={(e) => setManualProdProt(Number(e.target.value) || 0)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5B6B60] dark:text-[#92A799] mb-1">
                      {t.common.carbs} / 100g
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualProdCarbs}
                      onChange={(e) => setManualProdCarbs(Number(e.target.value) || 0)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5B6B60] dark:text-[#92A799] mb-1">
                      {t.common.fats} / 100g
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualProdFats}
                      onChange={(e) => setManualProdFats(Number(e.target.value) || 0)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] text-white text-sm font-semibold cursor-pointer"
                >
                  {t.scan.addManualProduct}
                </button>
              </form>
            )}

            {product && !barcodeLoading && (
              <SectionCard elevated className="p-6 space-y-5">
                <div className="flex items-start gap-4">
                  <FoodImage
                    src={product.imageUrl}
                    imageKey="meal_snack"
                    alt={isAr ? product.nameAr : product.nameEn}
                    className="w-20 h-20 rounded-2xl shrink-0 border border-[#16211A]/8 dark:border-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-bold text-[#16211A] dark:text-[#EDF4EF]">
                      {isAr ? product.nameAr : product.nameEn}
                    </h2>
                    <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-0.5 nm-num">
                      {[product.brand, product.servingSize, product.nutriScore ? `Nutri-Score ${product.nutriScore.toUpperCase()}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                {/* Basis Toggle */}
                <div className="flex items-center gap-1.5 bg-[#EFECE3] dark:bg-[#15221A] p-1 rounded-xl border border-[#16211A]/8 dark:border-white/8">
                  <button
                    type="button"
                    onClick={() => setBasis('per100g')}
                    className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      basis === 'per100g'
                        ? 'bg-[#1F4731] dark:bg-[#2F6A49] text-white'
                        : 'text-[#5B6B60] dark:text-[#92A799]'
                    }`}
                  >
                    {t.scan.per100g}
                  </button>
                  <button
                    type="button"
                    disabled={product.caloriesPerServing === null}
                    onClick={() => setBasis('perServing')}
                    className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold disabled:opacity-40 cursor-pointer transition-colors ${
                      basis === 'perServing'
                        ? 'bg-[#1F4731] dark:bg-[#2F6A49] text-white'
                        : 'text-[#5B6B60] dark:text-[#92A799]'
                    }`}
                  >
                    {t.scan.perServing}
                  </button>
                </div>

                {/* Macros Ledger — Hairline Divided Single Surface */}
                <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-[#1C2921]/10 dark:border-white/10 divide-x rtl:divide-x-reverse divide-[#1C2921]/8 dark:divide-white/10 py-3.5 text-center nm-num">
                  <div className="px-2">
                    <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799]">{t.common.calories}</p>
                    <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-0.5">
                      {prodUnitKcal !== null ? Math.round(prodUnitKcal * portions) : '—'}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-[11px] text-blue-700 dark:text-blue-400">{t.common.protein}</p>
                    <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-0.5">
                      {prodUnitProt !== null ? `${Math.round(prodUnitProt * portions * 10) / 10}g` : '—'}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">{t.common.carbs}</p>
                    <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-0.5">
                      {prodUnitCarbs !== null ? `${Math.round(prodUnitCarbs * portions * 10) / 10}g` : '—'}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-[11px] text-violet-700 dark:text-violet-400">{t.common.fats}</p>
                    <p className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF] mt-0.5">
                      {prodUnitFats !== null ? `${Math.round(prodUnitFats * portions * 10) / 10}g` : '—'}
                    </p>
                  </div>
                </div>

                {(product.fiberPer100g !== null || product.sugarPer100g !== null) && (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#5B6B60] dark:text-[#92A799] nm-num">
                    {product.fiberPer100g !== null && (
                      <span>
                        {t.common.fiber}: {product.fiberPer100g}g / 100g
                      </span>
                    )}
                    {product.sugarPer100g !== null && (
                      <span>
                        {t.common.sugar}: {product.sugarPer100g}g / 100g
                      </span>
                    )}
                  </div>
                )}

                {product.ingredients && (
                  <div className="text-xs text-[#415146] dark:text-[#A9BEB0] space-y-1">
                    <p className="font-semibold text-[#16211A] dark:text-[#EDF4EF]">
                      {t.scan.ingredients}
                    </p>
                    <p className="leading-relaxed line-clamp-3">{product.ingredients}</p>
                  </div>
                )}

                {product.allergens && (
                  <div className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-600/35 rounded-xl p-3">
                    <span className="font-semibold">{t.scan.allergens}: </span>
                    <span>{product.allergens}</span>
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] rounded-xl overflow-hidden text-[#16211A] dark:text-[#EDF4EF]">
                      <button
                        type="button"
                        onClick={() => setPortions((p) => Math.max(0.5, Math.round((p - 0.5) * 10) / 10))}
                        className="min-h-[42px] px-3 hover:bg-[#EFECE3] dark:hover:bg-[#1D2F23] font-semibold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2.5 text-sm font-semibold nm-mono">{portions}x</span>
                      <button
                        type="button"
                        onClick={() => setPortions((p) => Math.min(20, Math.round((p + 0.5) * 10) / 10))}
                        className="min-h-[42px] px-3 hover:bg-[#EFECE3] dark:hover:bg-[#1D2F23] font-semibold cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <select
                      value={selectedMealType}
                      onChange={(e) => setSelectedMealType(e.target.value as MealType)}
                      className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-xs font-medium text-[#16211A] dark:text-[#EDF4EF]"
                    >
                      <option value="breakfast">{t.common.breakfast}</option>
                      <option value="lunch">{t.common.lunch}</option>
                      <option value="dinner">{t.common.dinner}</option>
                      <option value="snack">{t.common.snack}</option>
                      <option value="drink">{t.common.drink}</option>
                    </select>

                    <input
                      type="date"
                      value={targetDate}
                      onChange={(e) => e.target.value && setTargetDate(e.target.value)}
                      aria-label={t.meals.targetDate}
                      className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-xs font-medium text-[#16211A] dark:text-[#EDF4EF] nm-mono"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={savingMeal || savingPlan}
                      onClick={handleAddProductToMeal}
                      className="min-h-[44px] px-4 rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      {savingMeal ? t.common.saving : t.meals.addToDiaryTab}
                    </button>
                    <button
                      type="button"
                      disabled={savingMeal || savingPlan}
                      onClick={handlePlanProduct}
                      className="min-h-[44px] px-4 rounded-xl border border-[#16211A]/14 dark:border-white/14 bg-[#FAF8F4] dark:bg-[#15221A] hover:bg-[#EFECE3] dark:hover:bg-[#1D2F23] text-[#16211A] dark:text-[#EDF4EF] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <CalendarPlus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F]" />
                      <span>{savingPlan ? t.common.saving : t.meals.addToPlannerTab}</span>
                    </button>
                  </div>
                </div>
              </SectionCard>
            )}

            {!product && !notFoundBarcode && !barcodeLoading && (
              <SectionCard muted className="p-8 text-center space-y-2.5">
                <Barcode className="w-8 h-8 text-[#1F4731] dark:text-[#7BC47F] mx-auto opacity-80" />
                <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF]">
                  {isAr ? 'بانتظار قراءة الباركود' : 'Ready to look up a packaged product'}
                </p>
                <p className="text-xs text-[#5B6B60] dark:text-[#92A799] max-w-sm mx-auto leading-relaxed">
                  {isAr
                    ? 'افتح الكاميرا أو ارفع صورة واضحة للباركود أو جرّب أحد الأمثلة المباشرة للتحقق من القيم الغذائية.'
                    : 'Start your camera, upload a barcode label image, or select a sample product to view verified nutrition facts.'}
                </p>
              </SectionCard>
            )}
          </div>
        </div>
      ) : (
        /* AI Food Photo Recognition Mode */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <SectionCard elevated className="lg:col-span-5 p-5 sm:p-6 space-y-4">
            <label className="block relative rounded-2xl border-2 border-dashed border-[#16211A]/15 dark:border-white/15 bg-[#FAF8F4] dark:bg-[#15221A] overflow-hidden cursor-pointer hover:border-[#1F4731]/40 dark:hover:border-[#45B874]/40 transition-colors">
              {photoPreview ? (
                <div className="relative">
                  <img
                    src={photoPreview}
                    alt="Meal preview"
                    className="w-full h-64 object-cover"
                  />
                  {analyzing && (
                    <div className="absolute inset-0 bg-[#09100C]/75 flex flex-col items-center justify-center text-white gap-2">
                      <Sparkles className="w-7 h-7 animate-spin text-[#7BC47F]" />
                      <span className="text-xs font-semibold">{t.scan.analyzing}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#E9F1E7] dark:bg-[#193022] text-[#1F4731] dark:text-[#7BC47F] flex items-center justify-center">
                    <Camera className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF]">
                    {t.scan.takeOrUploadPhoto}
                  </p>
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-mono">JPEG · PNG · WebP</p>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleFoodPhotoSelect}
                className="hidden"
              />
            </label>

            <input
              value={photoNote}
              onChange={(e) => setPhotoNote(e.target.value)}
              placeholder={
                isAr
                  ? 'ملاحظة اختيارية (مثلاً: مطبوخ بزيت زيتون قليل)'
                  : 'Optional context (e.g. grilled without oil)'
              }
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
            />

            <button
              type="button"
              disabled={!photoFile || analyzing}
              onClick={handleAnalyzeFood}
              className="w-full min-h-[46px] rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>{analyzing ? t.scan.analyzing : t.scan.analyzeFoodBtn}</span>
            </button>

            {aiError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
                <span className="leading-relaxed">{aiError}</span>
                {photoFile && (
                  <button
                    type="button"
                    onClick={handleAnalyzeFood}
                    disabled={analyzing}
                    className="min-h-[32px] px-3 rounded-lg bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{t.common.retry}</span>
                  </button>
                )}
              </div>
            )}
          </SectionCard>

          <div className="lg:col-span-7">
            {aiResult ? (
              <SectionCard elevated className="p-6 space-y-5">
                <NoticeBanner icon={Sparkles} tone="info">
                  {t.scan.aiEstimateNotice}
                </NoticeBanner>

                {!aiResult.isFood ? (
                  <p className="text-sm text-amber-800 dark:text-amber-300 font-medium">
                    {isAr
                      ? 'لم يظهر طعام واضح في هذه الصورة. يرجى تجربة صورة أوضح لطبقك.'
                      : 'No clear food item was detected in this photo. Please try a clearer dish photo.'}
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#5B6B60] dark:text-[#92A799] inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#356C47] dark:text-[#45B874]" />
                        <span>
                          {t.scan.confidence}:{' '}
                          <strong className="text-[#16211A] dark:text-[#EDF4EF]">
                            {t.scan.confidenceLevels[aiResult.confidence]}
                          </strong>
                        </span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
                          aiResult.verificationStatus === 'catalog_cross_checked'
                            ? 'bg-[#E9F1E7] dark:bg-[#193022] text-[#1F4731] dark:text-[#7BC47F]'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {aiResult.verificationStatus === 'catalog_cross_checked'
                          ? isAr
                            ? 'مطابق جزئياً مع قاعدة NutriMind'
                            : 'Cross-checked with NutriMind catalog'
                          : isAr
                            ? 'تقدير بصري أولي'
                            : 'Visual AI estimate'}
                      </span>
                    </div>

                    {(aiResult.uncertaintyNoteAr || aiResult.uncertaintyNoteEn) && (
                      <p className="text-xs text-[#5B6B60] dark:text-[#92A799] bg-[#FAF8F4] dark:bg-[#15221A] border border-[#16211A]/8 dark:border-white/8 rounded-xl px-3.5 py-2.5 leading-relaxed">
                        {isAr ? aiResult.uncertaintyNoteAr : aiResult.uncertaintyNoteEn}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {isAr ? 'اسم الطبق (قابل للتعديل)' : 'Dish Name (Editable)'}
                        </label>
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {t.meals.quantityGrams}
                        </label>
                        <input
                          type="number"
                          min={10}
                          value={editGrams}
                          onChange={(e) => {
                            const nextGrams = Math.max(10, Number(e.target.value) || 100);
                            setEditGrams(nextGrams);
                            if (aiResult && aiResult.estimatedGrams > 0 && !aiMacrosEditedManually) {
                              const ratio = nextGrams / aiResult.estimatedGrams;
                              setEditKcal(Math.round(aiResult.calories * ratio));
                              setEditProt(Math.round(aiResult.proteinG * ratio * 10) / 10);
                              setEditCarbs(Math.round(aiResult.carbsG * ratio * 10) / 10);
                              setEditFats(Math.round(aiResult.fatsG * ratio * 10) / 10);
                            }
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                          {t.common.calories}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={editKcal}
                          onChange={(e) => {
                            setAiMacrosEditedManually(true);
                            setEditKcal(Number(e.target.value) || 0);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num font-bold"
                        />
                      </div>

                      <div className="sm:col-span-2 grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-blue-700 dark:text-blue-400 mb-1">
                            {t.common.protein} (g)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={editProt}
                            onChange={(e) => {
                              setAiMacrosEditedManually(true);
                              setEditProt(Number(e.target.value) || 0);
                            }}
                            className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-amber-700 dark:text-amber-400 mb-1">
                            {t.common.carbs} (g)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={editCarbs}
                            onChange={(e) => {
                              setAiMacrosEditedManually(true);
                              setEditCarbs(Number(e.target.value) || 0);
                            }}
                            className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-violet-700 dark:text-violet-400 mb-1">
                            {t.common.fats} (g)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={editFats}
                            onChange={(e) => {
                              setAiMacrosEditedManually(true);
                              setEditFats(Number(e.target.value) || 0);
                            }}
                            className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
                          />
                        </div>
                      </div>
                    </div>

                    {aiResult.ingredients.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[#16211A] dark:text-[#EDF4EF]">
                          {t.scan.detectedIngredients}
                        </p>
                        <div className="text-xs text-[#5B6B60] dark:text-[#92A799] divide-y divide-[#16211A]/8 dark:divide-white/8">
                          {aiResult.ingredients.map((ing, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2 py-1.5">
                              <span className="inline-flex items-center gap-1.5">
                                <span>{isAr ? ing.nameAr : ing.nameEn}</span>
                                {ing.certainty === 'uncertain' && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                                    {isAr ? 'تقدير بصري' : 'Uncertain'}
                                  </span>
                                )}
                                {ing.catalogMatched && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E9F1E7] dark:bg-[#193022] text-[#1F4731] dark:text-[#7BC47F]">
                                    {isAr ? 'موثق' : 'Catalog'}
                                  </span>
                                )}
                              </span>
                              <span className="nm-num shrink-0">~{ing.estimatedGrams}g</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <select
                          value={selectedMealType}
                          onChange={(e) => setSelectedMealType(e.target.value as MealType)}
                          className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-xs font-medium text-[#16211A] dark:text-[#EDF4EF]"
                        >
                          <option value="breakfast">{t.common.breakfast}</option>
                          <option value="lunch">{t.common.lunch}</option>
                          <option value="dinner">{t.common.dinner}</option>
                          <option value="snack">{t.common.snack}</option>
                          <option value="drink">{t.common.drink}</option>
                        </select>

                        <input
                          type="date"
                          value={targetDate}
                          onChange={(e) => e.target.value && setTargetDate(e.target.value)}
                          aria-label={t.meals.targetDate}
                          className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-xs font-medium text-[#16211A] dark:text-[#EDF4EF] nm-mono"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={savingMeal || savingPlan}
                          onClick={handleAddAiMeal}
                          className="min-h-[44px] px-4 rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] text-white text-sm font-semibold cursor-pointer transition-colors"
                        >
                          {savingMeal ? t.common.saving : t.meals.addToDiaryTab}
                        </button>
                        <button
                          type="button"
                          disabled={savingMeal || savingPlan}
                          onClick={handlePlanAiMeal}
                          className="min-h-[44px] px-4 rounded-xl border border-[#16211A]/14 dark:border-white/14 bg-[#FAF8F4] dark:bg-[#15221A] hover:bg-[#EFECE3] dark:hover:bg-[#1D2F23] text-[#16211A] dark:text-[#EDF4EF] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <CalendarPlus className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F]" />
                          <span>{savingPlan ? t.common.saving : t.meals.addToPlannerTab}</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </SectionCard>
            ) : (
              <SectionCard muted className="p-10 text-center space-y-2.5">
                <Sparkles className="w-8 h-8 text-[#1F4731] dark:text-[#7BC47F] mx-auto opacity-80" />
                <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF]">
                  {t.scan.takeOrUploadPhoto}
                </p>
                <p className="text-xs text-[#5B6B60] dark:text-[#92A799] max-w-sm mx-auto leading-relaxed">
                  {isAr
                    ? 'ارفع صورة واضحة لطبقك وسيتم تحليل المكونات وتقدير السعرات مع إمكانية تعديل كل قيمة قبل التسجيل.'
                    : 'Upload a clear dish photo to estimate ingredients and macros—every field stays editable before saving.'}
                </p>
              </SectionCard>
            )}
          </div>
        </div>
      )}

      {/* Recent Scans History */}
      <SectionCard className="p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#16211A] dark:text-[#EDF4EF]">
          <History className="w-4 h-4 text-[#1F4731] dark:text-[#7BC47F]" />
          <h2>{t.scan.recentScans}</h2>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">{t.scan.noScansYet}</p>
        ) : (
          <div className="divide-y divide-[#16211A]/8 dark:divide-white/8">
            {history.slice(0, 8).map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                    {isAr ? item.titleAr : item.titleEn}
                  </p>
                  <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-num mt-0.5">
                    {item.scanType === 'barcode' ? item.barcode : t.scan.modePhoto} ·{' '}
                    {Math.round(item.calories)} {t.common.kcal}
                  </p>
                </div>
                {item.barcode && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('barcode');
                      setManualBarcode(item.barcode!);
                      lookupBarcode(item.barcode!);
                    }}
                    className="min-h-[36px] px-3 rounded-lg border border-[#16211A]/10 dark:border-white/10 bg-[#FAF8F4] dark:bg-[#15221A] text-xs font-semibold text-[#1F4731] dark:text-[#7BC47F] hover:border-[#1F4731]/30 shrink-0 cursor-pointer transition-colors"
                  >
                    {t.scan.lookupBarcode}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
