import test from 'node:test';
import assert from 'node:assert/strict';
import { createHabitSchedule, describeHabitSchedule } from '../src/lib/habitPresentation';
test('all five existing schedule types retain their actual meaning', () => {
  assert.equal(describeHabitSchedule({ type: 'daily' }), 'Every day');
  assert.equal(
    describeHabitSchedule({ type: 'specific_days', daysOfWeek: [5, 1, 3] }),
    'Mon · Wed · Fri',
  );
  assert.equal(
    describeHabitSchedule({ type: 'times_per_week', targetPerWeek: 3 }),
    '3 times a week',
  );
  assert.equal(describeHabitSchedule({ type: 'every_n_days', intervalDays: 4 }), 'Every 4 days');
  assert.equal(describeHabitSchedule({ type: 'monthly', dayOfMonth: 20 }), 'Monthly · day 20');
});
test('weekday formatting does not reorder the stored source array', () => {
  const days = [5, 1, 3];
  describeHabitSchedule({ type: 'specific_days', daysOfWeek: days });
  assert.deepEqual(days, [5, 1, 3]);
});
test('all seven weekdays are described as every day', () =>
  assert.equal(
    describeHabitSchedule({ type: 'specific_days', daysOfWeek: [0, 1, 2, 3, 4, 5, 6] }),
    'Every day',
  ));
test('specific days are canonical and unique', () =>
  assert.deepEqual(createHabitSchedule('specific_days', [5, 1, 1, 3], ''), {
    type: 'specific_days',
    daysOfWeek: [1, 3, 5],
  }));
test('empty or invalid weekdays are rejected', () => {
  for (const days of [[], [-1], [7], [1.5]])
    assert.throws(() => createHabitSchedule('specific_days', days, ''));
});
test('daily schedule has no irrelevant fields', () =>
  assert.deepEqual(createHabitSchedule('daily', [], ''), { type: 'daily' }));
test('weekly targets are preserved rather than converted to daily', () =>
  assert.deepEqual(createHabitSchedule('times_per_week', [], '3'), {
    type: 'times_per_week',
    targetPerWeek: 3,
  }));
test('interval and monthly payloads match existing API', () => {
  assert.deepEqual(createHabitSchedule('every_n_days', [], '7'), {
    type: 'every_n_days',
    intervalDays: 7,
  });
  assert.deepEqual(createHabitSchedule('monthly', [], '31'), { type: 'monthly', dayOfMonth: 31 });
});
test('invalid numeric frequency values never silently fall back', () => {
  for (const amount of ['', '0', '-1', '1.5', 'abc', 'Infinity', '8'])
    assert.throws(() => createHabitSchedule('times_per_week', [], amount));
  for (const amount of ['1', '366'])
    assert.throws(() => createHabitSchedule('every_n_days', [], amount));
  for (const amount of ['0', '32']) assert.throws(() => createHabitSchedule('monthly', [], amount));
});
