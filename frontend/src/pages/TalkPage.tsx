import { useEffect, useRef, useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import { api } from '@/lib/api';
import { parseResponsePlan, type DoveResponsePlan } from '@/lib/dovePerformance';
import type { DoveExpression } from '@/lib/doveExpressions';

type Turn = { role: 'user' | 'assistant'; content: string };
type Reply = { response_plan: DoveResponsePlan; cards: { title: string; body: string; items: string[] | null }[]; quick_replies: string[]; history: Turn[]; actions: { tool: string; summary: string }[] };
const button = 'rounded-xl border border-line bg-paper px-4 py-2 text-sm font-bold disabled:opacity-40';
export default function TalkPage() {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [reply, setReply] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mood, setMood] = useState<DoveExpression>('neutral');
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const history = useRef<Turn[]>([]);
  const bottom = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => { generation.current++; controller.current?.abort(); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages.length, busy]);
  function stop() { generation.current++; controller.current?.abort(); controller.current = null; setBusy(false); setMood('neutral'); }
  async function send(text = draft) {
    if (!text.trim() || busy) return;
    const requestId = ++generation.current;
    controller.current = new AbortController();
    setBusy(true); setError(''); setMood('thinking'); setDraft(''); setReply(null);
    setMessages(m => [...m, { role: 'user', text: text.trim() }]);
    try {
      const value = await api<Reply>('/ai/chat', { method: 'POST', body: { message: text.trim(), history: history.current.slice(-20), thinkingMode: 'auto' }, signal: controller.current.signal });
      if (generation.current !== requestId) return;
      const plan = parseResponsePlan(value.response_plan);
      history.current = value.history;
      setReply(value); setMood(plan.expression);
      setMessages(m => [...m, { role: 'assistant', text: value.cards.map(c => [c.body, ...(c.items ?? []).map(i => `• ${i}`)].join('\n')).join('\n\n') }]);
    } catch (e) {
      if (generation.current !== requestId) return;
      setError(e instanceof Error ? e.message : 'Dove could not respond.'); setMood('apologetic');
    } finally { if (generation.current === requestId) { setBusy(false); controller.current = null; } }
  }
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center gap-5 rounded-3xl border border-line bg-paper p-5"><DoveFace mood={mood} size={110} loadFonts={false} /><div className="min-w-0 flex-1"><p className="text-xs font-bold uppercase tracking-widest text-muted">Same Dove. Different gears.</p><h1 className="mt-1 text-2xl font-extrabold">Talk it through.</h1><p className="mt-1 text-sm text-muted">Casual when you want company. Clear when you need a next step.</p></div></header>
    <p className="text-xs text-muted">Live AI text and planned expression. M5/F5 voice + face auditions are in the <a href="/brain" className="underline">character rehearsal</a>; live aligned M5/F5 speech is not connected here yet. <a href="/settings" className="underline">Review memory settings</a>.</p>
    <section aria-label="Conversation" aria-live="polite" className="max-h-[50vh] space-y-4 overflow-y-auto rounded-3xl border border-line bg-paper p-5">
      {!messages.length && <p className="py-8 text-center text-sm text-muted">Bring an idea, a problem, or a gloriously unproductive thought.</p>}
      {messages.map((m, i) => <article key={i} className={`max-w-xl rounded-2xl p-4 ${m.role === 'user' ? 'ml-auto bg-sage-pale' : 'border border-line'}`}><p className="mb-1 text-xs font-bold text-muted">{m.role === 'user' ? 'You' : 'Dove'}</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.text}</p></article>)}
      {busy && <p role="status" className="text-sm text-muted">Thinking it through…</p>}<div ref={bottom} />
    </section>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {reply && <div className="flex flex-wrap gap-2">{reply.quick_replies.map(q => <button className={button} key={q} disabled={busy} onClick={() => void send(q)}>{q}</button>)}</div>}
    {reply?.actions.length ? <p className="text-xs text-muted">Confirmed actions: {reply.actions.map(a => a.summary).join(' · ')}</p> : null}
    <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); void send(); }}><label className="min-w-0 flex-1"><span className="sr-only">Message Dove</span><textarea className="block w-full resize-none rounded-2xl border border-line bg-paper p-3 text-sm" rows={2} maxLength={2000} value={draft} disabled={busy} onChange={e => setDraft(e.target.value)} placeholder="What is on your mind?" /></label>{busy ? <button type="button" className={button} onClick={stop}>Stop</button> : <button className={button} disabled={!draft.trim()}>Send</button>}</form>
    <button className="text-xs font-semibold text-muted underline" onClick={() => { stop(); history.current = []; setMessages([]); setReply(null); setError(''); }}>Clear this conversation</button>
  </div>;
}
