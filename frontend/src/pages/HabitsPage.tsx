import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Check, Flame, ListChecks, Plus, Sparkles } from 'lucide-react';
import { HabitIcon } from '../components/HabitIcon';
import {
  Alert,
  Button,
  EmptyState,
  PageHeader,
  ProgressRing,
  Skeleton,
  StreakXpPill,
  cx,
} from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { api } from '../lib/api';
import { countUnit, describeSchedule, percent } from '../lib/dates';
import { computeLevel, computeTopStreak, computeTotalXp } from '../lib/gamification';
import { useAsync } from '../lib/hooks';
import type { HabitWithStats } from '../lib/types';

function HabitCard({ habit, weekStartsOn }: { habit: HabitWithStats; weekStartsOn: number }) {
  const { stats } = habit;
  const rate = Math.max(0, Math.min(1, stats.range.rate));

  return (
    <Link
      to={`/habits/${habit.id}`}
      className={cx(
        'block min-w-0 overflow-hidden rounded-xl border border-white/[0.11] bg-[#09090d] p-3.5 transition hover:border-white/[0.22] hover:bg-[#0e0e14]',
        stats.completedToday && 'border-emerald-500/25 bg-[#080d0b]',
      )}
    >
      <div className="flex items-center gap-3">
        <ProgressRing
          value={rate}
          size={46}
          stroke={3.5}
          tone={stats.completedToday ? 'emerald' : 'indigo'}
          showText={false}
          label={`${habit.name} 30-day rate`}
        >
          <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} size="sm" />
        </ProgressRing>

        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-white">{habit.name}</h2>
          <p className="mt-0.5 truncate text-xs text-zinc-400">
            {describeSchedule(habit.schedule, weekStartsOn)}
            {habit.startTime ? ` · ${habit.startTime}` : ''}
            {habit.durationMinutes ? ` (${habit.durationMinutes}m)` : ''}
          </p>
        </div>

        {stats.completedToday ? (
          <span className="chip shrink-0 border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
            Done
          </span>
        ) : (
          <span className="shrink-0 text-xs font-semibold text-zinc-300 tabular-nums">
            {percent(rate)}
          </span>
        )}
      </div>

      <dl className="mt-3.5 grid grid-cols-3 gap-2 text-center">
        <div className="min-w-0 rounded-xl border border-white/[0.1] bg-white/[0.03] px-1.5 py-2">
          <dt className="truncate text-[11px] text-zinc-500">Streak</dt>
          <dd className="mt-0.5 inline-flex max-w-full items-center justify-center gap-1 truncate text-xs font-semibold text-zinc-100 sm:text-sm">
            <Flame
              className={cx(
                'h-3.5 w-3.5 shrink-0',
                stats.currentStreak > 0
                  ? 'fill-amber-400/90 text-amber-400 flame-flicker'
                  : 'text-zinc-500',
              )}
              aria-hidden
            />
            <span className="truncate">{countUnit(stats.currentStreak, stats.streakUnit)}</span>
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-white/[0.1] bg-white/[0.03] px-1.5 py-2">
          <dt className="truncate text-[11px] text-zinc-500">Best</dt>
          <dd className="mt-0.5 truncate text-xs font-semibold text-zinc-100 sm:text-sm">
            {countUnit(stats.longestStreak, stats.streakUnit)}
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-white/[0.1] bg-white/[0.03] px-1.5 py-2">
          <dt className="truncate text-[11px] text-zinc-500">30d rate</dt>
          <dd className="mt-0.5 truncate text-xs font-semibold text-zinc-100 sm:text-sm">{percent(rate)}</dd>
        </div>
      </dl>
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

  const completedToday = active.filter((h) => h.stats.completedToday).length;
  const topStreak = computeTopStreak(active, completedToday);
  const levelInfo = computeLevel(computeTotalXp(active, completedToday, active.length));

  return (
    <div>
      <PageHeader
        title="Habits"
        subtitle="Track streaks, momentum, and 30-day consistency."
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <StreakXpPill streak={topStreak} level={levelInfo.level} xp={levelInfo.totalXp} />
            </div>
            <Link to="/habits/new" className="btn btn-primary hidden sm:inline-flex">
              <Plus className="h-4 w-4" aria-hidden />
              New habit
            </Link>
          </div>
        }
      />

      {/* Compact Streak & XP Summary Strip */}
      {active.length > 0 && (
        <section className="card-tactile mb-5 flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/12 text-amber-300">
              <Flame
                className={cx('h-4.5 w-4.5 fill-amber-400', topStreak > 0 && 'flame-flicker')}
                aria-hidden
              />
            </span>
            <div>
              <p className="text-xs font-semibold text-white">
                {topStreak}-day best active streak
              </p>
              <p className="text-[11px] text-zinc-400">
                {completedToday}/{active.length} completed today · Lv.{levelInfo.level} {levelInfo.title}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#5E6AD2]/35 bg-[#5E6AD2]/15 px-2.5 py-1 text-xs font-semibold text-[#a9b2ff]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            {levelInfo.totalXp} XP
          </span>
        </section>
      )}

      <div className="mb-5 inline-flex gap-1 rounded-xl border border-white/[0.12] bg-white/[0.04] p-1">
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
                ? 'bg-[#5E6AD2] text-white shadow-sm'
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
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {shown.map((habit) => (
            <HabitCard key={habit.id} habit={habit} weekStartsOn={user.weekStartsOn} />
          ))}
        </div>
      )}
    </div>
  );
}
