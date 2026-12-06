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
  /** Estimated total seconds for the operation (used for "About ~N s left"). */
  estimatedTotalSeconds?: number;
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
  estimatedTotalSeconds,
  variant = 'chat',
  title,
}: DoveThinking3DProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [fallbackIdx, setFallbackIdx] = useState(0);

  const steps = useMemo(
    () => (fallbackStages && fallbackStages.length > 0 ? fallbackStages : buildContextualFallbackStages(promptHint)),
    [fallbackStages, promptHint],
  );

  const estTotal = useMemo(() => {
    if (estimatedTotalSeconds && estimatedTotalSeconds > 0) return estimatedTotalSeconds;
    return Math.max(8, steps.length * 3);
  }, [estimatedTotalSeconds, steps.length]);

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

  const totalStepsCount = Math.max(steps.length, displaySteps.length);
  const currentStepNumber = Math.min(
    totalStepsCount,
    Math.max(1, displaySteps.filter((s) => s.status !== 'pending').length),
  );
  const stepProgressPct = Math.round(((currentStepNumber - 0.35) / totalStepsCount) * 100);
  const timeProgressPct = Math.min(95, Math.round((elapsedSec / Math.max(2, estTotal)) * 95));
  const progressPct = Math.min(96, Math.max(12, Math.max(stepProgressPct, timeProgressPct)));
  const remainingSec = Math.max(1, Math.ceil(estTotal - elapsedSec));
  const timeLeftLabel =
    elapsedSec >= estTotal - 0.5 ? 'Almost ready…' : `About ${remainingSec} s left`;

  const isHero = variant === 'hero';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(
        'relative overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4 shadow-[0_14px_34px_-16px_rgba(0,0,0,0.14)] dark:border-white/15 dark:bg-[#0c0c10] dark:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.92)]',
        isHero && 'mx-auto w-full max-w-md p-6 text-left',
      )}
    >
      {/* Subtle monochrome orbital sheen */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-20"
        style={{
          background:
            'radial-gradient(circle at 18% 22%, rgba(0,0,0,0.06), transparent 55%), radial-gradient(circle at 85% 80%, rgba(255,255,255,0.08), transparent 50%)',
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
            className="absolute inset-0 rounded-full bg-zinc-900/10 blur-md dark:bg-white/15"
            style={{ animation: 'dove-aura 2.6s ease-in-out infinite' }}
          />

          {/* 3D Tilted Ring 1 */}
          <div
            className="absolute inset-0 rounded-full border-2 border-zinc-900/25 border-t-zinc-950 dark:border-white/25 dark:border-t-white"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-a 3.2s linear infinite',
            }}
          />

          {/* 3D Tilted Ring 2 */}
          <div
            className="absolute inset-1.5 rounded-full border border-zinc-700/35 border-b-zinc-950 dark:border-white/30 dark:border-b-white"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-b 4.1s linear infinite',
            }}
          />

          {/* 3D Tilted Ring 3 */}
          <div
            className="absolute inset-3 rounded-full border border-zinc-500/35 dark:border-white/25"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-ring-c 2.8s ease-in-out infinite',
            }}
          />

          {/* Central 3D Floating Dove Poly-Core */}
          <div
            className="dove-orb-3d relative flex h-8 w-8 items-center justify-center rounded-xl bg-[#151717] text-white shadow-[0_6px_18px_rgba(0,0,0,0.35)] dark:bg-white dark:text-zinc-950 dark:shadow-[0_6px_18px_rgba(255,255,255,0.22)]"
            style={{
              transformStyle: 'preserve-3d',
              animation: 'dove-3d-core 3.4s ease-in-out infinite',
            }}
          >
            <DoveMark className="h-4 w-4" />
          </div>
        </div>

        {/* Active Stage Header */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className={cx('flex flex-wrap items-center gap-2', isHero && 'justify-center sm:justify-start')}>
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-900 uppercase dark:border-white/20 dark:bg-white/10 dark:text-white">
              <Sparkles className="h-2.5 w-2.5 animate-pulse" aria-hidden />
              {title || 'Thinking'}
            </span>
            <span className="text-[11px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
              {elapsedSec.toFixed(1)}s
            </span>
            {activeStage?.model && (
              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400">
                <Cpu className="h-2.5 w-2.5" aria-hidden />
                {activeStage.model.split('/').pop()?.replace(':free', '')}
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
            {activeStage?.label || 'Dove is thinking…'}
          </p>
          {activeStage?.detail && (
            <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
              {activeStage.detail}
            </p>
          )}
        </div>
      </div>

      {/* Progress + Estimated Time Left (Fix 02 · Long Waits) */}
      <div className="relative mt-3.5 space-y-1.5 border-t border-zinc-200 pt-3 dark:border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-zinc-900 tabular-nums dark:text-white">
            Step {currentStepNumber} of {totalStepsCount}
          </span>
          <span className="font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
            {timeLeftLabel}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-[#151717] transition-all duration-300 dark:bg-white"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Live Stage Pipeline Steps */}
      <ul className="relative mt-3 space-y-1.5">
        {displaySteps.map((step, idx) => (
          <li
            key={`${step.stage}-${idx}`}
            className={cx(
              'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-all duration-300',
              step.status === 'active'
                ? 'border border-zinc-300 bg-zinc-100 font-medium text-zinc-950 dark:border-white/20 dark:bg-white/10 dark:text-white'
                : step.status === 'done'
                  ? 'text-zinc-700 dark:text-zinc-300'
                  : 'text-zinc-400 dark:text-zinc-500',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {step.status === 'done' ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-950">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden />
                </span>
              ) : step.status === 'active' ? (
                <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
                  <span className="absolute h-3 w-3 animate-ping rounded-full bg-zinc-900/40 dark:bg-white/50" />
                  <span className="h-2 w-2 rounded-full bg-zinc-950 dark:bg-white" />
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
