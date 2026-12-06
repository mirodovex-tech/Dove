import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus } from 'lucide-react';
import { getModeOption } from '../lib/modes';
import type { User } from '../lib/types';
import { XP_PER_HABIT } from '../lib/gamification';
import { cx } from './ui';

export function HomescreenSummaryCard({
  user,
  consistencyScore,
  doneCount,
  dueCount,
  plannedMinutes,
  streakDays,
  level,
  showActions = true,
  onEditClick,
}: {
  user: User;
  consistencyScore: number;
  doneCount: number;
  dueCount: number;
  plannedMinutes: number;
  streakDays: number;
  level: number;
  showActions?: boolean;
  onEditClick?: () => void;
}) {
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const remainingCount = Math.max(0, dueCount - doneCount);
  const xpEarnedToday = doneCount * XP_PER_HABIT;
  const modeMeta = getModeOption(user.primaryMode ?? 'coach');

  return (
    <div className="space-y-2.5">
      {/* Welcome Back! + Name Header */}
      <div className="px-0.5">
        <p className="text-xs font-medium text-zinc-400">Welcome Back!</p>
        <h1 className="mt-0.5 truncate text-2xl font-bold tracking-tight text-white">
          {firstName}
        </h1>
      </div>

      {/* Hero Summary Wallet-Style Card */}
      <section
        aria-label="Daily momentum summary"
        className="rounded-[24px] border border-zinc-200 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-[#16161a] dark:shadow-[0_18px_44px_-16px_rgba(0,0,0,0.75)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-zinc-400">Today&apos;s Momentum</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
              {consistencyScore}%
            </p>
          </div>
          {onEditClick ? (
            <button
              type="button"
              onClick={onEditClick}
              aria-label="Quick edit today"
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            <Link
              to="/habits"
              aria-label="Manage habits"
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-black">
                <ArrowDown className="h-3 w-3" strokeWidth={2.5} aria-hidden />
              </span>
              <span>Completed</span>
            </div>
            <p className="text-base font-bold text-white tabular-nums sm:text-lg">
              {doneCount} <span className="text-xs font-medium text-zinc-300">+{xpEarnedToday} XP</span>
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="flex h-5 w-5 items-center justify-center rounded-full border border-white/25 bg-white/10 text-zinc-200">
                <ArrowUp className="h-3 w-3" strokeWidth={2.5} aria-hidden />
              </span>
              <span>Remaining</span>
            </div>
            <p className="text-base font-bold text-white tabular-nums sm:text-lg">
              {remainingCount}{' '}
              <span className="text-xs font-medium text-zinc-400">
                {plannedMinutes > 0 ? `· ${plannedMinutes}m` : 'left'}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-4 text-center">
          <span className="border-b border-zinc-600 pb-0.5 text-[11px] font-medium text-zinc-400">
            {modeMeta.shortLabel} · Lv.{level} · {streakDays}d streak
          </span>
        </div>
      </section>

      {/* Pagination dot + monochrome micro actions */}
      {showActions && (
        <div className="flex items-center justify-between px-1">
          <div className="w-24" aria-hidden />
          <div className="flex items-center gap-1.5" aria-hidden>
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-700" />
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            <Link
              to="/habits"
              className={cx('inline-flex items-center gap-1 transition hover:text-zinc-950 dark:hover:text-white')}
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden />
              Edit
            </Link>
            <Link
              to="/habits/new"
              className="inline-flex items-center gap-0.5 transition hover:text-zinc-950 dark:hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Habit
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
