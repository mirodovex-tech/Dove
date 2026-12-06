import { Check, CircleAlert, Flame, Info, LoaderCircle, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { sanitizeUserErrorMessage, type ApiError } from '../lib/api';
import { RingLoader } from './RingLoader';

/** Joins class names, skipping anything falsy. */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-zinc-400" role="status">
      <RingLoader label={label} className="scale-75" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cx('animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-white/[0.07]', className)}
      aria-hidden
    />
  );
}

/** Page-shape skeleton rows matching Today/Activities feed items (Fix 01 · Pages). */
export function FeedSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading activities" role="status">
      <Skeleton className="h-12 w-full rounded-2xl" />
      <Skeleton className="h-14 w-full rounded-2xl" />
      {Array.from({ length: rows }, (_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-zinc-200 bg-white px-4 py-3.5 dark:border-white/[0.08] dark:bg-[#16161a]"
          aria-hidden
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5 rounded-lg" />
              <Skeleton className="h-3 w-2/5 rounded-lg" />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-10 w-10 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Layout-matched skeleton for HabitDetailPage (replaces centered Spinner). */
export function HabitDetailSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading habit" role="status">
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-20 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>
      <div className="flex items-start gap-4">
        <Skeleton className="h-16 w-16 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
      <Skeleton className="h-44 w-full rounded-3xl" />
      <div className="space-y-2.5">
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-2xl" />
      </div>
    </div>
  );
}

/** Layout-matched skeleton for WorkoutsPage daily schedule. */
export function WorkoutsSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading workout schedule" role="status">
      <Skeleton className="h-24 w-full rounded-3xl" />
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
      <div className="space-y-3 rounded-3xl border-[1.5px] border-white/[0.08] p-5">
        <Skeleton className="h-6 w-56 rounded-lg" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    </div>
  );
}

/** Layout-matched skeleton for TokensPage. */
export function TokensSkeleton() {
  return (
    <div className="space-y-5" aria-label="Loading Dove Tokens" role="status">
      <Skeleton className="h-44 w-full rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-2xl" />
      </div>
    </div>
  );
}

type Tone = 'error' | 'warning' | 'info';

const ALERT_STYLES: Record<Tone, string> = {
  error:
    'border-zinc-900/25 bg-zinc-100 text-zinc-950 dark:border-white/30 dark:bg-white/[0.08] dark:text-white',
  warning:
    'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/25 dark:bg-white/[0.08] dark:text-zinc-100',
  info:
    'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-white/20 dark:bg-white/[0.05] dark:text-zinc-200',
};

export function Alert({
  tone = 'error',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
}) {
  const Icon = tone === 'info' ? Info : CircleAlert;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex gap-3 rounded-xl border px-3.5 py-3 text-sm', ALERT_STYLES[tone])}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      </div>
    </div>
  );
}

const PLAN_ERROR_CODES = new Set([
  'PLAN_LIMIT_REACHED',
  'PLAN_UPGRADE_REQUIRED',
  'VOICE_DAILY_LIMIT',
  'AI_DAILY_LIMIT',
]);

