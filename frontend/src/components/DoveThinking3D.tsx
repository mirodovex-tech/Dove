import { useEffect, useMemo, useState } from 'react';
import { Check, Cpu, Sparkles } from 'lucide-react';
import { DoveMark } from './Layout';
import { cx } from './ui';

export type ThinkingStageItem = {
  stage: string;
  label: string;
  detail?: string;
  model?: string;
};

type DoveThinking3DProps = {
  /** Real-time stage pushed from backend SSE stream, when available. */
  liveStage?: ThinkingStageItem | null;
  /** Completed/seen stages in order from backend SSE stream. */
  stageHistory?: ThinkingStageItem[];
  /** Optional prompt text used to infer smart fallback stages for non-streaming calls. */
  promptHint?: string;
  /** Optional explicit fallback steps (e.g. Onboarding dream critique / schedule build). */
  fallbackStages?: ThinkingStageItem[];
  /** Compact inline layout (for Chat) vs centered hero layout (for Onboarding / Workouts). */
  variant?: 'chat' | 'hero';
  /** Optional title override. */
  title?: string;
};

function buildContextualFallbackStages(promptHint = ''): ThinkingStageItem[] {
  const lower = promptHint.toLowerCase();

  if (/\b(workout|exercise|muscle|gym|chest|core|legs|fitness|training)\b/.test(lower)) {
    return [
      { stage: 'thinking', label: 'Analyzing your fitness goals…', detail: 'Matching equipment & recovery time' },
      { stage: 'creating_schedule', label: 'Creating 7-day workout schedule…', detail: 'Balancing muscles & rest days' },
      { stage: 'adding_feature', label: 'Adding guided exercises & reps…', detail: 'Saving playable routine' },
      { stage: 'crafting_plan', label: 'Polishing your workout plan…' },
    ];
  }

  if (/\b(schedule|routine|roadmap|plan|habit|morning|evening|week|daily|add|create)\b/.test(lower)) {
    return [
      { stage: 'thinking', label: 'Thinking through your goals…', detail: 'Routing to best Dove AI model' },
      { stage: 'checking_schedule', label: 'Checking your daily windows…', detail: 'Balancing energy & conflicts' },
      { stage: 'creating_schedule', label: 'Creating personalized schedule…', detail: 'Structuring realistic blocks' },
      { stage: 'adding_feature', label: 'Adding habits & features…', detail: 'Saving to your tracker' },
      { stage: 'crafting_plan', label: 'Finalizing your Dove plan…' },
    ];
  }

  if (/\b(weather|price|news|rate|stock|score|live|today|search)\b/.test(lower)) {
    return [
      { stage: 'thinking', label: 'Understanding your question…' },
      { stage: 'fetching_live', label: 'Checking live web data…', detail: 'Gathering real-time context' },
      { stage: 'crafting_plan', label: 'Synthesizing clear answer…' },
    ];
  }

  return [
    { stage: 'thinking', label: 'Dove is thinking deeply…', detail: 'Selecting the optimal AI model' },
    { stage: 'analyzing_stats', label: 'Checking your context & habits…' },
    { stage: 'crafting_plan', label: 'Crafting your tailored response…' },
  ];
}

