import { useState } from 'react';
import { ExternalLink, Music, RefreshCw, Sparkles } from 'lucide-react';
import { DoveOrb3D } from './DoveBubble3D';
import { getDailyInspiration, songListenUrl } from '../lib/dailyInspiration';
import { Badge, Button } from './ui';

export function AppLoadingSplash({
  statusLabel = 'Loading your workspace…',
  onContinue,
}: {
  statusLabel?: string;
  onContinue?: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const daily = getDailyInspiration(offset);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050507] px-4 py-10 text-zinc-100">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center">
          <DoveOrb3D size="lg" mood="encouraging" speaking />
          <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            <Sparkles className="h-3.5 w-3.5 text-white" aria-hidden />
            {statusLabel}
          </p>
        </div>

        <section className="rounded-3xl border border-white/[0.1] bg-gradient-to-b from-[#101015] to-[#08080c] p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.95)] space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
                Today&apos;s motivational words
              </span>
              <button
                type="button"
                onClick={() => setOffset((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
                title="Preview another daily speech & song"
              >
                <RefreshCw className="h-3 w-3" aria-hidden />
                Next
              </button>
            </div>
            <blockquote className="mt-2.5 text-base leading-relaxed font-medium text-white sm:text-lg">
              “{daily.quote}”
            </blockquote>
            <p className="mt-2 text-xs text-zinc-400">
              — <strong className="font-semibold text-zinc-200">{daily.speaker}</strong> ·{' '}
              {daily.role}
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#050507] text-white">
                  <Music className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                      Song of the Day
                    </p>
                    <Badge tone="neutral">{daily.song.genre}</Badge>
                  </div>
                  <p className="truncate text-sm font-semibold text-white">
                    {daily.song.title}{' '}
                    <span className="font-normal text-zinc-400">— {daily.song.artist}</span>
                  </p>
                  <p className="truncate text-xs text-zinc-400">{daily.song.vibe}</p>
                </div>
              </div>
              <a
                href={songListenUrl(daily.song)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm shrink-0"
              >
                Listen
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-white/70" />
            </div>
            {onContinue && (
              <Button size="sm" variant="secondary" onClick={onContinue}>
                Enter Dove
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
