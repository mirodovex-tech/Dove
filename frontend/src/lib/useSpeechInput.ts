import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api';

type SpeechAlternativeLike = { transcript: string };
type SpeechResultLike = ArrayLike<SpeechAlternativeLike> & { isFinal: boolean };
type SpeechEventLike = {
  resultIndex?: number;
  results: ArrayLike<SpeechResultLike>;
};

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isMediaRecorderSupported(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    );
  } catch {
    return false;
  }
}

function joinSegments(...parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type UseSpeechInputOptions = {
  /** BCP-47 language tag (e.g. 'en-US'). */
  lang?: string;
  /** Keep listening across pauses until user stops or auto-send triggers. Default: true. */
  continuous?: boolean;
  /** Max characters allowed in the combined transcript. Default: 2000. */
  maxLength?: number;
  /** Optional silence auto-commit delay in ms (used for hands-free auto-send). */
  autoSendSilenceMs?: number | null;
  /** Called immediately whenever finalized or interim transcript updates. */
  onTranscript: (
    fullText: string,
    meta: { finalText: string; interimText: string },
  ) => void;
  /** Called when speech finishes (manual stop or silence auto-commit) with the final text. */
  onComplete?: (finalText: string) => void;
  /** Called before starting/stopping so background wake-word listeners yield the mic immediately. */
  onPauseWake?: (paused: boolean) => void;
  /** Called before starting mic (e.g. to stop active TTS playback). */
  onBeforeStart?: () => void;
};

export function useSpeechInput(options: UseSpeechInputOptions) {
  const {
    lang = 'en-US',
    continuous = true,
    maxLength = 2000,
    autoSendSilenceMs = null,
    onTranscript,
    onComplete,
    onPauseWake,
    onBeforeStart,
  } = options;

  const speechCtor = getSpeechRecognitionCtor();
  const recorderSupported = isMediaRecorderSupported();
  const supported = speechCtor !== null || recorderSupported;

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const startTimerRef = useRef<number | null>(null);

  const wantsListeningRef = useRef(false);
  const cancelledRef = useRef(false);
  const completedRef = useRef(false);
  const restartCountRef = useRef(0);
  const baseTextRef = useRef('');
  const committedRef = useRef('');
  const interimRef = useRef('');
  const modeRef = useRef<'speech' | 'recorder'>('speech');

  const optionsRef = useRef({
    lang,
    continuous,
    maxLength,
    autoSendSilenceMs,
    onTranscript,
    onComplete,
    onPauseWake,
    onBeforeStart,
  });
  optionsRef.current = {
    lang,
    continuous,
    maxLength,
    autoSendSilenceMs,
    onTranscript,
    onComplete,
    onPauseWake,
    onBeforeStart,
  };

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (vadIntervalRef.current !== null) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close();
      } catch {
        // ignore
      }
      audioContextRef.current = null;
    }
  }, []);

  const releaseRecorder = useCallback(() => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const currentCombined = useCallback(() => {
    return joinSegments(baseTextRef.current, committedRef.current, interimRef.current).slice(
      0,
      optionsRef.current.maxLength,
    );
  }, []);

  const finalizeSession = useCallback(
    (shouldFireComplete: boolean) => {
      if (completedRef.current) return;
      completedRef.current = true;
      wantsListeningRef.current = false;
      clearTimers();

      // Promote any trailing interim phrase so the last words aren't lost on Stop
      if (!cancelledRef.current && interimRef.current.trim()) {
        committedRef.current = joinSegments(committedRef.current, interimRef.current);
        interimRef.current = '';
        setInterimText('');
      }

      const finalFull = cancelledRef.current
        ? baseTextRef.current
        : joinSegments(baseTextRef.current, committedRef.current).slice(
            0,
            optionsRef.current.maxLength,
          );

      setListening(false);
      optionsRef.current.onPauseWake?.(false);

      if (cancelledRef.current) {
        optionsRef.current.onTranscript(baseTextRef.current, {
          finalText: baseTextRef.current,
          interimText: '',
        });
        return;
      }

      optionsRef.current.onTranscript(finalFull, {
        finalText: finalFull,
        interimText: '',
      });
      if (shouldFireComplete && finalFull.trim()) {
        optionsRef.current.onComplete?.(finalFull);
      }
    },
    [clearTimers],
  );

  const startRecorderFallback = useCallback(async () => {
    if (!isMediaRecorderSupported()) {
      setListening(false);
      optionsRef.current.onPauseWake?.(false);
      setError('Voice input is not supported in this browser.');
      return;
    }

    modeRef.current = 'recorder';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!wantsListeningRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const chunks = mediaChunksRef.current;
        mediaChunksRef.current = [];
        const mimeType = recorder.mimeType || 'audio/webm';
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        if (cancelledRef.current || chunks.length === 0) {
          finalizeSession(false);
          return;
        }
        setTranscribing(true);
        try {
          const blob = new Blob(chunks, { type: mimeType });
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          const step = 0x8000;
          for (let i = 0; i < bytes.length; i += step) {
            binary += String.fromCharCode(...bytes.subarray(i, i + step));
          }
          const audioBase64 = btoa(binary);
          const res = await api.voiceTranscribe({
            audioBase64,
            mimeType,
            language: optionsRef.current.lang,
          });
          if (res.text.trim()) {
            committedRef.current = joinSegments(committedRef.current, res.text.trim());
          }
          finalizeSession(true);
        } catch (err) {
          setError(errorMessage(err));
          finalizeSession(false);
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);

      // Voice activity + silence auto-stop detection for MediaRecorder fallback (e.g. Android WebView)
      const silenceMs = optionsRef.current.autoSendSilenceMs;
      if (silenceMs && silenceMs > 0) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioContextRef.current = ctx;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            const samples = new Uint8Array(analyser.fftSize);
            let hasSpoken = false;
            let speechFrames = 0;
            let lastSoundAt = Date.now();

            vadIntervalRef.current = window.setInterval(() => {
              if (!wantsListeningRef.current || cancelledRef.current) return;
              analyser.getByteTimeDomainData(samples);
              let sumSquares = 0;
              for (let i = 0; i < samples.length; i += 1) {
                const normalized = (samples[i] - 128) / 128;
                sumSquares += normalized * normalized;
              }
              const rms = Math.sqrt(sumSquares / samples.length);
              const now = Date.now();
              if (rms > 0.018) {
                speechFrames += 1;
                if (speechFrames >= 2) hasSpoken = true;
                lastSoundAt = now;
              } else {
                speechFrames = 0;
                if (hasSpoken && now - lastSoundAt >= silenceMs) {
                  wantsListeningRef.current = false;
                  clearTimers();
                  try {
                    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                      mediaRecorderRef.current.stop();
                    }
                  } catch {
                    // ignore
                  }
                }
              }
            }, 120);
          }
        } catch {
          // AudioContext unavailable; user can tap Stop manually
        }
      }
    } catch {
      wantsListeningRef.current = false;
      setListening(false);
      optionsRef.current.onPauseWake?.(false);
      setError('Microphone permission was blocked or no microphone was found.');
    }
  }, [clearTimers, finalizeSession]);

  const launchRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startRecorderFallback();
      return;
    }

    modeRef.current = 'speech';
    const recognition = new Ctor();
    recognition.continuous = optionsRef.current.continuous;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = optionsRef.current.lang;

    recognition.onresult = (event) => {
      if (cancelledRef.current) return;
      const startIndex = typeof event.resultIndex === 'number' ? event.resultIndex : 0;
      let newlyFinal = '';
      let currentInterim = '';

      for (let i = startIndex; i < event.results.length; i += 1) {
        const piece = event.results[i]?.[0]?.transcript ?? '';
        if (!piece) continue;
        if (event.results[i]?.isFinal) {
          newlyFinal += ` ${piece}`;
        } else {
          currentInterim += ` ${piece}`;
        }
      }

      if (newlyFinal.trim()) {
        committedRef.current = joinSegments(committedRef.current, newlyFinal);
      }
      interimRef.current = currentInterim.trim();
      setInterimText(interimRef.current);

      const finalText = joinSegments(baseTextRef.current, committedRef.current).slice(
        0,
        optionsRef.current.maxLength,
      );
      const fullText = currentCombined();
      optionsRef.current.onTranscript(fullText, {
        finalText,
        interimText: interimRef.current,
      });

      const silenceMs = optionsRef.current.autoSendSilenceMs;
      if (silenceMs && silenceMs > 0) {
        if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = window.setTimeout(() => {
          if (!wantsListeningRef.current || cancelledRef.current) return;
          wantsListeningRef.current = false;
          try {
            recognitionRef.current?.stop();
          } catch {
            // ignore
          }
          finalizeSession(true);
        }, silenceMs);
      }
    };

    recognition.onerror = (event) => {
      const code = event.error ?? '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        wantsListeningRef.current = false;
        setError('Microphone permission was blocked. Allow microphone access in your browser.');
        finalizeSession(false);
        return;
      }
      if (code === 'audio-capture') {
        wantsListeningRef.current = false;
        setError('No microphone detected on this device.');
        finalizeSession(false);
        return;
      }
      if (code === 'network') {
        // Fallback transparently to MediaRecorder + server STT if available
        if (isMediaRecorderSupported() && !committedRef.current && !interimRef.current) {
          recognitionRef.current = null;
          void startRecorderFallback();
          return;
        }
        wantsListeningRef.current = false;
        setError('Browser speech service could not be reached. Check your connection.');
        finalizeSession(false);
        return;
      }
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      wantsListeningRef.current = false;
      setError(`Voice input stopped (${code}).`);
      finalizeSession(false);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (cancelledRef.current) {
        finalizeSession(false);
        return;
      }

      // Preserve any interim text before restarting or completing
      if (interimRef.current.trim()) {
        committedRef.current = joinSegments(committedRef.current, interimRef.current);
        interimRef.current = '';
        setInterimText('');
      }

      if (
        wantsListeningRef.current &&
        optionsRef.current.continuous &&
        restartCountRef.current < 5
      ) {
        restartCountRef.current += 1;
        restartTimerRef.current = window.setTimeout(() => {
          if (wantsListeningRef.current && !cancelledRef.current) {
            launchRecognition();
          }
        }, 120);
        return;
      }

      finalizeSession(true);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      if (isMediaRecorderSupported()) {
        void startRecorderFallback();
      } else {
        wantsListeningRef.current = false;
        setError('Could not start microphone listening.');
        finalizeSession(false);
      }
    }
  }, [currentCombined, finalizeSession, startRecorderFallback]);

  const start = useCallback(
    (initialText = '') => {
      if (!supported) {
        setError('Voice input is not supported in this browser.');
        return false;
      }
      clearTimers();
      optionsRef.current.onBeforeStart?.();
      optionsRef.current.onPauseWake?.(true);

      setError(null);
      cancelledRef.current = false;
      completedRef.current = false;
      wantsListeningRef.current = true;
      restartCountRef.current = 0;
      baseTextRef.current = initialText.trim();
      committedRef.current = '';
      interimRef.current = '';
      setInterimText('');
      setListening(true);

      // Tiny yield if a wake-word recognition was active so the OS audio channel releases cleanly
      if (getSpeechRecognitionCtor()) {
        launchRecognition();
      } else {
        void startRecorderFallback();
      }
      return true;
    },
    [clearTimers, launchRecognition, startRecorderFallback, supported],
  );

  const stop = useCallback(
    (cancel = false) => {
      cancelledRef.current = cancel;
      wantsListeningRef.current = false;
      clearTimers();

      if (modeRef.current === 'recorder') {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            releaseRecorder();
            finalizeSession(false);
          }
        } else {
          releaseRecorder();
          finalizeSession(false);
        }
        return;
      }

      const active = recognitionRef.current;
      recognitionRef.current = null;
      try {
        if (cancel && active?.abort) active.abort();
        else active?.stop();
      } catch {
        // ignore
      }
      finalizeSession(!cancel);
    },
    [clearTimers, finalizeSession, releaseRecorder],
  );

  useEffect(() => {
    return () => {
      wantsListeningRef.current = false;
      cancelledRef.current = true;
      clearTimers();
      try {
        if (recognitionRef.current?.abort) recognitionRef.current.abort();
        else recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      releaseRecorder();
      optionsRef.current.onPauseWake?.(false);
    };
  }, [clearTimers, releaseRecorder]);

  return {
    supported,
    listening,
    transcribing,
    interimText,
    error,
    setError,
    start,
    stop,
  };
}
