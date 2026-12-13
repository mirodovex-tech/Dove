/**
 * Today.
 *
 * The one screen that matters: what you said you would do, today, with a
 * checkbox that actually writes to the backend. Dove reacts to how much is
 * left rather than pretending the number is not there.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { DoveFace, type DoveMood } from '@/components/dove/DoveFace';
import { ApiError, api } from '@/lib/api';

type Habit = {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  effectiveSection: string | null;
  completed: boolean;
  status: string;
};

type TodayResponse = {
  date: string;
  timezone: string;
  habits: Habit[];
  summary: { total: number; completed: number; remaining: number };
};

const SECTION_ORDER = ['morning', 'afternoon', 'evening', 'anytime'] as const;

function sectionLabel(section: string): string {
  switch (section) {
    case 'morning':
      return 'Morning';
    case 'afternoon':
      return 'Afternoon';
    case 'evening':
      return 'Evening';
    default:
      return 'Any time';
  }
}

export default function TodayPage() {
  const { firstName } = useOutletContext<{ firstName: string }>();
  const [data, setData] = useState<TodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const today = await api<TodayResponse>('/today');
      setData(today);
      setError(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load today.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = useCallback(
    async (habit: Habit) => {
      if (!data) return;
      const nextCompleted = !habit.completed;

      // Optimistic: the checkbox should not wait on the network.
      setData((current) =>
        current
          ? {
              ...current,
              habits: current.habits.map((item) =>
                item.id === habit.id
                  ? { ...item, completed: nextCompleted, status: nextCompleted ? 'completed' : 'pending' }
                  : item,
              ),
              summary: {
                ...current.summary,
                completed: current.summary.completed + (nextCompleted ? 1 : -1),
                remaining: current.summary.remaining - (nextCompleted ? 1 : -1),
              },
            }
          : current,
      );
      setPending((current) => new Set(current).add(habit.id));

      try {
        // A check-in is an upsert on PUT; un-ticking removes it rather than
        // writing a "missed" row, which would go on the record as a failure.
        const path = `/habits/${habit.id}/checkins/${data.date}`;
        if (nextCompleted) await api(path, { method: 'PUT', body: { status: 'completed' } });
        else await api(path, { method: 'DELETE' });
      } catch (caught) {
        // Put it back exactly as the server last told us.
        await load();
        setError(caught instanceof ApiError ? caught.message : 'That did not save.');
      } finally {
        setPending((current) => {
          const next = new Set(current);
          next.delete(habit.id);
          return next;
        });
      }
    },
    [data, load],
  );

  const grouped = useMemo(() => {
    if (!data) return [] as { section: string; habits: Habit[] }[];
    const bySection = new Map<string, Habit[]>();
    for (const habit of data.habits) {
      const section = habit.effectiveSection ?? 'anytime';
      const list = bySection.get(section) ?? [];
      list.push(habit);
      bySection.set(section, list);
    }
    for (const list of bySection.values()) {
      list.sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'));
    }
    return SECTION_ORDER.filter((section) => bySection.has(section)).map((section) => ({
      section,
      habits: bySection.get(section)!,
    }));
  }, [data]);

  const mood: DoveMood = !data
    ? 'idle'
    : data.summary.remaining === 0
      ? 'celebratory'
      : data.summary.completed > 0
        ? 'encouraging'
        : 'focused';

  const line = !data
    ? 'Loading your day.'
    : data.summary.remaining === 0
      ? 'Everything done. Go outside.'
      : data.summary.completed === 0
        ? `Nothing done yet, ${firstName}. Pick the easiest one.`
        : `${data.summary.remaining} left. You are already moving.`;

  return (
    <div className="space-y-8">
      <section className="flex flex-col items-start gap-5 rounded-3xl border border-line bg-paper p-6 sm:flex-row sm:items-center sm:p-7">
        <DoveFace backgroundColor="transparent" size={104} mood={mood} speech={line} loadFonts={false} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-sage">
            {data?.date ?? 'Today'}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {data ? `${data.summary.completed} of ${data.summary.total} done` : 'Today'}
          </h1>
          <p className="mt-1.5 text-sm text-muted">{line}</p>

          {data && data.summary.total > 0 && (
            <div
              className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-sage-pale"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={data.summary.total}
              aria-valuenow={data.summary.completed}
              aria-label="Habits completed today"
            >
              <div
                className="h-full rounded-full bg-sage transition-[width] duration-500"
                style={{ width: `${(data.summary.completed / data.summary.total) * 100}%` }}
              />
            </div>
          )}
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading && <p className="text-sm text-muted">Loading…</p>}

      {!loading && data && data.habits.length === 0 && (
        <div className="rounded-3xl border border-dashed border-sage-soft bg-paper p-10 text-center">
          <p className="font-semibold">No habits yet.</p>
          <p className="mt-1 text-sm text-muted">Add one and it will show up here every day.</p>
        </div>
      )}

      {grouped.map(({ section, habits }) => (
        <section key={section}>
          <h2 className="mb-2.5 text-xs font-bold uppercase tracking-widest text-muted">
            {sectionLabel(section)}
          </h2>
          <ul className="space-y-2">
            {habits.map((habit) => {
              const isPending = pending.has(habit.id);
              return (
                <li key={habit.id}>
                  <button
                    type="button"
                    onClick={() => void toggle(habit)}
                    disabled={isPending}
                    aria-pressed={habit.completed}
                    className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                      habit.completed
                        ? 'border-sage-soft bg-sage-pale/70'
                        : 'border-line bg-paper hover:border-sage-soft hover:bg-white'
                    } ${isPending ? 'opacity-60' : ''}`}
                  >
                    <span
                      aria-hidden
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold transition ${
                        habit.completed
                          ? 'border-sage bg-sage text-white'
                          : 'border-sage-soft bg-white text-transparent'
                      }`}
                    >
                      ✓
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate font-semibold ${
                          habit.completed ? 'text-muted line-through' : ''
                        }`}
                      >
                        {habit.icon ? `${habit.icon} ` : ''}
                        {habit.name}
                      </span>
                      {habit.description && (
                        <span className="mt-0.5 block truncate text-xs text-muted">{habit.description}</span>
                      )}
                    </span>
                    {habit.startTime && (
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-muted">
                        {habit.startTime}
                        {habit.durationMinutes ? ` · ${habit.durationMinutes}m` : ''}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
