import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileImage,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { invalidateRecipesCache } from '../lib/recipesApi';
import { FoodImage } from '../components/FoodImage';
import { PageHeader, SectionCard } from '../components/ui/WorkspacePrimitives';
import { AccountHubNav } from '../components/HubNavigation';

interface AdminOverview {
  stats: {
    users: number;
    foods: number;
    cachedProducts: number;
    aiRequests: number;
    barcodeScans: number;
  };
  users: Array<{
    id: number;
    email: string;
    displayName: string;
    role: 'user' | 'admin';
    preferredLang: string;
    createdAt: string;
  }>;
  recentScans: Array<{
    id: number;
    scanType: string;
    barcode: string | null;
    titleEn: string;
    titleAr: string;
    calories: number;
    createdAt: string;
  }>;
  verifiedFoods: Array<{
    id: number;
    nameEn: string;
    nameAr: string;
    category: string;
    caloriesPer100g: number;
    proteinPer100g: number;
    carbsPer100g: number;
    fatsPer100g: number;
  }>;
}

interface ImageLibraryRecipeItem {
  id: string;
  category: string;
  titleAr: string;
  titleEn: string;
  imageUrl: string | null;
  imageThumbUrl: string | null;
  imageFilename: string | null;
  imageStatus: 'pending' | 'completed' | 'failed';
  imageWidth: number | null;
  imageHeight: number | null;
  imageByteSize: number | null;
  imageFormat: string | null;
  imageNeedsReview: boolean;
  imageUpdatedAt: string | null;
  imageGenerationError: string | null;
  fileVerified: boolean;
  isDuplicate: boolean;
}

interface ImageLibraryStatusResponse {
  stats: {
    totalRecipes: number;
    completed: number;
    pending: number;
    failed: number;
    missing: number;
    needsReview: number;
    duplicateCount: number;
  };
  recipes: ImageLibraryRecipeItem[];
}

interface StagedUploadItem {
  key: string;
  file: File;
  targetRecipeId: string;
  status: 'ready' | 'uploading' | 'success' | 'error';
  error?: string;
}

