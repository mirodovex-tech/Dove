import { useEffect, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { WorkspaceDialog } from './WorkspaceDialog';
import { WorkspaceIcon } from './WorkspaceIcon';
import { ApiError, api } from '@/lib/api';
import {
  createHabitSchedule,
  describeHabitSchedule,
  WEEK_DAYS,
  type HabitSchedule,
} from '@/lib/habitPresentation';
import type { Habit } from '@/pages/HabitsPage';
const ICONS = ['🧘', '🏃', '📖', '💻', '💧', '🛏️', '📵', '🎯', '✍️', '🧠'];
const SECTIONS = [
  ['morning', 'Morning'],
  ['afternoon', 'Afternoon'],
  ['evening', 'Evening'],
  ['anytime', 'Any time'],
] as const;
export function HabitEditor({
  habit,
  onClose,
  onSaved,
}: {
  habit: Habit | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = habit === null;
  const [name, setName] = useState(habit?.name ?? ''),
    [description, setDescription] = useState(habit?.description ?? ''),
    [icon, setIcon] = useState(habit?.icon ?? ICONS[0]);
  const [startTime, setStartTime] = useState(habit?.startTime ?? ''),
    [duration, setDuration] = useState(String(habit?.durationMinutes ?? 15)),
    [section, setSection] = useState(habit?.timeOfDay ?? 'morning');
  const [frequency, setFrequency] = useState<HabitSchedule['type']>(
    habit?.schedule.type ?? 'daily',
  );
  const [days, setDays] = useState(
    habit?.schedule.type === 'specific_days' ? habit.schedule.daysOfWeek : [1, 2, 3, 4, 5],
  );
  const initialAmount =
    habit?.schedule.type === 'times_per_week'
      ? habit.schedule.targetPerWeek
      : habit?.schedule.type === 'every_n_days'
        ? habit.schedule.intervalDays
        : habit?.schedule.type === 'monthly'
          ? habit.schedule.dayOfMonth
          : 3;
  const [amount, setAmount] = useState(String(initialAmount)),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [discard, setDiscard] = useState(false);
  useEffect(() => {
    document
      .querySelector<HTMLElement>(
        discard ? '.ws-discard [data-autofocus]' : '.habit-form [data-autofocus]',
      )
      ?.focus();
  }, [discard]);
  function close() {
    if (busy) return;
    if (dirty) setDiscard(true);
    else onClose();
  }
  let schedulePreview = 'Choose your rhythm';
  try {
    schedulePreview = describeHabitSchedule(createHabitSchedule(frequency, days, amount));
  } catch {
    /* Inline validation on submit. */
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!name.trim()) {
      setError('Give your habit a name.');
      return;
    }
    const minutes = Number(duration);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) {
      setError('Duration must be a whole number from 5 to 480 minutes.');
      return;
    }
    let schedule: HabitSchedule;
    try {
      schedule = createHabitSchedule(frequency, days, amount);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Choose a valid schedule.');
      return;
    }
    const body = {
      name: name.trim(),
      description: description.trim() || (isNew ? undefined : null),
      icon,
      startTime: startTime || (isNew ? undefined : null),
      durationMinutes: minutes,
      timeOfDay: section,
      schedule,
    };
    setBusy(true);
    try {
      await api(isNew ? '/habits' : `/habits/${habit.id}`, {
        method: isNew ? 'POST' : 'PATCH',
        body,
      });
      onSaved();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : 'Your habit could not be saved. Your changes are still here.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkspaceDialog
      title={isNew ? 'Make a little space for a good habit.' : 'Fine-tune your habit.'}
      description="Keep it small. Give it a rhythm. Make it yours."
      onClose={close}
      busy={busy}
    >
      {discard ? (
        <div className="ws-discard">
          <h3>Leave these changes behind?</h3>
          <p>Your unsaved edits will be lost. Your saved habit won’t change.</p>
          <div className="ws-button-row">
            <button
              type="button"
              className="ws-button"
              data-autofocus
              onClick={() => setDiscard(false)}
            >
              Keep editing
            </button>
            <button type="button" className="ws-button is-danger" onClick={onClose}>
              Discard changes
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="habit-form" onChange={() => setDirty(true)}>
          <fieldset disabled={busy}>
            <div className="habit-form-preview">
              <span>{icon}</span>
              <div>
                <strong>{name.trim() || 'Your next small win'}</strong>
                <small>
                  {schedulePreview}
                  {startTime ? ` · ${startTime}` : ''}
                </small>
              </div>
            </div>
            <label className="ws-field">
              <span>Habit name</span>
              <input
                data-autofocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="A walk before the world gets loud"
                maxLength={80}
                required
                autoComplete="off"
              />
            </label>
            <label className="ws-field">
              <span>
                A little context <small>optional</small>
              </span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What will help you show up?"
                maxLength={1200}
                rows={2}
              />
            </label>
            <fieldset className="habit-icon-field">
              <legend>Pick a little personality</legend>
              <div className="habit-icon-picker">
                {ICONS.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    aria-label={
                      [
                        'Meditation',
                        'Movement',
                        'Reading',
                        'Work',
                        'Water',
                        'Sleep',
                        'Screen break',
                        'Focus',
                        'Writing',
                        'Learning',
                      ][index]
                    }
                    aria-pressed={icon === option}
                    onClick={() => {
                      setIcon(option);
                      setDirty(true);
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="ws-field-pair">
              <label className="ws-field">
                <span>
                  Start time <small>optional</small>
                </span>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </label>
              <label className="ws-field">
                <span>Duration · minutes</span>
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={1}
                  required
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </label>
            </div>
            <label className="ws-field">
              <span>Time of day</span>
              <select value={section} onChange={(e) => setSection(e.target.value)}>
                {SECTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ws-field">
              <span>Your rhythm</span>
              <select
                value={frequency}
                onChange={(e) => {
                  const value = e.target.value as HabitSchedule['type'];
                  setFrequency(value);
                  setAmount(value === 'every_n_days' ? '2' : value === 'monthly' ? '1' : '3');
                }}
              >
                <option value="daily">Every day</option>
                <option value="specific_days">On certain weekdays</option>
                <option value="times_per_week">A number of times each week</option>
                <option value="every_n_days">Every few days</option>
                <option value="monthly">Once a month</option>
              </select>
            </label>
            {frequency === 'specific_days' && (
              <fieldset className="habit-days-field">
                <legend>Choose your days</legend>
                <div className="habit-days">
                  {WEEK_DAYS.map((day, index) => (
                    <button
                      type="button"
                      key={day}
                      aria-label={day}
                      aria-pressed={days.includes(index)}
                      onClick={() => {
                        setDirty(true);
                        setDays((old) =>
                          old.includes(index) ? old.filter((d) => d !== index) : [...old, index],
                        );
                      }}
                    >
                      {day.slice(0, 2)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {['times_per_week', 'every_n_days', 'monthly'].includes(frequency) && (
              <label className="ws-field">
                <span>
                  {frequency === 'times_per_week'
                    ? 'Times per week'
                    : frequency === 'every_n_days'
                      ? 'Days between sessions'
                      : 'Day of the month'}
                </span>
                <input
                  type="number"
                  min={frequency === 'every_n_days' ? 2 : 1}
                  max={frequency === 'times_per_week' ? 7 : frequency === 'monthly' ? 31 : 365}
                  step={1}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            )}
            {error && <Alert tone="error">{error}</Alert>}
            <div className="ws-dialog-actions">
              <button type="button" className="ws-button" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="ws-button is-primary">
                {busy ? 'Saving…' : isNew ? 'Create habit' : 'Save changes'}
                <WorkspaceIcon name="check" size={16} />
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </WorkspaceDialog>
  );
}
