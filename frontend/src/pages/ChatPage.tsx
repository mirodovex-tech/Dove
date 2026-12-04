import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Users,
} from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { DoveMark } from '../components/Layout';
import { MarketSimulationStage } from '../components/MarketSimulationStage';
import { Alert, Badge, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { ApiError, api } from '../lib/api';
import { toDate } from '../lib/dates';
import { useAiStatus } from '../lib/hooks';
import { routeOfflineIntent } from '../lib/offlineAgent';
import { getTierEntitlements } from '../lib/subscriptions';
import type { ChatIntent, ChatResponse, ChatTurn } from '../lib/types';

/** The API keeps the last 20 turns. */
const MAX_HISTORY = 20;

/** Tools that change something. Looking habits up is not worth reporting. */
const CHANGING_TOOLS = new Set([
  'create_habit',
  'update_habit',
  'delete_habit',
  'log_checkin',
  'undo_checkin',
  'batch_checkin',
  'reschedule_habit',
]);

const STORAGE_AUTO_SEND_VOICE = 'dove_voice_auto_send';

function readAutoSendVoice(): boolean {
  try {
    return localStorage.getItem(STORAGE_AUTO_SEND_VOICE) !== 'false';
  } catch {
    return true;
  }
}

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function friendlySummary(summary: string): string {
  return summary.replace(/\d{4}-\d{2}-\d{2}/g, (date) =>
    toDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  );
}

type ConversationEntry =
  | { role: 'user'; content: string }
  | { role: 'assistant'; response: ChatResponse };

const STARTERS: Array<{ label: string; message: string; intent: ChatIntent }> = [
  {
    label: 'Consistency score & audit',
    message: 'Analyze my 7-day consistency score, streaks, and schedule conflicts.',
    intent: 'chat',
  },
  {
    label: 'Ask anything / Live info',
    message: 'What is the live weather in New York today and the current EUR to USD exchange rate?',
    intent: 'chat',
  },
  {
    label: 'Daily routine roadmap',
    message: 'Help me set up a realistic daily habit roadmap tailored to my goals.',
    intent: 'chat',
  },
  {
    label: 'Review my progress',
    message: 'How have my habits been going over the last two weeks?',
    intent: 'check_in',
  },
  {
    label: 'Start a business',
    message: 'I want to start a business and decide what to sell.',
    intent: 'chat',
  },
];

function isMarketPitchTurn(
  message: string,
  entries: ConversationEntry[],
  hasAttachment: boolean,
): boolean {
  if (hasAttachment) return true;
  const lastEntry = entries[entries.length - 1];
  if (lastEntry?.role === 'assistant') {
    const prevText = lastEntry.response.cards
      .map((c) => `${c.title} ${c.body}`)
      .join(' ')
      .toLowerCase();
    if (
      /what product|want to sell|would you like to sell|100 artificial|100 ai customer|simulate 100|pitch your/.test(
        prevText,
      )
    ) {
      return true;
    }
  }
  const lower = message.toLowerCase();
  if (/\b(100\s*(ai\s*)?customers?|market\s*(test|simulation)|would people buy|test my product|sell(ing)?\s+(a|an|my)|pitch)\b/.test(lower)) {
    return true;
  }
  return false;
}

export default function ChatPage() {
  const user = useUser();
  const navigate = useNavigate();
  const { invalidate } = useData();
  const voice = useVoice();
  const wake = useWakeWord();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const primaryMode = user.primaryMode ?? 'coach';
  const entitlements = getTierEntitlements(user.subscriptionTier, primaryMode);
  const handsFreeAllowed = entitlements.capabilities.handsFreeAutoSend;
  const [searchParams, setSearchParams] = useSearchParams();
  const [marketPitchDraft, setMarketPitchDraft] = useState('');

  const [entries, setEntries] = useState<ConversationEntry[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<{ name: string; preview: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [simulatingPitch, setSimulatingPitch] = useState<string | null>(null);
  const [pendingMarketResult, setPendingMarketResult] = useState<{
    pendingEntries: ConversationEntry[];
    result: ChatResponse;
  } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [listening, setListening] = useState(false);
  const [autoSendVoice] = useState<boolean>(() => readAutoSendVoice());
  const [voiceInputError, setVoiceInputError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const transcriptRef = useRef('');
  const cancelVoiceRef = useRef(false);
  const autoSendRef = useRef(handsFreeAllowed && autoSendVoice);
  autoSendRef.current = handsFreeAllowed && autoSendVoice;
  const sendLatestRef = useRef<(text: string, intent?: ChatIntent) => Promise<void>>(async () => {});
  const autoTriggeredRef = useRef(false);

  const speechInputSupported = getSpeechRecognitionCtor() !== null;

  useEffect(() => {
    wake.pauseWakeListener(listening);
    return () => wake.pauseWakeListener(false);
  }, [listening, wake]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries, sending]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const send = async (text: string, intent: ChatIntent = 'chat') => {
    const trimmed = text.trim();
    const attachmentText = attachedFile
      ? `\n\nAttached product list (${attachedFile.name}):\n${attachedFile.preview}`
      : '';
    const message = `${trimmed}${attachmentText}`.slice(0, 2000).trim();
    if (!message || sending) return;

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }

    const shouldSimulateVisual = isMarketPitchTurn(message, entries, Boolean(attachedFile));
    const offlineIntent = !attachedFile && intent === 'chat' ? routeOfflineIntent(message) : null;

    if (offlineIntent?.kind === 'voice_control') {
      if (offlineIntent.action === 'stop') voice.stop();
      else if (offlineIntent.action === 'male') voice.setVoiceGender('male');
      else if (offlineIntent.action === 'female') voice.setVoiceGender('female');
      else if (offlineIntent.action === 'instant') voice.setVoiceMode('instant');
      else if (offlineIntent.action === 'neural') voice.setVoiceMode('neural');

      const localResponse: ChatResponse = {
        bubble_mood: 'focused',
        cards: [
          {
            type: 'dove_message',
            title: 'Zero-Latency Offline Control',
            body: `${offlineIntent.message} (Handled locally in ${offlineIntent.latencyMs}ms with zero cloud round-trip.)`,
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Check my habits', 'Open Today'],
        actions: [],
        history: [...history, { role: 'user', content: message }],
      };
      const nextEntries: ConversationEntry[] = [
        ...entries,
        { role: 'user', content: message },
        { role: 'assistant', response: localResponse },
      ];
      setEntries(nextEntries);
      setInput('');
      setError(null);
      if (voice.autoSpeak && offlineIntent.action !== 'stop') {
        voice.speakReply(`chat-${nextEntries.length - 1}`, localResponse);
      }
      return;
    }

    if (offlineIntent?.kind === 'navigate') {
      setInput('');
      navigate(offlineIntent.to);
      return;
    }

    const pendingEntries: ConversationEntry[] = [...entries, { role: 'user', content: message }];
    setEntries(pendingEntries);
    setInput('');
    setAttachedFile(null);
    setSending(true);
    setSimulatingPitch(shouldSimulateVisual ? trimmed || message : null);
    setPendingMarketResult(null);
    setError(null);

    try {
      const result = await api.chat(message, history.slice(-MAX_HISTORY), intent, 'auto');
      if (result.marketTest && shouldSimulateVisual) {
        setPendingMarketResult({ pendingEntries, result });
      } else {
        const replyIndex = pendingEntries.length;
        setEntries([...pendingEntries, { role: 'assistant', response: result }]);
        setHistory(result.history);
        if (result.actions.length > 0) invalidate();
        if (voice.autoSpeak) {
          voice.speakReply(`chat-${replyIndex}`, result);
        }
        setSimulatingPitch(null);
        setSending(false);
      }
    } catch (caught) {
      setEntries(entries);
      setInput(trimmed);
      setError(caught as ApiError);
      setSimulatingPitch(null);
      setPendingMarketResult(null);
      setSending(false);
    }
  };
  sendLatestRef.current = send;

  const commitPendingMarketResult = () => {
    if (!pendingMarketResult) return;
    const { pendingEntries, result } = pendingMarketResult;
    const replyIndex = pendingEntries.length;
    setEntries([...pendingEntries, { role: 'assistant', response: result }]);
    setHistory(result.history);
    if (result.actions.length > 0) invalidate();
    if (voice.autoSpeak) {
      voice.speakReply(`chat-${replyIndex}`, result);
    }
    setPendingMarketResult(null);
    setSimulatingPitch(null);
    setSending(false);
  };

  const startVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceInputError(
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari with microphone access enabled.',
      );
      return;
    }
    if (!aiReady || sending) return;

    voice.stop();
    setVoiceInputError(null);
    cancelVoiceRef.current = false;

    const recognition = new Ctor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    const baseInput = input.trim();
    transcriptRef.current = baseInput;

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i]?.[0]?.transcript ?? '';
      }
      const next = (baseInput ? `${baseInput} ${transcript.trim()}` : transcript.trim()).slice(0, 2000);
      transcriptRef.current = next;
      setInput(next);
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceInputError('Microphone permission was blocked. Allow microphone access in your browser.');
      } else if (event.error === 'audio-capture') {
        setVoiceInputError('No microphone detected on this device.');
      } else if (event.error === 'network') {
        setVoiceInputError('Browser speech recognition could not reach the speech service.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setVoiceInputError(`Voice input stopped (${event.error}).`);
      }
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      const spoken = transcriptRef.current.trim();
      if (!cancelVoiceRef.current && autoSendRef.current && spoken) {
        transcriptRef.current = '';
        void sendLatestRef.current(spoken);
      }
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceInputError('Could not start microphone listening.');
    }
  };

  const stopVoiceInput = (cancel = false) => {
    cancelVoiceRef.current = cancel;
    if (cancel) {
      transcriptRef.current = '';
      setInput('');
    }
    try {
      if (cancel && recognitionRef.current?.abort) recognitionRef.current.abort();
      else recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  };

  useEffect(() => {
    if (!aiReady || autoTriggeredRef.current) return;
    const intentParam = searchParams.get('intent');
    const promptParam = searchParams.get('prompt');
    const micParam = searchParams.get('mic');
    if (intentParam === 'check_in' || promptParam) {
      autoTriggeredRef.current = true;
      setSearchParams({}, { replace: true });
      void send(
        promptParam || 'Give me an honest check-in on my habits over the past 14 days.',
        intentParam === 'check_in' ? 'check_in' : 'chat',
      );
    } else if (micParam === '1' && speechInputSupported) {
      autoTriggeredRef.current = true;
      setSearchParams({}, { replace: true });
      startVoiceInput();
    }
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  const toggleVoiceInput = () => {
    if (listening) {
      stopVoiceInput(false);
    } else {
      startVoiceInput();
    }
  };

  const reset = () => {
    voice.stop();
    setEntries([]);
    setHistory([]);
    setAttachedFile(null);
    setSimulatingPitch(null);
    setPendingMarketResult(null);
    setSending(false);
    setError(null);
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Dove"
        actions={
          entries.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={reset}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              New chat
            </Button>
          ) : undefined
        }
      />

      {ai.error ? (
        <Alert tone="error" title="Could not check Dove status">
          <p>{ai.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={ai.refresh}>
            Try again
          </Button>
        </Alert>
      ) : (
        !ai.loading &&
        !aiReady && (
          <Alert tone="info" title="Dove cloud engine is not set up on the server yet">
            Dove needs an API key in the backend settings.
          </Alert>
        )
      )}

      {/* Business Mode Mandatory 100 Dove Personas Market Test Studio */}
      {primaryMode === 'business' && (
        <section className="card-tactile mb-4 space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Users className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">
                  100 Dove Personas Market Test
                </p>
                <p className="text-xs text-zinc-400">
                  Simulate 100 buyers on any product or pricing idea
                </p>
              </div>
            </div>
            <Badge tone="amber">
              {entitlements.limits.customerTestDailyLimit} runs / day
            </Badge>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              className="input flex-1"
              value={marketPitchDraft}
              onChange={(e) => setMarketPitchDraft(e.target.value)}
              placeholder="Describe your product or service + price (e.g. Organic cold-brew bottle at $4.50)..."
              disabled={!aiReady || sending}
            />
            <Button
              type="button"
              disabled={!aiReady || sending || marketPitchDraft.trim().length < 5}
              onClick={() => {
                const pitch = marketPitchDraft.trim();
                setMarketPitchDraft('');
                void send(`Test my product with 100 Dove customers: ${pitch}`, 'chat');
              }}
            >
              <Users className="h-4 w-4" aria-hidden />
              Run 100-Customer Test
            </Button>
          </div>
        </section>
      )}

      <div className="mb-4 space-y-5">
        {entries.length === 0 && !sending && (
          <div className="card-tactile p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#5E6AD2]/40 bg-[#5E6AD2]/15 text-white">
                <DoveMark className="h-6 w-6" />
              </span>
              <div>
                <p className="font-semibold text-white">
                  Hello {user.name.trim().split(/\s+/)[0]}, I&apos;m Dove
                </p>
                <p className="text-sm text-zinc-400">
                  Ask me anything or tell me what you&apos;d like to get done.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {(primaryMode === 'chat'
                ? [
                    {
                      label: 'How is your day going?',
                      message: 'Hey Dove! Let’s just chat — ask me something interesting about my day.',
                      intent: 'chat' as ChatIntent,
                    },
                    {
                      label: 'Ask live knowledge',
                      message: 'What is happening in science and tech right now, and what is the weather in Tokyo?',
                      intent: 'chat' as ChatIntent,
                    },
                    {
                      label: 'Talk through a thought',
                      message: 'I want to talk through an idea on my mind like a close friend.',
                      intent: 'chat' as ChatIntent,
                    },
                  ]
                : STARTERS
              ).map((starter) => (
                <button
                  key={starter.label}
                  type="button"
                  disabled={!aiReady}
                  onClick={() => void send(starter.message, starter.intent)}
                  className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-left text-sm text-zinc-200 transition hover:border-white/30 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starter.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {entries.map((entry, index) => {
          if (entry.role === 'user') {
            return (
              <div key={index} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl border border-slate-900/10 bg-slate-900 px-4 py-2.5 text-sm font-medium whitespace-pre-wrap text-white dark:border-white/15 dark:bg-white dark:text-zinc-950">
                  {entry.content}
                </div>
              </div>
            );
          }

          const changedActions = entry.response.actions.filter((action) =>
            CHANGING_TOOLS.has(action.tool),
          );
          const isLatest = index === entries.length - 1;

          return (
            <div key={index} className="space-y-2.5">
              <DoveCardList
                reply={entry.response}
                replyId={`chat-${index}`}
                showQuickReplies={isLatest && !sending}
                disabledQuickReplies={!aiReady || sending}
                onQuickReply={(text) => void send(text)}
              />
              {entry.response.routing && (
                <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5">
                    {entry.response.routing.localZeroCost
                      ? 'Local · $0'
                      : entry.response.routing.cached
                        ? 'Cached · $0'
                        : `${
                            entry.response.routing.escalated
                              ? 'Auto → Upgraded'
                              : entry.response.routing.downgraded
                                ? 'Budget-Saved'
                                : entry.response.routing.lane === 'high'
                                  ? 'Deep'
                                  : entry.response.routing.lane === 'low'
                                    ? 'Fast'
                                    : 'Balanced'
                          } · ${entry.response.routing.model}`}
                  </span>
                </div>
              )}
              {changedActions.length > 0 && (
                <ul className="space-y-1.5" aria-label="What Dove updated">
                  {changedActions.map((action, actionIndex) => (
                    <li
                      key={actionIndex}
                      className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                        strokeWidth={3}
                        aria-hidden
                      />
                      {friendlySummary(action.summary)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}

        {sending &&
          (simulatingPitch ? (
            <MarketSimulationStage
              pitch={simulatingPitch}
              backendReady={Boolean(pendingMarketResult)}
              onAnimationComplete={commitPendingMarketResult}
            />
          ) : (
            <div className="flex items-center gap-2 text-sm text-zinc-400" role="status">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black text-white">
                <DoveMark className="h-4 w-4" />
              </span>
              Dove is thinking…
            </div>
          ))}

        <div ref={endRef} />
      </div>

      <ErrorAlert error={error} />
      {voiceInputError && (
        <div className="mb-2">
          <Alert tone="warning">{voiceInputError}</Alert>
        </div>
      )}

      <div className="sticky bottom-16 z-10 -mx-1 space-y-2 bg-[#050507]/95 px-1 pt-2 pb-2 backdrop-blur md:bottom-0 md:pb-4">
        {listening && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100 shadow-sm">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 animate-ping rounded-full bg-emerald-400" />
              <span className="truncate font-medium">
                {input.trim()
                  ? `Transcript: "${input.trim()}"`
                  : 'Listening… speak your message to Dove'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {input.trim() && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    cancelVoiceRef.current = true;
                    stopVoiceInput(false);
                    void send(input);
                  }}
                >
                  Send now
                </Button>
              )}
              <button
                type="button"
                onClick={() => stopVoiceInput(true)}
                className="rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={submit}
          className="flex items-center gap-1.5 rounded-2xl border border-white/[0.12] bg-[#0c0c10] p-1.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.9)] focus-within:border-white/25"
        >
          <Button
            type="button"
            variant={listening ? 'primary' : 'ghost'}
            size="sm"
            disabled={!aiReady || sending}
            onClick={toggleVoiceInput}
            title={listening ? 'Stop voice input' : 'Speak to Dove'}
            aria-label={listening ? 'Stop voice input' : 'Speak to Dove'}
            className={cx(listening && 'animate-pulse')}
          >
            {listening ? <MicOff className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
          </Button>
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              listening
                ? 'Listening… speak to Dove'
                : aiReady
                  ? 'Ask Dove anything or chat freely…'
                  : 'Dove is not available'
            }
            aria-label="Message"
            maxLength={2000}
            disabled={!aiReady || sending}
          />
          <Button
            type="submit"
            size="sm"
            loading={sending}
            disabled={!aiReady || !input.trim()}
            aria-label="Send"
          >
            <Send className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </div>
    </div>
  );
}
