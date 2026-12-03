import type { Schedule } from './streaks.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A schedule in plain words, e.g. "Mon, Wed, Fri" or "3 times a week". */
export function describeSchedule(schedule: Schedule): string {
  if (schedule.type === 'daily') return 'every day';
  if (schedule.type === 'specific_days') {
    return schedule.daysOfWeek.map((day) => DAY_NAMES[day]).join(', ');
  }
  return `${schedule.targetPerWeek} ${schedule.targetPerWeek === 1 ? 'time' : 'times'} a week`;
}