export function DoveThinking3D({
  liveStage,
  stageHistory = [],
  promptHint,
  fallbackStages,
  variant = 'chat',
  title,
}: DoveThinking3DProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [fallbackIdx, setFallbackIdx] = useState(0);

  const steps = useMemo(
    () => (fallbackStages && fallbackStages.length > 0 ? fallbackStages : buildContextualFallbackStages(promptHint)),
    [fallbackStages, promptHint],
  );

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - start) / 1000);
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (liveStage) return;
    setFallbackIdx(0);
    const interval = window.setInterval(() => {
      setFallbackIdx((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 2400);
    return () => window.clearInterval(interval);
  }, [liveStage, steps]);

  const hasLive = Boolean(liveStage);
  const activeStage = liveStage ?? steps[fallbackIdx] ?? steps[0];

  const displaySteps: Array<ThinkingStageItem & { status: 'done' | 'active' | 'pending' }> = useMemo(() => {
    if (hasLive && stageHistory.length > 0) {
      const deduped: ThinkingStageItem[] = [];
      for (const item of stageHistory) {
        const last = deduped[deduped.length - 1];
        if (!last || last.stage !== item.stage || last.label !== item.label || last.detail !== item.detail) {
          deduped.push(item);
        }
      }
      return deduped.map((item, idx) => ({
        ...item,
        status: idx === deduped.length - 1 ? 'active' : 'done',
      }));
    }

    return steps.map((item, idx) => ({
      ...item,
      status: idx < fallbackIdx ? 'done' : idx === fallbackIdx ? 'active' : 'pending',
    }));
  }, [hasLive, stageHistory, steps, fallbackIdx]);

  const isHero = variant === 'hero';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(
        'relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white via-indigo-50/50 to-sky-50/60 p-4 shadow-[0_14px_34px_-16px_rgba(79,70,229,0.22)] dark:border-indigo-400/20 dark:from-[#0e101a] dark:via-[#0b0d14] dark:to-[#090b10] dark:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]',
        isHero && 'mx-auto w-full max-w-md p-6 text-left',
      )}
    >
      {/* Subtle animated shimmer sweep */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-25"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(99,102,241,0.18), transparent 55%), radial-gradient(circle at 85% 80%, rgba(56,189,248,0.14), transparent 50%)',
        }}
      />

      <div className={cx('relative flex items-center gap-4', isHero && 'flex-col text-center sm:flex-row sm:text-left')}>
        {/* 3D Orbital Core */}
        <div
          className="relative flex h-16 w-16 shrink-0 items-center justify-center"
          style={{ perspective: '700px' }}
          aria-hidden
        >
          {/* Ambient 3D halo */}
          <div
            className="absolute inset-0 rounded-full bg-indigo-500/20 blur-md dark:bg-indigo-400/25"
            style={{ animation: 'dove-aura 2.6s ease-in-out infinite' }}
          />

          {/* 3D Tilted Ring 1 */}
          <div
            className="absolute inset-0 rounded-full border-2 border-indigo-500/45 border-t-sky-400 dark:border-indigo-400/45 dark:border-t-sky-300"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-a 3.2s linear infinite',
            }}
          />

          {/* 3D Tilted Ring 2 */}
          <div
            className="absolute inset-1.5 rounded-full border border-violet-500/45 border-b-emerald-400 dark:border-violet-400/50 dark:border-b-emerald-300"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-b 4.1s linear infinite',
            }}
          />

          {/* 3D Tilted Ring 3 */}
          <div
            className="absolute inset-3 rounded-full border border-sky-500/40 dark:border-sky-300/40"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-c 2.8s ease-in-out infinite',
            }}
          />

          {/* Central 3D Floating Dove Poly-Core */}
          <div
            className="dove-orb-3d relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 text-white shadow-[0_6px_18px_rgba(79,70,229,0.55)]"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-core 3.4s ease-in-out infinite',
            }}
          >
            <DoveMark className="h-4 w-4 text-white" />
          </div>
        </div>

        {/* Active Stage Header */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className={cx('flex flex-wrap items-center gap-2', isHero && 'justify-center sm:justify-start')}>
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-indigo-700 uppercase dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200">
              <Sparkles className="h-2.5 w-2.5 animate-pulse" aria-hidden />
              {title || 'Thinking'}
            </span>
            <span className="text-[11px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
              {elapsedSec.toFixed(1)}s
            </span>
            {activeStage?.model && (
              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white/80 px-2 py-0.5 text-[10px] text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400">
                <Cpu className="h-2.5 w-2.5" aria-hidden />
                {activeStage.model.split('/').pop()?.replace(':free', '')}
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-zinc-900 dark:text-white">
            {activeStage?.label || 'Dove is thinking…'}
          </p>
          {activeStage?.detail && (
            <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
              {activeStage.detail}
            </p>
          )}
        </div>
      </div>

      {/* Live Stage Pipeline Steps */}
      <ul className="relative mt-3.5 space-y-1.5 border-t border-indigo-100/90 pt-3 dark:border-white/[0.07]">
        {displaySteps.map((step, idx) => (
          <li
            key={`${step.stage}-${idx}`}
            className={cx(
              'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-all duration-300',
              step.status === 'active'
                ? 'border border-indigo-200/80 bg-indigo-50/90 font-medium text-indigo-950 dark:border-indigo-400/25 dark:bg-indigo-500/12 dark:text-indigo-100'
                : step.status === 'done'
                  ? 'text-emerald-700 dark:text-emerald-300/90'
                  : 'text-zinc-400 dark:text-zinc-500',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {step.status === 'done' ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
                </span>
              ) : step.status === 'active' ? (
                <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                  <span className="absolute h-3 w-3 animate-ping rounded-full bg-indigo-400/60" />
                  <span className="h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-300" />
                </span>
              ) : (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                </span>
              )}
              <span className="truncate">{step.label}</span>
            </span>
            {step.detail && (
              <span className="max-w-[42%] shrink-0 truncate text-[11px] opacity-75">
                {step.detail}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
