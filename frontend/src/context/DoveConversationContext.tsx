import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useDoveCompanion } from './DoveCompanionContext';
import { api } from '@/lib/api';
import { conversationThinkingMode } from '@/lib/doveLiveAudio';
import { parseResponsePlan, type DoveResponsePlan } from '@/lib/dovePerformance';
import { DOVE_OPENING_GREETING, speakOpeningGreeting } from '@/lib/doveOpeningGreeting';
import {
  microphoneError,
  recordMicrophone,
  recognitionConstructor,
  startBrowserRecognition,
} from '@/lib/doveMicrophone';

import { beginPlanning, planningTurn, startsDayPlanning, type PlanningSession } from '@/lib/dayPlanConversation';
import { codeReply } from '@/lib/codeReplies';
import { dayPlanRequest, parseSavedDayPlan } from '@/lib/dayPlans';

type Turn = { role: 'user' | 'assistant'; content: string };
type Reply = {
  response_plan: DoveResponsePlan;
  cards: { body: string; items: string[] | null }[];
  quick_replies: string[];
  history: Turn[];
  actions: { summary: string }[];
};
type InputState = 'off' | 'requesting' | 'listening' | 'transcribing';
function useConversationState() {
  const dove = useDoveCompanion();
  const [opening, setOpening] = useState<'off' | 'starting' | 'speaking'>('off');
  const greetingCancel = useRef<(() => void) | null>(null);
  const openingSerial = useRef(0);
  const [mode, setMode] = useState<'voice' | 'text'>('voice');
  const [input, setInput] = useState<InputState>('off');
  const [draft, setDraft] = useState('');
  const [partial, setPartial] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [reply, setReply] = useState<Reply | null>(null);
  const [planning, setPlanning] = useState<PlanningSession | null>(null);
  const planningRef = useRef<PlanningSession | null>(null);
  function updatePlanning(value: PlanningSession | null) { planningRef.current = value; setPlanning(value); }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [interruption, setInterruption] = useState('');
  const [micIssue, setMicIssue] = useState('');
  const active = useRef(false);
  const soundInitialized = useRef(false);
  function activateSoundOnce() {
    if (!soundInitialized.current) {
      soundInitialized.current = true;
      live.current.enable();
    }
  }
  const modeRef = useRef<'voice' | 'text'>('voice');
  const capture = useRef<{ cancel: () => void; finish: () => void } | null>(null);
  const micAbort = useRef<AbortController | null>(null);
  const micSerial = useRef(0);
  const chatSerial = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const history = useRef<Turn[]>([]);
  const busyRef = useRef(false);
  const live = useRef(dove);
  live.current = dove;
  const sendRef = useRef<(text: string) => void>(() => {});

  function pauseOpening() {
    openingSerial.current++;
    greetingCancel.current?.();
    greetingCancel.current = null;
    setOpening('off');
  }
  function stopMic() {
    pauseOpening();
    micSerial.current++;
    micAbort.current?.abort();
    micAbort.current = null;
    capture.current?.cancel();
    capture.current = null;
    setInput('off');
    setPartial('');
  }
  function stopChat() {
    chatSerial.current++;
    controller.current?.abort();
    controller.current = null;
    busyRef.current = false;
    setBusy(false);
    live.current.stop();
  }
  async function send(text = draft) {
    text = text.trim().slice(0, 2000);
    if (!text || busyRef.current || !active.current) return;
    stopMic();
    live.current.stop();
    busyRef.current = true;
    setBusy(true);
    setError('');
    setInterruption('');
    setMicIssue('');
    setDraft('');
    setReply(null);
    live.current.setMood('thinking');
    const id = ++chatSerial.current,
      abort = new AbortController();
    controller.current = abort;
    setMessages((m) => [...m, { role: 'user', content: text }]);
    const guided = !!planningRef.current || startsDayPlanning(text);
    try {
      const local = !planningRef.current ? codeReply(text) : null;
      if (local) {
        setInterruption('Answered on this device. No AI or speech-provider request was made.');
        // Offline means no HTTP request AND no provider speech/prewarm.
        modeRef.current = 'text'; setMode('text');
        setMessages((messages) => [...messages, { role: 'assistant', content: local.text }]);
        live.current.setMood('curious');
        return;
      }
      if (guided) {
        // This lane must never reach legacy AI tools, including when a context
        // read fails. Text responses avoid any provider/TTS spend or invented speech.
        modeRef.current = 'text'; setMode('text');
        let result;
        if (planningRef.current) result = planningTurn(planningRef.current, text);
        else {
          const today = await dayPlanRequest('/today');
          if (id !== chatSerial.current || !active.current) return;
          const start = beginPlanning(today);
          const view = await dayPlanRequest(`/day-plans?date=${encodeURIComponent(start.session.today.date)}`) as { date?: string; plan?: unknown };
          if (!view || view.date !== start.session.today.date || !('plan' in view)) throw Error('Could not verify the current focus plan. Check Today before trying again.');
          if (view.plan !== null) {
            if (parseSavedDayPlan(view.plan).date !== view.date) throw Error('The saved focus plan date could not be verified.');
            result = { session: null, message: 'You already have a saved focus plan for today. Open Today to follow it through. I have not changed it or made another one.' };
          } else result = start;
        }
        if (id !== chatSerial.current || !active.current) return;
        updatePlanning(result.session);
        setMessages((messages) => [...messages, { role: 'assistant', content: result.message }]);
        live.current.setMood('curious');
        return;
      }
      const value = await api<Reply>('/ai/chat', {
        method: 'POST',
        body: {
          message: text,
          history: history.current.slice(-20),
          thinkingMode: conversationThinkingMode(text, modeRef.current),
        },
        signal: abort.signal,
      });
      if (id !== chatSerial.current || !active.current) return;
      const plan = parseResponsePlan(value.response_plan);
      history.current = value.history;
      setReply(value);
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: value.cards
            .map((c) => [c.body, ...(c.items ?? []).map((i) => `• ${i}`)].join('\n'))
            .join('\n\n'),
        },
      ]);
      live.current.setMood(plan.expression);
      if (modeRef.current === 'voice') live.current.speak(plan);
    } catch (error) {
      if (id !== chatSerial.current) return;
      setError(
        error instanceof Error
          ? error.message
          : 'Dove could not respond. Your message is saved for editing in text mode.',
      );
      setDraft((current) => current || text);
      setInterruption(
        guided ? 'Could not verify the planning context. This step only reads Today; no plan save or AI request was attempted. Your message is available to edit or retry.' : 'Your message is saved for editing in text mode. If it requested an action, check its status before retrying; a lost reply does not prove the action failed.',
      );
      live.current.setMood('apologetic');
    } finally {
      if (id === chatSerial.current) {
        busyRef.current = false;
        setBusy(false);
        controller.current = null;
      }
    }
  }
  sendRef.current = (text) => {
    void send(text);
  };
  async function listen() {
    if (!active.current || document.hidden) return;
    stopMic();
    live.current.stop();
    modeRef.current = 'voice';
    setMode('voice');
    setMicIssue('');
    setPartial('');
    setInput('requesting');
    const id = micSerial.current,
      abort = new AbortController();
    micAbort.current = abort;
    const valid = () =>
      id === micSerial.current &&
      active.current &&
      modeRef.current === 'voice' &&
      !abort.signal.aborted;
    const callbacks = {
      listening: () => {
        if (valid()) setInput('listening');
      },
      interim: (text: string) => {
        if (valid()) setPartial(text);
      },
      transcript: (text: string) => {
        if (valid()) {
          setPartial('');
          sendRef.current(text);
        }
      },
      idle: () => {
        if (valid()) {
          capture.current = null;
          setInput('off');
        }
      },
      issue: (message: string) => {
        if (valid()) {
          setInput('off');
          setMicIssue(message);
        }
      },
    };
    try {
      // On supported browsers this happens synchronously in the opening tap.
      if (recognitionConstructor()) {
        const session = startBrowserRecognition(callbacks);
        if (valid()) capture.current = session;
        else session?.cancel();
        return;
      }
      const status = await api<{ configured: boolean }>('/voice/transcribe/status', {
        signal: abort.signal,
      });
      if (!valid()) return;
      if (!status.configured)
        throw new Error('Voice input is not available in this browser yet. You can type instead.');
      const session = await recordMicrophone(
        {
          ...callbacks,
          recording: async (blob) => {
            if (!valid()) return;
            setInput('transcribing');
            try {
              const audioBase64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });
              if (!valid()) return;
              const value = await api<{ text: string }>('/voice/transcribe', {
                method: 'POST',
                body: { audioBase64, mimeType: blob.type, language: navigator.language || 'en' },
                signal: abort.signal,
              });
              if (!valid()) return;
              setInput('off');
              if (value.text.trim()) sendRef.current(value.text);
              else setMicIssue('I did not catch that. Tap the microphone to try again.');
            } catch (error) {
              if (valid()) {
                setInput('off');
                setMicIssue(
                  error instanceof Error
                    ? error.message
                    : 'I could not hear that. Please try again, or type instead.',
                );
              }
            }
          },
        },
        abort.signal,
      );
      if (valid()) capture.current = session;
      else session.cancel();
    } catch (error) {
      if (!valid()) return;
      setInput('off');
      setMicIssue(
        error instanceof DOMException
          ? microphoneError(error.name)
          : error instanceof Error
            ? error.message
            : 'Microphone access is unavailable. You can type instead.',
      );
    }
  }
  function beginOpening() {
    if (active.current) return;
    active.current = true;
    modeRef.current = 'voice';
    setMode('voice');
    stopMic();
    live.current.stop();
    setMicIssue('');
    setError('');
    setInterruption('');
    const audible = !soundInitialized.current || live.current.enabled;
    activateSoundOnce();
    if (!audible) {
      void listen();
      return;
    } // Respect an explicitly muted session.
    const id = openingSerial.current;
    const valid = () =>
      id === openingSerial.current &&
      active.current &&
      modeRef.current === 'voice' &&
      !document.hidden;
    const unavailable = () => {
      if (!valid()) return;
      greetingCancel.current = null;
      setOpening('off');
      setMicIssue(
        `${DOVE_OPENING_GREETING} Open the menu and tap Speak, or type instead. The opening voice could not start.`,
      );
    };
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      unavailable();
      return;
    }
    setOpening('starting');
    greetingCancel.current = speakOpeningGreeting({
      synthesis: window.speechSynthesis,
      createUtterance: (text) => new SpeechSynthesisUtterance(text),
      gender: live.current.gender,
      onStart: () => {
        if (valid()) setOpening('speaking');
      },
      onComplete: () => {
        if (valid()) {
          greetingCancel.current = null;
          setOpening('off');
          void listen();
        }
      },
      onUnavailable: unavailable,
    });
  }
  function enter() {
    beginOpening();
  }
  function openVoice() {
    beginOpening();
  }
  function exit() {
    updatePlanning(null);
    active.current = false;
    stopMic();
    stopChat();
    setInterruption('');
  }
  function switchText() {
    stopMic();
    live.current.stop();
    modeRef.current = 'text';
    setMode('text');
    setMicIssue('');
  }
  function switchVoice() {
    if (busyRef.current) return;
    activateSoundOnce();
    modeRef.current = 'voice';
    setMode('voice');
    void listen();
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        stopMic();
        stopChat();
      }
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      active.current = false;
      openingSerial.current++;
      greetingCancel.current?.();
      greetingCancel.current = null;
      micSerial.current++;
      chatSerial.current++;
      micAbort.current?.abort();
      capture.current?.cancel();
      controller.current?.abort();
    };
  }, []);
  return {
    planning,
    cancelPlanning: () => {
      updatePlanning(null);
      setMessages((messages) => [...messages, { role: 'assistant', content: 'Planning draft closed. Check Today for any save already confirmed or still in flight.' }]);
    },
    pauseOpening,
    opening,
    mode,
    input,
    draft,
    setDraft,
    partial,
    messages,
    reply,
    busy,
    error,
    micIssue,
    enter,
    openVoice,
    exit,
    switchText,
    switchVoice,
    listen,
    stopMic,
    send,
    interruption,
    stop: () => {
      const pending = busyRef.current;
      stopMic();
      stopChat();
      setInterruption(
        pending
          ? 'Reply stopped here. A server action already started may still finish; check its status before retrying.'
          : 'Listening and playback stopped.',
      );
    },
    finish: () => capture.current?.finish(),
    clear: () => {
      updatePlanning(null);
      stopMic();
      stopChat();
      live.current.clear();
      history.current = [];
      setDraft('');
      setMessages([]);
      setReply(null);
      setError('');
      setInterruption('');
      setMicIssue('');
    },
  };
}
const Context = createContext<ReturnType<typeof useConversationState> | null>(null);
export function DoveConversationProvider({ children }: { children: ReactNode }) {
  const value = useConversationState();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useDoveConversation() {
  const value = useContext(Context);
  if (!value) throw new Error('Dove conversation requires its provider.');
  return value;
}
