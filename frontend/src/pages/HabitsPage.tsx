import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronDown,
  Flame,
  LayoutGrid,
  List,
  ListChecks,
  Plus,
  Sparkles,
} from 'lucide-react';
import { HabitIcon } from '../components/HabitIcon';
import { MinimalWeatherIcon } from '../components/MinimalHabitLog';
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
import { useAsync, useDelayedLoading } from '../lib/hooks';
import type { HabitWithStats } from '../lib/types';

function formatMinimalMetric(habit: HabitWithStats): string {
  if (habit.targetValue && habit.targetUnit) {
    return `${habit.targetValue.toFixed(2)} ${habit.targetUnit.toLowerCase()}`;
  }
  if (habit.durationMinutes) {
    return `${habit.durationMinutes} min`;
  }
  if (habit.stats.currentStreak > 0) {
    return `${habit.stats.currentStreak} ${habit.stats.streakUnit === 'weeks' ? 'wk' : 'd'}`;
  }
  return percent(Math.max(0, Math.min(1, habit.stats.range.rate)));
}

function HabitCard({ habit, weekStartsOn }: { habit: HabitWithStats; weekStartsOn: number }) {
  const { stats } = habit;
  const rate = Math.max(0, Math.min(1, stats.range.rate));

  return (
    <Link
      to={`/habits/${habit.id}`}
      className={cx(
        'block min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white p-3.5 transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/[0.11] dark:bg-[#09090d] dark:hover:border-white/[0.22] dark:hover:bg-[#0e0e14]',
        stats.completedToday && 'border-zinc-400 bg-zinc-50 dark:border-white/30 dark:bg-white/[0.06]',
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
          <h2 className="truncate font-semibold text-zinc-950 dark:text-white">{habit.name}</h2>
          <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
            {describeSchedule(habit.schedule, weekStartsOn)}
            {habit.startTime ? ` · ${habit.startTime}` : ''}
            {habit.durationMinutes ? ` (${habit.durationMinutes}m)` : ''}
          </p>
        </div>

        {stats.completedToday ? (
          <span className="chip shrink-0 border border-zinc-900 bg-[#151717] text-white dark:border-white/30 dark:bg-white dark:text-black">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
            Done
          </span>
        ) : (
          <span className="shrink-0 text-xs font-semibold text-zinc-700 tabular-nums dark:text-zinc-300">
            {percent(rate)}
          </span>
        )}
      </div>

      <dl className="mt-3.5 grid grid-cols-3 gap-2 text-center">
        <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-1.5 py-2 dark:border-white/[0.1] dark:bg-white/[0.03]">
          <dt className="truncate text-[11px] text-zinc-500">Streak</dt>
          <dd className="mt-0.5 inline-flex max-w-full items-center justify-center gap-1 truncate text-xs font-semibold text-zinc-900 sm:text-sm dark:text-zinc-100">
            <Flame
              className={cx(
                'h-3.5 w-3.5 shrink-0',
                stats.currentStreak > 0
                  ? 'fill-zinc-900 text-zinc-900 flame-flicker dark:fill-white dark:text-white'
                  : 'text-zinc-400 dark:text-zinc-500',
              )}
              aria-hidden
            />
            <span className="truncate">{countUnit(stats.currentStreak, stats.streakUnit)}</span>
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-1.5 py-2 dark:border-white/[0.1] dark:bg-white/[0.03]">
          <dt className="truncate text-[11px] text-zinc-500">Best</dt>
          <dd className="mt-0.5 truncate text-xs font-semibold text-zinc-900 sm:text-sm dark:text-zinc-100">
            {countUnit(stats.longestStreak, stats.streakUnit)}
          </dd>
        </div>
        <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-1.5 py-2 dark:border-white/[0.1] dark:bg-white/[0.03]">
          <dt className="truncate text-[11px] text-zinc-500">30d rate</dt>
          <dd className="mt-0.5 truncate text-xs font-semibold text-zinc-900 sm:text-sm dark:text-zinc-100">{percent(rate)}</dd>
        </div>
      </dl>
    </Link>
  );
}

export default function HabitsPage() {
  const user = useUser();
  const { version } = useData();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [viewMode, setViewMode] = useState<'minimal' | 'cards'>('minimal');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const habits = useAsync((signal) => api.habits(true, signal), [version]);
  const showHabitsSkeleton = useDelayedLoading(habits.loading && !habits.data, 350);

  const all = habits.data?.habits ?? [];
  const active = all.filter((habit) => !habit.archived);
  const archived = all.filter((habit) => habit.archived);
  const shown = tab === 'active' ? active : archived;

  const completedToday = active.filter((h) => h.stats.completedToday).length;
  const topStreak = computeTopStreak(active, completedToday);
  const levelInfo = computeLevel(computeTotalXp(active, completedToday, active.length));

  if (viewMode === 'minimal') {
    return (
      <div className="mx-auto max-w-xl">
        <div className="rounded-[28px] border border-zinc-200/80 bg-[#fafafa] px-5 py-5 text-zinc-900 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.45)] sm:px-7 sm:py-6">
          {/* 2.webp Minimal Header: subtle back arrow + centered chevron + view/add */}
          <div className="flex items-center justify-between">
            <Link
              to="/"
              aria-label="Back to home"
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-800"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden />
            </Link>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
              aria-label="Toggle habits filter and summary"
              className="flex h-8 w-12 items-center justify-center rounded-full text-zinc-300 transition hover:bg-zinc-200/50 hover:text-zinc-600"
            >
              <ChevronDown
                className={cx('h-4 w-4 transition-transform', drawerOpen && 'rotate-180 text-zinc-600')}
                strokeWidth={1.6}
                aria-hidden
              />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                title="Switch to detailed cards"
                aria-label="Switch to detailed cards"
                className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-800"
              >
                <LayoutGrid className="h-4 w-4" strokeWidth={1.6} aria-hidden />
              </button>
              <Link
                to="/habits/new"
                title="New hobby or habit"
                aria-label="New hobby or habit"
                className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-900"
              >
                <Plus className="h-4 w-4" strokeWidth={1.7} aria-hidden />
              </Link>
            </div>
          </div>

          {/* Expandable subtle drawer for Active/Archived & Streak stats */}
          {drawerOpen && (
            <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 pb-3 font-mono text-xs text-zinc-500">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('active')}
                  className={cx(
                    'rounded-full px-2.5 py-1 transition',
                    tab === 'active' ? 'bg-zinc-900 text-white' : 'hover:bg-zinc-200/70',
                  )}
                >
                  active ({active.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('archived')}
                  className={cx(
                    'rounded-full px-2.5 py-1 transition',
                    tab === 'archived' ? 'bg-zinc-900 text-white' : 'hover:bg-zinc-200/70',
                  )}
                >
                  archived ({archived.length})
                </button>
              </div>
              <span className="tabular-nums">
                {completedToday}/{active.length} today · {topStreak}d streak · {levelInfo.totalXp} xp
              </span>
            </div>
          )}

          {habits.error && (
            <div className="mt-4 rounded-2xl border border-zinc-300 bg-zinc-100 p-3 text-xs text-zinc-900">
              {habits.error.message}
            </div>
          )}

          {habits.loading && !habits.data ? (
            showHabitsSkeleton ? (
              <div className="mt-6 space-y-5">
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
                <div className="h-6 animate-pulse rounded bg-zinc-200/70" />
              </div>
            ) : null
          ) : shown.length === 0 ? (
            <div className="py-16 text-center font-mono text-sm text-zinc-400">
              <p>{tab === 'active' ? 'no hobbies or habits yet' : 'nothing archived'}</p>
              {tab === 'active' && (
                <Link
                  to="/habits/new"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-xs text-white transition hover:bg-zinc-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  add hobby
                </Link>
              )}
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-zinc-200/45">
              {shown.map((habit, idx) => (
                <li key={habit.id}>
                  <Link
                    to={`/habits/${habit.id}`}
                    className="group flex items-center justify-between gap-4 py-4 transition hover:opacity-80"
                  >
                    <div className="flex min-w-0 items-center gap-5">
                      <MinimalWeatherIcon
                        seed={idx}
                        timeOfDay={habit.timeOfDay}
                        active={habit.stats.completedToday}
                      />
                      <span
                        className={cx(
                          'truncate font-mono text-[15px] tracking-tight lowercase',
                          habit.stats.completedToday
                            ? 'text-zinc-900 font-medium'
                            : 'text-zinc-500 group-hover:text-zinc-800',
                        )}
                      >
                        {habit.name.toLowerCase()}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {habit.stats.completedToday && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-zinc-950"
                          title="Done today"
                          aria-label="Done today"
                        />
                      )}
                      <span className="font-mono text-[15px] font-medium text-zinc-900 tabular-nums">
                        {formatMinimalMetric(habit)}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Habits"
        subtitle="Track streaks, momentum, and 30-day consistency."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('minimal')}
              className="btn btn-secondary btn-sm"
            >
              <List className="h-3.5 w-3.5" aria-hidden />
              Minimal log
            </button>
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
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-white">
              <Flame
                className={cx('h-4.5 w-4.5 fill-zinc-900 dark:fill-white', topStreak > 0 && 'flame-flicker')}
                aria-hidden
              />
            </span>
            <div>
              <p className="text-xs font-semibold text-zinc-950 dark:text-white">
                {topStreak}-day best active streak
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {completedToday}/{active.length} completed today · Lv.{levelInfo.level} {levelInfo.title}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950 dark:border-white/25 dark:bg-white/10 dark:text-white">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            {levelInfo.totalXp} XP
          </span>
        </section>
      )}

      <div className="mb-5 inline-flex gap-1.5 rounded-2xl border-[1.5px] border-zinc-200 bg-zinc-100 p-1.5 dark:border-white/[0.14] dark:bg-white/[0.04]">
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
              'min-h-[42px] rounded-xl px-4 py-2 text-sm font-semibold transition',
              tab === value
                ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-black'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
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
        showHabitsSkeleton ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
        ) : null
      ) : shown.length === 0 ? (
        tab === 'active' ? (
          <EmptyState
            icon={ListChecks}
            title="No habits yet"
            description="Create one from scratch, or describe what you want to do and let Dove set it up."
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
