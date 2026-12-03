import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Flame, ListChecks, MessageCircle, Plus, Sparkles } from 'lucide-react';
import { DoveHeroBubble } from '../components/DoveBubble3D';
import { HabitIcon } from '../components/HabitIcon';
import {
  Alert,
  Button,
  CheckButton,
  EmptyState,
  ProgressRing,
  Skeleton,
  cx,
} from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { api, errorMessage } from '../lib/api';
import {
  describeSchedule,
  describeStreak,
  formatLongDate,
  greeting,
  isDue,
  todayIn,
} from '../lib/dates';
import { useAsync } from '../lib/hooks';
import type { TodayHabit } from '../lib/types';

function HabitRow({
  habit,
  streak,
  weekStartsOn,
  pending,
  onToggle,
}: {
  habit: TodayHabit;
  streak?: { currentStreak: number; streakUnit: 'days' | 'weeks' };
  weekStartsOn: number;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.05)] transition hover:border-stone-300">
      <Link to={`/habits/${habit.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} />
        <span className="min-w-0">
          <span
            className={cx(
              'block truncate font-medium',
              habit.completed ? 'text-stone-400 line-through' : 'text-stone-900',
            )}
          >
            {habit.name}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
            <span>{describeSchedule(habit.schedule, weekStartsOn)}</span>
            {streak && streak.currentStreak > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                <Flame className="h-3.5 w-3.5" aria-hidden />
                {describeStreak(streak.currentStreak, streak.streakUnit)}
              </span>
            )}
          </span>
        </span>
      </Link>
      <CheckButton
        checked={habit.completed}
        onToggle={onToggle}
        disabled={pending}
        label={habit.completed ? `Mark ${habit.name} as not done` : `Mark ${habit.name} as done`}
      />
    </li>
  );
}

export default function TodayPage() {
  const user = useUser();
  const { version, invalidate } = useData();
  const today = useAsync((signal) => api.today(signal), [version]);
  const habits = useAsync((signal) => api.habits(false, signal), [version]);
  const [pending, setPending] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const date = today.data?.date ?? todayIn(user.timezone);
  const statsById = new Map(habits.data?.habits.map((habit) => [habit.id, habit.stats]));
  const all = today.data?.habits ?? [];
  const due = all.filter((habit) => isDue(habit.schedule, date));
  const dueDone = due.filter((habit) => habit.completed).length;
  const todo = due.filter((habit) => !habit.completed);
  // A habit can be checked in on a day it was not scheduled, so everything
  // completed is shown under "Done".
  const done = all.filter((habit) => habit.completed);
  const notDue = all.filter((habit) => !isDue(habit.schedule, date) && !habit.completed);

  const bestStreak = due
    .map((habit) => ({ habit, stats: statsById.get(habit.id) }))
    .filter((entry) => entry.stats && entry.stats.currentStreak > 0)
    .sort((a, b) => (b.stats?.currentStreak ?? 0) - (a.stats?.currentStreak ?? 0))[0];

  const toggle = async (habit: TodayHabit) => {
    if (pending.includes(habit.id)) return;
    setProblem(null);
    setPending((current) => [...current, habit.id]);

    // Show the change immediately; put it back if the request fails.
    const flip = (completed: boolean) => (current: typeof today.data) =>
      current
        ? {
            ...current,
            habits: current.habits.map((item) => (item.id === habit.id ? { ...item, completed } : item)),
          }
        : current;
    today.update(flip(!habit.completed));

    try {
      if (habit.completed) await api.uncheck(habit.id, date);
      else await api.checkin(habit.id, date);
    } catch (error) {
      today.update(flip(habit.completed));
      setProblem(errorMessage(error));
    } finally {
      setPending((current) => current.filter((id) => id !== habit.id));
      invalidate();
    }
  };

  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const progress = due.length === 0 ? 0 : dueDone / due.length;

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm text-stone-500">{formatLongDate(date)}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900">
          {greeting()}, {firstName}
        </h1>
      </header>

      <DoveHeroBubble
        firstName={firstName}
        dueCount={due.length}
        doneCount={dueDone}
        tier={user.subscriptionTier}
      />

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
          <Skeleton className="h-20" />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No habits yet"
          description="Add your first habit, or describe what you want to do in your own words and let AI set them up."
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
          <section className="card flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
            <ProgressRing value={progress} label={`${dueDone} of ${due.length} done`} />
            <div className="min-w-0">
              <p className="font-semibold text-stone-900">
                {due.length === 0
                  ? 'Nothing is scheduled today'
                  : dueDone === due.length
                    ? 'All done for today'
                    : `${due.length - dueDone} to go`}
              </p>
              <p className="mt-0.5 text-sm text-stone-500">
                {due.length === 0
                  ? 'Enjoy the rest day. You can still log a habit below.'
                  : dueDone === due.length
                    ? 'Every habit due today is checked in.'
                    : `${dueDone} of ${due.length} ${due.length === 1 ? 'habit' : 'habits'} due today ${due.length === 1 ? 'is' : 'are'} done.`}
              </p>
              {bestStreak?.stats && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                  <Flame className="h-3.5 w-3.5" aria-hidden />
                  Longest streak right now: {bestStreak.habit.name},{' '}
                  {describeStreak(bestStreak.stats.currentStreak, bestStreak.stats.streakUnit)}
                </p>
              )}
            </div>
          </section>

          {problem && <Alert tone="error">{problem}</Alert>}

          {todo.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold tracking-wide text-stone-500 uppercase">
                To do
              </h2>
              <ul className="space-y-2.5">
                {todo.map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    streak={statsById.get(habit.id)}
                    weekStartsOn={user.weekStartsOn}
                    pending={pending.includes(habit.id)}
                    onToggle={() => void toggle(habit)}
                  />
                ))}
              </ul>
            </section>
          )}

          {done.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold tracking-wide text-stone-500 uppercase">
                Done
              </h2>
              <ul className="space-y-2.5">
                {done.map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    streak={statsById.get(habit.id)}
                    weekStartsOn={user.weekStartsOn}
                    pending={pending.includes(habit.id)}
                    onToggle={() => void toggle(habit)}
                  />
                ))}
              </ul>
            </section>
          )}

          {notDue.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold tracking-wide text-stone-500 uppercase">
                Not scheduled today
              </h2>
              <ul className="space-y-2.5 opacity-75">
                {notDue.map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    streak={statsById.get(habit.id)}
                    weekStartsOn={user.weekStartsOn}
                    pending={pending.includes(habit.id)}
                    onToggle={() => void toggle(habit)}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/habits/new"
          className="card group flex items-center gap-3 p-4 transition hover:border-stone-300"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-stone-100 text-stone-700">
            <Sparkles className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-stone-900">Add habits with AI</span>
            <span className="block text-xs text-stone-500">Describe them, or get ideas for a goal</span>
          </span>
          <ArrowRight className="h-4 w-4 text-stone-400 transition group-hover:translate-x-0.5" aria-hidden />
        </Link>

        <Link
          to="/chat"
          className="card group flex items-center gap-3 p-4 transition hover:border-stone-300"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-stone-100 text-stone-700">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-stone-900">Ask the assistant</span>
            <span className="block text-xs text-stone-500">"Mark my run done for today"</span>
          </span>
          <ArrowRight className="h-4 w-4 text-stone-400 transition group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </section>
    </div>
  );
}
