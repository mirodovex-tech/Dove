/**
 * Add or change one habit.
 *
 * A bottom sheet rather than a page, because building a habit is a small job
 * that should not cost a navigation. Dove asks the questions in the order you
 * would actually answer them: what is it, when, how long.
 */
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { ApiError, api } from '@/lib/api';
import type { Habit } from '@/pages/HabitsPage';

const FIELD =
  'w-full rounded-xl border border-line bg-cream/60 px-4 py-2.5 text-[15px] outline-none transition focus:border-sage focus:bg-white';

const ICONS = ['🧘', '🏃', '📖', '💻', '💧', '🛏️', '📵', '🎯', '✍️', '🧠'];
const SECTIONS = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'anytime', label: 'Any time' },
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

  const [name, setName] = useState(habit?.name ?? '');
  const [description, setDescription] = useState(habit?.description ?? '');
  const [icon, setIcon] = useState(habit?.icon ?? ICONS[0]);
  const [startTime, setStartTime] = useState(habit?.startTime ?? '');
  const [duration, setDuration] = useState(String(habit?.durationMinutes ?? 15));
  const [section, setSection] = useState(habit?.timeOfDay ?? 'morning');
  const [daily, setDaily] = useState(habit?.schedule.type !== 'specific_days');
  const [days, setDays] = useState<number[]>(habit?.schedule.daysOfWeek ?? [1, 2, 3, 4, 5]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('It needs a name.');
      return;
    }
    if (!daily && days.length === 0) {
      setError('Pick at least one day.');
      return;
    }

    const body: Record<string, unknown> = {
      name: name.trim(),
      description: description.trim() || undefined,
      icon,
      startTime: startTime || undefined,
      durationMinutes: Number(duration) || 15,
      timeOfDay: section,
      schedule: daily ? { type: 'daily' } : { type: 'specific_days', daysOfWeek: days },
    };

    setBusy(true);
    try {
      if (isNew) await api('/habits', { method: 'POST', body });
      else await api(`/habits/${habit.id}`, { method: 'PATCH', body });
      onSaved();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6">
      <div className="max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-paper p-6 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-xl font-extrabold tracking-tight">
            {isNew ? 'New habit' : 'Edit habit'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1 rounded-lg px-2.5 py-1 text-sm font-semibold text-muted hover:bg-sage-pale"
          >
            Close
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block">
            <span className="text-[13px] font-bold">What is it?</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Meditate 10 minutes"
              maxLength={80}
              className={`mt-1.5 ${FIELD}`}
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-bold">Why, in one line? (optional)</span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Right after waking up."
              maxLength={120}
              className={`mt-1.5 ${FIELD}`}
            />
          </label>

          <div>
            <span className="text-[13px] font-bold">Icon</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ICONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setIcon(option)}
                  aria-pressed={icon === option}
                  className={`grid h-10 w-10 place-items-center rounded-xl border-2 text-lg transition ${
                    icon === option ? 'border-sage bg-sage-pale' : 'border-line bg-white hover:border-sage-soft'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[13px] font-bold">Start time</span>
              <input
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className={`mt-1.5 ${FIELD}`}
              />
            </label>
            <label className="block">
              <span className="text-[13px] font-bold">Minutes</span>
              <input
                type="number"
                min={5}
                max={480}
                step={5}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                className={`mt-1.5 ${FIELD}`}
              />
            </label>
          </div>

          <div>
            <span className="text-[13px] font-bold">When in the day</span>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {SECTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSection(option.value)}
                  aria-pressed={section === option.value}
                  className={`rounded-xl border-2 px-1 py-2 text-[12px] font-bold transition ${
                    section === option.value
                      ? 'border-sage bg-sage-pale text-sage'
                      : 'border-line bg-white text-ink/60 hover:border-sage-soft'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold">How often</span>
              <button
                type="button"
                onClick={() => setDaily((value) => !value)}
                className="rounded-lg px-2 py-1 text-[12px] font-semibold text-sage hover:bg-sage-pale"
              >
                {daily ? 'Pick days instead' : 'Every day'}
              </button>
            </div>
            {daily ? (
              <p className="mt-1.5 text-sm text-muted">Every day.</p>
            ) : (
              <div className="mt-1.5 grid grid-cols-7 gap-1">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => {
                  const on = days.includes(index);
                  return (
                    <button
                      key={index}
                      type="button"
                      onClick={() =>
                        setDays((current) =>
                          current.includes(index) ? current.filter((d) => d !== index) : [...current, index],
                        )
                      }
                      aria-pressed={on}
                      className={`rounded-lg border-2 py-2 text-[12px] font-bold transition ${
                        on ? 'border-sage bg-sage text-white' : 'border-line bg-white text-ink/50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sage px-4 py-3.5 text-[15px] font-bold text-white transition hover:bg-[#255043] disabled:opacity-60"
          >
            {busy ? 'Saving…' : isNew ? 'Add habit' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
