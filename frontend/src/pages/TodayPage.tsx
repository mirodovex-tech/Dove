import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Flame,
  Link2,
  ListChecks,
  MessageCircle,
  Pause,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  Timer,
  Zap,
} from 'lucide-react';
import { DoveHeroBubble } from '../components/DoveBubble3D';
import { HabitIcon } from '../components/HabitIcon';
import {
  Alert,
  Button,
  CheckButton,
  EmptyState,
  Modal,
  ProgressRing,
  Skeleton,
  TierBadge,
  cx,
} from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import {
  describeSchedule,
  describeStreak,
  formatDuration,
  formatLongDate,
  formatTimeBlock,
  googleCalendarUrl,
  greeting,
  todayIn,
} from '../lib/dates';
import { useAsync } from '../lib/hooks';
import { getTierEntitlements } from '../lib/subscriptions';
import type { TimeOfDay, TodayHabit } from '../lib/types';

const SECTION_META: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'anytime', label: 'Anytime' },
];

const ENERGY_STYLES: Record<string, string> = {
  deep: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300',
  medium: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  low: 'border-white/10 bg-white/[0.06] text-zinc-300',
};

const ENERGY_LABELS: Record<string, string> = {
  deep: 'Deep focus',
  medium: 'Steady',
  low: 'Low energy',
};

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function HabitRow({
  habit,
  date,
  streak,
  weekStartsOn,
  pending,
  busyDayMode,
  onToggle,
  onMinimum,
  onFreeze,
  onStartTimer,
  onOpenProgress,
}: {
  habit: TodayHabit;
  date: string;
  streak?: { currentStreak: number; streakUnit: 'days' | 'weeks' };
  weekStartsOn: number;
  pending: boolean;
  busyDayMode: boolean;
  onToggle: () => void;
  onMinimum: () => void;
  onFreeze: () => void;
  onStartTimer: () => void;
  onOpenProgress: () => void;
}) {
  const [showFullPlan, setShowFullPlan] = useState(false);
  const timeBlock = formatTimeBlock(habit.startTime, habit.durationMinutes);
  const isDone = habit.status === 'completed';
  const isFrozen = habit.status === 'frozen';
  const isPartial = habit.status === 'partial';
  const hasLongDescription = Boolean(habit.description && habit.description.length > 105);
  const targetRatio =
    habit.targetValue && habit.progressValue !== null
      ? Math.min(1, habit.progressValue / habit.targetValue)
      : 0;

  return (
    <li className="rounded-2xl border border-white/[0.08] bg-[#0c0c10] p-3.5 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)] transition hover:border-white/[0.16] hover:bg-[#101016]">
      <div className="flex items-start gap-3">
        <Link to={`/habits/${habit.id}`} className="flex min-w-0 flex-1 items-start gap-3">
          <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span
                className={cx(
                  'truncate font-medium',
                  isDone ? 'text-zinc-500 line-through' : 'text-white',
                )}
              >
                {habit.name}
              </span>
              {habit.isMinimum && isDone && (
                <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  Minimum done
                </span>
              )}
              {isFrozen && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                  <Snowflake className="h-3 w-3" aria-hidden />
                  Frozen
                </span>
              )}
              {habit.isRescheduled && (
                <span className="rounded-full border border-violet-500/25 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300">
                  Rescheduled
                </span>
              )}
            </span>

            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
              <span>{describeSchedule(habit.schedule, weekStartsOn)}</span>
              {timeBlock && (
                <span className="inline-flex items-center gap-1 font-medium text-zinc-200">
                  <CalendarClock className="h-3 w-3 text-zinc-400" aria-hidden />
                  {timeBlock}
                </span>
              )}
              {habit.energyLevel && (
                <span
                  className={cx(
                    'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium',
                    ENERGY_STYLES[habit.energyLevel],
                  )}
                >
                  <Zap className="h-2.5 w-2.5" aria-hidden />
                  {ENERGY_LABELS[habit.energyLevel]}
                </span>
              )}
              {habit.stackedAfterHabitName && (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <Link2 className="h-3 w-3" aria-hidden />
                  After {habit.stackedAfterHabitName}
                </span>
              )}
              {streak && streak.currentStreak > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-400">
                  <Flame className="h-3.5 w-3.5" aria-hidden />
                  {describeStreak(streak.currentStreak, streak.streakUnit)}
                </span>
              )}
            </span>

            {habit.description && !isDone && (
              <span
                className={cx(
                  'mt-1.5 block text-xs leading-relaxed text-zinc-400',
                  !showFullPlan && 'line-clamp-2',
                )}
              >
                {habit.description}
              </span>
            )}
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isDone && !isFrozen && (
            <>
              <button
                type="button"
                onClick={onStartTimer}
                title={`Start ${habit.durationMinutes ?? 25}-minute focus timer`}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
                aria-label={`Start focus timer for ${habit.name}`}
              >
                <Timer className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={onFreeze}
                disabled={pending}
                title="Freeze streak for today"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-sky-400 transition hover:bg-sky-500/15"
                aria-label={`Freeze streak for ${habit.name}`}
              >
                <Snowflake className="h-4 w-4" aria-hidden />
              </button>
              <a
                href={googleCalendarUrl({
                  title: habit.name,
                  description: habit.description,
                  date,
                  startTime: habit.startTime,
                  durationMinutes: habit.durationMinutes,
                })}
                target="_blank"
                rel="noreferrer"
                title="Add to Google Calendar"
                className="hidden h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-400 transition hover:bg-white/[0.1] hover:text-white sm:flex"
                aria-label={`Add ${habit.name} to Google Calendar`}
              >
                <CalendarPlus className="h-4 w-4" aria-hidden />
              </a>
            </>
          )}
          <CheckButton
            checked={isDone || isFrozen}
            onToggle={onToggle}
            disabled={pending}
            label={isDone || isFrozen ? `Undo ${habit.name}` : `Mark ${habit.name} as done`}
          />
        </div>
      </div>

      {/* Target progress bar + quick log */}
      {habit.targetValue && !isDone && !isFrozen && (
        <div className="mt-2.5 flex items-center gap-3 pl-12">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.round(targetRatio * 100)}%`,
                backgroundColor: habit.color ?? '#10b981',
              }}
            />
          </div>
          <span className="text-xs font-medium text-zinc-400">
            {habit.progressValue ?? 0} / {habit.targetValue} {habit.targetUnit ?? ''}
          </span>
          <button
            type="button"
            onClick={onOpenProgress}
            className={cx(
              'rounded-lg border px-2 py-0.5 text-xs font-medium transition',
              isPartial
                ? 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            Log progress
          </button>
        </div>
      )}

      {hasLongDescription && !isDone && (
        <div className="mt-1.5 pl-12">
          <button
            type="button"
            onClick={() => setShowFullPlan((v) => !v)}
            className="text-[11px] font-medium text-sky-400 hover:underline"
          >
            {showFullPlan ? 'Hide full protocol' : 'Show full protocol'}
          </button>
        </div>
      )}

      {/* Busy Day Minimum button */}
      {habit.minimumLabel && !isDone && !isFrozen && (
        <div className={cx('mt-2 flex items-center gap-2 pl-12', !busyDayMode && 'opacity-85')}>
          <button
            type="button"
            onClick={onMinimum}
            disabled={pending}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition',
              busyDayMode
                ? 'border-amber-500/35 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Busy day minimum: {habit.minimumLabel}
          </button>
        </div>
      )}

      {/* Conflict warnings */}
      {habit.conflicts.length > 0 && !isDone && !isFrozen && (
        <div className="mt-2 space-y-1 pl-12">
          {habit.conflicts.map((msg, idx) => (
            <p key={idx} className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {msg}
            </p>
          ))}
        </div>
      )}
    </li>
  );
}

type FocusTimerState = {
  habitId: string;
  habitName: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
};

export default function TodayPage() {
  const user = useUser();
  const { version, invalidate } = useData();
  const toast = useToast();
  const today = useAsync((signal) => api.today(signal), [version]);
  const habits = useAsync((signal) => api.habits(false, signal), [version]);

  const [pending, setPending] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busyDayMode, setBusyDayMode] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const [progressModalHabit, setProgressModalHabit] = useState<TodayHabit | null>(null);
  const [progressDraft, setProgressDraft] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);

  const [timer, setTimer] = useState<FocusTimerState | null>(null);

  const date = today.data?.date ?? todayIn(user.timezone);

  // Countdown tick + auto-complete when reaching 0.
  useEffect(() => {
    if (!timer?.running) return;
    const id = window.setInterval(() => {
      setTimer((curr) => {
        if (!curr || !curr.running) return curr;
        if (curr.remainingSeconds <= 1) {
          void api
            .checkin(curr.habitId, date, { note: `Completed via ${Math.round(curr.totalSeconds / 60)}m focus timer` })
            .then(() => {
              toast.show(`Focus session complete! "${curr.habitName}" marked done.`, 'success');
              invalidate();
            })
            .catch((err) => toast.show(errorMessage(err), 'error'));
          return null;
        }
        return { ...curr, remainingSeconds: curr.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer?.running, date, invalidate, toast]);

  const statsById = new Map(habits.data?.habits.map((habit) => [habit.id, habit.stats]));
  const all = today.data?.habits ?? [];
  const todo = all.filter((h) => h.status === 'pending' || h.status === 'partial');
  const done = all.filter((h) => h.status === 'completed');
  const frozen = all.filter((h) => h.status === 'frozen');

  const dueCount = all.length;
  const doneCount = done.length + frozen.length;

  const bestStreak = all
    .map((habit) => ({ habit, stats: statsById.get(habit.id) }))
    .filter((entry) => entry.stats && entry.stats.currentStreak > 0)
    .sort((a, b) => (b.stats?.currentStreak ?? 0) - (a.stats?.currentStreak ?? 0))[0];

  const startFocusTimer = (habit: TodayHabit) => {
    const mins = habit.durationMinutes ?? 25;
    setTimer({
      habitId: habit.id,
      habitName: habit.name,
      totalSeconds: mins * 60,
      remainingSeconds: mins * 60,
      running: true,
    });
  };

  const finishTimerNow = async () => {
    if (!timer) return;
    const { habitId, habitName } = timer;
    setTimer(null);
    try {
      await api.checkin(habitId, date, { note: 'Completed with focus timer' });
      toast.show(`"${habitName}" marked done!`, 'success');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  };

  const toggle = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setProblem(null);
    setPending((current) => [...current, habit.id]);

    const currentlyChecked = habit.status === 'completed' || habit.status === 'frozen';
    try {
      if (currentlyChecked) await api.uncheck(habit.id, date);
      else await api.checkin(habit.id, date);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
      invalidate();
    }
  };

  const markMinimum = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setPending((current) => [...current, habit.id]);
    try {
      await api.checkin(habit.id, date, {
        isMinimum: true,
        note: habit.minimumLabel ? `Busy day minimum: ${habit.minimumLabel}` : undefined,
      });
      toast.show(`Streak kept alive with "${habit.minimumLabel}"`, 'success');
      invalidate();
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
    }
  };

  const freezeHabit = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setPending((current) => [...current, habit.id]);
    try {
      await api.checkin(habit.id, date, { status: 'frozen', note: 'Streak freeze' });
      toast.show(`"${habit.name}" frozen for today — streak protected`, 'success');
      invalidate();
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
    }
  };

  const savePartialProgress = async () => {
    if (!progressModalHabit) return;
    const val = Number(progressDraft);
    if (Number.isNaN(val) || val < 0) return;
    setSavingProgress(true);
    try {
      await api.checkin(progressModalHabit.id, date, { progressValue: Math.round(val) });
      setProgressModalHabit(null);
      toast.show('Progress saved', 'success');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSavingProgress(false);
    }
  };

  const autoRescheduleAll = async () => {
    setRescheduling(true);
    try {
      const res = await api.rescheduleToday({ mode: 'auto_missed' });
      toast.show(`Moved ${res.movedCount} missed ${res.movedCount === 1 ? 'habit' : 'habits'} into open slots today`, 'success');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setRescheduling(false);
    }
  };

  const rescheduleSingle = async (
    habitId: string,
    originalDate: string,
    startTime: string | null,
  ) => {
    setRescheduling(true);
    try {
      await api.rescheduleToday({
        mode: 'single',
        habitId,
        originalDate,
        movedToDate: date,
        startTime,
      });
      toast.show('Habit moved to today', 'success');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setRescheduling(false);
    }
  };

  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const entitlements = getTierEntitlements(user.subscriptionTier);
  const progress = dueCount === 0 ? 0 : doneCount / dueCount;
  const availability = today.data?.availability;
  const conflicts = today.data?.conflicts ?? [];
  const missedSuggestions = today.data?.missedSuggestions ?? [];
  const busyBlocks = today.data?.busyBlocks ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-zinc-400">{formatLongDate(date)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            {greeting()}, {firstName}
          </h1>
        </div>
        {all.some((h) => h.minimumLabel) && (
          <button
            type="button"
            onClick={() => setBusyDayMode((v) => !v)}
            aria-pressed={busyDayMode}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
              busyDayMode
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Busy day mode {busyDayMode ? 'on' : 'off'}
          </button>
        )}
      </header>

      <DoveHeroBubble
        greeting={
          dueCount > 0 && doneCount === dueCount
            ? `All caught up for today, ${firstName}`
            : `Let's build momentum today, ${firstName}`
        }
        message={
          dueCount === 0
            ? 'You have no habits scheduled yet. Ask Dove to craft a daily routine or build one manually.'
            : `${doneCount} of ${dueCount} ${dueCount === 1 ? 'habit' : 'habits'} completed today. Ask Dove to review your streaks, adapt your schedule, or coach your next step.`
        }
        mood={dueCount > 0 && doneCount === dueCount ? 'celebratory' : 'encouraging'}
        primaryAction={{ label: 'Ask Dove', to: '/chat' }}
        secondaryActions={
          <Link to="/plans" aria-label="Manage subscription plan">
            <TierBadge tier={user.subscriptionTier} />
          </Link>
        }
      />

      {/* Active Focus Countdown Timer */}
      {timer && (
        <section className="card border-indigo-500/30 bg-indigo-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500 text-white">
                <Timer className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-indigo-300 uppercase">
                  Focus session
                </p>
                <p className="font-semibold text-white">{timer.habitName}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                {formatClock(timer.remainingSeconds)}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setTimer((curr) => (curr ? { ...curr, running: !curr.running } : null))
                  }
                >
                  {timer.running ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden />
                      Resume
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setTimer((curr) =>
                      curr ? { ...curr, remainingSeconds: curr.totalSeconds, running: false } : null,
                    )
                  }
                  title="Reset timer"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden />
                </Button>
                <Button size="sm" onClick={() => void finishTimerNow()}>
                  Complete now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setTimer(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
            <div
              className="h-full rounded-full bg-indigo-400 transition-all duration-1000"
              style={{
                width: `${Math.round(((timer.totalSeconds - timer.remainingSeconds) / Math.max(1, timer.totalSeconds)) * 100)}%`,
              }}
            />
          </div>
        </section>
      )}

      {/* Vacation mode notice */}
      {today.data?.isVacation && (
        <Alert tone="info" title="Vacation mode is active">
          <p>
            Your streaks are protected
            {today.data.vacationStart && today.data.vacationEnd
              ? ` (${today.data.vacationStart} to ${today.data.vacationEnd})`
              : ''}
            . Anything you complete today is a bonus.{' '}
            <Link to="/settings" className="underline font-medium">
              Manage in Settings
            </Link>
          </p>
        </Alert>
      )}

      {/* Missed habits auto-reschedule */}
      {missedSuggestions.length > 0 && (
        <section className="card border-violet-500/25 bg-violet-500/[0.07] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Missed yesterday ({missedSuggestions.length})
              </h2>
              <p className="text-xs text-zinc-400">
                Dove found open windows in your schedule today to catch up without overloading you.
                {entitlements.limits.autoReschedulesPerWeek !== null && (
                  <>
                    {' '}
                    <Link to="/plans" className="font-medium text-sky-300 hover:underline">
                      Free: {entitlements.limits.autoReschedulesPerWeek}/wk · Plus: Unlimited
                    </Link>
                  </>
                )}
              </p>
            </div>
            <Button size="sm" loading={rescheduling} onClick={() => void autoRescheduleAll()}>
              Auto-reschedule all
            </Button>
          </div>
          <ul className="mt-3 space-y-2">
            {missedSuggestions.map((item) => (
              <li
                key={item.habitId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0c10] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    {item.icon ? `${item.icon} ` : ''}
                    {item.habitName}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {item.suggestedStartTime
                      ? `Suggested slot: ${item.suggestedStartTime} (${item.durationMinutes}m)`
                      : `${item.durationMinutes}m anytime today`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={rescheduling}
                  onClick={() =>
                    void rescheduleSingle(
                      item.habitId,
                      item.originalDate,
                      item.suggestedStartTime,
                    )
                  }
                >
                  Move to today
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {today.error && (
        <Alert tone="error" title="Could not load your habits">
          <p>{today.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={today.refresh}>
            Try again
          </Button>
        </Alert>
      )}

      {today.loading && !today.data ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No habits scheduled today"
          description="Add a new habit, or adjust your availability and sprints."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/habits/new" className="btn btn-primary">
                <Plus className="h-4 w-4" aria-hidden />
                New habit
              </Link>
            </div>
          }
        />
      ) : (
        <>
          {/* Progress + Capacity Summary */}
          <section className="card p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-4 sm:gap-5">
              <ProgressRing value={progress} label={`${doneCount} of ${dueCount} done`} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">
                  {dueCount === 0
                    ? 'Nothing is scheduled today'
                    : doneCount === dueCount
                      ? 'All done for today'
                      : `${dueCount - doneCount} to go`}
                </p>
                <p className="mt-0.5 text-sm text-zinc-400">
                  {dueCount === 0
                    ? 'Enjoy the rest day.'
                    : doneCount === dueCount
                      ? 'Every habit due today is handled.'
                      : `${doneCount} of ${dueCount} ${dueCount === 1 ? 'habit' : 'habits'} due today ${dueCount === 1 ? 'is' : 'are'} done.`}
                </p>
                {bestStreak?.stats && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                    <Flame className="h-3.5 w-3.5" aria-hidden />
                    Longest streak: {bestStreak.habit.name},{' '}
                    {describeStreak(bestStreak.stats.currentStreak, bestStreak.stats.streakUnit)}
                  </p>
                )}
              </div>
            </div>

            {availability && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-xs text-zinc-400">
                <span>
                  Awake {availability.wakeTime}–{availability.sleepTime} ·{' '}
                  <strong className="text-zinc-200">
                    {formatDuration(availability.plannedMinutes)}
                  </strong>{' '}
                  remaining planned ·{' '}
                  <strong className="text-zinc-200">
                    {formatDuration(availability.freeMinutes)}
                  </strong>{' '}
                  free
                  {busyBlocks.length > 0 && ` · ${busyBlocks.length} calendar event(s)`}
                </span>
                <Link to="/settings" className="font-medium text-zinc-200 hover:underline">
                  Availability &amp; calendar
                </Link>
              </div>
            )}

            {availability?.overbooked && (
              <Alert tone="error" title="Overbooked today">
                Your remaining habits ({formatDuration(availability.plannedMinutes)}) exceed your
                available free time ({formatDuration(availability.totalAvailableMinutes)}). Consider
                using <strong>Busy day mode</strong> or freezing a lower-priority habit.
              </Alert>
            )}

            {conflicts.length > 0 && !availability?.overbooked && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                <strong>{conflicts.length}</strong> time{' '}
                {conflicts.length === 1 ? 'conflict' : 'conflicts'} detected on today’s blocks.
              </div>
            )}
          </section>

          {problem && <Alert tone="error">{problem}</Alert>}

          {/* Sectioned Pending Habits */}
          {todo.length > 0 &&
            SECTION_META.map((section) => {
              const items = todo.filter((h) => h.effectiveSection === section.id);
              if (items.length === 0) return null;
              return (
                <section key={section.id}>
                  <h2 className="mb-2.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                    {section.label}
                  </h2>
                  <ul className="space-y-2.5">
                    {items.map((habit) => (
                      <HabitRow
                        key={habit.id}
                        habit={habit}
                        date={date}
                        streak={statsById.get(habit.id)}
                        weekStartsOn={user.weekStartsOn}
                        pending={pending.includes(habit.id)}
                        busyDayMode={busyDayMode}
                        onToggle={() => void toggle(habit)}
                        onMinimum={() => void markMinimum(habit)}
                        onFreeze={() => void freezeHabit(habit)}
                        onStartTimer={() => startFocusTimer(habit)}
                        onOpenProgress={() => {
                          setProgressModalHabit(habit);
                          setProgressDraft(String(habit.progressValue ?? 0));
                        }}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}

          {/* Calendar Busy Events Today */}
          {busyBlocks.length > 0 && (
            <section>
              <h2 className="mb-2.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                Calendar events today
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {busyBlocks.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0c0c10] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-zinc-200 truncate">{b.title}</span>
                    <span className="text-zinc-400 shrink-0 ml-2">
                      {b.startTime}–{b.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Done & Frozen */}
          {(done.length > 0 || frozen.length > 0) && (
            <section>
              <h2 className="mb-2.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                Completed &amp; protected
              </h2>
              <ul className="space-y-2.5">
                {[...done, ...frozen].map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    date={date}
                    streak={statsById.get(habit.id)}
                    weekStartsOn={user.weekStartsOn}
                    pending={pending.includes(habit.id)}
                    busyDayMode={busyDayMode}
                    onToggle={() => void toggle(habit)}
                    onMinimum={() => void markMinimum(habit)}
                    onFreeze={() => void freezeHabit(habit)}
                    onStartTimer={() => startFocusTimer(habit)}
                    onOpenProgress={() => {
                      setProgressModalHabit(habit);
                      setProgressDraft(String(habit.progressValue ?? 0));
                    }}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Partial Progress Modal */}
      <Modal
        open={progressModalHabit !== null}
        onClose={() => setProgressModalHabit(null)}
        title={progressModalHabit ? `Log progress: ${progressModalHabit.name}` : 'Log progress'}
      >
        {progressModalHabit && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-400">
              Goal: {progressModalHabit.targetValue} {progressModalHabit.targetUnit ?? 'units'}.
              Logging less than the target saves partial progress; reaching the target completes it.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                max={100000}
                className="input w-32"
                value={progressDraft}
                onChange={(e) => setProgressDraft(e.target.value)}
                autoFocus
              />
              <span className="text-sm text-zinc-400">
                / {progressModalHabit.targetValue} {progressModalHabit.targetUnit ?? ''}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setProgressModalHabit(null)}>
                Cancel
              </Button>
              <Button loading={savingProgress} onClick={() => void savePartialProgress()}>
                Save progress
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <section className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/habits/new"
          className="card group flex items-center gap-3 p-4 transition hover:border-white/20 hover:bg-[#101016]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-zinc-200">
            <PenLine className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">Quick habit builder</span>
            <span className="block text-xs text-zinc-400">
              Describe routines naturally or explore goal ideas
            </span>
          </span>
          <ArrowRight
            className="h-4 w-4 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-zinc-200"
            aria-hidden
          />
        </Link>

        <Link
          to="/chat"
          className="card group flex items-center gap-3 p-4 transition hover:border-white/20 hover:bg-[#101016]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-zinc-200">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">Ask the assistant</span>
            <span className="block text-xs text-zinc-400">"Mark my run done for today"</span>
          </span>
          <ArrowRight
            className="h-4 w-4 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-zinc-200"
            aria-hidden
          />
        </Link>
      </section>
    </div>
  );
}
