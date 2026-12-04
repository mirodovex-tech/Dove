import { addDays, isDue, toDate, WEEKDAYS } from './dates';
import type { Checkin, HabitWithStats, TodayHabit } from './types';

const XP_STORAGE_KEY = 'dove.xp.bonus.v1';

export const XP_PER_HABIT = 25;
export const XP_PER_MINIMUM = 15;
export const XP_ALL_DONE_BONUS = 50;

export interface LevelInfo {
  level: number;
  title: string;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progress: number;
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  completed: number;
  scheduled: number;
  rate: number; // 0..100
}

const LEVEL_TITLES = [
  'Foundation',
  'Momentum',
  'Operator',
  'Flow State',
  'Architect',
  'Vanguard',
  'Executive',
  'Apex',
];

export function computeLevel(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.round(totalXp));
  let level = 1;
  let remaining = safeXp;
  let threshold = 150;

  while (remaining >= threshold) {
    remaining -= threshold;
    level += 1;
    threshold = 150 + (level - 1) * 50;
  }

  return {
    level,
    title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    totalXp: safeXp,
    currentLevelXp: remaining,
    nextLevelXp: threshold,
    progress: threshold > 0 ? Math.min(1, remaining / threshold) : 0,
  };
}

export function readStoredBonusXp(): number {
  try {
    const raw = localStorage.getItem(XP_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function addStoredBonusXp(delta: number): number {
  const next = Math.max(0, readStoredBonusXp() + delta);
  try {
    localStorage.setItem(XP_STORAGE_KEY, String(next));
  } catch {
    // ignore storage failures
  }
  return next;
}

export function computeTotalXp(
  habits: HabitWithStats[],
  todayCompletedCount: number,
  todayTotalCount: number,
): number {
  const historicalCheckins = habits.reduce((sum, h) => sum + (h.stats?.totalCheckins ?? 0), 0);
  const streakBonus = habits.reduce((sum, h) => sum + (h.stats?.currentStreak ?? 0) * 10, 0);
  const todayPoints = todayCompletedCount * XP_PER_HABIT;
  const fullDayBonus = todayTotalCount > 0 && todayCompletedCount >= todayTotalCount ? XP_ALL_DONE_BONUS : 0;
  const stored = readStoredBonusXp();
  return Math.max(todayPoints + fullDayBonus, historicalCheckins * XP_PER_HABIT + streakBonus) + stored;
}

export function computeTopStreak(
  habits: HabitWithStats[],
  todayCompletedCount: number,
): number {
  const maxStored = habits.reduce((max, h) => Math.max(max, h.stats?.currentStreak ?? 0), 0);
  if (maxStored > 0) return maxStored;
  return todayCompletedCount > 0 ? 1 : 0;
}

/**
 * Computes an executive 0-100 Consistency Score blending 30-day habit adherence
 * and today's live completion rate.
 */
export function computeConsistencyScore(
  habits: HabitWithStats[],
  todayCompletedCount: number,
  todayDueCount: number,
): number {
  const todayRate = todayDueCount > 0 ? todayCompletedCount / todayDueCount : 0;
  if (habits.length === 0) return Math.round(todayRate * 100);
  const avg30d =
    habits.reduce((sum, h) => sum + Math.max(0, Math.min(1, h.stats?.range?.rate ?? 0)), 0) /
    habits.length;
  // Blend historical 30-day discipline (45%) with today's live execution (55%)
  const blended = avg30d > 0 ? avg30d * 0.45 + todayRate * 0.55 : todayRate;
  return Math.min(100, Math.max(0, Math.round(blended * 100)));
}

/**
 * Builds a 7-day execution trajectory (oldest -> today) from habit schedules and check-ins.
 */
export function buildSevenDaySeries(
  habits: HabitWithStats[],
  checkinsByHabit: Map<string, Checkin[]>,
  today: string,
  todayCompletedOverride?: number,
  todayDueOverride?: number,
): DailySeriesPoint[] {
  return Array.from({ length: 7 }, (_, idx) => {
    const offset = idx - 6; // -6 .. 0
    const date = addDays(today, offset);
    const label = WEEKDAYS[toDate(date).getDay()].slice(0, 3);

    if (offset === 0 && todayCompletedOverride !== undefined && todayDueOverride !== undefined) {
      const rate = todayDueOverride > 0 ? Math.round((todayCompletedOverride / todayDueOverride) * 100) : 0;
      return {
        date,
        label: 'Today',
        completed: todayCompletedOverride,
        scheduled: todayDueOverride,
        rate,
      };
    }

    const dueHabits = habits.filter((h) => !h.archived && isDue(h.schedule, date));
    let completed = 0;
    for (const h of dueHabits) {
      const list = checkinsByHabit.get(h.id) ?? [];
      const entry = list.find((c) => c.date === date);
      if (entry && (entry.status === 'completed' || entry.status === 'frozen')) {
        completed += 1;
      }
    }
    const scheduled = dueHabits.length;
    const rate = scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
    return { date, label, completed, scheduled, rate };
  });
}

export function getExecutiveInsight(
  doneCount: number,
  dueCount: number,
  consistencyScore: number,
  streakDays: number,
): {
  statusLabel: string;
  headline: string;
  summary: string;
  mood: 'encouraging' | 'focused' | 'celebratory';
} {
  if (dueCount === 0) {
    return {
      statusLabel: 'IDLE',
      headline: 'No protocols scheduled',
      summary: 'Define a daily habit or consult Dove AI to structure your execution plan.',
      mood: 'encouraging',
    };
  }
  if (doneCount >= dueCount) {
    return {
      statusLabel: 'OPTIMAL',
      headline: 'Daily execution complete (100%)',
      summary: `Consistency at ${consistencyScore}%. All ${dueCount} blocks cleared and ${streakDays}d streak secured.`,
      mood: 'celebratory',
    };
  }
  const remaining = dueCount - doneCount;
  const pct = Math.round((doneCount / dueCount) * 100);
  if (doneCount === 0) {
    return {
      statusLabel: 'QUEUED',
      headline: `${dueCount} daily protocols ready`,
      summary:
        streakDays > 0
          ? `Complete your first block to extend your ${streakDays}-day streak.`
          : 'Clear your highest-leverage morning block first to establish momentum.',
      mood: 'encouraging',
    };
  }
  return {
    statusLabel: 'EXECUTING',
    headline: `${pct}% complete · ${remaining} remaining`,
    summary: `Consistency trending at ${consistencyScore}%. Finish ${remaining} remaining ${remaining === 1 ? 'block' : 'blocks'} to lock the day.`,
    mood: 'focused',
  };
}

export function getCoachReaction(
  doneCount: number,
  dueCount: number,
  streakDays: number,
) {
  const insight = getExecutiveInsight(doneCount, dueCount, 0, streakDays);
  return {
    badge: insight.statusLabel,
    headline: insight.headline,
    subline: insight.summary,
    mood: insight.mood,
  };
}

export function habitProgressRatio(habit: TodayHabit): number {
  if (habit.status === 'completed' || habit.status === 'frozen') return 1;
  if (habit.targetValue && habit.progressValue !== null) {
    return Math.max(0.06, Math.min(1, habit.progressValue / habit.targetValue));
  }
  if (habit.status === 'partial') return 0.5;
  return 0;
}

export function triggerHaptic(kind: 'tap' | 'celebrate' = 'tap'): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'celebrate' ? [14, 40, 24] : 12);
    }
  } catch {
    // ignore unsupported environments
  }
}
