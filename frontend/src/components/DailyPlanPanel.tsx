import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DayPlanEditor } from './DayPlanEditor';
import { WorkspaceIcon } from './WorkspaceIcon';
import { dayPlanRequest, parseSavedDayPlan, type SavedDayPlan, type SavedDayPlanItem } from '@/lib/dayPlans';
import { describeHabitSchedule } from '@/lib/habitPresentation';

export function DailyPlanPanel({ date, remainingHabits, onSaved }: {
  date: string; remainingHabits: number; onSaved: () => void;
}) {
  const [viewDate, setViewDate] = useState(date);
  const [plan, setPlan] = useState<SavedDayPlan | null>(null);
  const [loading, setLoading] = useState(true), [verified, setVerified] = useState(false);
  const [editor, setEditor] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const serial = useRef(0), busy = useRef(false), previousToday = useRef(date);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    const generation = ++serial.current;
    setLoading(true); setVerified(false); setNotice('');
    try {
      const value = await dayPlanRequest(`/day-plans?date=${encodeURIComponent(viewDate)}`) as { date?: string; plan?: unknown };
      if (!value || value.date !== viewDate || !('plan' in value)) throw Error('This plan view could not be verified.');
      const saved = value.plan === null ? null : parseSavedDayPlan(value.plan);
      if (saved && saved.date !== viewDate) throw Error('The returned plan belongs to another date.');
      if (generation === serial.current) { setPlan(saved); setVerified(true); setError(''); }
    } catch (error) {
      if (generation === serial.current) setError(error instanceof Error ? error.message : 'Could not load the focus plan.');
    } finally { if (generation === serial.current) setLoading(false); }
  }, [viewDate]);
  useEffect(() => {
    setPlan(null); void refresh();
    return () => { serial.current++; };
  }, [refresh]);
  useEffect(() => {
    if (!busy.current && viewDate === previousToday.current) setViewDate(date);
    previousToday.current = date;
  }, [date, viewDate]);
  useEffect(() => {
    const focus = () => { if (!document.hidden && !editor) void refresh(); };
    window.addEventListener('focus', focus); document.addEventListener('visibilitychange', focus);
    return () => { window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus); };
  }, [refresh, editor]);
  async function toggle(item: SavedDayPlanItem) {
    if (!plan || busy.current || !verified || item.kind !== 'task') return;
    busy.current = true; setPending(item.id); setVerified(false); setError('');
    const snapshot = plan, completed = !item.completed;
    try {
      try {
        await dayPlanRequest(`/day-plans/${snapshot.id}/tasks/${item.id}`, {
          method: 'PUT', body: { completed, expectedVersion: snapshot.version },
        });
      } catch { /* Reconcile: a missing HTTP reply is not evidence of failure. */ }
      const saved = parseSavedDayPlan(await dayPlanRequest(`/day-plans/requests/${snapshot.requestId}`));
      if (saved.id !== snapshot.id) throw Error('The plan receipt does not match this view.');
      setPlan(saved); setVerified(true);
      if (saved.items.find((candidate) => candidate.id === item.id)?.completed === completed)
        setNotice(`Plan confirms “${item.name}” is ${completed ? 'complete' : 'still to do'}.`);
      else setError('The expected change is not shown. Review the refreshed plan before making another change.');
    } catch {
      setError('Could not verify this change. Refresh plan status before making another change; no task update will be resent automatically.');
    } finally { busy.current = false; setPending(null); }
  }
  const tasks = plan?.items.filter((item) => item.kind === 'task') ?? [];
  const complete = tasks.filter((item) => item.completed).length;
  return <section className="home-day-card daily-plan-panel" aria-labelledby="daily-plan-heading">
    <div className="home-section-title">
      <div><p className="workspace-eyebrow">ONE SMALL THING AT A TIME</p><h2 id="daily-plan-heading">Your focus plan.</h2></div>
      {!plan && verified && viewDate === date && <button type="button" className="home-primary" onClick={() => setEditor(true)}><WorkspaceIcon name="plus" size={14} /> Plan my day</button>}
    </div>
    <div className="day-plan-history">
      <label className="ws-field"><span>View plan date</span><input type="date" value={viewDate} max={date} disabled={!!pending || editor || loading}
        onChange={(event) => { if (event.target.value) setViewDate(event.target.value); }} /></label>
      {viewDate !== date && <button className="ws-text-button" disabled={!!pending || loading} onClick={() => setViewDate(date)}>Back to today</button>}
    </div>
    {loading && <p role="status">Checking your focus plan…</p>}
    {error && <p className="home-error" role="alert">{error} <button className="ws-text-button" disabled={loading || !!pending} onClick={() => void refresh()}>Refresh plan status</button></p>}
    {notice && <p role="status" aria-live="polite">{notice}</p>}
    {!plan && verified && <p className="home-day-note">{viewDate === date
      ? 'Choose one to three realistic next steps. Review what repeats and what is just for today before saving.'
      : 'No focus plan was saved for this date.'}</p>}
    {plan && <>
      <p className="home-day-note">{plan.date} · {complete} of {tasks.length} today-only tasks complete{!verified ? ' · last verified view' : ''}.</p>
      <ul className="day-plan-saved-list">{plan.items.map((item) => <li key={item.id}>
        {item.kind === 'task' ? <button type="button" className={`home-habit-row${item.completed ? ' is-complete' : ''}`}
          disabled={!verified || loading || !!pending} aria-pressed={item.completed} aria-busy={pending === item.id}
          onClick={() => void toggle(item)}>
          <span className="home-habit-check" aria-hidden="true"><WorkspaceIcon name="check" size={12} /></span>
          <span className="home-habit-name"><strong>{item.name}</strong><small>{pending === item.id ? 'Saving and checking…' : 'Today only · does not repeat'}</small></span>
          <span className="home-habit-time">{item.startTime ? `${item.startTime} · ` : ''}{item.durationMinutes}m</span>
        </button> : <div className="day-plan-routine">
          <div><strong>{item.name}</strong><small>Recurring · {item.schedule ? describeHabitSchedule(item.schedule) : 'see habit schedule'}</small><small>Created as a routine. Check its current status with your habits.</small></div>
          <Link to="/habits" className="home-small-link">Manage routine <WorkspaceIcon name="arrow" size={12} /></Link>
        </div>}
      </li>)}</ul>
      <p className="home-day-note">Unfinished today-only tasks stay on their saved date; they do not silently repeat tomorrow. You can revisit them using View plan date. No reminders or calendar bookings were created.</p>
    </>}
    {editor && <DayPlanEditor date={viewDate} currentDate={date} remainingHabits={remainingHabits}
      onClose={() => { setEditor(false); void refresh(); }}
      onSaved={(saved) => {
        setPlan(saved); setVerified(true); setError(''); setEditor(false);
        setNotice('Your reviewed plan is saved and verified.'); onSaved();
      }} />}
  </section>;
}
