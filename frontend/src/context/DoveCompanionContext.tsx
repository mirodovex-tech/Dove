import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getToken } from '@/lib/api';
import { parseReaction, type DoveReaction } from '@/lib/doveReactions';
import type { DoveResponsePlan } from '@/lib/dovePerformance';
import type { DoveExpression } from '@/lib/doveExpressions';
import type { SpeechTimeline } from '@/lib/doveSpeech';
import { useDoveAudio } from '@/lib/useDoveAudio';
import { splitConversationalSpeech, timelineFromPcm } from '@/lib/doveLiveAudio';
import { createClipQueue } from '@/lib/doveClipQueue';

type PreparedClip = { blob: Blob; track: SpeechTimeline };
type Gender = 'male' | 'female';
function useCompanionState() {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [timeline, setTimeline] = useState<SpeechTimeline | null>(null);
  const player = useDoveAudio(audio, timeline);
  const [idleThoughts, setIdleThoughtsState] = useState(() => {
    try {
      return localStorage.getItem('dove.idle-thoughts') !== 'off';
    } catch {
      return true;
    }
  });
  function setIdleThoughts(value: boolean) {
    setIdleThoughtsState(value);
    try {
      localStorage.setItem('dove.idle-thoughts', value ? 'on' : 'off');
    } catch {
      /* optional preference */
    }
  }
  const [enabled, setEnabled] = useState(false); // A fresh mobile session always needs a real tap.
  const [gender, setGenderState] = useState<Gender>(() => {
    try {
      return localStorage.getItem('dove.live.gender') === 'female' ? 'female' : 'male';
    } catch {
      return 'male';
    }
  });
  const [reaction, setReaction] = useState<DoveReaction>('none');
  const [reactionOffset, setReactionOffset] = useState(0);
  const clipOffset = useRef(0),
    clipDuration = useRef(0);
  const [mood, setMood] = useState<DoveExpression>('neutral');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('I am here when you need me.');
  const [deviceReady, setDeviceReady] = useState(false);
  const [deviceSpeaking, setDeviceSpeaking] = useState(false);
  const [caption, setCaption] = useState('');
  const ctx = useRef<AudioContext | null>(null);
  const source = useRef<string | null>(null);
  const serial = useRef(0);
  const last = useRef<DoveResponsePlan | null>(null);
  const queue = useRef<ReturnType<typeof createClipQueue<PreparedClip>> | null>(null);
  const pending = useRef(false);
  const enabledRef = useRef(false);
  const nextRef = useRef<() => void>(() => {});
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);

  function stop() {
    serial.current++;
    setReaction('none');
    clipOffset.current = 0;
    setReactionOffset(0);
    queue.current?.cancel();
    queue.current = null;
    pending.current = false;
    player.interrupt();
    if (utterance.current && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      utterance.current = null;
    }
    setLoading(false);
    setDeviceSpeaking(false);
    setMood('neutral');
  }
  function unlock() {
    // Must run synchronously in a click handler, before any network await (iOS).
    enabledRef.current = true;
    setEnabled(true);
    const Constructor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctx.current && Constructor) ctx.current = new Constructor();
    if (ctx.current?.state === 'suspended') void ctx.current.resume().catch(() => {});
    if (audio && !timeline) {
      audio.src =
        'data:audio/wav;base64,UklGRmQBAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
      void audio.play().catch(() => {});
    }
    setNotice('Spoken replies are on.');
  }
  async function prepareClip(
    text: string,
    expression: DoveExpression,
    signal: AbortSignal,
  ): Promise<PreparedClip> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) controller.abort();
    const timeout = window.setTimeout(cancel, 12000);
    try {
      const token = getToken();
      const response = await fetch('/api/v1/voice/speak', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text,
          mood:
            expression === 'focused'
              ? 'focused'
              : expression === 'celebrating'
                ? 'celebratory'
                : 'encouraging',
          gender,
          rate: 1,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Voice service returned ${response.status}.`);
      const blob = await response.blob();
      if (!blob.size || blob.size > 15 * 1024 * 1024 || !blob.type.startsWith('audio/'))
        throw new Error('The voice service returned invalid audio.');
      if (controller.signal.aborted || !ctx.current) throw new Error('Voice preparation stopped.');
      const decoded = await ctx.current.decodeAudioData(await blob.arrayBuffer());
      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const track = timelineFromPcm(
        Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)),
        decoded.sampleRate,
        text,
        expression,
      );
      return { blob, track };
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  }
  async function loadNext(expression: DoveExpression, request: number) {
    if (!audio) return;
    const currentQueue = queue.current;
    const next = currentQueue?.take();
    if (!next) {
      setReaction('none');
      return;
    }
    setLoading(true);
    setDeviceReady(false);
    try {
      const {
        text,
        value: { blob, track },
      } = await next;
      if (serial.current !== request || queue.current !== currentQueue) return;
      setCaption(text);
      audio.pause();
      if (source.current) URL.revokeObjectURL(source.current);
      source.current = URL.createObjectURL(blob);
      audio.src = source.current;
      audio.load();
      clipDuration.current = track.durationMs;
      setReactionOffset(clipOffset.current);
      pending.current = true;
      setTimeline(track);
      setMood(expression);
      setNotice('Speaking.');
      // Start exactly one subsequent clip while this one plays, not after ended.
      currentQueue?.prefetch();
    } catch (error) {
      if (serial.current !== request) return;
      currentQueue?.cancel();
      queue.current = null;
      setDeviceReady('speechSynthesis' in window);
      setNotice(
        `${error instanceof Error ? error.message : 'Voice is unavailable.'} ${'speechSynthesis' in window ? 'Tap Use phone voice to hear this reply.' : 'Your text reply is still available.'}`,
      );
    } finally {
      if (serial.current === request) setLoading(false);
    }
  }
  function speak(plan: DoveResponsePlan) {
    stop();
    last.current = plan;
    setMood(plan.expression);
    setReaction(parseReaction(plan.reaction));
    if (!enabledRef.current) {
      setNotice('Your reply is ready. Turn on spoken replies to listen.');
      return;
    }
    queue.current = createClipQueue(
      splitConversationalSpeech(plan.utterances.map((u) => u.text).join(' ')),
      (text, signal) => prepareClip(text, plan.expression, signal),
    );
    void loadNext(plan.expression, serial.current);
  }
  nextRef.current = () => {
    if (last.current) void loadNext(last.current.expression, serial.current);
  };
  useEffect(() => {
    if (timeline && audio && pending.current) {
      pending.current = false;
      void player.play();
    }
  }, [timeline, audio, player.play]);
  useEffect(() => {
    if (!audio) return;
    const ended = () => {
      if (source.current && audio.src === source.current) {
        clipOffset.current += clipDuration.current;
        nextRef.current();
      }
    };
    audio.addEventListener('ended', ended);
    return () => audio.removeEventListener('ended', ended);
  }, [audio]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
    };
  });
  useEffect(
    () => () => {
      serial.current++;
      queue.current?.cancel();
      if (source.current) URL.revokeObjectURL(source.current);
      if (utterance.current && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      void ctx.current?.close();
    },
    [],
  );
  function phoneVoice() {
    if (!last.current || !('speechSynthesis' in window)) return;
    stop();
    unlock();
    const id = serial.current;
    const u = new SpeechSynthesisUtterance(last.current.utterances.map((p) => p.text).join(' '));
    const voices = window.speechSynthesis.getVoices();
    u.voice =
      voices.find(
        (v) =>
          v.lang.startsWith('en') &&
          /Daniel|David|Guy|George/i.test(v.name) === (gender === 'male'),
      ) ??
      voices.find((v) => v.lang.startsWith('en')) ??
      null;
    u.rate = 1;
    u.volume = 1;
    utterance.current = u;
    u.onstart = () => {
      if (serial.current === id) {
        setDeviceSpeaking(true);
        setDeviceReady(false);
        setNotice('Phone voice fallback · mouth timing unavailable');
      }
    };
    u.onend = () => {
      if (serial.current === id) {
        setDeviceSpeaking(false);
        utterance.current = null;
      }
    };
    u.onerror = () => {
      if (serial.current === id) {
        setDeviceSpeaking(false);
        setNotice('Phone speech could not start. Check media volume and try again.');
      }
    };
    window.speechSynthesis.speak(u);
  }
  function replay() {
    stop();
    unlock();
    if (
      timeline &&
      audio &&
      !deviceReady &&
      timeline.text === last.current?.utterances.map((u) => u.text).join(' ')
    ) {
      queue.current?.cancel();
      queue.current = null;
      setReaction(parseReaction(last.current?.reaction));
      audio.currentTime = 0;
      void player.play();
    } else if (last.current) speak(last.current);
  }
  function enable() {
    unlock();
  }
  function setGender(value: Gender) {
    stop();
    setGenderState(value);
    setTimeline(null);
    try {
      localStorage.setItem('dove.live.gender', value);
    } catch {
      /* optional */
    }
  }
  const playing = player.status === 'playing' || deviceSpeaking;
  return {
    reaction:
      !deviceSpeaking && !loading && player.status === 'playing'
        ? reaction
        : ('none' as DoveReaction),
    reactionPositionMs: reactionOffset + player.positionMs,
    setAudio,
    idleThoughts,
    setIdleThoughts,
    enabled,
    enable,
    gender,
    setGender,
    mood,
    setMood,
    loading,
    playing,
    needsPlaybackTap: !!player.error,
    notice: player.error ? 'Tap Listen to hear my reply.' : notice,
    deviceReady,
    phoneVoice,
    caption,
    speak,
    stop,
    replay,
    clear: () => {
      stop();
      last.current = null;
      setCaption('');
      setTimeline(null);
      setDeviceReady(false);
      if (audio) {
        audio.removeAttribute('src');
        audio.load();
      }
      if (source.current) {
        URL.revokeObjectURL(source.current);
        source.current = null;
      }
      setNotice('Conversation audio cleared.');
    },
    hasReply: !!last.current,
    frame: timeline && !deviceSpeaking && player.status === 'playing' ? player.frame : undefined,
    mute: () => {
      stop();
      enabledRef.current = false;
      setEnabled(false);
      setNotice('Spoken replies are muted.');
    },
  };
}
const Context = createContext<ReturnType<typeof useCompanionState> | null>(null);
export function DoveCompanionProvider({ children }: { children: ReactNode }) {
  const value = useCompanionState();
  return (
    <Context.Provider value={value}>
      {children}
      <audio ref={value.setAudio} preload="auto" playsInline data-testid="dove-live-audio" />
    </Context.Provider>
  );
}
export function useDoveCompanion() {
  const value = useContext(Context);
  if (!value) throw new Error('Dove companion must be inside its provider.');
  return value;
}
