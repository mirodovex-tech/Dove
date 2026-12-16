import { useRef, useState } from 'react';
import { WorkspaceDialog } from './WorkspaceDialog';
import { WorkspaceIcon } from './WorkspaceIcon';
import { describeHabitSchedule, WEEK_DAYS } from '@/lib/habitPresentation';
import {
  checkDayPlanSave, saveReviewedDayPlan, validateDayPlan,
  type DayPlanAttempt, type DayPlanDraft, type DayPlanItem, type SavedDayPlan,
} from '@/lib/dayPlans';

const blank = (): DayPlanItem => ({ kind: 'task', name: '', startTime: null, durationMinutes: 15 });
export function DayPlanEditor({ date, currentDate, remainingHabits, initialDraft, onClose, onSaved }: {
  date: string; currentDate: string; remainingHabits: number; initialDraft?: DayPlanDraft;
  onClose: () => void; onSaved: (plan: SavedDayPlan) => void;
}) {
  const [draft, setDraft] = useState<DayPlanDraft>(() => initialDraft ? validateDayPlan(initialDraft) : { date, items: [blank()] });
  const [attempt, setAttempt] = useState<DayPlanAttempt | null>(null);
  const [phase, setPhase] = useState<'editing' | 'review' | 'unknown'>('editing');
  const [busy, setBusy] = useState(false), [discard, setDiscard] = useState(false);
  const [error, setError] = useState(''), [notFound, setNotFound] = useState(false);
  const locked = useRef(false);
  function patch(index: number, change: (item: DayPlanItem) => DayPlanItem) {
    setDraft((value) => ({ ...value, items: value.items.map((item, i) => i === index ? change(item) : item) }));
    setError('');
  }
  function review() {
    try {
      const plan = validateDayPlan(draft);
      setDraft(plan); setAttempt({ requestId: crypto.randomUUID(), plan });
      setPhase('review'); setError('');
    } catch (error) { setError(error instanceof Error ? error.message : 'Review the steps before saving.'); }
  }
  async function persist(checkOnly = false) {
    if (locked.current || !attempt) return;
    locked.current = true; setBusy(true); setError('');
    try {
      const result = await (checkOnly ? checkDayPlanSave(attempt) : saveReviewedDayPlan(attempt));
      if (result.status === 'confirmed') { onSaved(result.plan); return; }
      setNotFound(result.notFound ?? false);
      setPhase(result.status === 'unconfirmed' ? 'unknown' : 'review');
      setError(result.message);
    } finally { locked.current = false; setBusy(false); }
  }
  function close() { if (!locked.current) setDiscard(true); }
  return <WorkspaceDialog title="A little focus for your day."
    description="One to three clear steps. Nothing is saved until you review and confirm."
    onClose={close} busy={busy}>
    {discard ? <div className="ws-discard">
      <h3>{phase === 'unknown' ? 'Leave while the save is unconfirmed?' : 'Leave this plan for now?'}</h3>
      <p>{phase === 'unknown'
        ? 'The server may still finish saving. Returning to Today will check the saved plan; closing this window does not cancel a request.'
        : 'Unsaved edits will be discarded. Your existing habits will not change.'}</p>
      <div className="ws-button-row">
        <button className="ws-button" data-autofocus onClick={() => setDiscard(false)}>Keep reviewing</button>
        <button className="ws-button is-secondary" onClick={onClose}>{phase === 'unknown' ? 'Close and check Today' : 'Discard draft'}</button>
      </div>
    </div> : <div className="habit-form day-plan-editor">
      <p className="day-plan-context">For {draft.date} · {remainingHabits} existing {remainingHabits === 1 ? 'habit still' : 'habits still'} to do. Leave some breathing room.</p>
      {draft.date !== currentDate && <p role="alert" className="home-error">The day changed while you were planning. Check any pending save before starting a plan for the new day.</p>}
      {error && <p className="home-error" role="alert">{error}</p>}
      {phase === 'editing' ? <>
        <fieldset disabled={busy}>
          {draft.items.map((item, index) => <fieldset className="day-plan-step" key={index}>
            <legend>Step {index + 1}</legend>
            <label className="ws-field"><span>What is the next small step?</span>
              <input data-autofocus={index === 0 ? '' : undefined} value={item.name} maxLength={80}
                onChange={(event) => patch(index, (value) => ({ ...value, name: event.target.value }))}
                placeholder="Finish the application documents" />
            </label>
            <label className="ws-field"><span>How should this be saved?</span>
              <select value={item.kind} onChange={(event) => patch(index, (value) => {
                const fields = { name: value.name, startTime: value.startTime, durationMinutes: value.durationMinutes };
                return event.target.value === 'habit' ? { kind: 'habit', ...fields, schedule: { type: 'daily' } } : { kind: 'task', ...fields };
              })}>
                <option value="task">Today only — does not repeat</option>
                <option value="habit">Recurring habit — continues after today</option>
              </select>
            </label>
            {item.kind === 'habit' && <label className="ws-field"><span>Repeat schedule</span>
              <select value={item.schedule.type === 'daily' ? 'daily' : 'weekdays'}
                onChange={(event) => patch(index, (value) => ({ ...value, kind: 'habit', schedule: event.target.value === 'daily' ? { type: 'daily' } : { type: 'specific_days', daysOfWeek: [1, 2, 3, 4, 5] } }))}>
                <option value="daily">Every day, starting today</option>
                <option value="weekdays">Monday to Friday, starting today</option>
              </select>
            </label>}
            <div className="habit-form-grid">
              <label className="ws-field"><span>Minutes</span>
                <input type="number" min={5} max={480} step={1} value={Number.isNaN(item.durationMinutes) ? '' : item.durationMinutes}
                  onChange={(event) => patch(index, (value) => ({ ...value, durationMinutes: event.target.value === '' ? NaN : Number(event.target.value) }))} />
              </label>
              <label className="ws-field"><span>Start time <small>optional</small></span>
                <input type="time" value={item.startTime ?? ''} onChange={(event) => patch(index, (value) => ({ ...value, startTime: event.target.value || null }))} />
              </label>
            </div>
            {draft.items.length > 1 && <button type="button" className="ws-text-button"
              onClick={() => setDraft((value) => ({ ...value, items: value.items.filter((_, i) => i !== index) }))}>Remove step {index + 1}</button>}
          </fieldset>)}
        </fieldset>
        <div className="ws-button-row">
          {draft.items.length < 3 && <button className="ws-button is-secondary" onClick={() => setDraft((value) => ({ ...value, items: [...value.items, blank()] }))}><WorkspaceIcon name="plus" size={14} /> Add a step</button>}
          <button className="ws-button" onClick={review} disabled={draft.date !== currentDate}>Review plan</button>
        </div>
      </> : <>
        <p className="day-plan-review-heading"><strong>{phase === 'unknown' ? 'Save status unconfirmed' : 'Review before saving'}</strong> · {draft.items.reduce((sum, item) => sum + item.durationMinutes, 0)} planned minutes</p>
        <ol className="day-plan-review-list">{draft.items.map((item, index) => <li key={index}>
          <strong>{item.name}</strong>
          <span>{item.kind === 'task' ? 'Today only · does not repeat' : `Recurring habit · ${describeHabitSchedule(item.schedule)}`}</span>
          <span>{item.durationMinutes} minutes{item.startTime ? ` · ${item.startTime}` : ' · no fixed start'}</span>
          {item.kind === 'habit' && item.schedule.type === 'specific_days' && <small>Due on {item.schedule.daysOfWeek.map((day) => WEEK_DAYS[day]).join(', ')}. It may not be due today.</small>}
        </li>)}</ol>
        <p className="home-day-note">Today-only tasks stay on this date if unfinished; they do not roll forward or award habit tokens. Recurring habits use your existing habit allowance. Times do not book your calendar or set reminders.</p>
        <div className="ws-button-row">
          {phase === 'unknown' ? <>
            <button className="ws-button" disabled={busy} onClick={() => void persist(true)}>{busy ? 'Checking…' : 'Check save status'}</button>
            {notFound && <button className="ws-button is-secondary" disabled={busy} onClick={() => void persist()}>Retry the same reviewed save</button>}
          </> : <>
            <button className="ws-button is-secondary" disabled={busy} onClick={() => { setPhase('editing'); setAttempt(null); setError(''); }}>Edit plan</button>
            <button className="ws-button" disabled={busy || draft.date !== currentDate} onClick={() => void persist()}>{busy ? 'Saving and verifying…' : 'Confirm & save plan'}</button>
          </>}
        </div>
      </>}
    </div>}
  </WorkspaceDialog>;
}
