import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  CalendarPlus,
  Dumbbell,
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
  TrendingUp,
} from 'lucide-react';
import { AiInsightsChartPanel } from '../components/ExecutiveAnalytics';
import { HabitIcon } from '../components/HabitIcon';
import { HomescreenSummaryCard } from '../components/HomescreenSummaryCard';
import { WorkoutPlayer } from '../components/WorkoutPlayer';
import {
  Alert,
  Button,
  CheckButton,
  EmptyState,
  Modal,
  Skeleton,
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
  formatDuration,
  formatLongDate,
  formatShortDate,
  formatTimeBlock,
  googleCalendarUrl,
  startOfWeek,
  toDate,
  todayIn,
} from '../lib/dates';
import {
  XP_PER_HABIT,
  buildSevenDaySeries,
  computeConsistencyScore,
  computeLevel,
  computeTopStreak,
  computeTotalXp,
  getExecutiveInsight,
  triggerHaptic,
} from '../lib/gamification';
import { useAsync } from '../lib/hooks';
import { getTierEntitlements } from '../lib/subscriptions';
import type { Checkin, TimeOfDay, TodayHabit, WorkoutDay } from '../lib/types';
import { getTodayWorkoutDayIndex } from '../lib/workoutCatalog';

const SECTION_META: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'anytime', label: 'Anytime' },
];

