import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DayPlanEditor } from './DayPlanEditor';
import { dayPlanRequest, parseSavedDayPlan } from '@/lib/dayPlans';
import { localDate, parseToday } from '@/lib/todayProgress';
import type { PlanningSession } from '@/lib/dayPlanConversation';

/** Read-only handoff gate. The editor remains the sole review/save UI. */
export function ConversationDayPlan({ session, onCancel, onSaved }: {
  session: PlanningSession; onCancel: () => void; onSaved: () => void;
}) {
  const [open, setOpen] = useState(false), [checking, setChecking] = useState(false);
  const [error, setError] = useState(''), [existing, setExisting] = useState(false);
  const [remaining, setRemaining] = useState(session.today.summary.remaining);
  const [date, setDate] = useState(() => localDate(session.today.timezone));
  const locked = useRef(false), serial = useRef(0);
  useEffect(() => {
    const tick = () => setDate(localDate(session.today.timezone));
    const timer = setInterval(tick, 30_000);
    window.addEventListener('focus', tick);
    return () => { clearInterval(timer); window.removeEventListener('focus', tick); serial.current++; };
  }, [session.today.timezone]);
  async function edit() {
    if (locked.current || !session.draft) return;
    locked.current = true; setChecking(true); setError('');
    const id = ++serial.current;
    try {
      const today = parseToday(await dayPlanRequest('/today'));
      if (today.date !== session.draft.date || today.date !== localDate(today.timezone))
        throw Error('The day changed. Cancel this draft and start again for today.');
      const view = await dayPlanRequest(`/day-plans?date=${encodeURIComponent(today.date)}`) as { date?: string; plan?: unknown };
      if (id !== serial.current) return;
      if (!view || view.date !== today.date || !('plan' in view)) throw Error('Could not verify the focus plan. Please check again.');
      if (view.plan !== null) { if (parseSavedDayPlan(view.plan).date !== view.date) throw Error('The saved focus plan date could not be verified.'); setExisting(true); return; }
      setRemaining(today.summary.remaining); setDate(today.date); setOpen(true);
    } catch (error) { if (id === serial.current) setError(error instanceof Error ? error.message : 'Could not check Today. No save was attempted.'); }
    finally { if (id === serial.current) { locked.current = false; setChecking(false); } }
  }
  return <div className="day-plan-conversation" aria-label="Guided daily planning">
    <p><strong>Guided daily planning · review before saving</strong></p>
    <p>No AI generation or calendar availability check. Use the conversation above for your time budget and next steps. Nothing saves from a chat reply.</p>
    {error && <p role="alert">{error}</p>}
    {existing ? <p role="status">A focus plan is already saved for today. <Link to="/today">View your saved plan in Today</Link>. This draft has not changed it.</p> :
      session.stage === 'ready' && <button type="button" className="ws-button" disabled={checking || date !== session.today.date} onClick={() => void edit()}>{checking ? 'Checking Today…' : 'Edit proposed plan'}</button>}
    {date !== session.today.date && <p role="alert">The day changed. Cancel and start a fresh draft.</p>}
    <button type="button" className="ws-text-button" disabled={checking} onClick={onCancel}>Cancel planning</button>
    <Link to="/today">View Today</Link>
    {open && session.draft && <DayPlanEditor date={session.draft.date} currentDate={date} remainingHabits={remaining}
      initialDraft={session.draft} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
  </div>;
}
