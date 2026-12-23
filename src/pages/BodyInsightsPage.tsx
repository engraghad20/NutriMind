import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, CheckCircle2, Info, Plus, Ruler, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { calculateWhtrMetrics, type WhtrMetricsResult } from '../lib/nutritionCalc';
import { NoticeBanner, PageHeader, SectionCard, SegmentedControl } from '../components/ui/WorkspacePrimitives';
import { ProgressHubNav } from '../components/HubNavigation';

interface BodyMeasurementRow {
  id: number;
  logDate: string;
  heightCm: number;
  waistCm: number;
  hipCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  whtr: number;
  note: string;
}

const GUIDE_ITEMS = [
  {
    id: 'waist',
    arTitle: 'محيط الخصر (الأهم)',
    enTitle: 'Waist Circumference (Key)',
    arDesc: 'قف مسترخياً وضع شريط القياس في المنتصف بين آخر ضلع وأعلى عظم الورك بعد زفير طبيعي دون شد الشريط.',
    enDesc: 'Stand relaxed and place the tape midway between the bottom rib and top of the hip bone after a normal exhale.',
  },
  {
    id: 'hip',
    arTitle: 'محيط الورك',
    enTitle: 'Hip Circumference',
    arDesc: 'قس حول أعرض نقطة من الوركين مع إبقاء الشريط مستوياً أفقياً على الجانبين.',
    enDesc: 'Measure around the widest part of the hips while keeping the tape level horizontally.',
  },
  {
    id: 'chest',
    arTitle: 'محيط الصدر',
    enTitle: 'Chest Circumference',
    arDesc: 'قس حول أوسع جزء من الصدر مع إرخاء الذراعين بجانب الجسم.',
    enDesc: 'Measure around the fullest part of the chest with your arms resting naturally at your sides.',
  },
  {
    id: 'arm_thigh',
    arTitle: 'الذراع والفخذ',
    enTitle: 'Upper Arm & Thigh',
    arDesc: 'الذراع: في منتصف المسافة بين الكتف والمرفق. الفخذ: في أعرض نقطة أعلى الفخذ عند الوقوف.',
    enDesc: 'Upper arm: midway between shoulder and elbow. Thigh: widest part of upper thigh while standing.',
  },
];

