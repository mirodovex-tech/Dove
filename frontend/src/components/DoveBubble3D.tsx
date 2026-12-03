import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Sparkles, X } from 'lucide-react';
import { cx } from './ui';

type OrbSize = 'sm' | 'md' | 'lg';
type OrbMood = 'encouraging' | 'focused' | 'celebratory';

const SIZE_CLASSES: Record<OrbSize, string> = {
  sm: 'h-12 w-12',
  md: 'h-20 w-20',
  lg: 'h-28 w-28',
};

const WING_SIZE_CLASSES: Record<OrbSize, string> = {
  sm: 'h-5 w-5',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
};

const MOOD_GLOW: Record<OrbMood, string> = {
  encouraging: 'bg-sky-500/25',
  focused: 'bg-indigo-500/30',
  celebratory: 'bg-emerald-500/28',
};

/** Architectural Dove wing emblem suspended inside the 3D AI Orb. */
function DoveEmblem({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cx('relative z-10 drop-shadow-[0_2px_10px_rgba(56,189,248,0.65)]', className)}
      aria-hidden
    >
      <path
        d="M5.5 23.2C9.2 13.8 16.4 7.8 26.2 5.8C24.4 13.2 19.2 19.5 11.4 22.1L5.5 23.2Z"
        fill="#ffffff"
      />
      <path
        d="M11.6 23C16.5 21.1 21.2 17.4 24.8 12.6C23.4 18.8 19.1 23.4 13.2 24.6L11.6 23Z"
        fill="#7dd3fc"
        fillOpacity="0.85"
      />
    </svg>
  );
}

/**
 * Obsidian Glass 3D AI Bubble / Orb representing Dove.
 */
export function DoveOrb3D({
  size = 'md',
  mood = 'encouraging',
  onClick,
  label,
  className,
}: {
  size?: OrbSize;
  mood?: OrbMood;
  onClick?: () => void;
  label?: string;
  className?: string;
}) {
  const moodClass =
    mood === 'celebratory'
      ? 'dove-orb-celebratory'
      : mood === 'focused'
        ? 'dove-orb-focused'
        : 'dove-orb-encouraging';

  const orb = (
    <span className={cx('dove-orb-stage relative inline-flex items-center justify-center', className)}>
      <span
        className={cx(
          'dove-orb-aura pointer-events-none absolute -inset-3 rounded-full blur-2xl',
          MOOD_GLOW[mood],
        )}
        aria-hidden
      />
      <span
        className={cx(
          'dove-orb-3d dove-orb-float relative flex items-center justify-center overflow-hidden border border-white/25',
          SIZE_CLASSES[size],
          moodClass,
        )}
      >
        <span className="dove-orb-orbit" aria-hidden />
        <span className="dove-orb-specular" aria-hidden />
        <span className="dove-orb-rim" aria-hidden />
        <DoveEmblem className={WING_SIZE_CLASSES[size]} />
      </span>
    </span>
  );

  if (!onClick) return orb;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? 'Talk to Dove'}
      className="group relative inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507]"
    >
      {orb}
    </button>
  );
}

/**
 * Hero 3D Dove greeting card rendered on the Today dashboard.
 */
export function DoveHeroBubble({
  greeting,
  message,
  mood = 'encouraging',
  primaryAction,
  secondaryActions,
}: {
  greeting: string;
  message: string;
  mood?: OrbMood;
  primaryAction?: { label: string; to: string };
  secondaryActions?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0e1017] via-[#0a0a0f] to-[#060608] p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] sm:p-6">
      <div
        className="pointer-events-none absolute -top-24 -left-16 h-64 w-64 rounded-full bg-sky-500/[0.08] blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-16 -bottom-24 h-64 w-64 rounded-full bg-indigo-500/[0.07] blur-3xl"
        aria-hidden
      />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center justify-center">
          <DoveOrb3D size="lg" mood={mood} />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/20 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-sky-300 uppercase">
            <Sparkles className="h-3 w-3 text-sky-400" aria-hidden />
            Dove Intelligence
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
            {greeting}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-400">{message}</p>

          <div className="flex flex-wrap items-center gap-2 pt-1.5">
            {primaryAction && (
              <Link to={primaryAction.to} className="btn btn-primary btn-sm">
                {primaryAction.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
            {secondaryActions}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Floating 3D Dove Orb launcher pinned to the bottom-right corner across main pages.
 */
export function FloatingDoveWidget() {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed right-4 bottom-20 z-30 flex flex-col items-end gap-3 md:right-6 md:bottom-6">
      {open && (
        <div
          role="dialog"
          aria-label="Dove quick menu"
          className="w-76 rounded-2xl border border-white/[0.12] bg-[#0e0f14]/95 p-4 text-zinc-100 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-white">Ask Dove</p>
              <p className="text-xs text-zinc-400">Daily coaching, skills &amp; business ideas</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
              aria-label="Close Dove quick menu"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            <Link
              to="/chat"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-white/20 hover:bg-white/[0.08]"
            >
              <span>Open Dove Chat</span>
              <ArrowRight className="h-3.5 w-3.5 text-sky-400" aria-hidden />
            </Link>
            <Link
              to="/chat?intent=check_in"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/15 hover:bg-white/[0.07]"
            >
              <span>Review my habit progress</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            </Link>
            <Link
              to="/customer-test"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/15 hover:bg-white/[0.07]"
            >
              <span className="inline-flex items-center gap-1.5">
                <BarChart3 className="h-3.5 w-3.5 text-indigo-400" aria-hidden />
                Run 100-Customer Test
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            </Link>
          </div>
        </div>
      )}

      <DoveOrb3D
        size="sm"
        mood={open ? 'focused' : 'encouraging'}
        onClick={() => setOpen((current) => !current)}
        label={open ? 'Close Dove quick menu' : 'Open Dove quick menu'}
      />
    </div>
  );
}
