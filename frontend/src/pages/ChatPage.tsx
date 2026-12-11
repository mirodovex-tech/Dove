import { Fragment, type FormEvent, useEffect, useRef, useState } from 'react';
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
import { AiDisclaimerBanner } from '../components/ComplianceChrome';
import { DoveMark } from '../components/Layout';
import { DoveThinking3D, type ThinkingStageItem } from '../components/DoveThinking3D';
import { MarketSimulationStage } from '../components/MarketSimulationStage';
import { Alert, Badge, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { ApiError, api } from '../lib/api';
import { browserTimezone, messageDay, messageTime } from '../lib/dates';
import { toDate } from '../lib/dates';
import { useAiStatus, useDraftState } from '../lib/hooks';
import { generateLocalDoveReply, routeOfflineIntent } from '../lib/offlineAgent';
import { getTierEntitlements } from '../lib/subscriptions';
import { useSpeechInput } from '../lib/useSpeechInput';
import type { ChatIntent, ChatResponse, ChatTurn, ThinkingMode } from '../lib/types';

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

function friendlySummary(summary: string): string {
  return summary.replace(/\d{4}-\d{2}-\d{2}/g, (date) =>
    toDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  );
}

type ConversationEntry =
  | { role: 'user'; content: string; at: string }
  | { role: 'assistant'; response: ChatResponse; at: string };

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
  const [searchParams, setSearchParams] = useSearchParams();
  const [marketPitchDraft, setMarketPitchDraft] = useState('');
  const [marketTargetDraft, setMarketTargetDraft] = useState('');
  const [marketCurrencyDraft, setMarketCurrencyDraft] = useState('USD');
  const [thinkingMode, setThinkingMode] = useState<ThinkingMode>('auto');

  const timezone = user.timezone || browserTimezone();
  const [entries, setEntries] = useState<ConversationEntry[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useDraftState('dove.draft.chat.input', '');
  const [attachedFile, setAttachedFile] = useState<{ name: string; preview: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [thinkingPrompt, setThinkingPrompt] = useState('');
  const [thinkingStage, setThinkingStage] = useState<ThinkingStageItem | null>(null);
  const [thinkingHistory, setThinkingHistory] = useState<ThinkingStageItem[]>([]);
  const [simulatingPitch, setSimulatingPitch] = useState<string | null>(null);

  // Sentences streamed by the backend while the reply is still being assembled.
  // Speaking the first one immediately is what keeps voice and text in step:
  // previously voice only began after the entire reply had rendered.
  const streamedSentencesRef = useRef<string[]>([]);
  const [pendingMarketResult, setPendingMarketResult] = useState<{
    pendingEntries: ConversationEntry[];
    result: ChatResponse;
  } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [autoSendVoice] = useState<boolean>(() => readAutoSendVoice());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  const autoSendEnabled = autoSendVoice;
  const sendLatestRef = useRef<(text: string, intent?: ChatIntent) => Promise<void>>(async () => {});
  const autoTriggeredRef = useRef(false);

  const speech = useSpeechInput({
    lang: 'en-US',
    continuous: true,
    autoSendSilenceMs: autoSendEnabled ? 3000 : null,
    onBeforeStart: () => voice.stop(),
    onPauseWake: (paused) => wake.pauseWakeListener(paused),
    onTranscript: (fullText) => {
      setInput(fullText);
    },
    onComplete: (finalText) => {
      if (autoSendEnabled && finalText.trim()) {
        void sendLatestRef.current(finalText);
      }
    },
  });

  const listening = speech.listening;
  const voiceInputError = speech.error;
  const speechInputSupported = speech.supported;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries, sending]);

  const send = async (text: string, intent: ChatIntent = 'chat') => {
    const trimmed = text.trim();
    const attachmentText = attachedFile
      ? `\n\nAttached product list (${attachedFile.name}):\n${attachedFile.preview}`
      : '';
    const message = `${trimmed}${attachmentText}`.slice(0, 2000).trim();
    if (!message || sending) return;

    if (listening) {
      speech.stop(true);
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
        { role: 'user', content: message, at: new Date().toISOString() },
        { role: 'assistant', response: localResponse, at: new Date().toISOString() },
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

    const pendingEntries: ConversationEntry[] = [
      ...entries,
      { role: 'user', content: message, at: new Date().toISOString() },
    ];
    setEntries(pendingEntries);
    setInput('');
    setAttachedFile(null);
    setSending(true);
    setThinkingPrompt(message);
    setThinkingStage(null);
    setThinkingHistory([]);
    setSimulatingPitch(shouldSimulateVisual ? trimmed || message : null);
    setPendingMarketResult(null);
    setError(null);

    try {
      const isMissingKeyErr = (err: unknown) =>
        err instanceof ApiError && (err.status === 503 || err.code === 'AI_NOT_CONFIGURED');

      const runLocalFallback = async (): Promise<ChatResponse> => {
        const [todayRes, habitsRes] = await Promise.all([
          api.today().catch(() => null),
          api.habits(false).catch(() => null),
        ]);
        const actionsExecuted: Array<{ tool: string; summary: string }> = [];
        const lower = message.toLowerCase();
        const addMatch = message.trim().match(/^(?:add|create|new)\s+(?:a\s+)?habit(?:\s+to|\s*:)?\s+(.+)$/i);
        if (addMatch && addMatch[1].trim().length >= 2) {
          const habitName = addMatch[1].trim().slice(0, 80);
          try {
            await api.createHabit({ name: habitName, schedule: { type: 'daily' } });
            actionsExecuted.push({ tool: 'create_habit', summary: `Created habit "${habitName}"` });
          } catch {
            // ignore if unauthenticated/at cap
          }
        } else if (/^(complete|check\s*off|finish|mark)\s+(all|every)/i.test(lower) && todayRes) {
          const pending = todayRes.habits.filter((h) => h.status === 'pending' || h.status === 'partial');
          for (const h of pending) {
            await api.checkin(h.id, todayRes.date, { status: 'completed' }).catch(() => null);
          }
          if (pending.length > 0) {
            actionsExecuted.push({ tool: 'batch_checkin', summary: `Completed ${pending.length} habits` });
          }
        }
        return generateLocalDoveReply(message, {
          userName: user.name,
          primaryMode,
          history: history.slice(-MAX_HISTORY),
          intent,
          today: todayRes,
          habits: habitsRes?.habits ?? [],
          actionsExecuted,
        });
      };

      let result: ChatResponse;
      if (aiReady || ai.loading) {
        try {
          streamedSentencesRef.current = [];
          result = await api.chatStream(
            message,
            history.slice(-MAX_HISTORY),
            intent,
            thinkingMode,
            (stage) => {
              setThinkingStage(stage);
              setThinkingHistory((prev) => [...prev, stage]);
            },
            (sentence) => {
              // Collected for ordering and diagnostics. Playback still happens
              // once on the full reply, because speakText() cancels in-flight
              // audio — starting speech per sentence needs a playback queue in
              // VoiceContext, which is the next step, not a safe drive-by edit.
              if (voice.autoSpeak) streamedSentencesRef.current.push(sentence.text);
            },
          );
        } catch (err) {
          if (isMissingKeyErr(err)) {
            result = await runLocalFallback();
          } else {
            throw err;
          }
        }
      } else {
        result = await runLocalFallback();
      }

      if (result.marketTest && shouldSimulateVisual) {
        setPendingMarketResult({ pendingEntries, result });
      } else {
        const replyIndex = pendingEntries.length;
        setEntries([
        ...pendingEntries,
        { role: 'assistant', response: result, at: new Date().toISOString() },
      ]);
        setHistory(result.history);
        if (result.actions.length > 0) invalidate();
        if (voice.autoSpeak) {
          voice.speakReply(`chat-${replyIndex}`, result);
        }
        setSimulatingPitch(null);
        setThinkingStage(null);
        setThinkingHistory([]);
        setSending(false);
      }
    } catch (caught) {
      setEntries(entries);
      setInput(trimmed);
      setError(caught as ApiError);
      setSimulatingPitch(null);
      setPendingMarketResult(null);
      setThinkingStage(null);
      setThinkingHistory([]);
      setSending(false);
    }
  };
  sendLatestRef.current = send;

  const commitPendingMarketResult = () => {
    if (!pendingMarketResult) return;
    const { pendingEntries, result } = pendingMarketResult;
    const replyIndex = pendingEntries.length;
    setEntries([
        ...pendingEntries,
        { role: 'assistant', response: result, at: new Date().toISOString() },
      ]);
    setHistory(result.history);
    if (result.actions.length > 0) invalidate();
    if (voice.autoSpeak) {
      voice.speakReply(`chat-${replyIndex}`, result);
    }
    setPendingMarketResult(null);
    setSimulatingPitch(null);
    setThinkingStage(null);
    setThinkingHistory([]);
    setSending(false);
  };

  const startVoiceInput = () => {
    if (sending) return;
    speech.start(input);
  };

  const stopVoiceInput = (cancel = false) => {
    speech.stop(cancel);
  };

  useEffect(() => {
    if (autoTriggeredRef.current) return;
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
    setThinkingStage(null);
    setThinkingHistory([]);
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

      {ai.error && (
        <Alert tone="info" title="Running Dove in Smart On-Device Mode">
          <p>You can still chat with Dove right here while cloud sync reconnects.</p>
        </Alert>
      )}

      {/* Business Mode Mandatory 100 Dove Personas Market Test Studio */}
      {primaryMode === 'business' && (
        <section className="card-tactile mb-4 space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white text-black">
                <Users className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">
                  100 Dove Personas Market Test
                </p>
                <p className="text-xs text-zinc-400">
                  {entitlements.tier === 'ultra'
                    ? '3-Day Ultra Deep Simulation · Day 1 tested 5× over & over'
                    : entitlements.tier === 'plus'
                      ? '3-Day Premium Simulation · Day 1 tested 3× over & over'
                      : entitlements.tier === 'mid'
                        ? '1-Day Stress-Test · Day 1 tested 2× over & over'
                        : '1-Day Quick Pulse · Single launch pass'}
                </p>
              </div>
            </div>
            <Badge tone="neutral">
              {entitlements.limits.customerTestDailyLimit} runs / day
            </Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-12">
            <input
              type="text"
              className="input sm:col-span-5"
              value={marketPitchDraft}
              onChange={(e) => setMarketPitchDraft(e.target.value)}
              placeholder="Product or service + price (e.g. Cold-brew bottle at 45 ZMW)..."
              disabled={sending}
            />
            <input
              type="text"
              className="input sm:col-span-3"
              value={marketTargetDraft}
              onChange={(e) => setMarketTargetDraft(e.target.value)}
              placeholder="Target market (e.g. Ndola, Zambia)"
              disabled={sending}
            />
            <select
              className="input sm:col-span-2"
              aria-label="Simulation currency"
              value={marketCurrencyDraft}
              onChange={(e) => setMarketCurrencyDraft(e.target.value)}
              disabled={sending}
            >
              {['USD', 'ZMW', 'GHS', 'NGN', 'GBP', 'EUR', 'KES', 'ZAR'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <Button
              type="button"
              className="sm:col-span-2"
              disabled={sending || marketPitchDraft.trim().length < 5}
              onClick={() => {
                const pitch = marketPitchDraft.trim();
                const marketPart = marketTargetDraft.trim()
                  ? ` Target market: ${marketTargetDraft.trim()}.`
                  : '';
                const currPart = ` Currency: ${marketCurrencyDraft}.`;
                setMarketPitchDraft('');
                void send(
                  `Test my product with 100 Dove customers: ${pitch}.${marketPart}${currPart}`,
                  'chat',
                );
              }}
            >
              <Users className="h-4 w-4" aria-hidden />
              Run Test
            </Button>
          </div>
        </section>
      )}

      <div className="mb-4 space-y-5">
        {entries.length === 0 && !sending && (
          <div className="card-tactile p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-black text-white">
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
                  disabled={sending}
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
          const day = messageDay(entry.at, timezone);
          const newDay = index === 0 || messageDay(entries[index - 1].at, timezone) !== day;
          const dayDivider = newDay ? (
            <div className="flex items-center gap-3 py-1" key={`day-${index}`}>
              <span className="h-px flex-1 bg-white/10" />
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-400 uppercase">
                {day}
              </span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          ) : null;

          if (entry.role === 'user') {
            return (
              <Fragment key={index}>
                {dayDivider}
              <div className="flex flex-col items-end gap-1">
                <div className="max-w-[85%] rounded-2xl border border-slate-900/10 bg-slate-900 px-4 py-2.5 text-sm font-medium whitespace-pre-wrap text-white dark:border-white/15 dark:bg-white dark:text-zinc-950">
                  {entry.content}
                </div>
                <span className="pr-1 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-500">
                  {messageTime(entry.at, timezone)}
                </span>
              </div>
              </Fragment>
            );
          }

          const changedActions = entry.response.actions.filter((action) =>
            CHANGING_TOOLS.has(action.tool),
          );
          const isLatest = index === entries.length - 1;

          return (
            <Fragment key={index}>
              {dayDivider}
            <div className="space-y-2.5">
              <DoveCardList
                reply={entry.response}
                replyId={`chat-${index}`}
                showQuickReplies={isLatest && !sending}
                disabledQuickReplies={sending}
                onQuickReply={(text) => void send(text)}
              />
              <span className="block pl-1 font-mono text-[10px] tabular-nums text-zinc-500">
                Dove · {messageTime(entry.at, timezone)}
              </span>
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
                      className="flex items-start gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-3 py-2 text-sm text-zinc-100"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-white"
                        strokeWidth={3}
                        aria-hidden
                      />
                      {friendlySummary(action.summary)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </Fragment>
          );
        })}

        {sending &&
          (simulatingPitch ? (
            <MarketSimulationStage
              pitch={simulatingPitch}
              tier={entitlements.tier}
              backendReady={Boolean(pendingMarketResult)}
              onAnimationComplete={commitPendingMarketResult}
            />
          ) : (
            <DoveThinking3D
              liveStage={thinkingStage}
              stageHistory={thinkingHistory}
              promptHint={thinkingPrompt}
              estimatedTotalSeconds={thinkingMode === 'fast' ? 4 : thinkingMode === 'deep' ? 18 : 11}
            />
          ))}

        <div ref={endRef} />
      </div>

      <ErrorAlert error={error} />
      {voiceInputError && (
        <div className="mb-2">
          <Alert tone="warning">{voiceInputError}</Alert>
        </div>
      )}

      <div className="sticky bottom-[76px] z-10 -mx-1 space-y-2.5 bg-[#fafafa]/95 px-1 pt-2.5 pb-2.5 backdrop-blur md:bottom-0 md:pb-4 dark:bg-[#050507]/95">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <AiDisclaimerBanner compact />
          <div className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-zinc-200 bg-white p-1 text-xs dark:border-white/16 dark:bg-[#0c0c10]" role="group" aria-label="AI speed and depth mode">
            {(
              [
                { id: 'fast', label: 'Fast (~2s)' },
                { id: 'auto', label: 'Balanced' },
                { id: 'deep', label: 'Deep' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={sending}
                onClick={() => setThinkingMode(opt.id)}
                className={cx(
                  'min-h-[34px] rounded-full px-3.5 py-1.5 font-semibold transition',
                  thinkingMode === opt.id
                    ? 'bg-[#151717] text-white dark:bg-white dark:text-black'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        {(listening || speech.transcribing) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs text-white shadow-sm">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 animate-ping rounded-full bg-white" />
              <span className="truncate font-medium">
                {speech.transcribing
                  ? 'Transcribing voice…'
                  : input.trim()
                    ? `Transcript: "${input.trim()}" · auto-sends after 3s pause`
                    : 'Listening… speak now (auto-sends after 3s pause)'}
              </span>
            </div>
            {listening && (
              <div className="flex items-center gap-1.5">
                {input.trim() && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const textToSend = input.trim();
                      stopVoiceInput(true);
                      void send(textToSend);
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
            )}
          </div>
        )}

        <form
          onSubmit={submit}
          className="flex items-center gap-1.5 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-[0_10px_28px_-12px_rgba(15,23,42,0.18)] focus-within:border-zinc-400 dark:border-white/[0.12] dark:bg-[#0c0c10] dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.9)] dark:focus-within:border-white/25"
        >
          <Button
            type="button"
            variant={listening ? 'primary' : 'ghost'}
            size="sm"
            disabled={sending}
            onClick={toggleVoiceInput}
            title={listening ? 'Stop voice input' : 'Speak to Dove'}
            aria-label={listening ? 'Stop voice input' : 'Speak to Dove'}
            className={cx(listening && 'animate-pulse')}
          >
            {listening ? <MicOff className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
          </Button>
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50 dark:text-zinc-100"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              listening
                ? 'Listening… pauses 3s to auto-send'
                : 'Ask Dove anything or chat freely…'
            }
            aria-label="Message"
            maxLength={2000}
            disabled={sending}
          />
          <Button
            type="submit"
            size="sm"
            loading={sending}
            disabled={!input.trim()}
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
