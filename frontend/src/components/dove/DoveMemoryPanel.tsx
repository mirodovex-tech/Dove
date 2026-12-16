import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Memory = { id: string; content: string; createdAt: string; updatedAt: string };
type State = { enabled: boolean; limit: number; memories: Memory[] };
const button = 'rounded-xl border border-line px-3 py-2 text-sm font-semibold disabled:opacity-40';
export function DoveMemoryPanel() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'disable' | 'all' | null>(null);
  useEffect(() => {
    let live = true;
    api<State>('/memory')
      .then((value) => {
        if (live) setState(value);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  async function mutate(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) {
    setBusy(true);
    setError('');
    try {
      setState(await api<State>(path, { method, body }));
      setContent('');
      setEditing(null);
      setConfirm(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Memory could not be updated.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-3xl border border-line bg-paper p-6" aria-labelledby="memory-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="memory-title" className="text-lg font-extrabold">
          What Dove remembers
        </h2>
        <span className="text-sm font-bold" data-testid="memory-consent">
          {state ? (state.enabled ? 'Memory on' : 'Memory off') : 'Loading…'}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">
        Off by default. If enabled, only preferences you explicitly save here carry into future AI
        conversations. No automatic chat scanning. Saved entries are sent to the AI service when
        needed to answer.
      </p>
      <p className="mt-2 text-xs text-muted">
        Turning memory off deletes these entries. Forgetting does not erase existing chat messages,
        account or habit records, or backups; it cannot recall a request already sent. Do not save
        passwords or secrets.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {state && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                state.enabled
                  ? setConfirm('disable')
                  : void mutate('/memory/consent', 'PATCH', { enabled: true })
              }
            >
              {state.enabled ? 'Turn off & forget' : 'Enable long-term memory'}
            </button>
            {state.memories.length > 0 && (
              <button className={button} disabled={busy} onClick={() => setConfirm('all')}>
                Forget all
              </button>
            )}
          </div>
          {confirm && (
            <div
              className="mt-4 rounded-xl border border-line p-3"
              role="group"
              aria-label="Confirm forgetting"
            >
              <p className="text-sm">
                {confirm === 'disable'
                  ? 'Turn memory off and permanently remove all saved entries from the active database?'
                  : 'Remove all saved entries? Memory will stay enabled.'}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  className={button}
                  disabled={busy}
                  onClick={() =>
                    confirm === 'disable'
                      ? void mutate('/memory/consent', 'PATCH', { enabled: false })
                      : void mutate('/memory', 'DELETE')
                  }
                >
                  Confirm {confirm === 'disable' ? 'turn off' : 'forget all'}
                </button>
                <button className={button} disabled={busy} onClick={() => setConfirm(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {state.enabled && (
            <>
              <ul className="mt-4 divide-y divide-line">
                {state.memories.map((memory) => (
                  <li
                    key={memory.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3"
                  >
                    <p className="min-w-0 flex-1 break-words text-sm">{memory.content}</p>
                    <div className="flex gap-2">
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => {
                          setEditing(memory.id);
                          setContent(memory.content);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => void mutate(`/memory/${memory.id}`, 'DELETE')}
                      >
                        Forget
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {!state.memories.length && (
                <p className="mt-4 text-sm text-muted">
                  Nothing saved. Enabling memory does not import old conversations.
                </p>
              )}
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (content.trim())
                    void mutate(
                      editing ? `/memory/${editing}` : '/memory',
                      editing ? 'PATCH' : 'POST',
                      { content },
                    );
                }}
              >
                <label htmlFor="memory-entry" className="text-sm font-bold">
                  {editing ? 'Edit preference' : 'Save a useful preference'}
                </label>
                <textarea
                  id="memory-entry"
                  className="mt-2 block w-full rounded-xl border border-line bg-cream p-3 text-sm"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  maxLength={300}
                  rows={2}
                  placeholder="For example: Give me the short answer first."
                  disabled={busy}
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    className={button}
                    disabled={
                      busy || !content.trim() || (!editing && state.memories.length >= state.limit)
                    }
                  >
                    {busy ? 'Saving…' : editing ? 'Save changes' : 'Save preference'}
                  </button>
                  {editing && (
                    <button
                      type="button"
                      className={button}
                      disabled={busy}
                      onClick={() => {
                        setEditing(null);
                        setContent('');
                      }}
                    >
                      Cancel edit
                    </button>
                  )}
                  <span className="ml-auto text-xs text-muted">
                    {state.memories.length}/{state.limit} saved
                  </span>
                </div>
              </form>
            </>
          )}
        </>
      )}
    </section>
  );
}
