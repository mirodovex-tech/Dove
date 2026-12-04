import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Brain,
  Check,
  ClipboardCheck,
  Cpu,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { DoveMark } from '../components/Layout';
import { MarketSimulationStage } from '../components/MarketSimulationStage';
import { Alert, Badge, Button, ErrorAlert, PageHeader, StreakXpPill, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { ApiError, api } from '../lib/api';
import { toDate } from '../lib/dates';
import { computeLevel, computeTopStreak, computeTotalXp } from '../lib/gamification';
import { useAiStatus, useAsync } from '../lib/hooks';
import { getThinkingPowerInfo } from '../lib/modes';
import { routeOfflineIntent } from '../lib/offlineAgent';
import { getTierEntitlements } from '../lib/subscriptions';
import type { ChatIntent, ChatResponse, ChatTurn, ThinkingMode } from '../lib/types';

const STORAGE_THINKING_MODE = 'dove.thinkingMode';

function readThinkingMode(): ThinkingMode {
  try {
    const val = localStorage.getItem(STORAGE_THINKING_MODE);
    if (val === 'fast' || val === 'deep' || val === 'auto') return val;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function ChatCoachStats() {
  const { version } = useData();
  const habitsQuery = useAsync((signal) => api.habits(false, signal), [version]);
  const list = habitsQuery.data?.habits ?? [];
  const doneToday = list.filter((h) => h.stats?.completedToday).length;
  const topStreak = computeTopStreak(list, doneToday);
  const level = computeLevel(computeTotalXp(list, doneToday, list.length));
  return <StreakXpPill streak={topStreak} level={level.level} xp={level.totalXp} />;
}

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
  const wake = useWakeWord();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const primaryMode = user.primaryMode ?? 'coach';
  const entitlements = getTierEntitlements(user.subscriptionTier, primaryMode);
  const thinking = getThinkingPowerInfo(user.subscriptionTier);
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
  const [autoSendVoice, setAutoSendVoiceState] = useState<boolean>(() => readAutoSendVoice());
  const [thinkingMode, setThinkingModeState] = useState<ThinkingMode>(() => readThinkingMode());
  const setThinkingMode = (next: ThinkingMode) => {
    setThinkingModeState(next);
    try {
      localStorage.setItem(STORAGE_THINKING_MODE, next);
    } catch {
      // ignore storage errors
    }
  };
  const [voiceInputError, setVoiceInputError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
      const result = await api.chat(message, history.slice(-MAX_HISTORY), intent, thinkingMode);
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
        title={
          primaryMode === 'chat'
            ? 'Dove · Chat Friend'
            : primaryMode === 'business'
              ? 'Dove · Business Studio'
              : 'Dove'
        }
        subtitle={
          primaryMode === 'chat'
            ? 'Your warm AI friend to talk about anything — ideas, life, stories, or live knowledge.'
            : primaryMode === 'business'
              ? `100 AI Persons Market Test always enabled · ${thinking.label}.`
              : 'Chat freely, ask real-world questions with live data, build habits, or test business ideas.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              <Cpu className="mr-1 h-3 w-3 text-emerald-400" aria-hidden />
              {thinking.shortLabel}
            </Badge>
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
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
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
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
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
            {primaryMode !== 'chat' && (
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
            )}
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

      {/* Business Mode Mandatory 100 AI Persons Market Test Studio */}
      {primaryMode === 'business' && (
        <section className="card-tactile mb-4 space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Users className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">
                  100 AI Persons Market Test (Always Active)
                </p>
                <p className="text-xs text-zinc-400">
                  Simulate 100 diverse AI buyers on any product or pricing idea · {thinking.label}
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
                void send(`Test my product with 100 AI customers: ${pitch}`, 'chat');
              }}
            >
              <Users className="h-4 w-4" aria-hidden />
              Run 100-AI Test
            </Button>
          </div>
        </section>
      )}

      <div className="mb-4 space-y-5">
        {entries.length === 0 && !sending && (
          <div className="card-tactile p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#5E6AD2]/40 bg-[#5E6AD2]/15 text-white">
                  <DoveMark className="h-6 w-6" />
                </span>
                <div>
                  <p className="font-semibold text-white">
                    Hello {user.name.trim().split(/\s+/)[0]}, I&apos;m Dove
                  </p>
                  <p className="text-sm text-zinc-400">
                    {primaryMode === 'chat'
                      ? 'Your friendly AI companion. Tell me what is on your mind today!'
                      : primaryMode === 'business'
                        ? 'Pitch an offer above or chat below for 100-AI-persona testing & strategy.'
                        : 'Your AI habit coach, live research assistant, and pitch validator.'}
                  </p>
                </div>
              </div>
              {primaryMode !== 'chat' && <ChatCoachStats />}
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
                      message: 'What is happening in science and tech right now, and what is the weather in Ndola?',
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

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div
            role="group"
            aria-label="Model thinking mode"
            className="inline-flex items-center rounded-xl border border-white/10 bg-[#0c0c10] p-0.5 text-[11px]"
          >
            {(
              [
                {
                  id: 'auto' as const,
                  label: 'Auto (Save $)',
                  icon: Sparkles,
                  title: 'Uses $0 local/cheap models first and smoothly upgrades only when needed',
                },
                {
                  id: 'fast' as const,
                  label: 'Fast',
                  icon: Zap,
                  title: 'Lowest cost & instant responses with minimal thinking tokens',
                },
                {
                  id: 'deep' as const,
                  label: 'Deep Think',
                  icon: Brain,
                  title: 'Stronger reasoning model for strategy, coding, and complex analysis',
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = thinkingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThinkingMode(opt.id)}
                  aria-pressed={active}
                  title={opt.title}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition',
                    active
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100',
                  )}
                >
                  <Icon className="h-3 w-3" aria-hidden />
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-zinc-500">
            {thinkingMode === 'auto'
              ? 'Smooth cheap → strong escalation'
              : thinkingMode === 'fast'
                ? 'Low-thinking economy lane'
                : 'Strong flagship reasoning lane'}
          </span>
        </div>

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
            ref={inputRef}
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
