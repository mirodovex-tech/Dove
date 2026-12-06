import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  Clock,
  Flame,
  LayoutGrid,
  List,
  NotebookPen,
  Pencil,
  Trash2,
} from 'lucide-react';
import { HabitForm, toFormValues, type HabitFormValues } from '../components/HabitForm';
import { HabitIcon } from '../components/HabitIcon';
import { MinimalWeatherIcon, formatMinimalDayLabel } from '../components/MinimalHabitLog';
import { Alert, Button, CheckButton, HabitDetailSkeleton, Modal, ProgressRing, Skeleton, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api, errorMessage } from '../lib/api';
import {
  WEEKDAYS,
  addDays,
  countUnit,
  describeSchedule,
  describeStreak,
  formatLongDate,
  formatRelativeDate,
  formatShortDate,
  orderedWeekdays,
  percent,
  startOfWeek,
  todayIn,
} from '../lib/dates';
import { useAsync, useDelayedLoading } from '../lib/hooks';
import { XP_PER_HABIT, addStoredBonusXp, triggerHaptic } from '../lib/gamification';
import type { Checkin } from '../lib/types';

const WEEKS = 12;

function Stat({
  label,
  value,
  hint,
  flame,
}: {
  label: string;
  value: string;
  hint?: string;
  flame?: boolean;
}) {
  return (
    <div className="card-tactile px-3 py-3 text-center">
      <p className="text-[11px] text-zinc-400">{label}</p>
      <p className="mt-0.5 inline-flex items-center justify-center gap-1 text-lg font-semibold text-white">
        {flame && <Flame className="h-4 w-4 fill-white text-white flame-flicker" aria-hidden />}
        {value}
      </p>
      {hint && <p className="text-[11px] text-zinc-500">{hint}</p>}
    </div>
  );
}

