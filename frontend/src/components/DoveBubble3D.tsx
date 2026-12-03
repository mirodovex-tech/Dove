import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Mic, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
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
  celebratory: 'bg-emerald-400/20',
};

/**
 * Monochrome Obsidian-Glass 3D AI Bubble built directly around the official Dove "D + 3-feather" emblem.
 */
export function DoveOrb3D({
  size = 'md',
  mood = 'encouraging',
  speaking = false,
  onClick,
  label,
  className,
}: {
  size?: OrbSize;
  mood?: OrbMood;
  speaking?: boolean;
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
          speaking && 'opacity-100 scale-110',
        )}
        aria-hidden
      />
      {speaking && (
        <>
          <span className="dove-orb-speak-ring" aria-hidden />
          <span className="dove-orb-speak-ring dove-orb-speak-ring-delayed" aria-hidden />
        </>
      )}
      <span
        className={cx(
          'dove-orb-3d dove-orb-float relative flex items-center justify-center overflow-hidden border',
          speaking ? 'border-white/55' : 'border-white/25',
          SIZE_CLASSES[size],
          moodClass,
        )}
      >
        <span className="dove-orb-orbit" aria-hidden />
        <span className="dove-orb-specular" aria-hidden />
        <span className="dove-orb-rim" aria-hidden />
        <DoveMark
          className={cx(
            'relative z-10 drop-shadow-[0_3px_12px_rgba(255,255,255,0.35)]',
            MARK_SIZE_CLASSES[size],
          )}
          fill="#ffffff"
        />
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
    <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#101014] via-[#09090c] to-[#050507] p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] sm:p-6">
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

/**
 * Floating 3D Dove Orb launcher pinned to the bottom-right corner across main pages.
 */
export function FloatingDoveWidget() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const voice = useVoice();
  const entitlements = getTierEntitlements(user?.subscriptionTier);

  return (
    <div className="fixed right-4 bottom-20 z-30 flex flex-col items-end gap-3 md:right-[17.5rem] md:bottom-6">
      {open && (
        <div
          role="dialog"
          aria-label="Dove quick menu"
          className="w-80 rounded-2xl border border-white/[0.12] bg-[#0c0c10]/95 p-4 text-zinc-100 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-white">Dove Assistant</p>
                {user && <TierBadge tier={user.subscriptionTier} />}
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Daily coaching, skill planning &amp; market tests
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
              className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-100 transition hover:border-emerald-400/40 hover:bg-emerald-500/15"
            >
              <span className="inline-flex items-center gap-2">
                <Mic className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                <span>Talk to Dove</span>
                <Badge tone="emerald">
                  {entitlements.capabilities.handsFreeAutoSend ? 'Hands-free' : 'Voice'}
                </Badge>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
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
              to="/customer-test"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/15 hover:bg-white/[0.07]"
            >
              <span className="inline-flex items-center gap-2">
                <BarChart3 className="h-3.5 w-3.5 text-zinc-300" aria-hidden />
                <span>100-Customer Market Test</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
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
          </div>
        </div>
      )}

      <DoveOrb3D
        size="sm"
        mood={open ? 'focused' : 'encouraging'}
        speaking={voice.isSpeaking}
        onClick={() => setOpen((current) => !current)}
        label={open ? 'Close Dove quick menu' : 'Open Dove quick menu'}
      />
    </div>
  );
}
