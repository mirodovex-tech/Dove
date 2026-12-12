import { useEffect, useRef, useState } from 'react';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { api } from '@/lib/api';
import { parseResponsePlan, type DoveResponsePlan } from '@/lib/dovePerformance';

type Turn = { role: 'user' | 'assistant'; content: string };
type Reply = { response_plan: DoveResponsePlan; cards: { title: string; body: string; items: string[] | null }[]; quick_replies: string[]; history: Turn[]; actions: { tool: string; summary: string }[] };
const button = 'rounded-xl border border-line bg-paper px-4 py-2 text-sm font-bold disabled:opacity-40';
export default function TalkPage() {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [reply, setReply] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dove = useDoveCompanion();
  const { setMood } = dove;
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const history = useRef<Turn[]>([]);
  const bottom = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => { generation.current++; controller.current?.abort(); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages.length, busy]);
  function stop() { dove.stop(); generation.current++; controller.current?.abort(); controller.current = null; setBusy(false); setMood('neutral'); }
  async function send(text = draft) {
    if (!text.trim() || busy) return;
    dove.stop();
    const requestId = ++generation.current;
    controller.current = new AbortController();
    setBusy(true); setError(''); setMood('thinking'); setDraft(''); setReply(null);
    setMessages(m => [...m, { role: 'user', text: text.trim() }]);
    try {
      const value = await api<Reply>('/ai/chat', { method: 'POST', body: { message: text.trim(), history: history.current.slice(-20), thinkingMode: 'auto' }, signal: controller.current.signal });
      if (generation.current !== requestId) return;
      const plan = parseResponsePlan(value.response_plan);
      history.current = value.history;
      setReply(value); setMood(plan.expression); dove.speak(plan);
      setMessages(m => [...m, { role: 'assistant', text: value.cards.map(c => [c.body, ...(c.items ?? []).map(i => `• ${i}`)].join('\n')).join('\n\n') }]);
    } catch (e) {
      if (generation.current !== requestId) return;
      setError(e instanceof Error ? e.message : 'Dove could not respond.'); setMood('apologetic');
    } finally { if (generation.current === requestId) { setBusy(false); controller.current = null; } }
  }
  return <div className="space-y-5">
    <header className="rounded-3xl border border-line bg-paper p-5 pr-36 min-h-[270px]"><p className="text-xs font-bold uppercase tracking-widest text-muted">Same Dove. Different gears.</p><h1 className="mt-2 text-2xl font-extrabold">Talk it through.</h1><p className="mt-2 text-sm text-muted">An idea, a problem, or just a chat. I am right here.</p></header>
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} onClick={dove.enabled ? dove.mute : dove.enable}>{dove.enabled ? 'Mute Dove' : 'Enable sound'}</button><button type="button" className={button} onClick={dove.test}>Test voice</button>{dove.hasReply && <button type="button" className={button} onClick={dove.playing ? dove.stop : dove.replay}>{dove.playing ? 'Stop voice' : 'Replay reply'}</button>}<a href="/settings" className="text-xs text-muted underline">Memory settings</a></div>
    <p role="status" aria-live="polite" className="text-xs leading-relaxed text-muted">{dove.notice}</p>
    <section aria-label="Conversation" aria-live="polite" className="max-h-[45dvh] space-y-4 overflow-y-auto rounded-3xl border border-line bg-paper p-5">
      {!messages.length && <p className="py-8 text-center text-sm text-muted">Bring an idea, a problem, or a gloriously unproductive thought.</p>}
      {messages.map((m, i) => <article key={i} className={`max-w-xl rounded-2xl p-4 ${m.role === 'user' ? 'ml-auto bg-sage-pale' : 'border border-line'}`}><p className="mb-1 text-xs font-bold text-muted">{m.role === 'user' ? 'You' : 'Dove'}</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.text}</p></article>)}
      {busy && <p role="status" className="text-sm text-muted">Thinking it through…</p>}<div ref={bottom} />
    </section>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {reply && <div className="flex flex-wrap gap-2">{reply.quick_replies.map(q => <button className={button} key={q} disabled={busy} onClick={() => void send(q)}>{q}</button>)}</div>}
    {reply?.actions.length ? <p className="text-xs text-muted">Confirmed actions: {reply.actions.map(a => a.summary).join(' · ')}</p> : null}
    <form className="sticky bottom-0 z-20 flex items-end gap-2 rounded-2xl bg-cream py-2 pb-[max(.5rem,env(safe-area-inset-bottom))]" onSubmit={e => { e.preventDefault(); void send(); }}><label className="min-w-0 flex-1"><span className="sr-only">Message Dove</span><textarea className="block w-full resize-none rounded-2xl border border-line bg-paper p-3 text-sm" rows={2} maxLength={2000} value={draft} disabled={busy} onChange={e => setDraft(e.target.value)} placeholder="What is on your mind?" /></label>{busy ? <button type="button" className={button} onClick={stop}>Stop</button> : <button className={button} disabled={!draft.trim()}>Send</button>}</form>
    <button className="text-xs font-semibold text-muted underline" onClick={() => { stop(); dove.clear(); history.current = []; setMessages([]); setReply(null); setError(''); }}>Clear this conversation</button>
  </div>;
}
