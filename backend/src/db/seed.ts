import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { addDays, dayOfWeek, todayInTimezone } from '../lib/dates.js';
import { hashPassword } from '../lib/password.js';
import type { Schedule } from '../lib/streaks.js';
import { toScheduleColumns } from '../services/habits.js';
import { createDatabase, type AppDatabase } from './client.js';
import { runMigrations } from './migrate.js';
import { checkins, habits, users, type CheckinRow, type HabitRow } from './schema.js';

/** Credentials for the account created by `npm run db:seed`. */
export const DEMO_ACCOUNT = {
  email: 'demo@example.com',
  password: 'Demo1234!',
  name: 'Demo User',
};

const TIMEZONE = 'UTC';
const HISTORY_DAYS = 90;

type DemoHabit = {
  name: string;
  description: string;
  icon: string;
  color: string;
  schedule: Schedule;
  startTime?: string;
  durationMinutes?: number;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'anytime';
  energyLevel?: 'low' | 'medium' | 'deep';
  targetValue?: number;
  targetUnit?: string;
  minimumLabel?: string;
  /** Chance of completing the habit on a day it could be done. */
  consistency: number;
  /** Whether it is already checked in for today. */
  doneToday: boolean;
  archived?: boolean;
};

const DEMO_HABITS: DemoHabit[] = [
  {
    name: 'Read 20 pages',
    description: 'Before bed, no screens.',
    icon: '📖',
    color: '#4F46E5',
    schedule: { type: 'daily' },
    startTime: '20:30',
    durationMinutes: 25,
    timeOfDay: 'evening',
    energyLevel: 'low',
    targetValue: 20,
    targetUnit: 'pages',
    minimumLabel: 'Read 5 pages',
    consistency: 0.85,
    doneToday: true,
  },
  {
    name: 'Morning run',
    description: '5 km at an easy pace.',
    icon: '🏃',
    color: '#16A34A',
    schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
    startTime: '06:45',
    durationMinutes: 35,
    timeOfDay: 'morning',
    energyLevel: 'deep',
    targetValue: 5,
    targetUnit: 'km',
    minimumLabel: 'Walk 10 mins',
    consistency: 0.8,
    doneToday: false,
  },
  {
    name: 'Meditate 10 minutes',
    description: 'Right after waking up.',
    icon: '🧘',
    color: '#F59E0B',
    schedule: { type: 'daily' },
    startTime: '06:30',
    durationMinutes: 10,
    timeOfDay: 'morning',
    energyLevel: 'low',
    minimumLabel: '3 slow breaths',
    consistency: 0.65,
    doneToday: false,
  },
  {
    name: 'Call a friend',
    description: 'Anyone, just to catch up.',
    icon: '📞',
    color: '#EC4899',
    schedule: { type: 'times_per_week', targetPerWeek: 2 },
    timeOfDay: 'afternoon',
    energyLevel: 'medium',
    durationMinutes: 20,
    consistency: 0.8,
    doneToday: false,
  },
  {
    name: 'Stretch',
    description: 'An old routine, kept for the history.',
    icon: '🤸',
    color: '#06B6D4',
    schedule: { type: 'daily' },
    consistency: 0.5,
    doneToday: false,
    archived: true,
  },
];

/** Small deterministic random generator so the demo data is the same every run. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedDatabase(db: AppDatabase): Promise<boolean> {
  if (config.isProduction) throw new Error('Demo seeding is forbidden in production.');
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, DEMO_ACCOUNT.email))
    .limit(1);
  if (existing) {
    return false;
  }

  const now = new Date().toISOString();
  const userId = randomUUID();
  const today = todayInTimezone(TIMEZONE);
  const random = mulberry32(20261203);

  const habitRows: HabitRow[] = [];
  const checkinRows: CheckinRow[] = [];

  DEMO_HABITS.forEach((demo, index) => {
    const habitId = randomUUID();
    habitRows.push({
      id: habitId,
      userId,
      name: demo.name,
      description: demo.description,
      color: demo.color,
      icon: demo.icon,
      ...toScheduleColumns(demo.schedule),
      startDate: null,
      endDate: null,
      startTime: demo.startTime ?? null,
      durationMinutes: demo.durationMinutes ?? null,
      timeOfDay: demo.timeOfDay ?? null,
      energyLevel: demo.energyLevel ?? null,
      stackedAfterHabitId: null,
      targetValue: demo.targetValue ?? null,
      targetUnit: demo.targetUnit ?? null,
      minimumLabel: demo.minimumLabel ?? null,
      reminderTime: null,
      archivedAt: demo.archived ? now : null,
      // Stagger creation times so the list has a stable order.
      createdAt: new Date(Date.now() - (DEMO_HABITS.length - index) * 1000).toISOString(),
      updatedAt: now,
    });

    for (let daysAgo = HISTORY_DAYS - 1; daysAgo >= 0; daysAgo -= 1) {
      const date = addDays(today, -daysAgo);

      // Only consider days the habit could be done on.
      if (demo.schedule.type === 'specific_days') {
        if (!demo.schedule.daysOfWeek.includes(dayOfWeek(date))) continue;
      } else if (demo.schedule.type === 'times_per_week') {
        if (![1, 4].includes(dayOfWeek(date))) continue;
      }

      // Today is either definitely done or definitely not done, so the demo
      // shows both states. Earlier days are left to chance.
      if (daysAgo === 0 && !demo.doneToday) continue;
      if (daysAgo > 0 && random() > demo.consistency) continue;

      checkinRows.push({
        id: randomUUID(),
        habitId,
        userId,
        date,
        note: random() < 0.1 ? 'Felt good today.' : null,
        progressValue: demo.targetValue ?? null,
        isMinimum: false,
        status: 'completed',
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  const passwordHash = await hashPassword(DEMO_ACCOUNT.password);

  await db.transaction(async (tx) => {
    await tx.insert(users)
      .values({
        id: userId,
        email: DEMO_ACCOUNT.email,
        passwordHash,
        name: DEMO_ACCOUNT.name,
        avatarId: 'preset:aurora-dove',
        timezone: TIMEZONE,
        weekStartsOn: 1,
        subscriptionTier: 'ultra',
        subscriptionUpdatedAt: now,
        gender: 'Prefer not to say',
        age: 28,
        educationLevel: "Bachelor's Degree",
        interestedSkills: ['Business & Sales', 'Productivity & Habits'],
        dreamsText: 'Build steady daily health habits and grow a calm, sustainable local business.',
        onboardingPlanNote: 'Daily movement, deep reading, mindfulness, and weekly outreach.',
        onboardingCompleted: true,
        wakeTime: '06:30',
        sleepTime: '22:30',
        workHoursJson: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', label: 'Work hours' }],
        calendarIcsUrl: null,
        vacationStart: null,
        vacationEnd: null,
        createdAt: now,
        updatedAt: now,
      });
    await tx.insert(habits).values(habitRows);
    await tx.insert(checkins).values(checkinRows);
  });

  console.log(`Created ${DEMO_ACCOUNT.email} with ${habitRows.length} habits.`);
  console.log(`Password: ${DEMO_ACCOUNT.password}`);
  console.log(`Added ${checkinRows.length} check-ins over the last ${HISTORY_DAYS} days.`);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (config.isProduction) throw new Error('Demo seed command is development-only.');
  const db = createDatabase(config.databaseUrl ?? config.databasePath);
  await runMigrations(db);
  const created = await seedDatabase(db);
  if (!created) {
    console.log(`Demo account ${DEMO_ACCOUNT.email} already exists; nothing to do.`);
  }
  await db.close?.();
}
