import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  Clock,
  Flame,
  NotebookPen,
  Pencil,
  Trash2,
} from 'lucide-react';
import { HabitForm, toFormValues, type HabitFormValues } from '../components/HabitForm';
import { HabitIcon } from '../components/HabitIcon';
import { Alert, Button, CheckButton, Modal, ProgressRing, Skeleton, Spinner, cx } from '../components/ui';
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
import { useAsync } from '../lib/hooks';
import { XP_PER_HABIT, addStoredBonusXp, triggerHaptic } from '../lib/gamification';
import type { Checkin } from '../lib/types';

const WEEKS = 12;
const DONE_COLOR = '#10b981';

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
        {flame && <Flame className="h-4 w-4 fill-amber-400 text-amber-400 flame-flicker" aria-hidden />}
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

  const [pendingDate, setPendingDate] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);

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
    setPendingDate(date);
    try {
      if (doneDates.has(date)) {
        await api.uncheck(habitId, date);
      } else {
        await api.checkin(habitId, date);
        addStoredBonusXp(XP_PER_HABIT);
        triggerHaptic('tap');
        toast.show(`+${XP_PER_HABIT} XP · Check-in logged!`, 'success');
      }
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    } finally {
      setPendingDate(null);
      invalidate();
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

  if (habit.loading && !habit.data) return <Spinner label="Loading habit" />;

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

  return (
    <div className="space-y-6">
      <Link
        to="/habits"
        className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-white"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Habits
      </Link>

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
              {!data.startTime && data.durationMinutes && (
                <span>{data.durationMinutes}m</span>
              )}
              {data.timeOfDay && <span className="capitalize">{data.timeOfDay}</span>}
              {data.energyLevel && (
                <span className="chip border border-white/10 bg-white/[0.05] text-zinc-200 capitalize">
                  {data.energyLevel} focus
                </span>
              )}
              {data.targetValue && (
                <span className="chip border border-indigo-500/25 bg-indigo-500/15 text-indigo-300">
                  Target: {data.targetValue} {data.targetUnit ?? ''}
                </span>
              )}
              {data.minimumLabel && (
                <span className="chip border border-amber-500/25 bg-amber-500/15 text-amber-300">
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
            <Trash2 className="h-4 w-4 text-red-400" aria-hidden />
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
                      style={
                        done
                          ? { backgroundColor: data.color ?? DONE_COLOR }
                          : isFrozen
                            ? { backgroundColor: '#38bdf8' }
                            : isPartial
                              ? { backgroundColor: '#818cf8' }
                              : undefined
                      }
                      className={cx(
                        'h-6 rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                        done || isFrozen || isPartial
                          ? 'hover:opacity-85'
                          : 'bg-white/[0.06] hover:bg-white/[0.14]',
                        future && 'cursor-default opacity-30 hover:bg-white/[0.06]',
                        date === today && 'ring-2 ring-white ring-offset-1 ring-offset-[#0c0c10]',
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
                        <span className="ml-2 rounded-full border border-sky-500/25 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                          Frozen
                        </span>
                      )}
                      {checkin.status === 'partial' && (
                        <span className="ml-2 rounded-full border border-indigo-500/25 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                          Partial{checkin.progressValue !== null ? ` (${checkin.progressValue})` : ''}
                        </span>
                      )}
                      {checkin.isMinimum && (
                        <span className="ml-2 rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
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
