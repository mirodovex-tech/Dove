import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Check, RotateCcw, Send } from 'lucide-react';
import { Alert, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { ApiError, api } from '../lib/api';
import { toDate } from '../lib/dates';
import { useAiStatus } from '../lib/hooks';
import type { ChatTurn } from '../lib/types';

/** The API keeps the last 20 turns. */
const MAX_HISTORY = 20;

/** Tools that change something. Looking habits up is not worth reporting. */
const CHANGING_TOOLS = new Set([
  'create_habit',
  'update_habit',
  'delete_habit',
  'log_checkin',
  'undo_checkin',
]);

/** "Marked "Run" done on 2026-12-03" reads better as "on 3 Dec 2026". */
function friendlySummary(summary: string): string {
  return summary.replace(/\d{4}-\d{2}-\d{2}/g, (date) =>
    toDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  );
}

const STARTERS = [
  'What are my habits?',
  'Add a habit to stretch for 5 minutes every morning',
  'Mark everything due today as done',
  'How are my streaks going?',
];

export default function ChatPage() {
  const user = useUser();
  const { invalidate } = useData();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [actions, setActions] = useState<{ tool: string; summary: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;

    const pending: ChatTurn[] = [...messages, { role: 'user', content: message }];
    setMessages(pending);
    setInput('');
    setSending(true);
    setError(null);
    setActions([]);

    try {
      const result = await api.chat(message, history.slice(-MAX_HISTORY));
      setMessages([...pending, { role: 'assistant', content: result.reply }]);
      setHistory(result.history);
      setActions(result.actions.filter((action) => CHANGING_TOOLS.has(action.tool)));
      if (result.actions.length > 0) invalidate();
    } catch (caught) {
      // Put the message back so it can be sent again.
      setMessages(messages);
      setInput(message);
      setError(caught as ApiError);
    } finally {
      setSending(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  const reset = () => {
    setMessages([]);
    setHistory([]);
    setActions([]);
    setError(null);
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Assistant"
        subtitle="Ask a question, or tell it what to change. It can manage your habits and check-ins."
        actions={
          messages.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={reset}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              New chat
            </Button>
          ) : undefined
        }
      />

      {!ai.loading && !aiReady && (
        <Alert tone="info" title="AI is not set up on the server yet">
          The assistant needs an API key in the backend settings.
        </Alert>
      )}

      <div className="mb-4 space-y-4">
        {messages.length === 0 && !sending && (
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-stone-900 text-white">
                <Bot className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="font-medium text-stone-900">Hi {user.name.trim().split(/\s+/)[0]}</p>
                <p className="text-sm text-stone-500">What would you like to do?</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  disabled={!aiReady}
                  onClick={() => void send(starter)}
                  className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-left text-sm text-stone-700 transition hover:border-stone-400 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={cx('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            <div
              className={cx(
                'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap',
                message.role === 'user'
                  ? 'bg-stone-900 text-white'
                  : 'border border-stone-200 bg-white text-stone-800',
              )}
            >
              {message.content}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-stone-500">
              Thinking…
            </div>
          </div>
        )}

        {actions.length > 0 && !sending && (
          <ul className="space-y-1.5" aria-label="What the assistant changed">
            {actions.map((action, index) => (
              <li
                key={index}
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
              >
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" strokeWidth={3} aria-hidden />
                {friendlySummary(action.summary)}
              </li>
            ))}
          </ul>
        )}

        <div ref={endRef} />
      </div>

      <ErrorAlert error={error} />

      <form onSubmit={submit} className="sticky bottom-20 flex gap-2 md:bottom-4">
        <input
          className="input flex-1 shadow-sm"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={aiReady ? 'Type a message…' : 'AI is not available'}
          aria-label="Message"
          maxLength={2000}
          disabled={!aiReady || sending}
        />
        <Button type="submit" loading={sending} disabled={!aiReady || !input.trim()} aria-label="Send">
          <Send className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </form>
    </div>
  );
}
