/**
 * Habits.
 *
 * The whole list, where each one is built and changed. Today is the day view;
 * this is the shape of the thing. Dove reacts to what is actually here rather
 * than to a decorated empty state.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { DoveFace, type DoveMood } from '@/components/dove/DoveFace';
import { Alert } from '@/components/ui/Alert';
import { HabitEditor } from '@/components/HabitEditor';
import { ApiError, api } from '@/lib/api';

export type Habit = {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: { type: string; daysOfWeek?: number[] };
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: string | null;
  effectiveSection: string | null;
  energyLevel: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  doneToday?: boolean;
};

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function describeSchedule(schedule: Habit['schedule']): string {
  if (schedule.type === 'daily') return 'Every day';
  if (schedule.type === 'specific_days' && schedule.daysOfWeek?.length) {
    if (schedule.daysOfWeek.length === 7) return 'Every day';
    return schedule.daysOfWeek
      .slice()
      .sort((a, b) => a - b)
      .map((day) => DAY_LABELS[day])
      .join(' · ');
  }
  return 'Scheduled';
}

export default function HabitsPage() {
  const { firstName } = useOutletContext<{ firstName: string }>();
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [data, today] = await Promise.all([
        api<{ habits: Habit[] }>('/habits'),
        api<{ habits: { id: string; completed: boolean }[] }>('/today').catch(() => ({ habits: [] })),
      ]);
      const done = new Set(today.habits.filter((h) => h.completed).map((h) => h.id));
      setHabits(data.habits.map((habit) => ({ ...habit, doneToday: done.has(habit.id) })));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load your habits.');
      setHabits([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = useCallback(
    async (habit: Habit) => {
      setDeleting(habit.id);
      try {
        await api(`/habits/${habit.id}`, { method: 'DELETE' });
        setHabits((current) => (current ? current.filter((item) => item.id !== habit.id) : current));
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : 'That could not be deleted.');
      } finally {
        setDeleting(null);
      }
    },
    [],
  );

  const mood: DoveMood = useMemo(() => {
    if (!habits) return 'idle';
    return habits.length === 0 ? 'inquisitive' : 'encouraging';
  }, [habits]);

  const line = useMemo(() => {
    if (!habits) return 'Fetching the list.';
    if (habits.length === 0) return `Nothing here yet, ${firstName}. Give me one thing — something small enough that you would actually do it tomorrow.`;
    if (habits.length === 1) return 'One habit. That is a real start, not a joke.';
    return `${habits.length} habits. This is the shape of your week.`;
  }, [habits, firstName]);

  return (
    <div className="space-y-7">
      <section className="flex flex-col items-start gap-5 rounded-3xl border border-line bg-paper p-6 sm:flex-row sm:items-center sm:p-7">
        <DoveFace backgroundColor="transparent" size={104} mood={mood} speech={line} loadFonts={false} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Habits</h1>
          <p className="mt-1.5 text-sm text-muted">{line}</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="rounded-xl bg-sage px-5 py-3 text-sm font-bold text-white transition hover:bg-[#255043]"
        >
          New habit
        </button>
      </section>

      {error && <Alert tone="error">{error}</Alert>}

      {habits === null && <p className="text-sm text-muted">Loading…</p>}

      {habits !== null && habits.length === 0 && (
        <div className="rounded-3xl border border-dashed border-sage-soft bg-paper p-10 text-center">
          <p className="font-semibold">No habits yet.</p>
          <p className="mt-1 text-sm text-muted">
            Add one and it shows up on Today, at the hour you choose.
          </p>
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="mt-5 rounded-xl bg-ink px-5 py-2.5 text-sm font-bold text-white transition hover:bg-sage"
          >
            Add the first one
          </button>
        </div>
      )}

      {habits && habits.length > 0 && (
        <ul className="space-y-2">
          {habits.map((habit) => (
            <li
              key={habit.id}
              className={`flex items-center gap-3.5 rounded-2xl border p-4 ${
                habit.doneToday ? 'border-sage-soft bg-sage-pale/60' : 'border-line bg-paper'
              }`}
            >
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sage-pale text-lg">
                {habit.icon ?? '•'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug">
                  {habit.name}
                  {habit.doneToday && (
                    <span className="ml-2 rounded-full bg-sage px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-white">
                      done today
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {describeSchedule(habit.schedule)}
                  {habit.startTime ? ` · ${habit.startTime}` : ''}
                  {habit.durationMinutes ? ` · ${habit.durationMinutes}m` : ''}
                </p>
              </div>
              {/* On a phone the row is the name; the actions live under it, so
                  a long habit name is never cut off to make room for Delete. */}
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(habit)}
                  className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-sage transition hover:bg-sage-pale"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void remove(habit)}
                  disabled={deleting === habit.id}
                  className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                >
                  {deleting === habit.id ? '…' : 'Delete'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <HabitEditor
          habit={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
