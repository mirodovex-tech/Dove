import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  GripHorizontal,
  Mic,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { getTierEntitlements } from '../lib/subscriptions';
import { DoveMark } from './Layout';
import { Badge, TierBadge, cx } from './ui';

type OrbSize = 'sm' | 'md' | 'lg';
type OrbMood = 'encouraging' | 'focused' | 'celebratory';

const SIZE_CLASSES: Record<OrbSize, string> = {
  sm: 'h-12 w-12',
  md: 'h-20 w-20',
  lg: 'h-28 w-28',
};

const MARK_SIZE_CLASSES: Record<OrbSize, string> = {
  sm: 'h-6 w-6',
  md: 'h-10 w-10',
  lg: 'h-14 w-14',
};

const MOOD_GLOW: Record<OrbMood, string> = {
  encouraging: 'bg-white/15',
  focused: 'bg-zinc-200/18',
  celebratory: 'bg-white/22',
};

/**
 * Monochrome Obsidian-Glass 3D AI Bubble built directly around the official Dove "D + 3-feather" emblem.
 */
export function DoveOrb3D({
  size = 'md',
  mood = 'encouraging',
  speaking = false,
  dragging = false,
  onClick,
  label,
  className,
}: {
  size?: OrbSize;
  mood?: OrbMood;
  speaking?: boolean;
  dragging?: boolean;
  onClick?: () => void;
  label?: string;
  className?: string;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const moodClass =
    mood === 'celebratory'
      ? 'dove-orb-celebratory'
      : mood === 'focused'
        ? 'dove-orb-focused'
        : 'dove-orb-encouraging';

  const handleTilt = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (dragging) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Math.round(-ny * 18 * 10) / 10,
      ry: Math.round(nx * 18 * 10) / 10,
    });
  };

  const resetTilt = () => {
    if (tilt.rx !== 0 || tilt.ry !== 0) setTilt({ rx: 0, ry: 0 });
  };

  const orb = (
    <span
      onPointerMove={handleTilt}
      onPointerLeave={resetTilt}
      className={cx('dove-orb-stage relative inline-flex items-center justify-center', className)}
    >
      <span
        className={cx(
          'dove-orb-aura pointer-events-none absolute -inset-3 rounded-full blur-2xl transition-all duration-300',
          MOOD_GLOW[mood],
          (speaking || dragging) && 'opacity-100 scale-125',
        )}
        aria-hidden
      />
      <span className="dove-orb-orbit-secondary" aria-hidden />
      {speaking && (
        <>
          <span className="dove-orb-speak-ring" aria-hidden />
          <span className="dove-orb-speak-ring dove-orb-speak-ring-delayed" aria-hidden />
        </>
      )}
      <span
        style={{
          transform: dragging
            ? 'scale(1.1) translateY(-2px)'
            : tilt.rx !== 0 || tilt.ry !== 0
              ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.05)`
              : undefined,
        }}
        className={cx(
          'dove-orb-3d relative flex items-center justify-center overflow-hidden border transition-transform duration-200',
          !dragging && tilt.rx === 0 && tilt.ry === 0 && 'dove-orb-float',
          speaking || dragging ? 'border-white/60' : 'border-white/25',
          SIZE_CLASSES[size],
          moodClass,
        )}
      >
        <span className="dove-orb-orbit" aria-hidden />
        <span className="dove-orb-specular" aria-hidden />
        <span className="dove-orb-rim" aria-hidden />
        <DoveMark
          className={cx(
            'relative z-10 transition-transform duration-300 drop-shadow-[0_3px_12px_rgba(255,255,255,0.35)]',
            speaking && 'scale-105',
            MARK_SIZE_CLASSES[size],
          )}
          fill="#ffffff"
        />
        {speaking && (
          <span
            className="pointer-events-none absolute right-2 bottom-1.5 left-2 z-20 flex items-end justify-center gap-0.5"
            aria-hidden
          >
            <span className="dove-eq-bar" style={{ animationDelay: '0ms' }} />
            <span className="dove-eq-bar" style={{ animationDelay: '140ms' }} />
            <span className="dove-eq-bar" style={{ animationDelay: '280ms' }} />
            <span className="dove-eq-bar" style={{ animationDelay: '90ms' }} />
          </span>
        )}
      </span>
    </span>
  );

  if (!onClick) return orb;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? 'Talk to Dove'}
      className="group relative inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507]"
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
  const voice = useVoice();
  const isHeroSpeaking = voice.speakingId === 'hero-briefing';

  const toggleSpeak = () => {
    if (isHeroSpeaking) {
      voice.stop();
    } else {
      voice.speakText('hero-briefing', `${greeting}. ${message}`);
    }
  };

  return (
    <section className="dove-pop-in relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#101014] via-[#09090c] to-[#050507] p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] sm:p-6">
      <div
        className="pointer-events-none absolute -top-24 -left-16 h-64 w-64 rounded-full bg-white/[0.045] blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-16 -bottom-24 h-64 w-64 rounded-full bg-white/[0.03] blur-3xl"
        aria-hidden
      />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center justify-center">
          <DoveOrb3D
            size="lg"
            mood={mood}
            speaking={isHeroSpeaking}
            onClick={voice.supported ? toggleSpeak : undefined}
            label={isHeroSpeaking ? 'Stop Dove voice briefing' : 'Hear Dove voice briefing'}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-zinc-200 uppercase">
              <Sparkles className="h-3 w-3 text-white" aria-hidden />
              Dove Intelligence
            </div>
            {voice.supported && (
              <button
                type="button"
                onClick={toggleSpeak}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                  isHeroSpeaking
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white',
                )}
              >
                {isHeroSpeaking ? (
                  <>
                    <VolumeX className="h-3 w-3" aria-hidden />
                    Stop speaking
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3 w-3" aria-hidden />
                    Speak briefing
                  </>
                )}
              </button>
            )}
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

const STORAGE_BUBBLE_POS = 'dove_floating_pos_v1';
const BUBBLE_SIZE = 48;
const EDGE_MARGIN = 16;

type BubblePoint = { x: number; y: number };

function defaultBubblePosition(): BubblePoint {
  if (typeof window === 'undefined') return { x: 24, y: 24 };
  const isDesktop = window.innerWidth >= 768;
  const rightSafe = isDesktop ? 256 + 24 : 16;
  const bottomSafe = isDesktop ? 24 : 80;
  return {
    x: Math.max(EDGE_MARGIN, window.innerWidth - rightSafe - BUBBLE_SIZE),
    y: Math.max(EDGE_MARGIN, window.innerHeight - bottomSafe - BUBBLE_SIZE),
  };
}

function clampBubblePosition(point: BubblePoint): BubblePoint {
  if (typeof window === 'undefined') return point;
  const isDesktop = window.innerWidth >= 768;
  const maxX = Math.max(
    EDGE_MARGIN,
    window.innerWidth - (isDesktop ? 256 + EDGE_MARGIN : EDGE_MARGIN) - BUBBLE_SIZE,
  );
  const maxY = Math.max(
    EDGE_MARGIN,
    window.innerHeight - (isDesktop ? EDGE_MARGIN : 72) - BUBBLE_SIZE,
  );
  const minY = isDesktop ? EDGE_MARGIN : 64;
  return {
    x: Math.min(Math.max(EDGE_MARGIN, point.x), maxX),
    y: Math.min(Math.max(minY, point.y), maxY),
  };
}

function readStoredBubblePosition(): { pos: BubblePoint; customized: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_BUBBLE_POS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BubblePoint>;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return { pos: clampBubblePosition({ x: parsed.x, y: parsed.y }), customized: true };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { pos: defaultBubblePosition(), customized: false };
}

/**
 * Movable Floating 3D Dove Orb launcher — drag anywhere on screen, tap to open quick menu.
 */
export function FloatingDoveWidget() {
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [{ pos, customized }, setBubbleState] = useState(() => readStoredBubblePosition());
  const { user } = useAuth();
  const voice = useVoice();
  const entitlements = getTierEntitlements(user?.subscriptionTier);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setBubbleState((prev) => ({
        pos: prev.customized ? clampBubblePosition(prev.pos) : defaultBubblePosition(),
        customized: prev.customized,
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const persistPosition = useCallback((next: BubblePoint, nextCustomized: boolean) => {
    try {
      if (nextCustomized) {
        localStorage.setItem(STORAGE_BUBBLE_POS, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_BUBBLE_POS);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetPosition = useCallback(() => {
    const def = defaultBubblePosition();
    setBubbleState({ pos: def, customized: false });
    persistPosition(def, false);
  }, [persistPosition]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || !state.active || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) >= 6) {
      state.moved = true;
      setDragging(true);
      setOpen(false);
    }
    if (state.moved) {
      const next = clampBubblePosition({ x: state.originX + dx, y: state.originY + dy });
      setBubbleState({ pos: next, customized: true });
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (state.moved) {
      setDragging(false);
      persistPosition(pos, true);
    } else {
      setOpen((current) => !current);
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const openBelow = pos.y < vh * 0.45;
  const alignLeft = pos.x < vw * 0.45;

  return (
    <div
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: dragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="fixed top-0 left-0 z-30"
    >
      {open && (
        <div
          role="dialog"
          aria-label="Dove quick menu"
          className={cx(
            'dove-pop-in absolute w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/[0.12] bg-[#0c0c10]/95 p-4 text-zinc-100 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl',
            openBelow ? 'top-14' : 'bottom-14',
            alignLeft ? 'left-0' : 'right-0',
          )}
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-white">Dove Assistant</p>
                {user && <TierBadge tier={user.subscriptionTier} />}
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                <GripHorizontal className="h-3 w-3 text-zinc-500" aria-hidden />
                Drag bubble anywhere · Double-click to reset
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
              aria-label="Close Dove quick menu"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            <Link
              to="/chat?mic=1"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition hover:border-white/25 hover:bg-white/[0.1]"
            >
              <span className="inline-flex items-center gap-2">
                <Mic className="h-3.5 w-3.5 text-zinc-200" aria-hidden />
                <span>Talk to Dove</span>
                <Badge tone="neutral">
                  {entitlements.capabilities.handsFreeAutoSend ? 'Hands-free' : 'Voice'}
                </Badge>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-300" aria-hidden />
            </Link>
            <Link
              to="/chat"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-white/20 hover:bg-white/[0.08]"
            >
              <span>Open Dove Chat</span>
              <ArrowRight className="h-3.5 w-3.5 text-white" aria-hidden />
            </Link>
            <Link
              to="/chat?intent=check_in"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/15 hover:bg-white/[0.07]"
            >
              <span>Review habit progress</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            </Link>
            <Link
              to="/ecosystem"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/[0.12]"
            >
              <span className="inline-flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                <span>Cross-App Agent &amp; Deck</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
            </Link>
            {voice.supported && (
              <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                <button
                  type="button"
                  onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/15 hover:bg-white/[0.07]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {voice.autoSpeak ? (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                    )}
                    Auto-speak replies
                  </span>
                  <Badge tone={voice.autoSpeak ? 'emerald' : 'neutral'}>
                    {voice.autoSpeak ? 'On' : 'Off'}
                  </Badge>
                </button>
                <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs">
                  <span className="font-medium text-zinc-300">App voice</span>
                  <div className="inline-flex rounded-lg border border-white/10 bg-[#050507] p-0.5">
                    <button
                      type="button"
                      onClick={() => voice.setVoiceGender('female')}
                      className={cx(
                        'rounded-md px-2 py-0.5 text-[11px] font-medium transition',
                        voice.voiceGender === 'female'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200',
                      )}
                    >
                      Ava
                    </button>
                    <button
                      type="button"
                      onClick={() => voice.setVoiceGender('male')}
                      className={cx(
                        'rounded-md px-2 py-0.5 text-[11px] font-medium transition',
                        voice.voiceGender === 'male'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200',
                      )}
                    >
                      Andrew
                    </button>
                  </div>
                </div>
              </div>
            )}
            {customized && (
              <button
                type="button"
                onClick={resetPosition}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:border-white/15 hover:text-zinc-200"
              >
                <RotateCcw className="h-3 w-3" aria-hidden />
                Reset bubble position
              </button>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={resetPosition}
        style={{ touchAction: 'none' }}
        aria-label={open ? 'Close Dove quick menu' : 'Open or drag Dove quick menu'}
        title="Click to open · Drag to move · Double-click to reset"
        className={cx(
          'group relative inline-flex select-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507]',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        <DoveOrb3D
          size="sm"
          mood={open ? 'focused' : 'encouraging'}
          speaking={voice.isSpeaking}
          dragging={dragging}
        />
      </button>
    </div>
  );
}