const ENERGY_LABELS: Record<string, string> = {
  deep: 'Deep',
  medium: 'Steady',
  low: 'Light',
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
  celebrating,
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
  celebrating?: boolean;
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
  const hasLongDescription = Boolean(habit.description && habit.description.length > 120);
  const targetRatio =
    habit.targetValue && habit.progressValue !== null
      ? Math.min(1, habit.progressValue / habit.targetValue)
      : 0;

  const statusMeta = isDone
    ? {
        dot: 'bg-emerald-400',
        pill: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
        label: habit.isMinimum ? 'MIN' : 'DONE',
      }
    : isFrozen
      ? {
          dot: 'bg-sky-400',
          pill: 'border-sky-400/30 bg-sky-500/10 text-sky-300',
          label: 'FROZEN',
        }
      : isPartial
        ? {
            dot: 'bg-[#7c87f7]',
            pill: 'border-[#5E6AD2]/40 bg-[#5E6AD2]/15 text-[#a9b2ff]',
            label: 'PARTIAL',
          }
        : {
            dot: 'bg-zinc-500',
            pill: 'border-white/[0.12] bg-white/[0.03] text-zinc-400',
            label: 'QUEUED',
          };

  return (
    <li
      className={cx(
        'relative rounded-[18px] border border-white/[0.06] bg-[#16161a] px-3.5 py-3 transition hover:border-white/[0.14] hover:bg-[#1a1a20]',
        isDone && 'border-emerald-500/20 bg-[#121a16]',
        celebrating && 'ring-1 ring-emerald-400/45',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Link to={`/habits/${habit.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative shrink-0">
            <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} size="md" />
            <span
              className={cx(
                'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#16161a]',
                statusMeta.dot,
              )}
              aria-hidden
            />
          </div>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span
                className={cx(
                  'truncate text-[14px] font-semibold tracking-tight',
                  isDone ? 'text-zinc-400 line-through' : 'text-white',
                )}
              >
                {habit.name}
              </span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-zinc-400">
              <span className="truncate">{timeBlock ?? describeSchedule(habit.schedule, weekStartsOn)}</span>
              {habit.energyLevel && (
                <span className="text-zinc-500">· {ENERGY_LABELS[habit.energyLevel]}</span>
              )}
              {streak && streak.currentStreak > 0 && (
                <span className="font-semibold text-amber-300 tabular-nums">
                  · {streak.currentStreak}d
                </span>
              )}
              {habit.stackedAfterHabitName && (
                <span className="inline-flex items-center gap-0.5 text-zinc-500">
                  <Link2 className="h-2.5 w-2.5" aria-hidden />
                  {habit.stackedAfterHabitName}
                </span>
              )}
            </span>
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden text-right sm:block">
            <p
              className={cx(
                'text-xs font-semibold tabular-nums',
                isDone ? 'text-emerald-400' : 'text-zinc-200',
              )}
            >
              {isDone
                ? `+${XP_PER_HABIT} XP`
                : habit.targetValue
                  ? `${habit.progressValue ?? 0}/${habit.targetValue} ${habit.targetUnit ?? ''}`
                  : habit.durationMinutes
                    ? `${habit.durationMinutes}m`
                    : statusMeta.label}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-zinc-500 underline decoration-zinc-700 underline-offset-2 capitalize">
              {habit.effectiveSection}
            </p>
          </div>
          {!isDone && !isFrozen && (
            <>
              <button
                type="button"
                onClick={onStartTimer}
                title={`Start ${habit.durationMinutes ?? 25}-minute focus timer`}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:border-white/25 hover:text-white"
                aria-label={`Start focus timer for ${habit.name}`}
              >
                <Timer className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={onFreeze}
                disabled={pending}
                title="Freeze streak for today"
                className="hidden h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:border-white/25 hover:text-white sm:flex"
                aria-label={`Freeze streak for ${habit.name}`}
              >
                <Snowflake className="h-3.5 w-3.5" aria-hidden />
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
                className="hidden h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:border-white/25 hover:text-white md:flex"
                aria-label={`Add ${habit.name} to Google Calendar`}
              >
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden />
              </a>
            </>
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
            'mt-1.5 pl-4.5 text-[11px] leading-relaxed text-zinc-500',
            !showFullPlan && 'line-clamp-1',
          )}
        >
          {habit.description}
        </p>
      )}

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
  const realToday = todayIn(user.timezone);
  const [selectedDate, setSelectedDate] = useState<string>(realToday);

  const today = useAsync(
    (signal) => api.today(signal, selectedDate === realToday ? undefined : selectedDate),
    [version, selectedDate, realToday],
  );
  const habits = useAsync((signal) => api.habits(false, signal), [version]);
  const workoutPlanQuery = useAsync((signal) => api.workoutPlan(signal), [version]);
  const [activeWorkoutSession, setActiveWorkoutSession] = useState<{
    planId: string | null;
    day: WorkoutDay;
  } | null>(null);

  const habitIdsKey = (habits.data?.habits ?? []).map((h) => h.id).join(',');
  const checkinsHistory = useAsync(
    async (signal) => {
      const list = habits.data?.habits ?? [];
      if (list.length === 0) return new Map<string, Checkin[]>();
      const from = addDays(realToday, -6);
      const entries = await Promise.all(
        list.map(async (h) => {
          const res = await api.checkins(h.id, from, realToday, signal);
          return [h.id, res.checkins] as const;
        }),
      );
      return new Map(entries);
    },
    [habitIdsKey, version, realToday],
  );

  const [pending, setPending] = useState<string[]>([]);
  const [celebratingId, setCelebratingId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busyDayMode, setBusyDayMode] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [feedTab, setFeedTab] = useState<'all' | 'pending' | 'completed'>('all');
  const [showWeekPicker, setShowWeekPicker] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);

  const [progressModalHabit, setProgressModalHabit] = useState<TodayHabit | null>(null);
  const [progressDraft, setProgressDraft] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);

  const [timer, setTimer] = useState<FocusTimerState | null>(null);

  const date = today.data?.date ?? selectedDate;
  const weekDays = useMemo(() => {
    const start = startOfWeek(realToday, user.weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [realToday, user.weekStartsOn]);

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
              toast.show(`Focus session complete! "${curr.habitName}" done · +${XP_PER_HABIT} XP`, 'success');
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

  const habitList = habits.data?.habits ?? [];
  const topStreak = computeTopStreak(habitList, doneCount);
  const totalXp = computeTotalXp(habitList, doneCount, dueCount);
  const levelInfo = computeLevel(totalXp);

  const notifyXpGain = (habitName: string, extra?: string) => {
    const afterLevel = computeLevel(totalXp + XP_PER_HABIT);
    if (afterLevel.level > levelInfo.level) {
      triggerHaptic('celebrate');
      toast.show(
        `Level ${afterLevel.level} unlocked! (${afterLevel.title}) · +${XP_PER_HABIT} XP`,
        'success',
      );
    } else if (extra) {
      toast.show(`${extra} · +${XP_PER_HABIT} XP`, 'success');
    } else {
      toast.show(`"${habitName}" done · +${XP_PER_HABIT} XP`, 'success');
    }
  };

  const finishTimerNow = async () => {
    if (!timer) return;
    const { habitId, habitName } = timer;
    setTimer(null);
    try {
      await api.checkin(habitId, date, { note: 'Completed with focus timer' });
      notifyXpGain(habitName);
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  };

  const triggerCelebrate = (habitId: string, allJustCompleted: boolean) => {
    setCelebratingId(habitId);
    triggerHaptic(allJustCompleted ? 'celebrate' : 'tap');
    window.setTimeout(() => {
      setCelebratingId((curr) => (curr === habitId ? null : curr));
    }, 1200);
  };

  const toggle = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setProblem(null);
    setPending((current) => [...current, habit.id]);

    const currentlyChecked = habit.status === 'completed' || habit.status === 'frozen';
    try {
      if (currentlyChecked) {
        await api.uncheck(habit.id, date);
      } else {
        await api.checkin(habit.id, date);
        const willCompleteAll = dueCount > 0 && doneCount + 1 >= dueCount;
        triggerCelebrate(habit.id, willCompleteAll);
        notifyXpGain(habit.name, willCompleteAll ? `All tasks cleared` : undefined);
      }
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
      notifyXpGain(habit.name, `Streak kept alive with "${habit.minimumLabel}"`);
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

  const entitlements = getTierEntitlements(user.subscriptionTier);
  const availability = today.data?.availability;
  const conflicts = today.data?.conflicts ?? [];
  const missedSuggestions = today.data?.missedSuggestions ?? [];
  const busyBlocks = today.data?.busyBlocks ?? [];

  const consistencyScore = computeConsistencyScore(habitList, doneCount, dueCount);
  const sevenDaySeries = useMemo(
    () =>
      buildSevenDaySeries(
        habitList,
        checkinsHistory.data ?? new Map(),
        realToday,
        selectedDate === realToday ? doneCount : undefined,
        selectedDate === realToday ? dueCount : undefined,
      ),
    [habitList, checkinsHistory.data, realToday, selectedDate, doneCount, dueCount],
  );
  const executiveInsight = getExecutiveInsight(doneCount, dueCount, consistencyScore, topStreak);
  const workoutPlan = workoutPlanQuery.data?.plan ?? null;
  const selectedJsDay = toDate(date).getDay();
  const selectedWorkoutDayIdx = selectedJsDay === 0 ? 6 : selectedJsDay - 1;
  const todayWorkoutDay =
    workoutPlan?.schedule.find((d) => d.dayIndex === selectedWorkoutDayIdx) ??
    workoutPlan?.schedule[getTodayWorkoutDayIndex()] ??
    null;

  return (
    <div className="space-y-5">
      {/* 1.webp-inspired Welcome Back + Hero Momentum Wallet Card */}
      <HomescreenSummaryCard
        user={user}
        consistencyScore={consistencyScore}
        doneCount={doneCount}
        dueCount={dueCount}
        plannedMinutes={availability?.plannedMinutes ?? 0}
        streakDays={topStreak}
        level={levelInfo.level}
        onEditClick={
          all.some((h) => h.minimumLabel)
            ? () => setBusyDayMode((v) => !v)
            : undefined
        }
      />

      {/* Compact Utility Strip: Busy Day, Insights Chart, Today Reset */}
      <div className="flex flex-wrap items-center gap-2">
        {selectedDate !== realToday && (
          <button
            type="button"
            onClick={() => setSelectedDate(realToday)}
            className="inline-flex items-center gap-1 rounded-full border border-[#1d75ff]/40 bg-[#1d75ff]/15 px-3 py-1 text-[11px] font-semibold text-blue-300 transition hover:bg-[#1d75ff]/25"
          >
            Back to Today
          </button>
        )}
        {all.some((h) => h.minimumLabel) && (
          <button
            type="button"
            onClick={() => setBusyDayMode((v) => !v)}
            aria-pressed={busyDayMode}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition',
              busyDayMode
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-white/[0.1] bg-[#16161a] text-zinc-300 hover:border-white/25 hover:text-white',
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            {busyDayMode ? 'Busy day ON' : 'Busy day'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowAnalytics((v) => !v)}
          aria-pressed={showAnalytics}
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition',
            showAnalytics
              ? 'border-[#1d75ff]/40 bg-[#1d75ff]/15 text-blue-300'
              : 'border-white/[0.1] bg-[#16161a] text-zinc-300 hover:border-white/25 hover:text-white',
          )}
        >
          <TrendingUp className="h-3.5 w-3.5" aria-hidden />
          {showAnalytics ? 'Hide Insights' : '7d Insights'}
        </button>
      </div>

      {/* Personal Secretary Briefing Card */}
      {user.primaryMode === 'secretary' && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-white/[0.08] bg-[#16161a] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-400">
              <CalendarClock className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-[10px] font-bold tracking-wider text-sky-400 uppercase">
                Personal Secretary · Daily Briefing
              </p>
              <p className="text-sm font-semibold text-white">
                Awake {user.wakeTime ?? '06:30'} – {user.sleepTime ?? '22:30'} · {dueCount} scheduled
                tasks · {busyBlocks.length} calendar blocks
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {conflicts.length > 0
                  ? `${conflicts.length} schedule conflict${conflicts.length === 1 ? '' : 's'} flagged below — review or auto-reschedule.`
                  : 'Your schedule has zero time-block conflicts today.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/settings#schedule" className="btn btn-secondary btn-sm">
              Calendar &amp; Hours
            </Link>
            <Link to="/habits/new" className="btn btn-primary btn-sm">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Schedule Task
            </Link>
          </div>
        </section>
      )}

      {/* Expandable 7-Day Insights Chart */}
      {showAnalytics && (
        <AiInsightsChartPanel
          statusLabel={executiveInsight.statusLabel}
          headline={executiveInsight.headline}
          summary={executiveInsight.summary}
          series={sevenDaySeries}
        />
      )}

      {/* Habit Feed Header + Calendar Icon (1.webp style) */}
      <div className="flex items-center justify-between px-0.5 pt-1">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white">Habit Feed</h2>
          <p className="text-xs text-zinc-400">
            {selectedDate === realToday ? formatLongDate(date) : `Viewing ${formatLongDate(date)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowWeekPicker((v) => !v)}
          aria-expanded={showWeekPicker || selectedDate !== realToday}
          aria-label="Toggle 7-day date selector"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-[#3b82f6] transition hover:bg-white/[0.06]"
        >
          <Calendar className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Expandable 7-Day Date Bar */}
      {(showWeekPicker || selectedDate !== realToday) && (
        <nav
          aria-label="Week schedule selector"
          className="grid grid-cols-7 divide-x divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#16161a]"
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
                  'flex flex-col items-center justify-center py-2 transition',
                  isSelected
                    ? 'bg-[#1d75ff]/20 text-white'
                    : isFuture
                      ? 'cursor-not-allowed text-zinc-600 opacity-45'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200',
                )}
              >
                <span className="text-[9px] font-bold tracking-wider uppercase">{weekdayLabel}</span>
                <span
                  className={cx(
                    'mt-0.5 text-xs font-bold tabular-nums',
                    isSelected ? 'text-white' : isToday ? 'text-[#3b82f6]' : 'text-zinc-300',
                  )}
                >
                  {dayNum}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Segmented Pill Toggle (1.webp style: All / Pending / Completed) */}
      <div
        role="tablist"
        aria-label="Filter habit feed"
        className="grid grid-cols-3 rounded-full border border-white/[0.07] bg-[#16161a] p-1"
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
              'rounded-full py-2 text-xs font-semibold transition',
              feedTab === tab.id
                ? 'bg-[#2a2a31] text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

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
          {/* Capacity & Conflict Alerts (compact, non-redundant) */}
          {(availability?.overbooked || conflicts.length > 0) && (
            <section className="space-y-2">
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
          )}

          {problem && <Alert tone="error">{problem}</Alert>}

          {/* Sectioned Pending Habits */}
          {feedTab !== 'completed' &&
            todo.length > 0 &&
            SECTION_META.map((section) => {
              const items = todo.filter((h) => h.effectiveSection === section.id);
              if (items.length === 0) return null;
              return (
                <section key={section.id}>
                  <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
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
                        celebrating={celebratingId === habit.id}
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

          {feedTab === 'pending' && todo.length === 0 && (
            <div className="rounded-[18px] border border-white/[0.06] bg-[#16161a] px-4 py-6 text-center text-sm text-zinc-400">
              All scheduled habits for today are complete!
            </div>
          )}

          {/* Guided Workout Row inside feed */}
          {feedTab !== 'completed' && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-white/[0.06] bg-[#16161a] px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1d75ff]/15 text-[#3b82f6]">
                  <Dumbbell className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-white">
                    {todayWorkoutDay
                      ? todayWorkoutDay.isRestDay
                        ? 'Active Recovery & Mobility'
                        : todayWorkoutDay.focusTitle
                      : 'AI Workout Coach'}
                  </p>
                  <p className="truncate text-[11.5px] text-zinc-400">
                    {todayWorkoutDay
                      ? todayWorkoutDay.isRestDay
                        ? todayWorkoutDay.warmupTip
                        : `${todayWorkoutDay.dayLabel} · ${todayWorkoutDay.exercises.length} exercises`
                      : 'Draft a daily exercise schedule'}
                  </p>
                </div>
              </div>
              {todayWorkoutDay && !todayWorkoutDay.isRestDay ? (
                <Button
                  size="sm"
                  onClick={() =>
                    setActiveWorkoutSession({ planId: workoutPlan?.id ?? null, day: todayWorkoutDay })
                  }
                >
                  <Play className="h-3.5 w-3.5" aria-hidden />
                  Workout
                </Button>
              ) : (
                <Link to="/workouts" className="btn btn-secondary btn-sm">
                  <Dumbbell className="h-3.5 w-3.5" aria-hidden />
                  {todayWorkoutDay ? 'View Schedule' : 'Draft Plan'}
                </Link>
              )}
            </section>
          )}

          {/* Calendar Busy Events Today */}
          {feedTab !== 'completed' && busyBlocks.length > 0 && (
            <section>
              <h2 className="mb-2.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                Calendar events today
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {busyBlocks.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between rounded-[16px] border border-white/[0.06] bg-[#16161a] px-3.5 py-2.5 text-xs"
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
          {feedTab !== 'pending' && (done.length > 0 || frozen.length > 0) && (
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
                      celebrating={celebratingId === habit.id}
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

          {feedTab === 'completed' && done.length === 0 && frozen.length === 0 && (
            <div className="rounded-[18px] border border-white/[0.06] bg-[#16161a] px-4 py-6 text-center text-sm text-zinc-400">
              No completed habits yet today — tap a checkmark to log your first win.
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

      {activeWorkoutSession && (
        <WorkoutPlayer
          planId={activeWorkoutSession.planId}
          day={activeWorkoutSession.day}
          onClose={() => setActiveWorkoutSession(null)}
          onCompleted={() => invalidate()}
        />
      )}
    </div>
  );
}
