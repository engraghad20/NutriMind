import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E9EAE3] dark:border-white/9">
      <div className="min-w-0 space-y-1.5">
        {eyebrow && (
          <p className="text-xs font-semibold text-[#245B43] dark:text-[#A9C98D] tracking-wide">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl sm:text-[32px] font-bold text-[#202923] dark:text-[#EEF3EF] tracking-tight leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-[#5B655D] dark:text-[#9CB0A3] leading-relaxed max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </header>
  );
}

export interface HubSubnavItem {
  path: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function HubSubnav({
  items,
  activePath,
  onNavigate,
  ariaLabel = 'Section navigation',
}: {
  items: HubSubnavItem[];
  activePath: string;
  onNavigate?: (path: string) => void;
  ariaLabel?: string;
}) {
  if (!onNavigate || items.length === 0) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className="flex items-center gap-6 sm:gap-8 overflow-x-auto no-scrollbar border-b border-[#E9EAE3] dark:border-white/9 -mx-1 px-1"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activePath === item.path;
        return (
          <button
            key={item.path}
            type="button"
            onClick={() => onNavigate(item.path)}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-[44px] pb-3 pt-1 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'text-[#102D22] dark:text-[#A9C98D]'
                : 'text-[#68726A] dark:text-[#8EA195] hover:text-[#202923] dark:hover:text-[#EEF3EF]'
            }`}
          >
            {Icon && <Icon className="w-4 h-4 shrink-0" />}
            <span>{item.label}</span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center nm-num ${
                  active
                    ? 'bg-[#102D22] dark:bg-[#66C48C] text-white dark:text-[#08120E]'
                    : 'bg-[#DCEBDD] dark:bg-[#163024] text-[#102D22] dark:text-[#A9C98D]'
                }`}
              >
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#102D22] dark:bg-[#66C48C]"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  className = '',
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ id: T; label: string; icon?: React.ComponentType<{ className?: string }> }>;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1 bg-[#EFEFE9] dark:bg-[#13231C] p-1 rounded-xl border border-[#E9EAE3] dark:border-white/9 ${className}`}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`${
              size === 'sm' ? 'min-h-[36px] px-3 text-xs' : 'min-h-[40px] px-4 text-xs sm:text-[13px]'
            } rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
              active
                ? 'bg-white dark:bg-[#245B43] text-[#102D22] dark:text-white shadow-[0_2px_8px_-4px_rgba(16,45,34,0.18)]'
                : 'text-[#5B655D] dark:text-[#9CB0A3] hover:text-[#202923] dark:hover:text-[#EEF3EF]'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SectionCard({
  children,
  className = '',
  muted = false,
  elevated = false,
}: {
  children: React.ReactNode;
  className?: string;
  muted?: boolean;
  elevated?: boolean;
}) {
  return (
    <section
      className={`rounded-3xl border border-[#E9EAE3] dark:border-white/9 transition-colors ${
        muted ? 'bg-[#F8F7F1] dark:bg-[#13231C]' : 'bg-white dark:bg-[#0E1A15]'
      } ${
        elevated
          ? 'shadow-[0_10px_30px_-22px_rgba(16,45,34,0.18)] dark:shadow-[0_14px_32px_-22px_rgba(0,0,0,0.55)]'
          : ''
      } ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionLabel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`text-xs font-medium text-[#526257] dark:text-[#9CB0A3] ${className}`}
    >
      {children}
    </span>
  );
}

export function ProgressBar({
  pct,
  color,
  heightClass = 'h-2',
}: {
  pct: number;
  color?: string;
  heightClass?: string;
}) {
  const safe = Math.min(100, Math.max(0, Math.round(pct)));
  return (
    <div className={`w-full ${heightClass} rounded-full bg-[#ECE9DF] dark:bg-[#1B2B21] overflow-hidden`}>
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${
          color ? '' : 'bg-[#243D2D] dark:bg-[#45B874]'
        }`}
        style={color ? { width: `${safe}%`, backgroundColor: color } : { width: `${safe}%` }}
      />
    </div>
  );
}

export function MetricTile({
  label,
  value,
  unit,
  hint,
  accent = false,
  icon: Icon,
  progressPct,
  className = '',
}: {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  accent?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
  progressPct?: number;
  className?: string;
}) {
  const safePct =
    typeof progressPct === 'number' ? Math.min(100, Math.max(0, progressPct)) : null;

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 space-y-2 nm-num nm-card-3d ${
        accent
          ? 'bg-[#E9F1E7] dark:bg-[#162B1F] border-[#243D2D]/16 dark:border-[#45B874]/28'
          : 'bg-white dark:bg-[#111B15] border-[#243D2D]/8 dark:border-white/9'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className={`text-xs font-medium truncate ${
            accent ? 'text-[#243D2D] dark:text-[#8EE0A2]' : 'text-[#526257] dark:text-[#9CB0A3]'
          }`}
        >
          {label}
        </p>
        {Icon && (
          <Icon
            className={`w-4 h-4 shrink-0 ${
              accent ? 'text-[#243D2D] dark:text-[#7BC47F]' : 'text-[#5D6E63] dark:text-[#8FA497]'
            }`}
          />
        )}
      </div>
      <p
        className={`text-2xl font-bold tracking-tight ${
          accent ? 'text-[#243D2D] dark:text-[#7BC47F]' : 'text-[#1C2921] dark:text-[#EDF4EF]'
        }`}
      >
        {value}
        {unit && (
          <span className="text-xs font-medium text-[#5D6E63] dark:text-[#92A799] ms-1">
            {unit}
          </span>
        )}
      </p>
      {safePct !== null && (
        <ProgressBar
          pct={safePct}
          color={accent ? undefined : '#3D7148'}
          heightClass="h-1.5"
        />
      )}
      {hint && <p className="text-[11px] text-[#5D6E63] dark:text-[#92A799] truncate">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-5 text-center space-y-3">
      <div className="w-11 h-11 rounded-2xl bg-[#E9F1E7] dark:bg-[#193022] text-[#243D2D] dark:text-[#7BC47F] flex items-center justify-center mx-auto border border-[#243D2D]/12 dark:border-[#45B874]/24">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <p className="text-sm font-semibold text-[#1C2921] dark:text-[#EDF4EF]">{title}</p>
        <p className="text-xs text-[#526257] dark:text-[#A4B7AA] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}

export function NoticeBanner({
  icon: Icon,
  children,
  tone = 'neutral',
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  tone?: 'neutral' | 'info' | 'warning';
}) {
  const toneClass =
    tone === 'warning'
      ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-700/50 text-amber-950 dark:text-amber-200'
      : tone === 'info'
        ? 'bg-[#EAF1E8]/80 dark:bg-[#162B1F] border-[#243D2D]/12 dark:border-[#45B874]/24 text-[#1E3B28] dark:text-[#C5E4CB]'
        : 'bg-[#FBF9F4] dark:bg-[#15221A] border-[#243D2D]/8 dark:border-white/9 text-[#435449] dark:text-[#A9BCB0]';

  return (
    <div className={`rounded-2xl border px-4 py-3 flex items-start gap-2.5 text-xs leading-relaxed ${toneClass}`}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function ModalShell({
  open,
  onClose,
  title,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} bg-white dark:bg-[#111B15] rounded-3xl border border-[#243D2D]/10 dark:border-white/12 p-5 sm:p-7 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto`}
      >
        {title && (
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#1C2921] dark:text-[#EDF4EF]">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-[#5D6E63] dark:text-[#869B8E] hover:bg-[#F8F6EF] dark:hover:bg-[#16241B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
