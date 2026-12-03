import { useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import type { ApiError } from '../lib/api';
import { orderedWeekdays, WEEKDAYS } from '../lib/dates';
import type { Schedule } from '../lib/types';
import { Button, cx, ErrorAlert } from './ui';

export type HabitFormValues = {
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: Schedule;
  reminderTime: string | null;
};

const COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#14B8A6'];

const EMOJIS = ['🏃', '📖', '🧘', '💧', '🥗', '😴', '✍️', '🎸', '🧹', '📵', '🚶', '🍎', '💪', '🧠', '☀️', '🌙'];

const SCHEDULE_OPTIONS: { value: Schedule['type']; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'specific_days', label: 'Certain days' },
  { value: 'times_per_week', label: 'Some days a week' },
];

export function toFormValues(habit?: {
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: Schedule;
  reminderTime: string | null;
}): HabitFormValues {
  return {
    name: habit?.name ?? '',
    description: habit?.description ?? null,
    icon: habit?.icon ?? null,
    color: habit?.color ?? null,
    schedule: habit?.schedule ?? { type: 'daily' },
    reminderTime: habit?.reminderTime ?? null,
  };
}

export function HabitForm({
  initial,
  submitLabel,
  busy,
  error,
  weekStartsOn,
  onSubmit,
  onCancel,
}: {
  initial: HabitFormValues;
  submitLabel: string;
  busy: boolean;
  error: ApiError | null;
  weekStartsOn: number;
  onSubmit: (values: HabitFormValues) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? '');
  const [icon, setIcon] = useState(initial.icon ?? '');
  const [color, setColor] = useState(initial.color);
  const [scheduleType, setScheduleType] = useState<Schedule['type']>(initial.schedule.type);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    initial.schedule.type === 'specific_days' ? initial.schedule.daysOfWeek : [],
  );
  const [targetPerWeek, setTargetPerWeek] = useState(
    initial.schedule.type === 'times_per_week' ? initial.schedule.targetPerWeek : 3,
  );
  const [reminderTime, setReminderTime] = useState(initial.reminderTime ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const toggleDay = (day: number) => {
    setDaysOfWeek((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);

    if (!name.trim()) {
      setProblem('Give the habit a name.');
      return;
    }
    if (scheduleType === 'specific_days' && daysOfWeek.length === 0) {
      setProblem('Pick at least one day of the week.');
      return;
    }

    const schedule: Schedule =
      scheduleType === 'specific_days'
        ? { type: 'specific_days', daysOfWeek: [...daysOfWeek].sort((a, b) => a - b) }
        : scheduleType === 'times_per_week'
          ? { type: 'times_per_week', targetPerWeek }
          : { type: 'daily' };

    onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      icon: icon.trim() || null,
      color,
      schedule,
      reminderTime: reminderTime || null,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label className="label" htmlFor="habit-name">
          Name
        </label>
        <input
          id="habit-name"
          className="input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Read 20 pages"
          maxLength={80}
          autoFocus
        />
      </div>

      <div>
        <label className="label" htmlFor="habit-description">
          Description <span className="font-normal text-stone-400">(optional)</span>
        </label>
        <textarea
          id="habit-description"
          className="input min-h-20 resize-y"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Anything that helps: before bed, with a cup of tea…"
          maxLength={500}
        />
      </div>

      <div>
        <span className="label">Icon</span>
        <div className="flex flex-wrap gap-1.5">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setIcon(icon === emoji ? '' : emoji)}
              aria-pressed={icon === emoji}
              className={cx(
                'flex h-9 w-9 items-center justify-center rounded-xl border text-lg transition',
                icon === emoji
                  ? 'border-stone-900 bg-stone-100'
                  : 'border-stone-200 bg-white hover:bg-stone-50',
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Colour</span>
        <div className="flex flex-wrap items-center gap-2">
          {COLORS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setColor(color === value ? null : value)}
              aria-label={`Colour ${value}`}
              aria-pressed={color === value}
              className={cx(
                'flex h-8 w-8 items-center justify-center rounded-full text-white transition',
                color === value ? 'ring-2 ring-stone-900 ring-offset-2' : 'hover:opacity-80',
              )}
              style={{ backgroundColor: value }}
            >
              {color === value && <Check className="h-4 w-4" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </div>

      <fieldset>
        <legend className="label">Schedule</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SCHEDULE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setScheduleType(option.value)}
              aria-pressed={scheduleType === option.value}
              className={cx(
                'rounded-xl border px-3 py-2.5 text-sm font-medium transition',
                scheduleType === option.value
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        {scheduleType === 'specific_days' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {orderedWeekdays(weekStartsOn).map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                aria-pressed={daysOfWeek.includes(day)}
                className={cx(
                  'h-11 w-11 rounded-xl border text-sm font-medium transition',
                  daysOfWeek.includes(day)
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50',
                )}
              >
                {WEEKDAYS[day]}
              </button>
            ))}
          </div>
        )}

        {scheduleType === 'times_per_week' && (
          <div className="mt-3 flex items-center gap-3">
            <input
              type="range"
              min={1}
              max={7}
              value={targetPerWeek}
              onChange={(event) => setTargetPerWeek(Number(event.target.value))}
              aria-label="Days per week"
              className="h-2 flex-1 accent-stone-900"
            />
            <span className="w-24 text-sm text-stone-600">
              {targetPerWeek} {targetPerWeek === 1 ? 'day' : 'days'} a week
            </span>
          </div>
        )}
      </fieldset>

      <div>
        <label className="label" htmlFor="habit-reminder">
          Reminder <span className="font-normal text-stone-400">(optional)</span>
        </label>
        <input
          id="habit-reminder"
          type="time"
          className="input w-40"
          value={reminderTime}
          onChange={(event) => setReminderTime(event.target.value)}
        />
      </div>

      {problem && <p className="text-sm text-red-600">{problem}</p>}
      <ErrorAlert error={error} />

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
