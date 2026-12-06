import { useState, type FormEvent } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { ApiError } from '../lib/api';
import { orderedWeekdays, WEEKDAYS } from '../lib/dates';
import { useDraftState } from '../lib/hooks';
import type { EnergyLevel, Habit, Schedule, TimeOfDay } from '../lib/types';
import { Button, cx, ErrorAlert } from './ui';

export type HabitFormValues = {
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: Schedule;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: TimeOfDay | null;
  energyLevel: EnergyLevel | null;
  stackedAfterHabitId: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  reminderTime: string | null;
};

const COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#8B5CF6', '#14B8A6'];

const EMOJIS = ['🏃', '📖', '🧘', '💧', '🥗', '😴', '✍️', '🎸', '🧹', '📵', '🚶', '🍎', '💪', '🧠', '☀️', '🌙'];

const SCHEDULE_OPTIONS: { value: Schedule['type']; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'specific_days', label: 'Certain days' },
  { value: 'times_per_week', label: 'Times / week' },
  { value: 'every_n_days', label: 'Every N days' },
  { value: 'monthly', label: 'Monthly' },
];

const SECTION_OPTIONS: { value: TimeOfDay; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'anytime', label: 'Anytime' },
];

const ENERGY_OPTIONS: { value: EnergyLevel; label: string }[] = [
  { value: 'low', label: 'Low energy' },
  { value: 'medium', label: 'Steady' },
  { value: 'deep', label: 'Deep focus' },
];

const DURATION_PRESETS = [10, 15, 20, 30, 45, 60];

const SMART_HABIT_TEMPLATES: Array<{
  label: string;
  name: string;
  icon: string;
  durationMinutes: number;
  timeOfDay: TimeOfDay;
  energyLevel: EnergyLevel;
  minimumLabel: string;
}> = [
  {
    label: 'Morning Walk · 15m',
    name: 'Morning brisk walk',
    icon: '🚶',
    durationMinutes: 15,
    timeOfDay: 'morning',
    energyLevel: 'medium',
    minimumLabel: '5m walk outside',
  },
  {
    label: 'Deep Work · 30m',
    name: 'Deep focus sprint',
    icon: '🧠',
    durationMinutes: 30,
    timeOfDay: 'morning',
    energyLevel: 'deep',
    minimumLabel: '10m distraction-free',
  },
  {
    label: 'Read · 20m',
    name: 'Read 20 pages',
    icon: '📖',
    durationMinutes: 20,
    timeOfDay: 'evening',
    energyLevel: 'low',
    minimumLabel: '2 pages before bed',
  },
  {
    label: 'Hydrate & Stretch · 10m',
    name: 'Hydrate & mobility stretch',
    icon: '💧',
    durationMinutes: 10,
    timeOfDay: 'morning',
    energyLevel: 'low',
    minimumLabel: '1 glass of water',
  },
];

export function toFormValues(habit?: Partial<Habit>): HabitFormValues {
  const isNew = !habit?.id;
  return {
    name: habit?.name ?? '',
    description: habit?.description ?? null,
    icon: habit?.icon ?? (isNew ? '☀️' : null),
    color: habit?.color ?? null,
    schedule: habit?.schedule ?? { type: 'daily' },
    startDate: habit?.startDate ?? null,
    endDate: habit?.endDate ?? null,
    startTime: habit?.startTime ?? null,
    durationMinutes: habit?.durationMinutes ?? (isNew ? 15 : null),
    timeOfDay: habit?.timeOfDay ?? (isNew ? 'morning' : null),
    energyLevel: habit?.energyLevel ?? (isNew ? 'medium' : null),
    stackedAfterHabitId: habit?.stackedAfterHabitId ?? null,
    targetValue: habit?.targetValue ?? null,
    targetUnit: habit?.targetUnit ?? null,
    minimumLabel: habit?.minimumLabel ?? null,
    reminderTime: habit?.reminderTime ?? null,
  };
}

