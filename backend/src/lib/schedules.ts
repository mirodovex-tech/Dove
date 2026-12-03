import type { Schedule } from './streaks.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** A schedule in plain words, e.g. "Mon, Wed, Fri", "every 3 days", or "monthly on the 15th". */
export function describeSchedule(schedule: Schedule): string {
  if (schedule.type === 'daily') return 'every day';
  if (schedule.type === 'specific_days') {
    return schedule.daysOfWeek.map((day) => DAY_NAMES[day]).join(', ');
  }
  if (schedule.type === 'every_n_days') {
    return schedule.intervalDays === 1 ? 'every day' : `every ${schedule.intervalDays} days`;
  }
  if (schedule.type === 'monthly') {
    return `monthly on the ${ordinal(schedule.dayOfMonth)}`;
  }
  return `${schedule.targetPerWeek} ${schedule.targetPerWeek === 1 ? 'time' : 'times'} a week`;
}