export function AdminPage({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const { lang, t, dbUser, showToast } = useApp();
  const isAr = lang === 'ar';
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [category, setCategory] = useState('protein');
  const [servingGrams, setServingGrams] = useState(100);
  const [kcal, setKcal] = useState(150);
  const [prot, setProt] = useState(20);
  const [carbs, setCarbs] = useState(5);
  const [fats, setFats] = useState(5);
  const [submitting, setSubmitting] = useState(false);

  // Permanent Recipe Image Library state (Zero-Cost)
  const [imageStatusData, setImageStatusData] = useState<ImageLibraryStatusResponse | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [uploadBusyId, setUploadBusyId] = useState<string | null>(null);
  const [stagedUploads, setStagedUploads] = useState<StagedUploadItem[]>([]);
  const [batchUploading, setBatchUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'missing' | 'failed' | 'needsReview'>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSingleRecipeIdRef = useRef<string | null>(null);

  // Admin-only Email Transport Diagnostics
  const [emailProvider, setEmailProvider] = useState<'smtp' | 'preview_only'>('preview_only');
  const [emailConfigSummary, setEmailConfigSummary] = useState<{
    fromDomain?: string;
    smtpHost?: string;
    smtpPort?: number;
  } | null>(null);
  const [emailDeliveryStats, setEmailDeliveryStats] = useState<Record<string, number> | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailLogs, setEmailLogs] = useState<
    Array<{
      id: number;
      emailType: string;
      subject: string;
      status: string;
      provider: string;
      errorMessage: string | null;
      createdAt: string;
    }>
  >([]);
  const [emailTpl, setEmailTpl] = useState<
    | 'daily_summary'
    | 'weekly_summary'
    | 'welcome'
    | 'welcome_back'
    | 'login_security_alert'
    | 'email_verification'
    | 'password_reset'
  >('daily_summary');
  const [emailPreviewHtml, setEmailPreviewHtml] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [contactMessages, setContactMessages] = useState<
    Array<{
      id: number;
      userId: number | null;
      name: string;
      email: string;
      subject: string;
      message: string;
      createdAt: string;
    }>
  >([]);

  const loadEmailDiagnostics = useCallback(async () => {
    if (dbUser?.role !== 'admin') return;
    try {
      const [statusRes, previewRes] = await Promise.all([
        apiFetch<{
          configuredProvider: 'smtp' | 'preview_only';
          configSummary?: {
            fromDomain?: string;
            smtpHost?: string;
            smtpPort?: number;
          };
          deliveryStats?: Record<string, number>;
          recipientEmail: string;
          logs: Array<{
            id: number;
            emailType: string;
            subject: string;
            status: string;
            provider: string;
            errorMessage: string | null;
            createdAt: string;
          }>;
        }>('/api/emails'),
        apiFetch<{ htmlBody: string }>('/api/emails/preview', {
          method: 'POST',
          body: JSON.stringify({ emailType: emailTpl, lang }),
        }).catch(() => ({ htmlBody: '' })),
      ]);
      setEmailProvider(statusRes.configuredProvider);
      setEmailConfigSummary(statusRes.configSummary ?? null);
      setEmailDeliveryStats(statusRes.deliveryStats ?? null);
      setRecipientEmail(statusRes.recipientEmail);
      setEmailLogs(statusRes.logs || []);
      setEmailPreviewHtml(previewRes.htmlBody || '');
    } catch {
      // ignore if unavailable
    }
  }, [dbUser?.role, emailTpl, lang]);

  const loadOverview = useCallback(async () => {
    if (dbUser?.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const [res, contactRes] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<{
          messages: Array<{
            id: number;
            userId: number | null;
            name: string;
            email: string;
            subject: string;
            message: string;
            createdAt: string;
          }>;
        }>('/api/admin/contact-messages').catch(() => ({ messages: [] })),
      ]);
      setData(res);
      setContactMessages(contactRes.messages || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [dbUser?.role]);

  const loadImageLibrary = useCallback(
    async (silent = false) => {
      if (dbUser?.role !== 'admin') return;
      if (!silent) setImageLoading(true);
      try {
        const res = await apiFetch<ImageLibraryStatusResponse>('/api/admin/recipes/images/status');
        setImageStatusData(res);
      } catch (err: unknown) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Unable to load recipe image library status',
            'error'
          );
        }
      } finally {
        if (!silent) setImageLoading(false);
      }
    },
    [dbUser?.role, showToast]
  );

  useEffect(() => {
    loadOverview();
    loadImageLibrary();
    loadEmailDiagnostics();
  }, [loadOverview, loadImageLibrary, loadEmailDiagnostics]);

  const filteredLibraryRecipes = useMemo(() => {
    const list = imageStatusData?.recipes ?? [];
    const q = recipeSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (statusFilter === 'completed' && item.imageStatus !== 'completed') return false;
      if (statusFilter === 'missing' && item.imageStatus === 'completed') return false;
      if (statusFilter === 'failed' && item.imageStatus !== 'failed') return false;
      if (statusFilter === 'needsReview' && !item.imageNeedsReview) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.titleAr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        (item.imageFilename || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [imageStatusData?.recipes, statusFilter, recipeSearch]);

  if (dbUser?.role !== 'admin') {
    return (
      <SectionCard className="p-8 text-center space-y-3 max-w-lg mx-auto my-8">
        <ShieldAlert className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
        <h1 className="text-lg font-bold text-[#16211A] dark:text-[#EDF4EF]">
          {isAr ? 'صلاحية الإدارة مطلوبة' : 'Administrator Access Required'}
        </h1>
        <p className="text-sm text-[#5B6B60] dark:text-[#92A799]">
          {isAr
            ? 'هذه الصفحة مخصصة لحسابات المشرفين فقط.'
            : 'This console is restricted to administrator accounts.'}
        </p>
      </SectionCard>
    );
  }

  const handleAddFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim() || !nameAr.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/admin/foods', {
        method: 'POST',
        body: JSON.stringify({
          nameEn: nameEn.trim(),
          nameAr: nameAr.trim(),
          category,
          servingNameEn: `${servingGrams}g serving`,
          servingNameAr: `حصة ${servingGrams} جم`,
          servingGrams,
          caloriesPer100g: kcal,
          proteinPer100g: prot,
          carbsPer100g: carbs,
          fatsPer100g: fats,
        }),
      });
      setNameEn('');
      setNameAr('');
      showToast(t.profile.savedToast);
      await loadOverview();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to add food', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFood = async (id: number) => {
    try {
      await apiFetch(`/api/admin/foods/${id}`, { method: 'DELETE' });
      await loadOverview();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleToggleRole = async (id: number, currentRole: 'user' | 'admin') => {
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';
    try {
      await apiFetch(`/api/admin/users/${id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      await loadOverview();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Role update failed', 'error');
    }
  };

  const uploadSingleFileToRecipe = async (recipeId: string, file: File) => {
    return apiFetch<{ ok: boolean }>('/api/admin/recipes/images/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-recipe-id': recipeId,
        'x-original-filename': encodeURIComponent(file.name),
      },
      body: file,
    });
  };

  const handleStageBulkFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    try {
      const preview = await apiFetch<{
        mappings: Array<{
          filename: string;
          matchedRecipeId: string | null;
          error: string | null;
        }>;
      }>('/api/admin/recipes/images/preview-mapping', {
        method: 'POST',
        body: JSON.stringify({ filenames: files.map((f) => f.name) }),
      });

      const staged: StagedUploadItem[] = files.map((file, idx) => {
        const m = preview.mappings[idx];
        return {
          key: `${file.name}-${file.size}-${Date.now()}-${idx}`,
          file,
          targetRecipeId: m?.matchedRecipeId || '',
          status: 'ready',
          error: m?.error || undefined,
        };
      });

      setStagedUploads((prev) => [...prev, ...staged]);
    } catch {
      const fallback: StagedUploadItem[] = files.map((file, idx) => {
        const m = file.name.match(/(?:^|[^a-z0-9])((?:bf|ln|dn|sn|jc)-\d{2})(?:[^a-z0-9]|$)/i);
        return {
          key: `${file.name}-${file.size}-${Date.now()}-${idx}`,
          file,
          targetRecipeId: m ? m[1].toLowerCase() : '',
          status: 'ready',
        };
      });
      setStagedUploads((prev) => [...prev, ...fallback]);
    }
  };

  const runBatchUpload = async (onlyFailed: boolean) => {
    const queue = stagedUploads.filter((item) =>
      onlyFailed
        ? item.status === 'error' && item.targetRecipeId
        : (item.status === 'ready' || item.status === 'error') && item.targetRecipeId
    );
    if (queue.length === 0) {
      showToast(
        isAr
          ? 'اختر صورًا وحدد رمز الوصفة (Recipe ID) لكل ملف أولًا.'
          : 'Select files and ensure each file is mapped to a Recipe ID.',
        'info'
      );
      return;
    }

    setBatchUploading(true);
    let cursor = 0;
    let successCount = 0;
    let failCount = 0;

    const worker = async () => {
      while (cursor < queue.length) {
        const current = queue[cursor++];
        setStagedUploads((prev) =>
          prev.map((u) =>
            u.key === current.key ? { ...u, status: 'uploading', error: undefined } : u
          )
        );
        try {
          await uploadSingleFileToRecipe(current.targetRecipeId, current.file);
          successCount += 1;
          setStagedUploads((prev) =>
            prev.map((u) => (u.key === current.key ? { ...u, status: 'success' } : u))
          );
        } catch (err: unknown) {
          failCount += 1;
          const msg = err instanceof Error ? err.message : 'Upload failed';
          setStagedUploads((prev) =>
            prev.map((u) =>
              u.key === current.key ? { ...u, status: 'error', error: msg } : u
            )
          );
        }
      }
    };

    await Promise.all([worker(), worker()]);
    setBatchUploading(false);
    invalidateRecipesCache();
    await loadImageLibrary(true);
    showToast(
      isAr
        ? `تم ربط ${successCount} صورة بنجاح${failCount > 0 ? ` وفشل ${failCount}` : ''}.`
        : `Linked ${successCount} images${failCount > 0 ? `, ${failCount} failed` : ''}.`,
      failCount > 0 && successCount === 0 ? 'error' : 'success'
    );
  };

  const handleSingleRecipeUpload = async (recipeId: string, file: File | undefined) => {
    if (!file) return;
    setUploadBusyId(recipeId);
    try {
      await uploadSingleFileToRecipe(recipeId, file);
      invalidateRecipesCache();
      await loadImageLibrary(true);
      showToast(
        isAr
          ? `تم تحديث صورة الوصفة ${recipeId} بصيغة WebP بنجاح.`
          : `Updated WebP image for ${recipeId}.`
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadBusyId(null);
    }
  };

  const handleClearRecipeImage = async (recipeId: string) => {
    setUploadBusyId(recipeId);
    try {
      await apiFetch(`/api/admin/recipes/${recipeId}/image`, { method: 'DELETE' });
      invalidateRecipesCache();
      await loadImageLibrary(true);
      showToast(
        isAr ? `تمت إزالة صورة ${recipeId}.` : `Cleared image for ${recipeId}.`,
        'info'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Clear image failed', 'error');
    } finally {
      setUploadBusyId(null);
    }
  };

  const handleToggleReview = async (recipeId: string, currentNeedsReview: boolean) => {
    try {
      await apiFetch(`/api/admin/recipes/${recipeId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ needsReview: !currentNeedsReview }),
      });
      await loadImageLibrary(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Review update failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'وحدة التحكم الإدارية' : 'Administration Console'}
        title={t.admin.title}
        subtitle={t.admin.subtitle}
      />

      <AccountHubNav activePath="/admin" onNavigate={onNavigate} />

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: t.admin.statsUsers, val: data?.stats.users ?? 0 },
          { label: t.admin.statsFoods, val: data?.stats.foods ?? 0 },
          { label: t.admin.statsProducts, val: data?.stats.cachedProducts ?? 0 },
          { label: t.admin.statsAi, val: data?.stats.aiRequests ?? 0 },
          { label: t.admin.statsScans, val: data?.stats.barcodeScans ?? 0 },
        ].map((stat, idx) => (
          <SectionCard key={idx} className="p-4 nm-card-3d">
            <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">{stat.label}</p>
            <p className="text-2xl font-bold text-[#1C2921] dark:text-[#EDF4EF] nm-num mt-1">
              {loading ? '...' : stat.val}
            </p>
          </SectionCard>
        ))}
      </div>

      {/* Permanent Zero-Cost Recipe Image Library & Bulk Upload/Mapping */}
      <SectionCard elevated className="p-6 space-y-5">
        <input
          ref={bulkInputRef}
          type="file"
          multiple
          accept="image/webp,image/jpeg,image/png,image/avif"
          className="hidden"
          onChange={(e) => {
            void handleStageBulkFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={singleInputRef}
          type="file"
          accept="image/webp,image/jpeg,image/png,image/avif"
          className="hidden"
          onChange={(e) => {
            const targetId = pendingSingleRecipeIdRef.current;
            const file = e.target.files?.[0];
            e.target.value = '';
            if (targetId && file) {
              void handleSingleRecipeUpload(targetId, file);
            }
          }}
        />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr
                  ? 'مكتبة صور الوصفات الدائمة والرفع الجماعي'
                  : 'Permanent Recipe Image Library & Bulk Mapping'}
              </h2>
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">
                {isAr
                  ? 'ارفع صور الوصفات الجاهزة دفعة واحدة بصيغة (Recipe ID مثل bf-03.jpg) ليتم فحصها وضغطها بصيغة WebP وربطها مباشرة دون أي خدمات مدفوعة.'
                  : 'Upload pre-prepared recipe photos named by Recipe ID (e.g. bf-03.jpg) for automatic WebP compression, duplicate detection, and permanent linking.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => bulkInputRef.current?.click()}
              className="min-h-[40px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#2F6A49] hover:bg-[#1A2E22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isAr ? 'اختيار صور للرفع الجماعي' : 'Select Batch Images'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                invalidateRecipesCache();
                void loadImageLibrary();
              }}
              aria-label="Refresh image status"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-[#1C2921]/12 dark:border-white/12 inline-flex items-center justify-center cursor-pointer hover:bg-[#FBF9F4] dark:hover:bg-[#15221A] text-[#1C2921] dark:text-[#EDF4EF]"
            >
              <RefreshCw className={`w-4 h-4 ${imageLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Drag & Drop Batch Upload Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleStageBulkFiles(e.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
            dragActive
              ? 'border-[#243D2D] bg-[#EAF1E8]/70 dark:border-[#45B874] dark:bg-[#162B1F]/70'
              : 'border-[#1C2921]/14 dark:border-white/14 bg-[#FBF9F4]/80 dark:bg-[#15221A]/70'
          }`}
        >
          <FileImage className="w-6 h-6 text-[#243D2D] dark:text-[#7BC47F] mx-auto mb-1.5" />
          <p className="text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF]">
            {isAr
              ? 'اسحب وأفلت صور الوصفات هنا (مثل bf-03.jpg أو dn-04.webp) أو اضغط لاختيار ملفات متعددة'
              : 'Drag & drop recipe images here (e.g. bf-03.jpg, dn-04.webp) or click Select Batch Images'}
          </p>
          <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] mt-1">
            {isAr
              ? 'يتم التحقق من أبعاد الصورة (≥256px)، منع التكرار عبر SHA-256، والتحويل تلقائيًا إلى WebP (960×720 و 520×390).'
              : 'Validates image integrity (≥256px), prevents duplicates via SHA-256, and converts to optimized WebP (960×720 + 520×390).'}
          </p>
        </div>

        {/* Staged Batch Queue Table */}
        {stagedUploads.length > 0 && (
          <div className="rounded-2xl border border-[#16211A]/10 dark:border-white/10 bg-[#FAF8F4] dark:bg-[#15221A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#16211A] dark:text-[#EDF4EF]">
                {isAr
                  ? `ملفات جاهزة للربط (${stagedUploads.length})`
                  : `Staged Batch Files (${stagedUploads.length})`}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {stagedUploads.some((u) => u.status === 'error') && (
                  <button
                    type="button"
                    disabled={batchUploading}
                    onClick={() => void runBatchUpload(true)}
                    className="min-h-[34px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إعادة الفاشلة' : 'Retry Failed'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={batchUploading}
                  onClick={() => void runBatchUpload(false)}
                  className="min-h-[34px] px-3.5 rounded-xl bg-[#1F4731] dark:bg-[#2F6A49] hover:bg-[#163625] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {batchUploading
                      ? isAr
                        ? 'جارٍ الرفع والتحقق...'
                        : 'Uploading...'
                      : isAr
                        ? 'رفع وربط الدفعة'
                        : 'Upload & Link Batch'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={batchUploading}
                  onClick={() => setStagedUploads([])}
                  className="min-h-[34px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 text-xs font-medium text-[#16211A] dark:text-[#EDF4EF] cursor-pointer"
                >
                  {isAr ? 'تفريغ القائمة' : 'Clear List'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#16211A]/8 dark:divide-white/8 max-h-60 overflow-y-auto">
              {stagedUploads.map((item) => (
                <div
                  key={item.key}
                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#16211A] dark:text-[#EDF4EF] truncate">
                      {item.file.name}{' '}
                      <span className="text-[#5B6B60] dark:text-[#92A799] font-normal nm-num">
                        ({Math.round(item.file.size / 1024)} KB)
                      </span>
                    </p>
                    {item.error && (
                      <p className="text-[11px] text-red-700 dark:text-red-300 mt-0.5">
                        {item.error}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={item.targetRecipeId}
                      disabled={item.status === 'uploading' || item.status === 'success'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStagedUploads((prev) =>
                          prev.map((u) =>
                            u.key === item.key ? { ...u, targetRecipeId: val, error: undefined } : u
                          )
                        );
                      }}
                      className="min-h-[32px] max-w-[220px] px-2 rounded-lg border border-[#16211A]/12 dark:border-white/12 bg-white dark:bg-[#111B15] text-xs text-[#16211A] dark:text-[#EDF4EF]"
                    >
                      <option value="">
                        {isAr ? '— اختر الوصفة —' : '— Select Recipe ID —'}
                      </option>
                      {(imageStatusData?.recipes ?? []).map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id} — {isAr ? r.titleAr : r.titleEn}
                        </option>
                      ))}
                    </select>

                    <span
                      className={`text-[11px] font-semibold nm-num ${
                        item.status === 'success'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : item.status === 'error'
                            ? 'text-red-700 dark:text-red-300'
                            : item.status === 'uploading'
                              ? 'text-sky-700 dark:text-sky-300'
                              : 'text-[#5B6B60] dark:text-[#92A799]'
                      }`}
                    >
                      {item.status}
                    </span>

                    <button
                      type="button"
                      disabled={item.status === 'uploading'}
                      onClick={() =>
                        setStagedUploads((prev) => prev.filter((u) => u.key !== item.key))
                      }
                      aria-label="Remove staged file"
                      className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#5B6B60] hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Image Library Audit KPIs — hairline-divided ledger */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[#1C2921]/8 dark:bg-white/8 border-y border-[#1C2921]/8 dark:border-white/8">
          {[
            {
              label: isAr ? 'إجمالي الوصفات' : 'Total Recipes',
              val: imageStatusData?.stats.totalRecipes ?? 75,
              tone: 'text-[#1C2921] dark:text-[#EDF4EF]',
            },
            {
              label: isAr ? 'صور صحيحة' : 'Valid Images',
              val: imageStatusData?.stats.completed ?? 0,
              tone: 'text-emerald-700 dark:text-emerald-400',
            },
            {
              label: isAr ? 'تحتاج صورًا' : 'Missing Images',
              val: imageStatusData?.stats.missing ?? 0,
              tone: 'text-amber-700 dark:text-amber-400',
            },
            {
              label: isAr ? 'فاشلة' : 'Failed',
              val: imageStatusData?.stats.failed ?? 0,
              tone: 'text-red-700 dark:text-red-400',
            },
            {
              label: isAr ? 'مراجعة' : 'Review',
              val: imageStatusData?.stats.needsReview ?? 0,
              tone: 'text-purple-700 dark:text-purple-400',
            },
            {
              label: isAr ? 'صور مكررة' : 'Duplicates',
              val: imageStatusData?.stats.duplicateCount ?? 0,
              tone: 'text-[#1C2921] dark:text-[#EDF4EF]',
            },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white dark:bg-[#111B15] p-3">
              <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799]">{kpi.label}</p>
              <p className={`text-xl font-bold nm-num mt-0.5 ${kpi.tone}`}>{kpi.val}</p>
            </div>
          ))}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: isAr ? 'الكل' : 'All' },
                { id: 'completed', label: isAr ? 'المكتملة' : 'Completed' },
                { id: 'missing', label: isAr ? 'الناقصة' : 'Missing' },
                { id: 'failed', label: isAr ? 'الفاشلة' : 'Failed' },
                { id: 'needsReview', label: isAr ? 'تحتاج مراجعة' : 'Needs Review' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  statusFilter === f.id
                    ? 'bg-[#243D2D] dark:bg-[#2F6A49] text-white'
                    : 'bg-[#FBF9F4] dark:bg-[#15221A] text-[#5B6B60] dark:text-[#92A799]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#5B6B60] dark:text-[#92A799] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={recipeSearch}
              onChange={(e) => setRecipeSearch(e.target.value)}
              placeholder={isAr ? 'ابحث برقم الوصفة أو اسم الملف...' : 'Search ID, title, filename...'}
              className="w-full min-h-[36px] ps-8 pe-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
            />
          </div>
        </div>

        {/* Recipes Image Grid / Audit Table */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[500px] overflow-y-auto pe-1">
          {filteredLibraryRecipes.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[#FBF9F4] dark:bg-[#15221A] p-3 flex items-center gap-3"
            >
              <FoodImage
                src={item.imageUrl}
                thumbSrc={item.imageThumbUrl}
                width={item.imageWidth}
                height={item.imageHeight}
                imageStatus={item.imageStatus === 'completed' ? 'ready' : 'pending'}
                category={item.category}
                alt={isAr ? item.titleAr : item.titleEn}
                className="w-16 h-12 rounded-xl shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] nm-num text-[#5B6B60] dark:text-[#92A799]">
                    {item.id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold nm-num ${
                      item.imageStatus === 'completed'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : item.imageStatus === 'failed'
                          ? 'text-red-700 dark:text-red-300'
                          : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.imageStatus === 'completed' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    <span>{item.imageStatus}</span>
                  </span>
                </div>

                <p className="text-xs font-bold text-[#16211A] dark:text-[#EDF4EF] truncate">
                  {isAr ? item.titleAr : item.titleEn}
                </p>

                <p className="text-[10px] text-[#5B6B60] dark:text-[#92A799] nm-num truncate">
                  {item.imageWidth && item.imageHeight
                    ? `${item.imageFilename || `${item.id}.webp`} · ${item.imageWidth}×${item.imageHeight} · ${Math.round((item.imageByteSize ?? 0) / 1024)} KB`
                    : item.imageGenerationError ||
                      (isAr ? 'بانتظار رفع صورة مطابقة' : 'Awaiting image upload')}
                </p>

                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={uploadBusyId === item.id}
                    onClick={() => {
                      pendingSingleRecipeIdRef.current = item.id;
                      singleInputRef.current?.click();
                    }}
                    className="min-h-[28px] px-2.5 rounded-lg bg-white dark:bg-[#111B15] border border-[#16211A]/12 dark:border-white/12 text-[11px] font-semibold text-[#1F4731] dark:text-[#7BC47F] hover:bg-[#EAF1E8] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3 h-3" />
                    <span>
                      {uploadBusyId === item.id
                        ? '...'
                        : item.imageStatus === 'completed'
                          ? isAr
                            ? 'تحديث'
                            : 'Replace'
                          : isAr
                            ? 'رفع صورة'
                            : 'Upload'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleReview(item.id, item.imageNeedsReview)}
                    title={isAr ? 'تحديد للمراجعة' : 'Flag for review'}
                    className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      item.imageNeedsReview
                        ? 'bg-purple-100 border-purple-300 text-purple-800 dark:bg-purple-950/60 dark:border-purple-500/40 dark:text-purple-200'
                        : 'bg-white dark:bg-[#111B15] border-[#16211A]/12 dark:border-white/12 text-[#5B6B60] dark:text-[#92A799]'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>{item.imageNeedsReview ? (isAr ? 'مراجعة' : 'Flagged') : (isAr ? 'فحص' : 'Flag')}</span>
                  </button>

                  {item.imageStatus === 'completed' && (
                    <button
                      type="button"
                      disabled={uploadBusyId === item.id}
                      onClick={() => void handleClearRecipeImage(item.id)}
                      title={isAr ? 'حذف الصورة' : 'Clear image'}
                      className="min-h-[28px] px-2 rounded-lg border border-[#16211A]/12 dark:border-white/12 bg-white dark:bg-[#111B15] text-[#5B6B60] hover:text-red-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add Verified Public Food */}
        <form
          onSubmit={handleAddFood}
          className="lg:col-span-5 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8 dark:border-white/9 p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
            {t.admin.addVerifiedFood}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder={isAr ? 'الاسم بالعربية' : 'Arabic Name'}
              className="col-span-2 min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
            />
            <input
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder={isAr ? 'الاسم بالإنجليزية' : 'English Name'}
              className="col-span-2 min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-xs text-[#16211A] dark:text-[#EDF4EF]"
            >
              {Object.entries(t.library.categories)
                .filter(([k]) => k !== 'all')
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
            <input
              type="number"
              min={1}
              value={servingGrams}
              onChange={(e) => setServingGrams(Number(e.target.value) || 100)}
              placeholder="Serving (g)"
              className="min-h-[42px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
            />
            <div>
              <label className="block text-[11px] text-[#5B6B60] dark:text-[#92A799] mb-1">
                {t.common.calories} / 100g
              </label>
              <input
                type="number"
                min={0}
                value={kcal}
                onChange={(e) => setKcal(Number(e.target.value) || 0)}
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
                value={prot}
                onChange={(e) => setProt(Number(e.target.value) || 0)}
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
                value={carbs}
                onChange={(e) => setCarbs(Number(e.target.value) || 0)}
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
                value={fats}
                onChange={(e) => setFats(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/12 bg-[#FAF8F4] dark:bg-[#15221A] text-sm text-[#16211A] dark:text-[#EDF4EF] nm-num"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] rounded-xl bg-[#243D2D] dark:bg-[#2F6A49] hover:bg-[#1A2E22] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? t.common.saving : t.common.add}</span>
          </button>
        </form>

        {/* Registered Users & Recent Scans */}
        <div className="lg:col-span-7 space-y-6">
          <SectionCard elevated className="p-6 space-y-4">
            <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
              {t.admin.usersList}
            </h2>
            <div className="divide-y divide-[#16211A]/8 dark:divide-white/8 max-h-64 overflow-y-auto">
              {(data?.users ?? []).map((u) => (
                <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#16211A] dark:text-[#EDF4EF] truncate">
                      {u.displayName || u.email}
                    </p>
                    <p className="text-xs text-[#5B6B60] dark:text-[#92A799] truncate nm-num">
                      {u.email} · {u.role} · {u.preferredLang.toUpperCase()}
                    </p>
                  </div>
                  {u.id !== dbUser.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleRole(u.id, u.role)}
                      className="min-h-[36px] px-3 rounded-xl border border-[#16211A]/12 dark:border-white/14 text-xs font-semibold text-[#16211A] dark:text-[#EDF4EF] hover:bg-[#FAF8F4] dark:hover:bg-[#15221A] shrink-0 cursor-pointer"
                    >
                      {u.role === 'admin'
                        ? isAr
                          ? 'تحويل لمستخدم'
                          : 'Make User'
                        : isAr
                          ? 'ترقية لمشرف'
                          : 'Make Admin'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard className="p-6 space-y-4">
            <h2 className="text-base font-bold text-[#16211A] dark:text-[#EDF4EF]">
              {t.admin.recentScans}
            </h2>
            {(data?.recentScans ?? []).length === 0 ? (
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">{t.common.noData}</p>
            ) : (
              <div className="divide-y divide-[#16211A]/8 dark:divide-white/8 max-h-56 overflow-y-auto">
                {(data?.recentScans ?? []).map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-[#16211A] dark:text-[#EDF4EF] truncate">
                      {isAr ? s.titleAr : s.titleEn}
                    </span>
                    <span className="text-[#5B6B60] dark:text-[#92A799] nm-num shrink-0">
                      {s.scanType} · {Math.round(s.calories)} {t.common.kcal}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      {/* Verified Foods Catalog Management */}
      <SectionCard className="p-6 space-y-4">
        <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
          {t.admin.statsFoods}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
          {(data?.verifiedFoods ?? []).map((f) => (
            <div
              key={f.id}
              className="p-3.5 rounded-2xl bg-[#FBF9F4] dark:bg-[#15221A] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] truncate">
                  {isAr ? f.nameAr : f.nameEn}
                </p>
                <p className="text-xs text-[#5B6B60] dark:text-[#92A799] nm-num">
                  {Math.round(f.caloriesPer100g)} {t.common.kcal} · P {f.proteinPer100g}g
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteFood(f.id)}
                aria-label={t.common.delete}
                className="min-h-[36px] min-w-[36px] rounded-lg text-[#5B6B60] dark:text-[#92A799] hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Admin Email Transport Diagnostics & Preview */}
      <SectionCard elevated className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
              <span>{isAr ? 'تشخيص نظام البريد الإلكتروني (للمشرفين)' : 'Admin Email Transport Diagnostics'}</span>
            </h2>
            <p className="text-xs text-[#5B6B60] dark:text-[#92A799] mt-1 nm-num">
              {isAr
                ? `المزوّد الحالي: ${emailProvider.toUpperCase()} · المستلم التجريبي: ${recipientEmail || dbUser.email}`
                : `Active provider: ${emailProvider.toUpperCase()} · Test recipient: ${recipientEmail || dbUser.email}`}
            </p>
            {(emailConfigSummary || emailDeliveryStats) && (
              <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] mt-1 nm-num">
                {emailConfigSummary?.fromDomain
                  ? isAr
                    ? `نطاق المرسل: ${emailConfigSummary.fromDomain}${emailConfigSummary.smtpHost ? ` · خادم SMTP: ${emailConfigSummary.smtpHost}${emailConfigSummary.smtpPort ? `:${emailConfigSummary.smtpPort}` : ''}` : ''}`
                    : `Sender domain: ${emailConfigSummary.fromDomain}${emailConfigSummary.smtpHost ? ` · SMTP: ${emailConfigSummary.smtpHost}${emailConfigSummary.smtpPort ? `:${emailConfigSummary.smtpPort}` : ''}` : ''}`
                  : ''}
                {emailDeliveryStats
                  ? isAr
                    ? ` · مقبول: ${emailDeliveryStats.sent ?? 0} · تم التسليم: ${emailDeliveryStats.delivered ?? 0} · مرتد: ${emailDeliveryStats.bounced ?? 0} · فشل: ${emailDeliveryStats.failed ?? 0}`
                    : ` · Accepted: ${emailDeliveryStats.sent ?? 0} · Delivered: ${emailDeliveryStats.delivered ?? 0} · Bounced: ${emailDeliveryStats.bounced ?? 0} · Failed: ${emailDeliveryStats.failed ?? 0}`
                  : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={emailTpl}
              onChange={(e) =>
                setEmailTpl(
                  e.target.value as
                    | 'daily_summary'
                    | 'weekly_summary'
                    | 'welcome'
                    | 'welcome_back'
                    | 'login_security_alert'
                    | 'email_verification'
                    | 'password_reset'
                )
              }
              className="min-h-[40px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-xs text-[#1C2921] dark:text-[#EDF4EF]"
            >
              <option value="daily_summary">Daily Summary</option>
              <option value="weekly_summary">Weekly Summary</option>
              <option value="welcome">Welcome (New Account)</option>
              <option value="welcome_back">Welcome Back (Returning Login)</option>
              <option value="login_security_alert">New Device Security Alert</option>
              <option value="email_verification">Email Verification</option>
              <option value="password_reset">Password Reset</option>
            </select>
            <button
              type="button"
              onClick={loadEmailDiagnostics}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#1C2921]/12 dark:border-white/12 text-xs font-semibold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث المعاينة' : 'Refresh Preview'}</span>
            </button>
            <button
              type="button"
              disabled={emailBusy}
              onClick={async () => {
                setEmailBusy(true);
                try {
                  const res = await apiFetch<{ status: string; provider: string }>('/api/emails/send', {
                    method: 'POST',
                    body: JSON.stringify({ emailType: emailTpl, lang }),
                  });
                  showToast(`Email status: ${res.status} (${res.provider})`, res.status === 'sent' ? 'success' : 'info');
                  await loadEmailDiagnostics();
                } catch {
                  showToast(isAr ? 'تعذر إرسال الاختبار.' : 'Test email failed.', 'error');
                } finally {
                  setEmailBusy(false);
                }
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#243D2D] dark:bg-[#2F6A49] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isAr ? 'إرسال اختبار' : 'Send Test'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-[#1C2921]/10 dark:border-white/10 overflow-hidden bg-[#F8F6EF]">
            {emailPreviewHtml ? (
              <iframe
                title="Admin Email Preview"
                sandbox=""
                srcDoc={emailPreviewHtml}
                className="w-full h-72 border-0 bg-[#F8F6EF]"
              />
            ) : (
              <div className="h-72 flex items-center justify-center text-xs text-[#5B6B60]">
                {isAr ? 'اضغط تحديث المعاينة لعرض القالب.' : 'Click Refresh Preview to load template.'}
              </div>
            )}
          </div>
          <div className="lg:col-span-5 divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-72 overflow-y-auto">
            {emailLogs.length === 0 ? (
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] py-8 text-center">
                {isAr ? 'لا توجد سجلات بريدية بعد.' : 'No outbox logs yet.'}
              </p>
            ) : (
              emailLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 px-1 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1C2921] dark:text-[#EDF4EF] truncate">{log.subject}</span>
                    <span className="font-bold shrink-0 nm-num text-[#243D2D] dark:text-[#7BC47F]">{log.status}</span>
                  </div>
                  <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] truncate nm-num">
                    {log.provider} · {new Date(log.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </SectionCard>

      {/* Contact & Support Inbox */}
      <SectionCard className="p-6 space-y-4">
        <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
          <span>{t.admin.contactMessagesTitle}</span>
        </h2>
        {contactMessages.length === 0 ? (
          <p className="text-xs text-[#5B6B60] dark:text-[#92A799]">{t.admin.noContactMessages}</p>
        ) : (
          <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-96 overflow-y-auto">
            {contactMessages.map((msg) => (
              <div key={msg.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                    {msg.subject}
                  </span>
                  <span className="text-[11px] text-[#5B6B60] dark:text-[#92A799] nm-num">
                    {new Date(msg.createdAt).toLocaleString(isAr ? 'ar-SA' : 'en-US')}
                  </span>
                </div>
                <p className="text-xs text-[#3D7148] dark:text-[#7BC47F] font-medium">
                  {msg.name} · <span dir="ltr" className="nm-mono">{msg.email}</span>
                </p>
                <p className="text-xs text-[#415146] dark:text-[#A9BEB0] leading-relaxed whitespace-pre-wrap">
                  {msg.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