export default function HabitDetailPage() {
  const { habitId = '' } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const { version, invalidate } = useData();
  const today = todayIn(user.timezone);
  // Exactly WEEKS weeks, ending with the current one.
  const gridEnd = addDays(startOfWeek(today, user.weekStartsOn), 6);
  const gridStart = addDays(gridEnd, -(WEEKS * 7 - 1));

  const habit = useAsync((signal) => api.habit(habitId, 30, signal), [habitId, version]);
  const allHabits = useAsync((signal) => api.habits(false, signal), [version]);
  const checkins = useAsync((signal) => api.checkins(habitId, gridStart, today, signal), [
    habitId,
    gridStart,
    today,
    version,
  ]);
  const showDetailSkeleton = useDelayedLoading(habit.loading && !habit.data, 350);

  const [pendingDate, setPendingDate] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [detailView, setDetailView] = useState<'minimal' | 'grid'>('minimal');
  const [minimalDrawerOpen, setMinimalDrawerOpen] = useState(false);

  const checkinByDate = new Map(checkins.data?.checkins.map((c) => [c.date, c]));
  const doneDates = new Set(
    checkins.data?.checkins
      .filter((c) => c.status === 'completed' || c.status === 'frozen')
      .map((c) => c.date),
  );
  const days = Array.from({ length: WEEKS * 7 }, (_, index) => addDays(gridStart, index));
  const weekLabels = Array.from({ length: WEEKS }, (_, week) => {
    const first = addDays(gridStart, week * 7);
    const month = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1).toLocaleDateString(
      undefined,
      { month: 'short' },
    );
    const previous =
      week === 0 ? null : addDays(gridStart, (week - 1) * 7).slice(5, 7);
    return previous === first.slice(5, 7) ? '' : month;
  });

  const toggleDay = async (date: string) => {
    if (pendingDate) return;
    const wasDone = doneDates.has(date);
    const prevCheckins = checkins.data;
    const prevHabit = habit.data;

    // Rule 4 (Fix 03 · Taps): Update UI immediately on tap, sync in background.
    if (!wasDone) {
      addStoredBonusXp(XP_PER_HABIT);
      triggerHaptic('tap');
      toast.show(`+${XP_PER_HABIT} XP · Check-in logged!`, 'success');
    }

    checkins.update((curr) => {
      if (!curr) return curr;
      if (wasDone) {
        return {
          ...curr,
          checkins: curr.checkins.filter((c) => c.date !== date),
          total: Math.max(0, curr.total - 1),
        };
      }
      const nowIso = new Date().toISOString();
      const optimistic: Checkin = {
        id: `optimistic-${date}`,
        habitId,
        date,
        note: null,
        progressValue: null,
        isMinimum: false,
        status: 'completed',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return {
        ...curr,
        checkins: [optimistic, ...curr.checkins],
        total: curr.total + 1,
      };
    });

    habit.update((curr) => {
      if (!curr) return curr;
      const delta = wasDone ? -1 : 1;
      const isToday = date === today;
      const nextStreak = isToday ? Math.max(0, curr.stats.currentStreak + delta) : curr.stats.currentStreak;
      return {
        ...curr,
        stats: {
          ...curr.stats,
          completedToday: isToday ? !wasDone : curr.stats.completedToday,
          currentStreak: nextStreak,
          longestStreak: Math.max(curr.stats.longestStreak, nextStreak),
          totalCheckins: Math.max(0, curr.stats.totalCheckins + delta),
        },
      };
    });

    setPendingDate(date);
    try {
      if (wasDone) {
        await api.uncheck(habitId, date);
      } else {
        await api.checkin(habitId, date);
      }
      invalidate();
    } catch (error) {
      checkins.update(() => prevCheckins);
      habit.update(() => prevHabit);
      toast.show(errorMessage(error), 'error');
    } finally {
      setPendingDate(null);
    }
  };

  const saveNote = async (date: string) => {
    setSavingNote(true);
    try {
      await api.checkin(habitId, date, noteDraft.trim() || null);
      setEditingNote(null);
      toast.show('Note saved', 'success');
      invalidate();
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const updateHabit = async (values: HabitFormValues) => {
    setSaving(true);
    setFormError(null);
    try {
      await api.updateHabit(habitId, values);
      setEditOpen(false);
      toast.show('Habit updated', 'success');
      invalidate();
    } catch (error) {
      setFormError(error as ApiError);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchived = async () => {
    if (!habit.data) return;
    try {
      await api.updateHabit(habitId, { archived: !habit.data.archived });
      toast.show(habit.data.archived ? 'Habit restored' : 'Habit archived', 'success');
      invalidate();
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  };

  const deleteHabit = async () => {
    setSaving(true);
    try {
      await api.deleteHabit(habitId);
      invalidate();
      toast.show('Habit deleted', 'success');
      navigate('/habits', { replace: true });
    } catch (error) {
      toast.show(errorMessage(error), 'error');
      setSaving(false);
    }
  };

  if (habit.loading && !habit.data) return showDetailSkeleton ? <HabitDetailSkeleton /> : null;

  if (habit.error || !habit.data) {
    return (
      <div className="space-y-4">
        <Link to="/habits" className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-white">
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Habits
        </Link>
        <Alert tone="error" title="Habit not available">
          {habit.error?.message ?? 'This habit could not be found.'}
        </Alert>
      </div>
    );
  }

  const data = habit.data;
  const { stats } = data;
  const recent: Checkin[] = checkins.data?.checkins.slice(0, 8) ?? [];
  const minimalDates = Array.from({ length: 21 }, (_, idx) => addDays(today, -idx));

  const formatDayMetric = (ci: Checkin | undefined): string => {
    if (!ci) return '—';
    if (ci.status === 'frozen') return 'frozen';
    if (ci.progressValue !== null && data.targetUnit) {
      return `${ci.progressValue.toFixed(2)} ${data.targetUnit.toLowerCase()}`;
    }
    if (data.targetValue && data.targetUnit) {
      return `${data.targetValue.toFixed(2)} ${data.targetUnit.toLowerCase()}`;
    }
    if (data.durationMinutes) return `${data.durationMinutes} min`;
    return ci.isMinimum ? 'min done' : '1.00 done';
  };

  return (
    <div className="space-y-6">
      {detailView === 'minimal' ? (
        <div className="mx-auto max-w-xl">
          <div className="rounded-[28px] border border-zinc-200/80 bg-[#fafafa] px-5 py-5 text-zinc-900 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.45)] sm:px-7 sm:py-6">
            {/* 2.webp Minimal Header */}
            <div className="flex items-center justify-between">
              <Link
                to="/habits"
                aria-label="Back to habits"
                className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-800"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden />
              </Link>

              <button
                type="button"
                onClick={() => setMinimalDrawerOpen((v) => !v)}
                aria-expanded={minimalDrawerOpen}
                aria-label="Show habit summary and actions"
                className="flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs text-zinc-400 transition hover:bg-zinc-200/50 hover:text-zinc-700"
              >
                <span className="truncate max-w-[160px] lowercase">{data.name.toLowerCase()}</span>
                <ChevronDown
                  className={cx('h-3.5 w-3.5 transition-transform', minimalDrawerOpen && 'rotate-180')}
                  strokeWidth={1.6}
                  aria-hidden
                />
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDetailView('grid')}
                  title="Switch to 12-week grid"
                  aria-label="Switch to 12-week grid"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-800"
                >
                  <LayoutGrid className="h-4 w-4" strokeWidth={1.6} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  title="Edit hobby or habit"
                  aria-label="Edit hobby or habit"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-800"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden />
                </button>
              </div>
            </div>

            {minimalDrawerOpen && (
              <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 pb-3 font-mono text-xs text-zinc-500">
                <span className="tabular-nums">
                  streak {describeStreak(stats.currentStreak, stats.streakUnit).toLowerCase()} · best{' '}
                  {countUnit(stats.longestStreak, stats.streakUnit).toLowerCase()} · {percent(stats.range.rate)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleArchived()}
                    className="rounded-full px-2 py-0.5 hover:bg-zinc-200/70"
                  >
                    {data.archived ? 'restore' : 'archive'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="rounded-full px-2 py-0.5 text-zinc-900 hover:bg-zinc-200/70"
                  >
                    delete
                  </button>
                </div>
              </div>
            )}

            {checkins.error ? (
              <div className="mt-4 rounded-2xl border border-zinc-300 bg-zinc-100 p-3 text-xs text-zinc-900">
                {checkins.error.message}
              </div>
            ) : checkins.loading && !checkins.data ? (
              <div className="mt-6 space-y-5">
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-zinc-200/45">
                {minimalDates.map((d, idx) => {
                  const ci = checkinByDate.get(d);
                  const isDone = ci?.status === 'completed' || ci?.status === 'frozen';
                  return (
                    <li key={d}>
                      <button
                        type="button"
                        disabled={pendingDate !== null}
                        onClick={() => void toggleDay(d)}
                        className={cx(
                          'flex w-full items-center justify-between gap-4 py-3.5 text-left transition hover:opacity-75',
                          pendingDate === d && 'opacity-50',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-5">
                          <MinimalWeatherIcon
                            seed={idx}
                            timeOfDay={data.timeOfDay}
                            active={isDone}
                          />
                          <span
                            className={cx(
                              'truncate font-mono text-[15px] tracking-tight lowercase',
                              isDone ? 'text-zinc-800' : 'text-zinc-400',
                            )}
                          >
                            {formatMinimalDayLabel(d, today)}
                          </span>
                        </div>
                        <span
                          className={cx(
                            'shrink-0 font-mono text-[15px] font-medium tabular-nums',
                            isDone ? 'text-zinc-900' : 'text-zinc-300',
                          )}
                        >
                          {formatDayMetric(ci)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/habits"
              className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
              Habits
            </Link>
            <Button variant="secondary" size="sm" onClick={() => setDetailView('minimal')}>
              <List className="h-3.5 w-3.5" aria-hidden />
              Minimal log
            </Button>
          </div>

          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              <ProgressRing
                value={Math.max(0, Math.min(1, stats.range.rate))}
                size={60}
                stroke={4}
                tone={stats.completedToday ? 'emerald' : 'indigo'}
                showText={false}
              >
                <HabitIcon icon={data.icon} color={data.color} name={data.name} size="lg" />
              </ProgressRing>
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight text-white">{data.name}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400">
                  <span>{describeSchedule(data.schedule, user.weekStartsOn)}</span>
                  {data.startTime && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden />
                      {data.startTime}
                      {data.durationMinutes ? ` (${data.durationMinutes}m)` : ''}
                    </span>
                  )}
                  {!data.startTime && data.durationMinutes && <span>{data.durationMinutes}m</span>}
                  {data.timeOfDay && <span className="capitalize">{data.timeOfDay}</span>}
                  {data.energyLevel && (
                    <span className="chip border border-white/10 bg-white/[0.05] text-zinc-200 capitalize">
                      {data.energyLevel} focus
                    </span>
                  )}
                  {data.targetValue && (
                    <span className="chip border border-white/20 bg-white/10 text-zinc-200">
                      Target: {data.targetValue} {data.targetUnit ?? ''}
                    </span>
                  )}
                  {data.minimumLabel && (
                    <span className="chip border border-white/20 bg-white/[0.06] text-zinc-200">
                      Min: {data.minimumLabel}
                    </span>
                  )}
                  {(data.startDate || data.endDate) && (
                    <span>
                      Sprint: {data.startDate ?? '…'} → {data.endDate ?? 'ongoing'}
                    </span>
                  )}
                  {data.reminderTime && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden />
                      Reminder {data.reminderTime}
                    </span>
                  )}
                  {data.archived && (
                    <span className="chip border border-white/10 bg-white/[0.05] text-zinc-400">Archived</span>
                  )}
                </p>
                {data.description && (
                  <p className="mt-2 max-w-prose text-sm text-zinc-400">{data.description}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <CheckButton
                checked={stats.completedToday}
                onToggle={() => void toggleDay(today)}
                disabled={pendingDate !== null}
                celebrating={stats.completedToday}
                label={stats.completedToday ? `Undo today for ${data.name}` : `Complete ${data.name} today`}
              />
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" aria-hidden />
                Edit
              </Button>
          <Button variant="secondary" size="sm" onClick={() => void toggleArchived()}>
            {data.archived ? (
              <>
                <ArchiveRestore className="h-4 w-4" aria-hidden />
                Restore
              </>
            ) : (
              <>
                <Archive className="h-4 w-4" aria-hidden />
                Archive
              </>
            )}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(true)} aria-label="Delete habit">
            <Trash2 className="h-4 w-4 text-zinc-300" aria-hidden />
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Current streak"
          value={describeStreak(stats.currentStreak, stats.streakUnit)}
          flame={stats.currentStreak > 0}
        />
        <Stat label="Longest streak" value={countUnit(stats.longestStreak, stats.streakUnit)} />
        <Stat
          label={`Last ${stats.range.days} days`}
          value={percent(stats.range.rate)}
          hint={`${stats.range.completed} of ${stats.range.scheduled} scheduled`}
        />
        <Stat label="Check-ins" value={String(stats.totalCheckins)} hint="all time" />
      </section>

      <section className="card-tactile p-4 sm:p-5">
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Last {WEEKS} weeks</h2>
          <p className="text-xs text-zinc-400">Tap a day to mark or unmark it</p>
        </div>

        {checkins.error ? (
          <Alert tone="error">{checkins.error.message}</Alert>
        ) : checkins.loading && !checkins.data ? (
          <Skeleton className="h-44" />
        ) : (
          <div className="flex gap-2">
            <div className="grid grid-rows-7 gap-1.5 pr-1 text-[11px] text-zinc-500">
              {orderedWeekdays(user.weekStartsOn).map((day) => (
                <span key={day} className="flex h-6 items-center">
                  {WEEKDAYS[day]}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1 grid grid-cols-12 gap-1.5 text-[11px] text-zinc-500">
                {weekLabels.map((label, index) => (
                  <span key={index} className="truncate">
                    {label}
                  </span>
                ))}
              </div>
              <div className="grid grid-flow-col grid-rows-7 gap-1.5">
                {days.map((date) => {
                  const ci = checkinByDate.get(date);
                  const done = ci?.status === 'completed';
                  const isFrozen = ci?.status === 'frozen';
                  const isPartial = ci?.status === 'partial';
                  const future = date > today;
                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={future || pendingDate !== null}
                      onClick={() => void toggleDay(date)}
                      aria-pressed={done || isFrozen}
                      aria-label={`${formatLongDate(date)}: ${ci?.status ?? 'not done'}`}
                      title={`${formatLongDate(date)}${isFrozen ? ' (Frozen)' : isPartial ? ' (Partial)' : ''}`}
                      className={cx(
                        'h-6 rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white',
                        done
                          ? 'bg-[#151717] hover:opacity-85 dark:bg-white'
                          : isFrozen
                            ? 'bg-zinc-500 hover:opacity-85 dark:bg-zinc-400'
                            : isPartial
                              ? 'bg-zinc-300 hover:opacity-85 dark:bg-zinc-600'
                              : 'bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.14]',
                        future && 'cursor-default opacity-30 hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
                        date === today && 'ring-2 ring-zinc-900 ring-offset-1 ring-offset-white dark:ring-white dark:ring-offset-[#0c0c10]',
                        pendingDate === date && 'opacity-50',
                      )}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Recent check-ins</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-zinc-400">
            No check-ins yet. Mark today done from the Today screen, or tap a square above.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {recent.map((checkin) => (
              <li key={checkin.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {formatRelativeDate(checkin.date, today)}{' '}
                      <span className="font-normal text-zinc-500">· {formatShortDate(checkin.date)}</span>
                      {checkin.status === 'frozen' && (
                        <span className="ml-2 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                          Frozen
                        </span>
                      )}
                      {checkin.status === 'partial' && (
                        <span className="ml-2 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                          Partial{checkin.progressValue !== null ? ` (${checkin.progressValue})` : ''}
                        </span>
                      )}
                      {checkin.isMinimum && (
                        <span className="ml-2 rounded-full border border-white/20 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                          Minimum
                        </span>
                      )}
                    </p>
                    {editingNote === checkin.date ? null : checkin.note ? (
                      <p className="mt-0.5 text-sm text-zinc-300">{checkin.note}</p>
                    ) : (
                      <p className="mt-0.5 text-sm text-zinc-500">No note</p>
                    )}
                  </div>
                  {editingNote !== checkin.date && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNote(checkin.date);
                        setNoteDraft(checkin.note ?? '');
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                    >
                      <NotebookPen className="h-3.5 w-3.5" aria-hidden />
                      {checkin.note ? 'Edit note' : 'Add note'}
                    </button>
                  )}
                </div>

                {editingNote === checkin.date && (
                  <div className="mt-2 space-y-2">
                    <textarea
                      className="input min-h-16 resize-y"
                      value={noteDraft}
                      onChange={(event) => setNoteDraft(event.target.value)}
                      maxLength={280}
                      placeholder="How did it go?"
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingNote(null)}
                        disabled={savingNote}
                      >
                        Cancel
                      </Button>
                      <Button type="button" size="sm" loading={savingNote} onClick={() => void saveNote(checkin.date)}>
                        Save note
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
        </>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit habit" wide>
        <HabitForm
          key={data.updatedAt}
          initial={toFormValues(habit.data)}
          submitLabel="Save changes"
          busy={saving}
          error={formError}
          weekStartsOn={user.weekStartsOn}
          existingHabits={allHabits.data?.habits ?? []}
          currentHabitId={data.id}
          onSubmit={(values) => void updateHabit(values)}
          onCancel={() => setEditOpen(false)}
        />
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete this habit?">
        <p className="text-sm text-zinc-400">
          This permanently removes <strong className="font-medium text-white">{data.name}</strong>{' '}
          and all {stats.totalCheckins} of its check-ins. Archive it instead if you want to keep the
          history.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" loading={saving} onClick={() => void deleteHabit()}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
