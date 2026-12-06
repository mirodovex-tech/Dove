import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Flame,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { HabitIcon } from '../components/HabitIcon';
import {
  Alert,
  Button,
  CheckButton,
  EmptyState,
  FeedSkeleton,
  Modal,
  cx,
} from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import {
  WEEKDAYS,
  addDays,
  describeSchedule,
  formatLongDate,
  formatShortDate,
  formatTimeBlock,
  startOfWeek,
  toDate,
  todayIn,
} from '../lib/dates';
import { triggerHaptic } from '../lib/gamification';
import { useAsync, useDelayedLoading } from '../lib/hooks';
import type { TimeOfDay, TodayHabit } from '../lib/types';

const SECTION_META: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'anytime', label: 'Anytime' },
];

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function ActivityRow({
  habit,
  streak,
  weekStartsOn,
  pending,
  celebrating,
  onToggle,
  onMinimum,
  onStartTimer,
  onOpenProgress,
}: {
  habit: TodayHabit;
  streak?: { currentStreak: number; streakUnit: 'days' | 'weeks' };
  weekStartsOn: number;
  pending: boolean;
  celebrating?: boolean;
  onToggle: () => void;
  onMinimum: () => void;
  onStartTimer: () => void;
  onOpenProgress: () => void;
}) {
  const [showFullPlan, setShowFullPlan] = useState(false);
  const timeBlock = formatTimeBlock(habit.startTime, habit.durationMinutes);
  const isDone = habit.status === 'completed';
  const isFrozen = habit.status === 'frozen';
  const isPartial = habit.status === 'partial';
  const hasLongDescription = Boolean(habit.description && habit.description.length > 120);
  const targetRatio =
    habit.targetValue && habit.progressValue !== null
      ? Math.min(1, habit.progressValue / habit.targetValue)
      : 0;

  return (
    <li
      className={cx(
        'relative rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 shadow-2xs transition hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[#16161a] dark:hover:border-white/[0.16]',
        (isDone || isFrozen) && 'bg-zinc-50/90 opacity-80 dark:bg-[#121614]',
        celebrating && 'ring-1 ring-zinc-900/35 dark:ring-white/40',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Link to={`/habits/${habit.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} size="md" />
          <span className="min-w-0 flex-1">
            <span
              className={cx(
                'block truncate text-[14px] font-semibold tracking-tight',
                isDone
                  ? 'text-zinc-400 line-through dark:text-zinc-500'
                  : 'text-zinc-950 dark:text-white',
              )}
            >
              {habit.name}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
              <span className="truncate">
                {timeBlock ?? describeSchedule(habit.schedule, weekStartsOn)}
              </span>
              {habit.durationMinutes && !timeBlock && <span>· {habit.durationMinutes}m</span>}
              {streak && streak.currentStreak > 0 && (
                <span className="font-semibold text-zinc-700 tabular-nums dark:text-zinc-300">
                  · {streak.currentStreak}d
                </span>
              )}
            </span>
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          {!isDone && !isFrozen && (
            <button
              type="button"
              onClick={onStartTimer}
              title={`Start ${habit.durationMinutes ?? 25}-minute focus timer`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-white"
              aria-label={`Start focus timer for ${habit.name}`}
            >
              <Timer className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          <CheckButton
            checked={isDone || isFrozen}
            onToggle={onToggle}
            disabled={pending}
            celebrating={celebrating}
            label={isDone || isFrozen ? `Undo ${habit.name}` : `Mark ${habit.name} as done`}
          />
        </div>
      </div>

      {habit.description && !isDone && (
        <p
          className={cx(
            'mt-2 pl-12 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400',
            !showFullPlan && 'line-clamp-2',
          )}
        >
          {habit.description}
        </p>
      )}

      {hasLongDescription && !isDone && (
        <div className="mt-1 pl-12">
          <button
            type="button"
            onClick={() => setShowFullPlan((v) => !v)}
            className="text-[11px] font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
          >
            {showFullPlan ? 'Show less' : 'Show details'}
          </button>
        </div>
      )}

      {habit.targetValue && !isDone && !isFrozen && (
        <div className="mt-2.5 flex items-center gap-3 pl-12">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#151717] transition-all duration-300 dark:bg-white"
              style={{ width: `${Math.round(targetRatio * 100)}%` }}
            />
          </div>
          <span className="text-xs font-medium text-zinc-600 tabular-nums dark:text-zinc-400">
            {habit.progressValue ?? 0} / {habit.targetValue} {habit.targetUnit ?? ''}
          </span>
          <button
            type="button"
            onClick={onOpenProgress}
            className={cx(
              'rounded-lg border px-2.5 py-0.5 text-xs font-medium transition',
              isPartial
                ? 'border-[#151717] bg-zinc-100 text-zinc-950 dark:border-white/30 dark:bg-white/10 dark:text-white'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300',
            )}
          >
            Log
          </button>
        </div>
      )}

      {habit.minimumLabel && !isDone && !isFrozen && (
        <div className="mt-2 flex items-center gap-2 pl-12">
          <button
            type="button"
            onClick={onMinimum}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Quick minimum: {habit.minimumLabel}
          </button>
        </div>
      )}

      {habit.conflicts.length > 0 && !isDone && !isFrozen && (
        <div className="mt-2 space-y-1 pl-12">
          {habit.conflicts.map((msg, idx) => (
            <p
              key={idx}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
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
  const realToday = todayIn(user.timezone);
  const [selectedDate, setSelectedDate] = useState<string>(realToday);

  const today = useAsync(
    (signal) => api.today(signal, selectedDate === realToday ? undefined : selectedDate),
    [version, selectedDate, realToday],
  );
  const habits = useAsync((signal) => api.habits(false, signal), [version]);
  const showTodaySkeleton = useDelayedLoading(today.loading && !today.data, 350);

  const [pending, setPending] = useState<string[]>([]);
  const [celebratingId, setCelebratingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [feedTab, setFeedTab] = useState<'all' | 'pending' | 'completed'>('all');
  const [showWeekPicker, setShowWeekPicker] = useState(false);

  const [progressModalHabit, setProgressModalHabit] = useState<TodayHabit | null>(null);
  const [progressDraft, setProgressDraft] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);
  const [timer, setTimer] = useState<FocusTimerState | null>(null);

  const date = today.data?.date ?? selectedDate;
  const weekDays = useMemo(() => {
    const start = startOfWeek(realToday, user.weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [realToday, user.weekStartsOn]);

  useEffect(() => {
    if (!timer?.running) return;
    const id = window.setInterval(() => {
      setTimer((curr) => {
        if (!curr || !curr.running) return curr;
        if (curr.remainingSeconds <= 1) {
          void api
            .checkin(curr.habitId, date, {
              note: `Completed via ${Math.round(curr.totalSeconds / 60)}m focus timer`,
            })
            .then(() => {
              toast.show(`"${curr.habitName}" complete!`, 'success');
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
  const totalSavedActivities = habits.data?.habits.length ?? all.length;
  const todo = all.filter((h) => h.status === 'pending' || h.status === 'partial');
  const done = all.filter((h) => h.status === 'completed');
  const frozen = all.filter((h) => h.status === 'frozen');
  const bestActiveStreak = (habits.data?.habits ?? []).reduce(
    (max, h) => Math.max(max, h.stats?.currentStreak ?? 0),
    0,
  );
  const momentumPct =
    all.length === 0
      ? 20
      : Math.min(100, 20 + Math.round(((done.length + frozen.length) / all.length) * 80));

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
    try {
      await api.checkin(timer.habitId, date, { note: 'Completed focus session' });
      toast.show(`"${timer.habitName}" complete!`, 'success');
      setTimer(null);
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  };

  const toggle = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setProblem(null);

    const currentlyChecked = habit.status === 'completed' || habit.status === 'frozen';
    const nextChecked = !currentlyChecked;
    const prevToday = today.data;
    const prevHabits = habits.data;

    // Rule 4 (Fix 03 · Taps): Update UI immediately on tap, sync in background.
    if (nextChecked) {
      triggerHaptic('tap');
      setCelebratingId(habit.id);
      window.setTimeout(
        () => setCelebratingId((curr) => (curr === habit.id ? null : curr)),
        900,
      );
    } else if (celebratingId === habit.id) {
      setCelebratingId(null);
    }

    today.update((curr) => {
      if (!curr) return curr;
      const nextHabits = curr.habits.map((h) =>
        h.id === habit.id
          ? {
              ...h,
              completed: nextChecked,
              status: nextChecked ? ('completed' as const) : ('pending' as const),
            }
          : h,
      );
      const completedCount = nextHabits.filter((h) => h.status === 'completed').length;
      const remainingCount = nextHabits.filter(
        (h) => h.status === 'pending' || h.status === 'partial',
      ).length;
      return {
        ...curr,
        habits: nextHabits,
        summary: { ...curr.summary, completed: completedCount, remaining: remainingCount },
      };
    });

    if (date === realToday) {
      habits.update((curr) => {
        if (!curr) return curr;
        return {
          ...curr,
          habits: curr.habits.map((h) => {
            if (h.id !== habit.id) return h;
            const delta = nextChecked ? 1 : -1;
            const nextStreak = Math.max(0, h.stats.currentStreak + delta);
            return {
              ...h,
              stats: {
                ...h.stats,
                completedToday: nextChecked,
                currentStreak: nextStreak,
                longestStreak: Math.max(h.stats.longestStreak, nextStreak),
                totalCheckins: Math.max(0, h.stats.totalCheckins + delta),
              },
            };
          }),
        };
      });
    }

    setPending((current) => [...current, habit.id]);
    try {
      if (currentlyChecked) {
        await api.uncheck(habit.id, date);
      } else {
        const checked = await api.checkin(habit.id, date);
        if (checked.tokenReward && checked.tokenReward.tokensAwarded > 0) {
          const r = checked.tokenReward;
          const milestoneTxt =
            r.unlockedMilestones.length > 0 ? ` · ${r.unlockedMilestones[0]}` : '';
          toast.show(
            `+${r.tokensAwarded} ${r.metal.toUpperCase()} Token${r.tokensAwarded === 1 ? '' : 's'} (+${r.xpAwarded} XP)${milestoneTxt}`,
            'success',
          );
        }
      }
      invalidate();
    } catch (err) {
      // Roll back optimistic state if background sync fails.
      today.update(() => prevToday);
      habits.update(() => prevHabits);
      setCelebratingId(null);
      setProblem(errorMessage(err));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
    }
  };

  const markMinimum = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setProblem(null);

    const prevToday = today.data;
    triggerHaptic('tap');
    setCelebratingId(habit.id);
    window.setTimeout(
      () => setCelebratingId((curr) => (curr === habit.id ? null : curr)),
      900,
    );

    today.update((curr) => {
      if (!curr) return curr;
      const nextHabits = curr.habits.map((h) =>
        h.id === habit.id
          ? {
              ...h,
              completed: true,
              isMinimum: true,
              status: 'completed' as const,
            }
          : h,
      );
      const completedCount = nextHabits.filter((h) => h.status === 'completed').length;
      const remainingCount = nextHabits.filter(
        (h) => h.status === 'pending' || h.status === 'partial',
      ).length;
      return {
        ...curr,
        habits: nextHabits,
        summary: { ...curr.summary, completed: completedCount, remaining: remainingCount },
      };
    });

    setPending((current) => [...current, habit.id]);
    try {
      await api.checkin(habit.id, date, {
        isMinimum: true,
        note: habit.minimumLabel ?? 'Minimum version',
      });
      toast.show(`Minimum logged for "${habit.name}"`, 'success');
      invalidate();
    } catch (err) {
      today.update(() => prevToday);
      setCelebratingId(null);
      setProblem(errorMessage(err));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
    }
  };

  const savePartialProgress = async () => {
    if (!progressModalHabit) return;
    const val = Number(progressDraft);
    if (Number.isNaN(val) || val < 0) return;

    const targetHabit = progressModalHabit;
    const rounded = Math.round(val);
    const reachedTarget = Boolean(targetHabit.targetValue && rounded >= targetHabit.targetValue);
    const prevToday = today.data;

    // Update UI immediately and close modal; sync in background.
    setProgressModalHabit(null);
    today.update((curr) => {
      if (!curr) return curr;
      const nextHabits = curr.habits.map((h) =>
        h.id === targetHabit.id
          ? {
              ...h,
              progressValue: rounded,
              completed: reachedTarget,
              status: reachedTarget ? ('completed' as const) : ('partial' as const),
            }
          : h,
      );
      return { ...curr, habits: nextHabits };
    });

    setSavingProgress(true);
    try {
      await api.checkin(targetHabit.id, date, { progressValue: rounded });
      toast.show('Progress saved', 'success');
      invalidate();
    } catch (err) {
      today.update(() => prevToday);
      toast.show(errorMessage(err), 'error');
    } finally {
      setSavingProgress(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Clean Activities Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Activities
          </h1>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {selectedDate === realToday ? formatLongDate(date) : `Viewing ${formatLongDate(date)}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedDate !== realToday && (
            <Button size="sm" variant="secondary" onClick={() => setSelectedDate(realToday)}>
              Today
            </Button>
          )}
          <button
            type="button"
            onClick={() => setShowWeekPicker((v) => !v)}
            aria-expanded={showWeekPicker || selectedDate !== realToday}
            aria-label="Toggle week selector"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/15 dark:bg-[#16161a] dark:text-zinc-300 dark:hover:text-white"
          >
            <Calendar className="h-4 w-4" aria-hidden />
          </button>
          <Link to="/habits/new" className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" aria-hidden />
            Add activity
          </Link>
        </div>
      </div>

      {/* Expandable 7-Day Date Selector */}
      {(showWeekPicker || selectedDate !== realToday) && (
        <nav
          aria-label="Week schedule selector"
          className="grid grid-cols-7 divide-x divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-[#16161a]"
        >
          {weekDays.map((dayStr) => {
            const d = toDate(dayStr);
            const weekdayLabel = WEEKDAYS[d.getDay()].slice(0, 1);
            const dayNum = d.getDate();
            const isSelected = dayStr === date;
            const isToday = dayStr === realToday;
            const isFuture = dayStr > realToday;

            return (
              <button
                key={dayStr}
                type="button"
                disabled={isFuture}
                onClick={() => setSelectedDate(dayStr)}
                aria-current={isSelected ? 'date' : undefined}
                aria-label={`${formatShortDate(dayStr)}${isToday ? ' (Today)' : ''}`}
                className={cx(
                  'flex flex-col items-center justify-center py-2.5 transition',
                  isSelected
                    ? 'bg-zinc-100 text-zinc-950 dark:bg-white/15 dark:text-white'
                    : isFuture
                      ? 'cursor-not-allowed text-zinc-400 opacity-45 dark:text-zinc-600'
                      : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200',
                )}
              >
                <span className="text-[9px] font-bold tracking-wider uppercase">{weekdayLabel}</span>
                <span
                  className={cx(
                    'mt-0.5 text-xs font-bold tabular-nums',
                    isSelected
                      ? 'text-zinc-950 dark:text-white'
                      : isToday
                        ? 'text-zinc-900 underline underline-offset-2 dark:text-white'
                        : 'text-zinc-600 dark:text-zinc-300',
                  )}
                >
                  {dayNum}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Active Focus Countdown Timer (only appears when user starts a timer) */}
      {timer && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-white/15 dark:bg-[#16161a]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#151717] text-white dark:bg-white dark:text-black">
                <Timer className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                  Focus session
                </p>
                <p className="font-semibold text-zinc-950 dark:text-white">{timer.habitName}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-2xl font-bold tracking-tight text-zinc-950 tabular-nums dark:text-white">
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
                  Complete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setTimer(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10" aria-hidden>
            <div
              className="h-full rounded-full bg-[#151717] transition-all duration-1000 dark:bg-white"
              style={{
                width: `${Math.round(((timer.totalSeconds - timer.remainingSeconds) / Math.max(1, timer.totalSeconds)) * 100)}%`,
              }}
            />
          </div>
        </section>
      )}

      {today.error && (
        <Alert tone="error" title="Could not load your activities">
          <p>{today.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={today.refresh}>
            Try again
          </Button>
        </Alert>
      )}

      {today.loading && !today.data ? (
        showTodaySkeleton ? (
          <FeedSkeleton rows={4} />
        ) : null
      ) : all.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={totalSavedActivities === 0 ? 'Add activities' : 'No activities scheduled today'}
          description={
            totalSavedActivities === 0
              ? 'Your home is ready. Add your first daily activity or let the floating Dove bubble help set your day.'
              : 'Add a new activity for today, or tap the Dove bubble to plan your next step.'
          }
          action={
            <Link to="/habits/new" className="btn btn-primary">
              <Plus className="h-4 w-4" aria-hidden />
              Add activities
            </Link>
          }
        />
      ) : (
        <>
          {/* Clean Segmented Filter */}
          <div
            role="tablist"
            aria-label="Filter activities"
            className="grid grid-cols-3 gap-1 rounded-2xl border-[1.5px] border-zinc-200 bg-white p-1.5 dark:border-white/[0.14] dark:bg-[#16161a]"
          >
            {(
              [
                { id: 'all', label: `All (${all.length})` },
                { id: 'pending', label: `Pending (${todo.length})` },
                { id: 'completed', label: `Done (${done.length + frozen.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={feedTab === tab.id}
                onClick={() => setFeedTab(tab.id)}
                className={cx(
                  'min-h-[44px] rounded-xl py-2.5 text-sm font-semibold transition',
                  feedTab === tab.id
                    ? 'bg-[#151717] text-white shadow-2xs dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {problem && <Alert tone="error">{problem}</Alert>}

          {/* Goal Gradient + Loss Aversion Momentum Strip */}
          {todo.length > 0 && (
            <div className="rounded-2xl border-[1.5px] border-zinc-200 bg-white px-4 py-3.5 dark:border-white/[0.14] dark:bg-[#121217]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Flame className="h-4.5 w-4.5 shrink-0 text-zinc-900 dark:text-white" aria-hidden />
                  <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                    {bestActiveStreak > 0
                      ? `Protect your ${bestActiveStreak}-day streak — ${todo.length} left today`
                      : `Daily plan ready (${momentumPct}% momentum) — finish 1 activity to lock it in`}
                  </p>
                </div>
                <span className="rounded-full border border-zinc-300 bg-zinc-100 px-3 py-1 text-xs font-bold text-zinc-900 tabular-nums dark:border-white/20 dark:bg-white/10 dark:text-white">
                  {momentumPct}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-[#151717] transition-all duration-300 dark:bg-white"
                  style={{ width: `${momentumPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Pending Activities */}
          {feedTab !== 'completed' &&
            todo.length > 0 &&
            SECTION_META.map((section) => {
              const items = todo.filter((h) => h.effectiveSection === section.id);
              if (items.length === 0) return null;
              return (
                <section key={section.id}>
                  <h2 className="mb-2.5 text-xs font-bold tracking-wider text-zinc-500 uppercase">
                    {section.label}
                  </h2>
                  <ul className="space-y-2.5">
                    {items.map((habit) => (
                      <ActivityRow
                        key={habit.id}
                        habit={habit}
                        streak={statsById.get(habit.id)}
                        weekStartsOn={user.weekStartsOn}
                        pending={pending.includes(habit.id)}
                        celebrating={celebratingId === habit.id}
                        onToggle={() => void toggle(habit)}
                        onMinimum={() => void markMinimum(habit)}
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

          {feedTab === 'pending' && todo.length === 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-6 text-center text-sm text-zinc-500 dark:border-white/[0.08] dark:bg-[#16161a] dark:text-zinc-400">
              All scheduled activities for today are complete!
            </div>
          )}

          {/* Completed Activities */}
          {feedTab !== 'pending' && (done.length > 0 || frozen.length > 0) && (
            <section>
              <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
                Completed
              </h2>
              <ul className="space-y-2.5">
                {[...done, ...frozen].map((habit) => (
                  <ActivityRow
                    key={habit.id}
                    habit={habit}
                    streak={statsById.get(habit.id)}
                    weekStartsOn={user.weekStartsOn}
                    pending={pending.includes(habit.id)}
                    celebrating={celebratingId === habit.id}
                    onToggle={() => void toggle(habit)}
                    onMinimum={() => void markMinimum(habit)}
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

          {feedTab === 'completed' && done.length === 0 && frozen.length === 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-6 text-center text-sm text-zinc-500 dark:border-white/[0.08] dark:bg-[#16161a] dark:text-zinc-400">
              No completed activities yet today — tap a checkmark when you finish one.
            </div>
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
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Goal: {progressModalHabit.targetValue} {progressModalHabit.targetUnit ?? 'units'}.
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
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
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
    </div>
  );
}