/** Shows an API error, including the per-field messages when there are any. */
export function ErrorAlert({ error }: { error: ApiError | null }) {
  if (!error) return null;
  const details = Array.isArray(error.details) ? error.details : [];
  const message = sanitizeUserErrorMessage(error.message);
  const showUpgradeLink = PLAN_ERROR_CODES.has(error.code);
  return (
    <Alert tone="error" title={message}>
      {details.length > 0 && (
        <ul className="list-inside list-disc space-y-0.5">
          {details.map((detail, index) => (
            <li key={`${detail.field}-${index}`}>{detail.message}</li>
          ))}
        </ul>
      )}
      {showUpgradeLink && (
        <div className="mt-2">
          <Link
            to="/plans"
            className="inline-flex items-center rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/[0.14]"
          >
            Compare plans &amp; limits
          </Link>
        </div>
      )}
    </Alert>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-950 sm:text-[34px] dark:text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-base text-zinc-600 dark:text-zinc-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-400">
        <Icon className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="text-base font-semibold text-zinc-950 dark:text-white">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const RING_TONES = {
  monochrome: 'stroke-[#151717] dark:stroke-white',
  indigo: 'stroke-[#151717] dark:stroke-white',
  emerald: 'stroke-[#151717] dark:stroke-white',
  amber: 'stroke-zinc-600 dark:stroke-zinc-300',
} as const;

/** A circular progress indicator. `value` is between 0 and 1. */
export function ProgressRing({
  value,
  size = 72,
  stroke = 7,
  label,
  tone = 'indigo',
  showText = true,
  textClassName,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  tone?: keyof typeof RING_TONES;
  showText?: boolean;
  textClassName?: string;
  children?: ReactNode;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  const center = size / 2;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label={label ?? `${Math.round(clamped * 100)}% complete`}
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-zinc-200 dark:stroke-white/[0.11]"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
          className={cx(
            'transition-[stroke-dashoffset,stroke] duration-500 ease-out',
            clamped >= 1 ? 'stroke-[#151717] dark:stroke-white' : RING_TONES[tone],
          )}
        />
        {showText && !children && (
          <text
            x="50%"
            y="50%"
            dominantBaseline="central"
            textAnchor="middle"
            className={cx('fill-zinc-950 text-[0.95rem] font-semibold dark:fill-white', textClassName)}
          >
            {Math.round(clamped * 100)}%
          </text>
        )}
      </svg>
      {children && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}

/** The crisp executive toggle used on habit rows with subtle completion micro-interaction. */
export function CheckButton({
  checked,
  onToggle,
  disabled = false,
  label,
  celebrating = false,
}: {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label: string;
  celebrating?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={checked}
      aria-label={label}
      className={cx(
        'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] transition-all duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:opacity-50 dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#050507]',
        checked
          ? 'check-pop border-[#151717] bg-[#151717] text-white shadow-sm dark:border-white dark:bg-white dark:text-zinc-950'
          : 'border-zinc-300 bg-zinc-50 text-transparent hover:border-zinc-500 hover:bg-zinc-100 hover:text-zinc-500 dark:border-white/[0.22] dark:bg-white/[0.03] dark:hover:border-white/45 dark:hover:bg-white/[0.07] dark:hover:text-zinc-300',
      )}
    >
      {celebrating && (
        <>
          <span
            className="sparkle-ring pointer-events-none absolute inset-0 rounded-xl border-[1.5px] border-zinc-900/70 dark:border-white/80"
            aria-hidden
          />
          <span
            className="xp-float-up pointer-events-none -top-5 left-1/2 -translate-x-1/2 rounded-full border border-zinc-800 bg-[#151717] px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white shadow-sm dark:border-white/30 dark:bg-white dark:text-zinc-950"
            aria-hidden
          >
            Done
          </span>
        </>
      )}
      <Check className="h-5 w-5" strokeWidth={2.75} aria-hidden />
    </button>
  );
}

/** Compact Flame Streak + XP Level pill for app-wide headers and cards. */
export function StreakXpPill({
  streak,
  level,
  xp,
  compact = false,
}: {
  streak: number;
  level: number;
  xp: number;
  compact?: boolean;
}) {
  const currentLevelXp = Math.max(0, Math.round(xp)) % 100;
  return (
    <div className="inline-flex min-h-[38px] items-center gap-2 rounded-full border-[1.5px] border-zinc-200 bg-zinc-50 px-3.5 py-1.5 text-[13px] font-semibold text-zinc-800 dark:border-white/[0.16] dark:bg-[#101016] dark:text-zinc-200">
      <span className="inline-flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
        <Flame
          className={cx('h-4 w-4 text-zinc-900 dark:text-zinc-100', streak > 0 && 'flame-flicker')}
          aria-hidden
        />
        <span className="font-bold tabular-nums">{streak}</span>
      </span>
      <span className="h-3.5 w-px bg-zinc-300 dark:bg-white/[0.16]" aria-hidden />
      <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300">
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
        <span className="font-semibold tabular-nums">
          {compact ? `Lv.${level}` : `Lv.${level} · ${currentLevelXp}/100 XP`}
        </span>
      </span>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border-[1.5px] border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl outline-none sm:rounded-3xl sm:p-7 dark:border-white/[0.16] dark:bg-[#0e0e13] dark:text-zinc-100',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-xl font-bold text-zinc-950 dark:text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type BadgeTone = 'neutral' | 'sky' | 'emerald' | 'amber' | 'violet';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral:
    'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-300',
  sky: 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-zinc-100',
  emerald:
    'border-zinc-900 bg-[#151717] text-white dark:border-white/30 dark:bg-white dark:text-zinc-950',
  amber:
    'border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-white/15 dark:bg-white/[0.08] dark:text-zinc-200',
  violet:
    'border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-white/15 dark:bg-white/[0.08] dark:text-zinc-200',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-semibold tracking-tight',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function TierBadge({
  tier,
  className,
}: {
  tier: 'free' | 'mid' | 'plus' | 'ultra' | string;
  className?: string;
}) {
  const meta =
    tier === 'ultra' || tier === 'business'
      ? { label: 'Ultra', tone: 'emerald' as const }
      : tier === 'plus'
        ? { label: 'Plus', tone: 'sky' as const }
        : tier === 'mid'
          ? { label: 'Mid', tone: 'amber' as const }
          : { label: 'Free', tone: 'neutral' as const };
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
