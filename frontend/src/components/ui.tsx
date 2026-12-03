import { Check, CircleAlert, Info, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ApiError } from '../lib/api';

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
    <div className="flex items-center justify-center py-12 text-zinc-500" role="status">
      <LoaderCircle className="h-6 w-6 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-xl bg-white/[0.06]', className)} aria-hidden />;
}

type Tone = 'error' | 'warning' | 'info';

const ALERT_STYLES: Record<Tone, string> = {
  error: 'border-red-500/25 bg-red-500/10 text-red-200',
  warning: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  info: 'border-sky-500/20 bg-sky-500/[0.08] text-sky-100',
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
  const showUpgradeLink = PLAN_ERROR_CODES.has(error.code);
  return (
    <Alert tone="error" title={error.message}>
      {error.details.length > 0 && (
        <ul className="list-inside list-disc space-y-0.5">
          {error.details.map((detail, index) => (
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
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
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
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-zinc-400">
        <Icon className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="text-base font-semibold text-white">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-zinc-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** A circular progress indicator. `value` is between 0 and 1. */
export function ProgressRing({
  value,
  size = 72,
  stroke = 7,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  const center = size / 2;

  return (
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
        className="stroke-white/10"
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
        className="stroke-emerald-400 transition-[stroke-dashoffset] duration-500"
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-white text-[1.05rem] font-semibold"
      >
        {Math.round(clamped * 100)}%
      </text>
    </svg>
  );
}

/** The round "done" toggle used on habit rows. */
export function CheckButton({
  checked,
  onToggle,
  disabled = false,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={checked}
      aria-label={label}
      className={cx(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507] disabled:opacity-50',
        checked
          ? 'border-emerald-400 bg-emerald-500 text-zinc-950 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
          : 'border-white/20 bg-white/[0.03] text-transparent hover:border-emerald-400/70 hover:text-emerald-300/60',
      )}
    >
      <Check className="h-5 w-5" strokeWidth={3} aria-hidden />
    </button>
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
          'max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-white/[0.12] bg-[#0e0e13] p-5 text-zinc-100 shadow-2xl outline-none sm:rounded-2xl sm:p-6',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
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
  neutral: 'border-white/10 bg-white/[0.05] text-zinc-300',
  sky: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  violet: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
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
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight',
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
  tier: 'free' | 'plus' | 'business';
  className?: string;
}) {
  const meta =
    tier === 'business'
      ? { label: 'Business', tone: 'emerald' as const }
      : tier === 'plus'
        ? { label: 'Plus', tone: 'sky' as const }
        : { label: 'Free', tone: 'neutral' as const };
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
