export type HabitSchedule =
  | { type: 'daily' }
  | { type: 'specific_days'; daysOfWeek: number[] }
  | { type: 'times_per_week'; targetPerWeek: number }
  | { type: 'every_n_days'; intervalDays: number }
  | { type: 'monthly'; dayOfMonth: number };
export const WEEK_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
export function describeHabitSchedule(schedule: HabitSchedule): string {
  switch (schedule.type) {
    case 'daily':
      return 'Every day';
    case 'specific_days':
      return schedule.daysOfWeek.length === 7
        ? 'Every day'
        : [...schedule.daysOfWeek]
            .sort((a, b) => a - b)
            .map((day) => WEEK_DAYS[day]?.slice(0, 3))
            .join(' · ');
    case 'times_per_week':
      return `${schedule.targetPerWeek} time${schedule.targetPerWeek === 1 ? '' : 's'} a week`;
    case 'every_n_days':
      return `Every ${schedule.intervalDays} days`;
    case 'monthly':
      return `Monthly · day ${schedule.dayOfMonth}`;
  }
}
export function createHabitSchedule(
  type: HabitSchedule['type'],
  days: number[],
  amount: string,
): HabitSchedule {
  if (type === 'daily') return { type };
  if (type === 'specific_days') {
    const sorted = [...new Set(days)].sort((a, b) => a - b);
    if (!sorted.length || sorted.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
      throw Error('Choose at least one valid weekday.');
    return { type, daysOfWeek: sorted };
  }
  const n = Number(amount),
    min = type === 'every_n_days' ? 2 : 1,
    max = type === 'times_per_week' ? 7 : type === 'monthly' ? 31 : 365;
  if (!amount.trim() || !Number.isInteger(n) || n < min || n > max)
    throw Error(`Enter a whole number from ${min} to ${max}.`);
  if (type === 'times_per_week') return { type, targetPerWeek: n };
  if (type === 'every_n_days') return { type, intervalDays: n };
  return { type, dayOfMonth: n };
}
