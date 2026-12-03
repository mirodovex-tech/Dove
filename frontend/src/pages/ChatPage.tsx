import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  ClipboardCheck,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { DoveMark } from '../components/Layout';
import { MarketSimulationStage } from '../components/MarketSimulationStage';
import { Alert, Badge, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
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
    label: 'Ask anything / Live info',
    message: 'What is the live weather in Ndola today and the current USD to ZMW exchange rate?',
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
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const entitlements = getTierEntitlements(user.subscriptionTier);
  const handsFreeAllowed = entitlements.capabilities.handsFreeAutoSend;
  const [searchParams, setSearchParams] = useSearchParams();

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
  const [autoSendVoice, setAutoSendVoiceState] = useState<boolean>(() => readAutoSendVoice());
  const [voiceInputError, setVoiceInputError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const transcriptRef = useRef('');
  const cancelVoiceRef = useRef(false);
  const autoSendRef = useRef(handsFreeAllowed && autoSendVoice);
  autoSendRef.current = handsFreeAllowed && autoSendVoice;
  const sendLatestRef = useRef<(text: string, intent?: ChatIntent) => Promise<void>>(async () => {});
  const autoTriggeredRef = useRef(false);

  const speechInputSupported = getSpeechRecognitionCtor() !== null;

  const setAutoSendVoice = (next: boolean) => {
    setAutoSendVoiceState(next);
    autoSendRef.current = handsFreeAllowed && next;
    try {
      localStorage.setItem(STORAGE_AUTO_SEND_VOICE, String(next));
    } catch {
      // ignore
    }
  };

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
        quick_replies: ['Open Ecosystem Studio', 'Book a Bolt ride'],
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

    if (offlineIntent?.kind === 'cross_app') {
      try {
        const { receipt } = await api.agentExecute({ query: message });
        const stepLines = receipt.steps
          .map((s) => `${s.label} (${s.durationMs}ms): ${s.detail}`);
        const localAgentResponse: ChatResponse = {
          bubble_mood: receipt.requiresConfirmation ? 'focused' : 'celebratory',
          cards: [
            {
              type: 'action_draft',
              title: `${receipt.app.name} · ${receipt.wasAutoInstalled ? 'Discovered & Sandboxed' : 'Executed'}`,
              body: `${receipt.summary}${
                receipt.requiresConfirmation && receipt.confirmationPrompt
                  ? ` ${receipt.confirmationPrompt}`
                  : ''
              }`,
              items: stepLines,
              video_query: null,
              action_label: receipt.requiresConfirmation ? 'Biometric Gate Required' : 'Verified Receipt',
            },
          ],
          quick_replies: receipt.requiresConfirmation
            ? ['Open Ecosystem']
            : ['Show another app', 'Open Ecosystem'],
          actions: [
            {
              tool: 'run_cross_app_task',
              summary: `${receipt.app.name} (${receipt.totalLatencyMs}ms · ${receipt.offlineIntentMs}ms offline NPU)`,
            },
          ],
          history: [...history, { role: 'user', content: message }],
        };
        const replyIndex = pendingEntries.length;
        setEntries([...pendingEntries, { role: 'assistant', response: localAgentResponse }]);
        setHistory(localAgentResponse.history);
        if (voice.autoSpeak) {
          voice.speakReply(`chat-${replyIndex}`, localAgentResponse);
        }
        setSimulatingPitch(null);
        setSending(false);
        return;
      } catch {
        // Fall through to standard chat if direct execution fails
      }
    }

    try {
      const result = await api.chat(message, history.slice(-MAX_HISTORY), intent);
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

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '').trim().slice(0, 1400);
      if (content) setAttachedFile({ name: file.name, preview: content });
    };
    reader.readAsText(file);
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
        subtitle="Chat freely, ask real-world questions with live data, build habits, or test business ideas."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {voice.supported && (
              <>
                <Button
                  variant={voice.autoSpeak ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                  aria-pressed={voice.autoSpeak}
                  title={voice.autoSpeak ? 'Dove speaks replies automatically' : 'Auto-speak muted'}
                >
                  {voice.autoSpeak ? (
                    <>
                      <Volume2 className="h-4 w-4" aria-hidden />
                      Auto-speak
                    </>
                  ) : (
                    <>
                      <VolumeX className="h-4 w-4" aria-hidden />
                      Muted
                    </>
                  )}
                </Button>
                <div
                  role="group"
                  aria-label="App voice"
                  className="inline-flex items-center rounded-xl border border-white/12 bg-white/[0.04] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => voice.setVoiceGender('female')}
                    aria-pressed={voice.voiceGender === 'female'}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      voice.voiceGender === 'female'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    Ava
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.setVoiceGender('male')}
                    aria-pressed={voice.voiceGender === 'male'}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      voice.voiceGender === 'male'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    Andrew
                  </button>
                </div>
              </>
            )}
            {voice.isSpeaking && (
              <Button variant="secondary" size="sm" onClick={voice.stop}>
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                Stop audio
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={!aiReady || sending}
              onClick={() =>
                void send('Give me an honest check-in on my habits over the past 14 days.', 'check_in')
              }
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden />
              Check in
            </Button>
            {entries.length > 0 && (
              <Button variant="secondary" size="sm" onClick={reset}>
                <RotateCcw className="h-4 w-4" aria-hidden />
                New chat
              </Button>
            )}
          </div>
        }
      />

      {ai.error ? (
        <Alert tone="error" title="Could not check AI status">
          <p>{ai.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={ai.refresh}>
            Try again
          </Button>
        </Alert>
      ) : (
        !ai.loading &&
        !aiReady && (
          <Alert tone="info" title="AI is not set up on the server yet">
            Dove needs an API key in the backend settings.
          </Alert>
        )
      )}

      <div className="mb-4 space-y-5">
        {entries.length === 0 && !sending && (
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-black text-white">
                <DoveMark className="h-6 w-6" />
              </span>
              <div>
                <p className="font-semibold text-white">
                  Hello {user.name.trim().split(/\s+/)[0]}, I&apos;m Dove
                </p>
                <p className="text-sm text-zinc-400">
                  Chat about anything, ask live real-world questions, build daily routines, or
                  stress-test a business pitch.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {STARTERS.map((starter) => (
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
                <div className="max-w-[85%] rounded-2xl border border-white/15 bg-white px-4 py-2.5 text-sm font-medium whitespace-pre-wrap text-zinc-950">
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
              {handsFreeAllowed ? (
                <button
                  type="button"
                  onClick={() => setAutoSendVoice(!autoSendVoice)}
                  className={cx(
                    'rounded-lg border px-2 py-1 text-[11px] font-medium transition',
                    autoSendVoice
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/15 bg-white/[0.06] text-zinc-300',
                  )}
                  title="Automatically send when you finish speaking"
                >
                  {autoSendVoice ? 'Auto-send On' : 'Auto-send Off'}
                </button>
              ) : (
                <Link to="/plans" title="Plus & Business unlock hands-free automatic sending">
                  <Badge tone="sky">Auto-send · Plus</Badge>
                </Link>
              )}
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

        {attachedFile && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-zinc-200 shadow-sm">
            <span className="truncate">
              Attached product file: <strong>{attachedFile.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => setAttachedFile(null)}
              className="rounded p-0.5 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
              aria-label="Remove attached file"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}

        <form
          onSubmit={submit}
          className="flex items-center gap-1.5 rounded-2xl border border-white/[0.12] bg-[#0c0c10] p-1.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.9)] focus-within:border-white/25"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            onChange={handleFile}
            className="hidden"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!aiReady || sending}
            onClick={() => fileInputRef.current?.click()}
            title="Attach product CSV or list"
            aria-label="Attach product CSV"
          >
            <Paperclip className="h-4 w-4" aria-hidden />
          </Button>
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
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              listening
                ? 'Listening… speak to Dove'
                : aiReady
                  ? 'Ask Dove anything or chat freely…'
                  : 'AI is not available'
            }
            aria-label="Message"
            maxLength={2000}
            disabled={!aiReady || sending}
          />
          <Button
            type="submit"
            size="sm"
            loading={sending}
            disabled={!aiReady || (!input.trim() && !attachedFile)}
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
