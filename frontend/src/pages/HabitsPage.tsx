import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Check, Flame, ListChecks, Plus } from 'lucide-react';
import { HabitIcon } from '../components/HabitIcon';
import { Alert, Button, EmptyState, PageHeader, Skeleton, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { api } from '../lib/api';
import { countUnit, describeSchedule, percent } from '../lib/dates';
import { useAsync } from '../lib/hooks';
import type { HabitWithStats } from '../lib/types';

function HabitCard({ habit, weekStartsOn }: { habit: HabitWithStats; weekStartsOn: number }) {
  const { stats } = habit;
  return (
    <Link
      to={`/habits/${habit.id}`}
      className="card block p-4 transition hover:border-white/20 hover:bg-[#101016]"
    >
      <div className="flex items-start gap-3">
        <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-medium text-white">{habit.name}</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            {describeSchedule(habit.schedule, weekStartsOn)}
            {habit.startTime ? ` · ${habit.startTime}` : ''}
            {habit.durationMinutes ? ` (${habit.durationMinutes}m)` : ''}
            {habit.timeOfDay ? ` · ${habit.timeOfDay}` : ''}
          </p>
        </div>
        {stats.completedToday && (
          <span className="chip shrink-0 border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
            Done today
          </span>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2">
          <dt className="text-[11px] text-zinc-500">Streak</dt>
          <dd className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-zinc-100">
            {stats.currentStreak > 0 && <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden />}
            {countUnit(stats.currentStreak, stats.streakUnit)}
          </dd>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2">
          <dt className="text-[11px] text-zinc-500">Best</dt>
          <dd className="mt-0.5 text-sm font-semibold text-zinc-100">
            {countUnit(stats.longestStreak, stats.streakUnit)}
          </dd>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2">
          <dt className="text-[11px] text-zinc-500">Last {stats.range.days} days</dt>
          <dd className="mt-0.5 text-sm font-semibold text-zinc-100">{percent(stats.range.rate)}</dd>
        </div>
      </dl>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden>
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{
            width: `${Math.round(stats.range.rate * 100)}%`,
            backgroundColor: habit.color ?? '#10b981',
          }}
        />
      </div>
    </Link>
  );
}

export default function HabitsPage() {
  const user = useUser();
  const { version } = useData();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const habits = useAsync((signal) => api.habits(true, signal), [version]);

  const all = habits.data?.habits ?? [];
  const active = all.filter((habit) => !habit.archived);
  const archived = all.filter((habit) => habit.archived);
  const shown = tab === 'active' ? active : archived;

  return (
    <div>
      <PageHeader
        title="Habits"
        subtitle="Every habit with its streak and how often you have kept it up."
        actions={
          <Link to="/habits/new" className="btn btn-primary">
            <Plus className="h-4 w-4" aria-hidden />
            New habit
          </Link>
        }
      />

      <div className="mb-5 inline-flex gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] p-1">
        {(
          [
            ['active', `Active (${active.length})`],
            ['archived', `Archived (${archived.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-medium transition',
              tab === value
                ? 'bg-white text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-100',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {habits.error && (
        <Alert tone="error" title="Could not load your habits">
          <p>{habits.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={habits.refresh}>
            Try again
          </Button>
        </Alert>
      )}

      {habits.loading && !habits.data ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : shown.length === 0 ? (
        tab === 'active' ? (
          <EmptyState
            icon={ListChecks}
            title="No habits yet"
            description="Create one from scratch, or describe what you want to do and let AI set it up."
            action={
              <Link to="/habits/new" className="btn btn-primary">
                <Plus className="h-4 w-4" aria-hidden />
                New habit
              </Link>
            }
          />
        ) : (
          <EmptyState
            icon={Archive}
            title="Nothing archived"
            description="Archived habits keep their history but stay out of your daily list."
          />
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {shown.map((habit) => (
            <HabitCard key={habit.id} habit={habit} weekStartsOn={user.weekStartsOn} />
          ))}
        </div>
      )}
    </div>
  );
}