export function HabitForm({
  initial,
  submitLabel,
  busy,
  error,
  weekStartsOn,
  existingHabits = [],
  currentHabitId,
  onSubmit,
  onCancel,
}: {
  initial: HabitFormValues;
  submitLabel: string;
  busy: boolean;
  error: ApiError | null;
  weekStartsOn: number;
  existingHabits?: Habit[];
  currentHabitId?: string;
  onSubmit: (values: HabitFormValues) => void;
  onCancel?: () => void;
}) {
  const draftScope = currentHabitId ? null : 'dove.draft.habitForm';
  const [name, setName, clearNameDraft] = useDraftState(
    draftScope ? `${draftScope}.name` : null,
    initial.name,
  );
  const [description, setDescription, clearDescDraft] = useDraftState(
    draftScope ? `${draftScope}.description` : null,
    initial.description ?? '',
  );
  const [icon, setIcon] = useState(initial.icon ?? '');
  const [color, setColor] = useState(initial.color);
  const [scheduleType, setScheduleType] = useState<Schedule['type']>(initial.schedule.type);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    initial.schedule.type === 'specific_days' ? initial.schedule.daysOfWeek : [],
  );
  const [targetPerWeek, setTargetPerWeek] = useState(
    initial.schedule.type === 'times_per_week' ? initial.schedule.targetPerWeek : 3,
  );
  const [intervalDays, setIntervalDays] = useState(
    initial.schedule.type === 'every_n_days' ? initial.schedule.intervalDays : 2,
  );
  const [dayOfMonth, setDayOfMonth] = useState(
    initial.schedule.type === 'monthly' ? initial.schedule.dayOfMonth : 1,
  );

  const [startTime, setStartTime] = useState(initial.startTime ?? '');
  const [durationMinutes, setDurationMinutes] = useState<string>(
    initial.durationMinutes ? String(initial.durationMinutes) : '',
  );
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay | ''>(initial.timeOfDay ?? '');
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel | ''>(initial.energyLevel ?? '');

  const hasAdvancedInit = Boolean(
    initial.stackedAfterHabitId ||
      initial.targetValue ||
      initial.minimumLabel ||
      initial.startDate ||
      initial.endDate ||
      initial.reminderTime,
  );
  const [showAdvanced, setShowAdvanced] = useState(hasAdvancedInit);

  const [stackedAfterHabitId, setStackedAfterHabitId] = useState(
    initial.stackedAfterHabitId ?? '',
  );
  const [targetValue, setTargetValue] = useState<string>(
    initial.targetValue ? String(initial.targetValue) : '',
  );
  const [targetUnit, setTargetUnit] = useState(initial.targetUnit ?? '');
  const [minimumLabel, setMinimumLabel] = useState(initial.minimumLabel ?? '');
  const [startDate, setStartDate] = useState(initial.startDate ?? '');
  const [endDate, setEndDate] = useState(initial.endDate ?? '');
  const [reminderTime, setReminderTime] = useState(initial.reminderTime ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const stackCandidates = existingHabits.filter(
    (h) => !h.archived && h.id !== currentHabitId,
  );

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
    if (startDate && endDate && startDate > endDate) {
      setProblem('Sprint end date must be on or after the start date.');
      return;
    }

    const parsedDur = durationMinutes.trim() ? Number(durationMinutes) : null;
    if (parsedDur !== null && (Number.isNaN(parsedDur) || parsedDur < 5 || parsedDur > 480)) {
      setProblem('Duration must be between 5 and 480 minutes.');
      return;
    }

    const parsedTarget = targetValue.trim() ? Number(targetValue) : null;
    if (parsedTarget !== null && (Number.isNaN(parsedTarget) || parsedTarget < 1)) {
      setProblem('Target value must be at least 1.');
      return;
    }

    const schedule: Schedule =
      scheduleType === 'specific_days'
        ? { type: 'specific_days', daysOfWeek: [...daysOfWeek].sort((a, b) => a - b) }
        : scheduleType === 'times_per_week'
          ? { type: 'times_per_week', targetPerWeek }
          : scheduleType === 'every_n_days'
            ? { type: 'every_n_days', intervalDays: Math.max(2, Math.min(365, intervalDays)) }
            : scheduleType === 'monthly'
              ? { type: 'monthly', dayOfMonth: Math.max(1, Math.min(31, dayOfMonth)) }
              : { type: 'daily' };

    clearNameDraft();
    clearDescDraft();
    onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      icon: icon.trim() || null,
      color,
      schedule,
      startDate: startDate || null,
      endDate: endDate || null,
      startTime: startTime || null,
      durationMinutes: parsedDur,
      timeOfDay: timeOfDay || null,
      energyLevel: energyLevel || null,
      stackedAfterHabitId: stackedAfterHabitId || null,
      targetValue: parsedTarget,
      targetUnit: targetUnit.trim() || null,
      minimumLabel: minimumLabel.trim() || null,
      reminderTime: reminderTime || null,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      {!currentHabitId && (
        <div className="rounded-2xl border-[1.5px] border-zinc-200 bg-zinc-50 p-3.5 dark:border-white/[0.14] dark:bg-white/[0.03]">
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Smart Defaults · Tap a starter or customize below (15m daily morning pre-selected)
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {SMART_HABIT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setName(tpl.name);
                  setIcon(tpl.icon);
                  setDurationMinutes(String(tpl.durationMinutes));
                  setTimeOfDay(tpl.timeOfDay);
                  setEnergyLevel(tpl.energyLevel);
                  setMinimumLabel(tpl.minimumLabel);
                }}
                className={cx(
                  'min-h-[38px] rounded-xl border-[1.5px] px-3 py-1.5 text-xs font-semibold transition',
                  name === tpl.name
                    ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-[#121212]'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-white/30',
                )}
              >
                {tpl.icon} {tpl.label}
              </button>
            ))}
          </div>
        </div>
      )}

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
          Description <span className="font-normal text-zinc-500">(optional)</span>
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

      <div className="grid gap-4 sm:grid-cols-2">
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
                  'flex h-8 w-8 items-center justify-center rounded-xl border text-base transition',
                  icon === emoji
                    ? 'border-white bg-white/15'
                    : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]',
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
                  'habit-color-swatch flex h-8 w-8 items-center justify-center rounded-full text-white transition',
                  color === value
                    ? 'ring-2 ring-zinc-900 dark:ring-white ring-offset-2 ring-offset-white dark:ring-offset-[#0c0c10]'
                    : 'hover:opacity-85',
                )}
                style={{ backgroundColor: value }}
              >
                {color === value && <Check className="h-4 w-4" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="label">Recurrence</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {SCHEDULE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setScheduleType(option.value)}
              aria-pressed={scheduleType === option.value}
              className={cx(
                'rounded-xl border px-2.5 py-2 text-xs font-medium transition sm:text-sm',
                scheduleType === option.value
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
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
                  'h-10 w-10 rounded-xl border text-xs font-medium transition sm:h-11 sm:w-11 sm:text-sm',
                  daysOfWeek.includes(day)
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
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
              className="h-2 flex-1 accent-white"
            />
            <span className="w-24 text-sm text-zinc-400">
              {targetPerWeek} {targetPerWeek === 1 ? 'day' : 'days'} / wk
            </span>
          </div>
        )}

        {scheduleType === 'every_n_days' && (
          <div className="mt-3 flex items-center gap-3">
            <label htmlFor="interval-days" className="text-sm text-zinc-400">
              Repeat every
            </label>
            <input
              id="interval-days"
              type="number"
              min={2}
              max={365}
              className="input w-24"
              value={intervalDays}
              onChange={(event) => setIntervalDays(Number(event.target.value) || 2)}
            />
            <span className="text-sm text-zinc-400">days</span>
          </div>
        )}

        {scheduleType === 'monthly' && (
          <div className="mt-3 flex items-center gap-3">
            <label htmlFor="day-of-month" className="text-sm text-zinc-400">
              Day of month
            </label>
            <input
              id="day-of-month"
              type="number"
              min={1}
              max={31}
              className="input w-24"
              value={dayOfMonth}
              onChange={(event) => setDayOfMonth(Number(event.target.value) || 1)}
            />
            <span className="text-xs text-zinc-500">
              (clamps to the last day on shorter months)
            </span>
          </div>
        )}
      </fieldset>

      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-4">
        <p className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">
          Time blocking &amp; energy
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="habit-start-time">
              Start time <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <input
              id="habit-start-time"
              type="time"
              className="input"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="habit-duration">
              Duration (minutes)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                id="habit-duration"
                type="number"
                min={5}
                max={480}
                placeholder="25"
                className="input w-24"
                value={durationMinutes}
                onChange={(event) => setDurationMinutes(event.target.value)}
              />
              {DURATION_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationMinutes(String(mins))}
                  className={cx(
                    'rounded-lg border px-2 py-1 text-xs font-medium transition',
                    Number(durationMinutes) === mins
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                  )}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="label">Day section</span>
            <div className="grid grid-cols-2 gap-1.5">
              {SECTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTimeOfDay(timeOfDay === opt.value ? '' : opt.value)}
                  className={cx(
                    'rounded-xl border px-2.5 py-1.5 text-xs font-medium transition',
                    timeOfDay === opt.value
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label">Focus energy</span>
            <div className="grid grid-cols-3 gap-1.5">
              {ENERGY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setEnergyLevel(energyLevel === opt.value ? '' : opt.value)}
                  className={cx(
                    'rounded-xl border px-2 py-1.5 text-xs font-medium transition',
                    energyLevel === opt.value
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white"
        >
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          Habit stacking, measurable targets, busy-day fallback &amp; sprints
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-4 rounded-2xl border border-white/[0.08] bg-[#0a0a0e] p-4">
            {stackCandidates.length > 0 && (
              <div>
                <label className="label" htmlFor="habit-stack">
                  Habit stack (“After I finish…”)
                </label>
                <select
                  id="habit-stack"
                  className="input"
                  value={stackedAfterHabitId}
                  onChange={(event) => setStackedAfterHabitId(event.target.value)}
                >
                  <option value="">None (standalone habit)</option>
                  {stackCandidates.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.icon ? `${h.icon} ` : ''}
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="habit-target-value">
                  Measurable target <span className="font-normal text-zinc-500">(optional)</span>
                </label>
                <input
                  id="habit-target-value"
                  type="number"
                  min={1}
                  max={100000}
                  placeholder="20"
                  className="input"
                  value={targetValue}
                  onChange={(event) => setTargetValue(event.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="habit-target-unit">
                  Unit <span className="font-normal text-zinc-500">(e.g. pages, mins, km)</span>
                </label>
                <input
                  id="habit-target-unit"
                  className="input"
                  placeholder="pages"
                  maxLength={24}
                  value={targetUnit}
                  onChange={(event) => setTargetUnit(event.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="habit-minimum">
                Busy-day minimum fallback{' '}
                <span className="font-normal text-zinc-500">(keeps streak alive on hard days)</span>
              </label>
              <input
                id="habit-minimum"
                className="input"
                placeholder="Read 5 pages or Walk 10 mins"
                maxLength={80}
                value={minimumLabel}
                onChange={(event) => setMinimumLabel(event.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="habit-start-date">
                  Sprint start date
                </label>
                <input
                  id="habit-start-date"
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="habit-end-date">
                  Sprint end date
                </label>
                <input
                  id="habit-end-date"
                  type="date"
                  className="input"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="habit-reminder">
                  Reminder
                </label>
                <input
                  id="habit-reminder"
                  type="time"
                  className="input"
                  value={reminderTime}
                  onChange={(event) => setReminderTime(event.target.value)}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {problem && <p className="text-sm font-medium text-zinc-900 dark:text-white">{problem}</p>}
      <ErrorAlert error={error} />

      <div className="flex justify-end gap-2 pt-3">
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
