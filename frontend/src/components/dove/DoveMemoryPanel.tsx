import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

type Memory = { id: string; content: string; createdAt: string; updatedAt: string };
type State = { enabled: boolean; limit: number; memories: Memory[] };
type Confirmation = { kind: 'disable' } | { kind: 'all' } | { kind: 'one'; id: string };
const button = 'rounded-xl border border-line px-3 py-2 text-sm font-semibold disabled:opacity-40';
export function DoveMemoryPanel() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false), live = useRef(true), entry = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    live.current = true; const abort = new AbortController(); setError('');
    api<State>('/memory', { signal: abort.signal }).then(value => { if (!abort.signal.aborted) setState(value); }).catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Memory could not be loaded.'); });
    return () => { live.current = false; abort.abort(); };
  }, [attempt]);
  async function mutate(path: string, method: 'POST' | 'PATCH' | 'DELETE', body: unknown, message: string) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const value = await api<State>(path, { method, body });
      if (live.current) { setState(value); setContent(''); setEditing(null); setConfirm(null); setNotice(message); }
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : 'Memory could not be updated. Your change has not been confirmed; reload to check the current state.'); }
    finally { inFlight.current = false; if (live.current) setBusy(false); }
  }
  function edit(memory: Memory) { setEditing(memory.id); setContent(memory.content); setNotice(''); setConfirm(null); entry.current?.focus(); }
  function confirmChange() {
    if (!confirm) return;
    if (confirm.kind === 'disable') void mutate('/memory/consent', 'PATCH', { enabled: false }, 'Memory is off. Saved entries were removed from the active memory store.');
    else if (confirm.kind === 'all') void mutate('/memory', 'DELETE', undefined, 'All saved preferences were forgotten. Memory remains on.');
    else void mutate(`/memory/${confirm.id}`, 'DELETE', undefined, 'Preference forgotten.');
  }
  const atLimit = !!state && !editing && state.memories.length >= state.limit;
  return <section className="rounded-3xl border border-line bg-paper p-6" aria-labelledby="memory-title" aria-busy={busy}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="memory-title" className="text-lg font-extrabold">What Dove remembers</h2><span className="rounded-full bg-sage-pale px-3 py-1 text-sm font-bold" data-testid="memory-consent">{state ? state.enabled ? 'Memory on' : 'Memory off' : error ? 'Unavailable' : 'Loading…'}</span></div>
    <p className="mt-2 text-sm text-muted">Off by default. If enabled, only preferences you explicitly save here carry into future AI conversations. No automatic chat scanning. Saved entries are sent to the AI service when needed to answer.</p>
    <p className="mt-2 text-xs text-muted">Turning memory off deletes these entries. Forgetting does not erase existing chat messages, account or habit records, or backups; it cannot recall a request already sent. Do not save passwords or secrets.</p>
    {error && <div role="alert" className="mt-3 text-sm text-red-700"><p>{error}</p>{!state && <button className={button + ' mt-2'} onClick={() => setAttempt(n => n + 1)}>Retry loading memory</button>}</div>}
    <p role="status" aria-live="polite" className="mt-3 text-sm text-sage">{busy ? 'Updating memory…' : notice}</p>
    {state && <>
      <div className="mt-4 flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => state.enabled ? setConfirm({ kind: 'disable' }) : void mutate('/memory/consent', 'PATCH', { enabled: true }, 'Memory enabled. No old conversations were imported.')}>{state.enabled ? 'Turn off & forget' : 'Enable long-term memory'}</button>
      {state.memories.length > 0 && <button className={button} disabled={busy} onClick={() => setConfirm({ kind: 'all' })}>Forget all</button>}</div>
      {confirm && <div className="mt-4 rounded-xl border border-line p-3" role="group" aria-label="Confirm forgetting"><p className="text-sm">{confirm.kind === 'disable' ? 'Turn memory off and remove all saved entries from the active memory store?' : confirm.kind === 'all' ? 'Remove all saved entries? Memory will stay enabled.' : 'Forget this saved preference? This does not delete the original conversation or other account records.'}</p><div className="mt-3 flex gap-2"><button className={button} disabled={busy} onClick={confirmChange}>Confirm {confirm.kind === 'disable' ? 'turn off' : confirm.kind === 'all' ? 'forget all' : 'forget preference'}</button><button className={button} disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div></div>}
      {state.enabled && <>
        <ul className="mt-4 divide-y divide-line" aria-label="Saved preferences">{state.memories.map((memory, index) => <li key={memory.id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div className="min-w-0 flex-1"><p className="break-words whitespace-pre-wrap text-sm">{memory.content}</p><p className="mt-1 text-xs text-muted">Saved by you · Last updated {Number.isNaN(Date.parse(memory.updatedAt)) ? 'date unavailable' : new Date(memory.updatedAt).toLocaleDateString()}</p></div><div className="flex gap-2"><button className={button} disabled={busy} aria-label={`Edit preference ${index + 1}`} onClick={() => edit(memory)}>Edit</button><button className={button} disabled={busy} aria-label={`Forget preference ${index + 1}`} onClick={() => setConfirm({ kind: 'one', id: memory.id })}>Forget</button></div></li>)}</ul>
        {!state.memories.length && <p className="mt-4 text-sm text-muted">Nothing saved. Enabling memory does not import old conversations.</p>}
        {atLimit && <p className="mt-3 text-sm text-muted">Memory is full. Edit or forget a preference to make room.</p>}
        <form className="mt-4" onSubmit={e => { e.preventDefault(); if (content.trim() && !atLimit) void mutate(editing ? `/memory/${editing}` : '/memory', editing ? 'PATCH' : 'POST', { content }, editing ? 'Preference updated.' : 'Preference saved.'); }}>
          <label htmlFor="memory-entry" className="text-sm font-bold">{editing ? 'Edit preference' : 'Save a useful preference'}</label>
          <textarea ref={entry} id="memory-entry" aria-describedby="memory-entry-help" className="mt-2 block w-full rounded-xl border border-line bg-cream p-3 text-sm" value={content} onChange={e => setContent(e.target.value)} maxLength={300} rows={3} placeholder="For example: Give me the short answer first." disabled={busy} />
          <p id="memory-entry-help" className="mt-1 text-xs text-muted">{content.length}/300 characters · Saved only after the server confirms.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2"><button className={button} disabled={busy || !content.trim() || atLimit}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save preference'}</button>{editing && <button type="button" className={button} disabled={busy} onClick={() => { setEditing(null); setContent(''); }}>Cancel edit</button>}<span className="ml-auto text-xs text-muted">{state.memories.length}/{state.limit} saved</span></div>
        </form>
      </>}
    </>}
  </section>;
}
