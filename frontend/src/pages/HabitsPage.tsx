import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HabitEditor } from '@/components/HabitEditor';
import { WorkspaceDialog } from '@/components/WorkspaceDialog';
import { WorkspaceIcon } from '@/components/WorkspaceIcon';
import { ApiError, api } from '@/lib/api';
import { describeHabitSchedule, type HabitSchedule } from '@/lib/habitPresentation';
export type Habit = {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: HabitSchedule;
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: string | null;
  effectiveSection: string | null;
  energyLevel: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  doneToday?: boolean;
  dueToday?: boolean;
};
export default function HabitsPage() {
  const [habits, setHabits] = useState<Habit[] | null>(null),
    [error, setError] = useState(''),
    [todayKnown, setTodayKnown] = useState(false),
    [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null),
    [confirmDelete, setConfirmDelete] = useState<Habit | null>(null),
    [deleting, setDeleting] = useState(false),
    [deleteError, setDeleteError] = useState('');
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState<'all' | 'today' | 'done'>('all'),
    [sort, setSort] = useState('created'),
    [notice, setNotice] = useState('');
  const serial = useRef(0);
  const load = useCallback(async () => {
    const id = ++serial.current;
    setLoading(true);
    setError('');
    try {
      const [first, today] = await Promise.all([
        api<{ habits: Habit[]; total: number }>('/habits?limit=200&offset=0'),
        api<{ habits: { id: string; completed: boolean }[] }>('/today').catch(() => null),
      ]);
      const rows = [...first.habits];
      let offset = first.habits.length;
      while (offset < first.total) {
        if (id !== serial.current) return;
        const next = await api<{ habits: Habit[] }>('/habits?limit=200&offset=' + offset);
        if (!next.habits.length) break;
        rows.push(...next.habits);
        offset += next.habits.length;
      }
      if (id !== serial.current) return;
      const day = new Map(today?.habits.map((h) => [h.id, h.completed]));
      setTodayKnown(today !== null);
      setHabits([
        ...new Map(
          rows.map((h) => [
            h.id,
            {
              ...h,
              dueToday: today ? day.has(h.id) : undefined,
              doneToday: today ? (day.get(h.id) ?? false) : undefined,
            },
          ]),
        ).values(),
      ]);
    } catch (e) {
      if (id === serial.current) {
        setError(e instanceof ApiError ? e.message : 'Your routines could not be loaded.');
        setHabits((old) => old ?? []);
      }
    } finally {
      if (id === serial.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      serial.current++;
    };
  }, [load]);
  const due = habits?.filter((h) => h.dueToday).length ?? 0,
    done = habits?.filter((h) => h.doneToday).length ?? 0;
  const shown = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    const rows = (habits ?? []).filter(
      (h) =>
        (filter === 'all' || (filter === 'today' ? h.dueToday : h.doneToday)) &&
        (!value || (h.name + ' ' + (h.description ?? '')).toLocaleLowerCase().includes(value)),
    );
    if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'time')
      rows.sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'));
    return rows;
  }, [habits, query, filter, sort]);
  async function remove() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/habits/${confirmDelete.id}`, { method: 'DELETE' });
      setHabits((old) => old?.filter((h) => h.id !== confirmDelete.id) ?? []);
      setNotice('Habit removed.');
      setConfirmDelete(null);
    } catch (e) {
      setDeleteError(
        e instanceof Error
          ? e.message
          : 'Could not remove this habit. Nothing was removed from this list.',
      );
    } finally {
      setDeleting(false);
    }
  }
  return (
    <div className="ws-page habits-page">
      <header className="ws-page-heading">
        <div>
          <p className="workspace-eyebrow">SMALL STEPS. REAL LIFE.</p>
          <h1>A rhythm that works for you.</h1>
          <p>Your routines, without the all-or-nothing energy.</p>
        </div>
        <button type="button" className="ws-button is-primary" onClick={() => setEditing('new')}>
          <WorkspaceIcon name="plus" size={17} /> New habit
        </button>
      </header>
      <div className="ws-metrics">
        <div>
          <span>In your routine</span>
          <strong>
            {habits ? habits.length : '—'} <small>habit{habits?.length === 1 ? '' : 's'}</small>
          </strong>
        </div>
        <div>
          <span>On today’s list</span>
          <strong>
            {todayKnown ? due : '—'} <small>planned</small>
          </strong>
        </div>
        <div>
          <span>A little progress</span>
          <strong>
            {todayKnown ? done : '—'} <small>done today</small>
          </strong>
        </div>
      </div>
      {error && (
        <div role="alert" className="home-error">
          {error}{' '}
          <button type="button" className="ws-text-button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}
      {notice && (
        <p className="ws-status" role="status">
          {notice}
        </p>
      )}
      {!todayKnown && !loading && !error && (
        <p className="ws-muted-notice" role="status">
          Your routines are loaded, but today’s completion status is unavailable.{' '}
          <button type="button" className="ws-text-button" onClick={() => void load()}>
            Retry today’s status
          </button>
        </p>
      )}
      <section
        className="ws-card habits-library"
        aria-label="Your habit library"
        aria-busy={loading}
      >
        <div className="habits-library-heading">
          <div>
            <h2>Your habits</h2>
            <p>Make a little space for what matters.</p>
          </div>
          <Link to="/today" className="ws-text-button">
            Back to today <WorkspaceIcon name="arrow" size={15} />
          </Link>
        </div>
        <div className="habits-tools">
          <div className="ws-segmented" role="group" aria-label="Filter habits">
            {(['all', 'today', 'done'] as const).map((f) => (
              <button
                type="button"
                key={f}
                aria-pressed={filter === f}
                disabled={f !== 'all' && !todayKnown}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All habits' : f === 'today' ? 'Today' : 'Completed'}
              </button>
            ))}
          </div>
          <label className="habits-search">
            <WorkspaceIcon name="search" size={17} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search habits"
              placeholder="Find a habit…"
            />
          </label>
          <label className="habits-sort">
            <span className="sr-only">Sort habits</span>
            <select aria-label="Sort habits" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="created">Your order</option>
              <option value="name">Name A–Z</option>
              <option value="time">Start time</option>
            </select>
          </label>
        </div>
        {loading && habits === null && (
          <p className="ws-loading" role="status">
            Gathering your routines…
          </p>
        )}
        {!loading && habits?.length === 0 && !error && (
          <div className="ws-empty">
            <span className="ws-empty-icon">
              <WorkspaceIcon name="habits" size={29} />
            </span>
            <h3>Start smaller than you think.</h3>
            <p>
              One walk. A few pages. A glass of water.
              <br />A good routine starts with one doable thing.
            </p>
            <button
              type="button"
              className="ws-button is-primary"
              onClick={() => setEditing('new')}
            >
              Create your first habit <WorkspaceIcon name="plus" size={15} />
            </button>
          </div>
        )}
        {habits !== null && habits.length > 0 && shown.length === 0 && (
          <div className="ws-empty">
            <h3>A little too specific?</h3>
            <p>No habits match this view. Your saved routines haven’t changed.</p>
            <button
              type="button"
              className="ws-button"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Clear filters
            </button>
          </div>
        )}
        <ul className="habits-list">
          {shown.map((habit) => (
            <li key={habit.id} className="habit-library-row">
              <span
                className={`habit-library-icon${habit.doneToday ? ' is-done' : ''}`}
                aria-hidden="true"
              >
                {habit.doneToday ? (
                  <WorkspaceIcon name="check" size={20} />
                ) : (
                  (habit.icon ?? <WorkspaceIcon name="habits" size={20} />)
                )}
              </span>
              <div className="habit-library-copy">
                <h3>
                  {habit.name}
                  {habit.doneToday && <span className="ws-pill">Done today</span>}
                </h3>
                {habit.description && <p>{habit.description}</p>}
                <div className="habit-metadata">
                  <span>{describeHabitSchedule(habit.schedule)}</span>
                  {habit.startTime && (
                    <span>
                      <WorkspaceIcon name="clock" size={12} />
                      {habit.startTime}
                    </span>
                  )}
                  {habit.durationMinutes && <span>{habit.durationMinutes} min</span>}
                  {habit.timeOfDay && (
                    <span className="capitalize">
                      {habit.timeOfDay === 'anytime' ? 'Any time' : habit.timeOfDay}
                    </span>
                  )}
                </div>
              </div>
              <div className="habit-library-actions">
                <button
                  type="button"
                  className="ws-button is-quiet"
                  aria-label={`Edit ${habit.name}`}
                  onClick={() => setEditing(habit)}
                >
                  <WorkspaceIcon name="edit" size={15} /> Edit
                </button>
                <button
                  type="button"
                  className="ws-icon-button is-danger"
                  aria-label={`Delete ${habit.name}`}
                  onClick={() => {
                    setDeleteError('');
                    setConfirmDelete(habit);
                  }}
                >
                  <WorkspaceIcon name="trash" size={17} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {habits && habits.length > 0 && (
          <footer className="habits-library-footer">
            <span>
              {shown.length} of {habits.length} habits shown
            </span>
            <span>Consistency, not perfection.</span>
          </footer>
        )}
      </section>
      {editing && (
        <HabitEditor
          habit={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setNotice(
              editing === 'new'
                ? 'A new small beginning. Habit created.'
                : 'Your habit has been updated.',
            );
            setEditing(null);
            void load();
          }}
        />
      )}
      {confirmDelete && (
        <WorkspaceDialog
          title="Remove this habit?"
          description="This permanently removes the habit and its check-in history. It can’t be undone."
          onClose={() => {
            if (!deleting) setConfirmDelete(null);
          }}
          busy={deleting}
        >
          <div className="ws-delete-preview">
            <strong>{confirmDelete.name}</strong>
            <p>{describeHabitSchedule(confirmDelete.schedule)}</p>
          </div>
          {deleteError && (
            <p className="home-error" role="alert">
              {deleteError}
            </p>
          )}
          <div className="ws-dialog-actions">
            <button
              type="button"
              data-autofocus
              className="ws-button"
              disabled={deleting}
              onClick={() => setConfirmDelete(null)}
            >
              Keep habit
            </button>
            <button
              type="button"
              className="ws-button is-danger"
              disabled={deleting}
              onClick={() => void remove()}
            >
              {deleting ? 'Removing…' : 'Delete habit'}
            </button>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
