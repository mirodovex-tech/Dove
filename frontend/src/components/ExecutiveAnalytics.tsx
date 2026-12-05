import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Flame, TrendingUp, Volume2, VolumeX } from 'lucide-react';
import { useVoice } from '../context/VoiceContext';
import type { DailySeriesPoint } from '../lib/gamification';
import type { User } from '../lib/types';
import { ProfileAvatar } from './ProfileAvatar';
import { cx } from './ui';

export function ExecutiveProfileCard({
  user,
  consistencyScore,
  doneCount,
  dueCount,
  streakDays,
  level,
  currentLevelXp = 0,
  nextLevelXp = 100,
  levelTitle = 'Foundation',
}: {
  user: User;
  consistencyScore: number;
  doneCount: number;
  dueCount: number;
  streakDays: number;
  level: number;
  currentLevelXp?: number;
  nextLevelXp?: number;
  levelTitle?: string;
}) {
  const tierLabel =
    user.subscriptionTier === 'ultra' || (user.subscriptionTier as string) === 'business'
      ? 'ULTRA'
      : user.subscriptionTier === 'plus'
        ? 'PLUS'
        : user.subscriptionTier === 'mid'
          ? 'MID'
          : 'STARTER';

  const xpPct = Math.max(0, Math.min(100, Math.round((currentLevelXp / Math.max(1, nextLevelXp)) * 100)));

  const statusTag =
    consistencyScore >= 80
      ? { text: 'OPTIMAL', cls: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300' }
      : consistencyScore >= 40
        ? { text: 'ON TRACK', cls: 'border-[#5E6AD2]/40 bg-[#5E6AD2]/15 text-[#a9b2ff]' }
        : { text: 'READY', cls: 'border-white/[0.14] bg-white/[0.04] text-zinc-300' };

  return (
    <section
      aria-label="User profile and consistency score"
      className="rounded-2xl border border-white/[0.14] bg-[#0a0a0e] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ProfileAvatar name={user.name} avatarId={user.avatarId} size="md" animated />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-base font-bold tracking-tight text-white">
                {user.name}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
              {tierLabel} · LV.{level}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="flex items-baseline justify-end gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-white tabular-nums">
              {consistencyScore}%
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-end gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Consistency
            </span>
            <span
              className={cx(
                'rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase border',
                statusTag.cls,
              )}
            >
              {statusTag.text}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/[0.09] border-t border-white/[0.09] pt-3">
        <div className="pr-2">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
            Today
          </p>
          <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
            {doneCount}/{dueCount}
          </p>
        </div>
        <div className="px-3">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
            Streak
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-bold text-white tabular-nums">
            <Flame
              className={cx(
                'h-3.5 w-3.5',
                streakDays > 0 ? 'fill-amber-400 text-amber-400' : 'text-zinc-500',
              )}
              aria-hidden
            />
            {streakDays}d
          </p>
        </div>
        <div className="pl-3 text-right">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
            Target
          </p>
          <p className="mt-0.5 text-sm font-bold text-emerald-300 tabular-nums">
            {dueCount > 0 ? `${Math.round((doneCount / dueCount) * 100)}%` : '—'}
          </p>
        </div>
      </div>

      {/* Gamified XP Progress Bar (2 XP per completed task -> 100 XP unlocks next level) */}
      <div className="mt-3 border-t border-white/[0.09] pt-3">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold tracking-wide text-[#99a3ff]">
            Level {level} · {levelTitle}
          </span>
          <span className="font-bold text-zinc-300 tabular-nums">
            {currentLevelXp} / {nextLevelXp} XP
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Level XP progress"
          aria-valuenow={currentLevelXp}
          aria-valuemin={0}
          aria-valuemax={nextLevelXp}
          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
        >
          <div
            className="h-full rounded-full bg-[#151717] transition-all duration-300 dark:bg-gradient-to-r dark:from-[#5E6AD2] dark:via-indigo-400 dark:to-emerald-400"
            style={{ width: `${xpPct}%` }}
          />
        </div>
        <p className="mt-1 text-[10px] text-zinc-500">
          +2 XP per ticked task · {nextLevelXp - currentLevelXp} XP to unlock Level {level + 1}
        </p>
      </div>
    </section>
  );
}

export function AiInsightsChartPanel({
  statusLabel,
  headline,
  summary,
  series,
  ctaTo = '/chat',
  ctaLabel = 'Ask Dove',
}: {
  statusLabel: string;
  headline: string;
  summary: string;
  series: DailySeriesPoint[];
  ctaTo?: string;
  ctaLabel?: string;
}) {
  const voice = useVoice();
  const isSpeaking = voice.speakingId === 'exec-insights';
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, series.length - 1));
  const gradientId = useId();

  const safePoints =
    series.length > 0
      ? series
      : [{ date: '', label: 'Today', completed: 0, scheduled: 0, rate: 0 }];
  const selectedIdx = Math.min(activeIdx, safePoints.length - 1);
  const selected = safePoints[selectedIdx];

  // SVG coordinate system (sharp vector analytics line graph)
  const W = 320;
  const H = 96;
  const padX = 12;
  const padTop = 10;
  const padBottom = 10;
  const plotW = W - padX * 2;
  const plotH = H - padTop - padBottom;

  const coords = safePoints.map((pt, i) => {
    const x =
      safePoints.length === 1
        ? padX + plotW / 2
        : padX + (i / (safePoints.length - 1)) * plotW;
    const y = padTop + plotH - (Math.max(0, Math.min(100, pt.rate)) / 100) * plotH;
    return { x, y, pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ` +
        coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
        ` L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const toggleSpeak = () => {
    if (isSpeaking) voice.stop();
    else voice.speakText('exec-insights', `${headline}. ${summary}`);
  };

  return (
    <section
      aria-label="Dove Insights and analytics"
      className="rounded-2xl border border-white/[0.16] bg-[#08090d] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_16px_32px_-18px_rgba(0,0,0,0.95)]"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#5E6AD2]/45 bg-[#5E6AD2]/15 text-[#99a3ff]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="whitespace-nowrap text-[11px] font-bold tracking-[0.1em] text-zinc-200 uppercase">
            Dove Insights
          </span>
          <span className="whitespace-nowrap rounded border border-white/[0.14] bg-white/[0.04] px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wider text-zinc-300 uppercase">
            {statusLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {voice.supported && (
            <button
              type="button"
              onClick={toggleSpeak}
              aria-label={isSpeaking ? 'Stop Dove brief' : 'Listen to Dove brief'}
              className={cx(
                'flex h-7 w-7 items-center justify-center rounded-lg border transition',
                isSpeaking
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/[0.14] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white',
              )}
            >
              {isSpeaking ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden />
              )}
            </button>
          )}
          <Link
            to={ctaTo}
            className="btn btn-primary whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold rounded-lg"
          >
            {ctaLabel}
            <ArrowUpRight className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      </div>

      {/* Insight Copy */}
      <div className="mt-3">
        <p className="text-sm font-bold tracking-tight text-white">{headline}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{summary}</p>
      </div>

      {/* Sharp Data Analytics Line Graph */}
      <div className="mt-3.5 rounded-xl border border-white/[0.09] bg-[#050507] p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-semibold tracking-wider text-zinc-500 uppercase">
            7-Day Execution Rate
          </span>
          <span className="font-bold text-white tabular-nums">
            {selected.label}: {selected.rate}%{' '}
            <span className="font-normal text-zinc-500">
              ({selected.completed}/{selected.scheduled})
            </span>
          </span>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-24 w-full overflow-visible text-zinc-900 dark:text-[#6E7BF2]"
          role="img"
          aria-label="7-day habit completion line graph"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal reference hairlines (100%, 50%, 0%) */}
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH * frac;
            return (
              <line
                key={frac}
                x1={padX}
                y1={y}
                x2={W - padX}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.12"
                strokeWidth="1"
                strokeDasharray={frac === 1 ? undefined : '2 3'}
              />
            );
          })}

          {/* Vertical hairline on selected node */}
          {coords[selectedIdx] && (
            <line
              x1={coords[selectedIdx].x}
              y1={padTop}
              x2={coords[selectedIdx].x}
              y2={padTop + plotH}
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1"
            />
          )}

          {/* Area fill */}
          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {/* Sharp crisp line */}
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="miter"
              strokeLinecap="square"
              points={polylinePoints}
            />
          )}

          {/* Data nodes */}
          {coords.map(({ x, y, pt }, idx) => {
            const isSel = idx === selectedIdx;
            return (
              <g
                key={pt.date || idx}
                className="cursor-pointer"
                onClick={() => setActiveIdx(idx)}
              >
                <circle cx={x} cy={y} r={12} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={isSel ? 4.4 : 2.8}
                  fill={isSel ? '#ffffff' : 'currentColor'}
                  stroke={isSel ? 'currentColor' : '#ffffff'}
                  strokeWidth={isSel ? 2.2 : 1.2}
                />
              </g>
            );
          })}
        </svg>

        <div className="mt-1 grid grid-cols-7 text-center">
          {safePoints.map((pt, idx) => (
            <button
              key={pt.date || idx}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={cx(
                'text-[10px] font-semibold tracking-wide transition',
                idx === selectedIdx ? 'text-white' : 'text-zinc-500 hover:text-zinc-300',
              )}
            >
              {pt.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