export function BodyInsightsPage({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const { lang, profile, theme, showToast } = useApp();
  const isAr = lang === 'ar';

  const [measurements, setMeasurements] = useState<BodyMeasurementRow[]>([]);
  const [latestWhtr, setLatestWhtr] = useState<WhtrMetricsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [heightCm, setHeightCm] = useState(profile?.heightCm || 170);
  const [waistCm, setWaistCm] = useState(82);
  const [hipCm, setHipCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [thighCm, setThighCm] = useState('');
  const [note, setNote] = useState('');
  const [selectedGuide, setSelectedGuide] = useState('waist');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        measurements: BodyMeasurementRow[];
        latestWhtr: WhtrMetricsResult | null;
        profileHeightCm: number;
      }>('/api/body-insights');
      setMeasurements(res.measurements);
      setLatestWhtr(res.latestWhtr);
      if (res.measurements[0]) {
        setHeightCm(res.measurements[0].heightCm);
        setWaistCm(res.measurements[0].waistCm);
      } else if (res.profileHeightCm) {
        setHeightCm(res.profileHeightCm);
      }
    } catch {
      showToast(isAr ? 'تعذر تحميل القياسات.' : 'Unable to load measurements.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAr, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const previewWhtr = useMemo(
    () => calculateWhtrMetrics(heightCm, waistCm, profile?.age ?? 28),
    [heightCm, waistCm, profile?.age]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/body-insights', {
        method: 'POST',
        body: JSON.stringify({
          heightCm,
          waistCm,
          hipCm: hipCm ? Number(hipCm) : null,
          chestCm: chestCm ? Number(chestCm) : null,
          armCm: armCm ? Number(armCm) : null,
          thighCm: thighCm ? Number(thighCm) : null,
          note: note.trim(),
        }),
      });
      setNote('');
      showToast(isAr ? 'تم حفظ القياسات بنجاح.' : 'Measurements saved successfully.');
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save measurement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/body-insights/${id}`, { method: 'DELETE' });
      showToast(isAr ? 'تم حذف السجل.' : 'Record deleted.');
      await loadData();
    } catch {
      showToast(isAr ? 'تعذر حذف السجل.' : 'Unable to delete record.', 'error');
    }
  };

  const chartData = useMemo(
    () =>
      [...measurements]
        .reverse()
        .map((m) => ({
          date: m.logDate.slice(5),
          waist: m.waistCm,
          whtr: m.whtr,
        })),
    [measurements]
  );

  const activeWhtr = latestWhtr ?? previewWhtr;
  const badgeColor =
    activeWhtr.category === 'healthy'
      ? 'bg-[#EAF1E8] dark:bg-[#162B1F] text-[#1A3D29] dark:text-[#A9E8B5]'
      : activeWhtr.category === 'increased'
        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
        : activeWhtr.category === 'high'
          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          : 'bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200';

  const isDark = theme === 'dark';
  const tooltipStyle = {
    borderRadius: '14px',
    border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(28,41,33,0.1)',
    backgroundColor: isDark ? '#15221A' : '#FFFFFF',
    color: isDark ? '#EDF4EF' : '#1C2921',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isAr ? 'القياسات الحيوية بدون ميزان' : 'Anthropometric Tracking · NICE NG246'}
        title={isAr ? 'مؤشرات الجسم بدون ميزان' : 'Body Insights (No-Scale Tracking)'}
        subtitle={
          isAr
            ? 'تابع محيطات جسمك ونسبة الخصر إلى الطول (WHtR) وفق إرشادات NICE التثقيفية دون الاعتماد على الميزان وحده.'
            : 'Track body circumferences and Waist-to-Height Ratio (WHtR) using NICE educational guidance without relying solely on a scale.'
        }
      />

      <ProgressHubNav activePath="/body-insights" onNavigate={onNavigate} />

      <NoticeBanner icon={Info} tone="info">
        {isAr
          ? 'ملاحظة علمية: نستخدم القياسات الحقيقية المدخلة منك لحساب نسبة الخصر إلى الطول (WHtR) ولا نخمّن الوزن بالكيلوجرام من القياسات. النتائج تثقيفية وليست تشخيصاً طبياً.'
          : 'Scientific Note: We calculate Waist-to-Height Ratio (WHtR) strictly from your real tape measurements and never fabricate an estimated weight in kg. Educational only, not medical diagnosis.'}
      </NoticeBanner>

      {/* WHtR Summary Banner + Guided SVG Tape Diagram */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Measurement Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white dark:bg-[#111B15] rounded-3xl border border-[#1C2921]/8.5 dark:border-white/9 p-5 sm:p-6 space-y-5 shadow-[0_14px_36px_-22px_rgba(28,41,33,0.14)] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF] inline-flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#243D2D] dark:text-[#7BC47F]" />
              <span>{isAr ? 'تسجيل قياسات اليوم (سم)' : 'Log Body Measurements (cm)'}</span>
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'الطول (سم) *' : 'Height (cm) *'}
              </label>
              <input
                type="number"
                step="0.5"
                min={100}
                max={250}
                required
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'محيط الخصر (سم) *' : 'Waist (cm) *'}
              </label>
              <input
                type="number"
                step="0.5"
                min={40}
                max={220}
                required
                value={waistCm}
                onChange={(e) => setWaistCm(Number(e.target.value) || 80)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'محيط الورك (سم)' : 'Hip (cm)'}
              </label>
              <input
                type="number"
                step="0.5"
                min={45}
                max={240}
                value={hipCm}
                onChange={(e) => setHipCm(e.target.value)}
                placeholder="—"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'محيط الصدر (سم)' : 'Chest (cm)'}
              </label>
              <input
                type="number"
                step="0.5"
                min={50}
                max={220}
                value={chestCm}
                onChange={(e) => setChestCm(e.target.value)}
                placeholder="—"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'أعلى الذراع (سم)' : 'Upper Arm (cm)'}
              </label>
              <input
                type="number"
                step="0.5"
                min={15}
                max={90}
                value={armCm}
                onChange={(e) => setArmCm(e.target.value)}
                placeholder="—"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>

            <div>
              <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
                {isAr ? 'الفخذ (سم)' : 'Thigh (cm)'}
              </label>
              <input
                type="number"
                step="0.5"
                min={25}
                max={130}
                value={thighCm}
                onChange={(e) => setThighCm(e.target.value)}
                placeholder="—"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF] nm-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#5B6B60] dark:text-[#92A799] mb-1">
              {isAr ? 'ملاحظة (اختياري)' : 'Note (Optional)'}
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={240}
              placeholder={isAr ? 'مثال: صباحاً قبل الإفطار' : 'e.g. Morning before breakfast'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#1C2921]/12 dark:border-white/12 bg-[#FBF9F4] dark:bg-[#15221A] text-sm text-[#1C2921] dark:text-[#EDF4EF]"
            />
          </div>

          {/* Live WHtR Preview Strip */}
          <div className={`rounded-2xl p-4 space-y-1.5 ${badgeColor}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold inline-flex items-center gap-1.5">
                {previewWhtr.isAdult ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{isAr ? previewWhtr.labelAr : previewWhtr.labelEn}</span>
              </span>
              <span className="text-lg font-extrabold nm-num">WHtR: {previewWhtr.whtr}</span>
            </div>
            <p className="text-xs leading-relaxed opacity-90">
              {isAr ? previewWhtr.guidanceAr : previewWhtr.guidanceEn}
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[#243D2D] hover:bg-[#1A2E22] dark:bg-[#2F6A49] dark:hover:bg-[#387F57] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ القياس الجديد' : 'Save Measurement'}</span>
          </button>
        </form>

        {/* Step-by-step Illustrated Measurement Guide */}
        <SectionCard elevated className="lg:col-span-5 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
            {isAr ? 'دليل أخذ القياس الصحيح' : 'Step-by-Step Tape Guide'}
          </h2>

          <SegmentedControl
            size="sm"
            value={selectedGuide}
            onChange={setSelectedGuide}
            className="w-full"
            options={GUIDE_ITEMS.map((g) => ({
              id: g.id,
              label: isAr ? g.arTitle : g.enTitle,
            }))}
          />

          <div className="pt-4 border-t border-[#1C2921]/8 dark:border-white/8 flex flex-col sm:flex-row items-center gap-4">
            <svg viewBox="0 0 120 180" className="w-24 h-36 shrink-0" aria-hidden="true">
              <circle cx="60" cy="22" r="13" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-[#5B6B60]" />
              <path
                d="M36 46 C36 40 84 40 84 46 L94 95 L83 97 L78 65 L75 110 L80 168 L64 168 L60 122 L56 168 L40 168 L45 110 L42 65 L37 97 L26 95 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="text-[#5B6B60]/60"
              />
              {selectedGuide === 'chest' && (
                <ellipse cx="60" cy="64" rx="22" ry="5" fill="none" stroke="#3D7148" strokeWidth="3" strokeDasharray="4 2" />
              )}
              {selectedGuide === 'waist' && (
                <ellipse cx="60" cy="84" rx="18" ry="4.5" fill="none" stroke="#3D7148" strokeWidth="3.5" />
              )}
              {selectedGuide === 'hip' && (
                <ellipse cx="60" cy="104" rx="21" ry="5" fill="none" stroke="#3D7148" strokeWidth="3" strokeDasharray="4 2" />
              )}
              {selectedGuide === 'arm_thigh' && (
                <>
                  <ellipse cx="34" cy="70" rx="6" ry="3" fill="none" stroke="#3D7148" strokeWidth="3" />
                  <ellipse cx="70" cy="130" rx="9" ry="3.5" fill="none" stroke="#3D7148" strokeWidth="3" />
                </>
              )}
            </svg>

            <div className="space-y-1.5 text-center sm:text-start">
              <p className="text-sm font-bold text-[#1C2921] dark:text-[#EDF4EF]">
                {isAr
                  ? GUIDE_ITEMS.find((x) => x.id === selectedGuide)?.arTitle
                  : GUIDE_ITEMS.find((x) => x.id === selectedGuide)?.enTitle}
              </p>
              <p className="text-xs text-[#415146] dark:text-[#A9BEB0] leading-relaxed">
                {isAr
                  ? GUIDE_ITEMS.find((x) => x.id === selectedGuide)?.arDesc
                  : GUIDE_ITEMS.find((x) => x.id === selectedGuide)?.enDesc}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 border-t border-[#1C2921]/8 dark:border-white/8 divide-x rtl:divide-x-reverse divide-[#1C2921]/8 dark:divide-white/8 text-center text-[11px] pt-3">
            <div className="px-2 py-1.5 text-[#243D2D] dark:text-[#A9E8B5]">
              <div className="font-bold nm-num text-xs">&lt; 0.50</div>
              <div className="mt-0.5">{isAr ? 'نطاق صحي' : 'Healthy'}</div>
            </div>
            <div className="px-2 py-1.5 text-amber-800 dark:text-amber-200">
              <div className="font-bold nm-num text-xs">0.50–0.59</div>
              <div className="mt-0.5">{isAr ? 'ارتفاع متوسط' : 'Increased'}</div>
            </div>
            <div className="px-2 py-1.5 text-rose-800 dark:text-rose-200">
              <div className="font-bold nm-num text-xs">≥ 0.60</div>
              <div className="mt-0.5">{isAr ? 'يستدعي الاهتمام' : 'Higher Risk'}</div>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* History Chart & Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <SectionCard elevated className="lg:col-span-7 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
            {isAr ? 'تطوّر محيط الخصر عبر الزمن' : 'Waist Circumference Trend'}
          </h2>
          {chartData.length > 0 ? (
            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#24352B' : '#E5E2D8'} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: isDark ? '#92A799' : '#5B6B60' }} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: isDark ? '#92A799' : '#5B6B60' }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="waist" name="cm" stroke={isDark ? '#45B874' : '#243D2D'} strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-[#5B6B60] dark:text-[#92A799] py-10 text-center">
              {loading
                ? isAr
                  ? 'جاري التحميل...'
                  : 'Loading...'
                : isAr
                  ? 'سجّل قياسين أو أكثر لمتابعة المنحنى الزمني.'
                  : 'Log 2+ measurements to view your trend chart.'}
            </p>
          )}
        </SectionCard>

        <SectionCard className="lg:col-span-5 p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-bold text-[#1C2921] dark:text-[#EDF4EF]">
            {isAr ? 'سجل القياسات السابقة' : 'Measurement History'}
          </h2>
          <div className="divide-y divide-[#1C2921]/8 dark:divide-white/8 max-h-72 overflow-y-auto">
            {measurements.length === 0 ? (
              <p className="text-xs text-[#5B6B60] dark:text-[#92A799] py-4">
                {isAr ? 'لا توجد قياسات مسجلة بعد.' : 'No measurements recorded yet.'}
              </p>
            ) : (
              measurements.map((m) => (
                <div
                  key={m.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-[#1C2921] dark:text-[#EDF4EF] nm-num">
                      {isAr ? 'الخصر:' : 'Waist:'} {m.waistCm} cm · WHtR {m.whtr}
                    </p>
                    <p className="text-[11px] text-[#5B6B60] dark:text-[#92A799] nm-num mt-0.5">
                      {m.logDate}
                      {m.hipCm ? ` · ${isAr ? 'ورك' : 'Hip'} ${m.hipCm}cm` : ''}
                      {m.note ? ` · ${m.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    aria-label={isAr ? 'حذف' : 'Delete'}
                    className="min-w-[38px] min-h-[38px] rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
