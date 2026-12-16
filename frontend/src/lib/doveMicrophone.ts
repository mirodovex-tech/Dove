/** Voice capture is created only after opening voice mode. No background microphone. */
export interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult:
    | ((event: { resultIndex: number; results: ArrayLike<RecognitionResultLike> }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Callbacks = {
  listening: () => void;
  interim: (text: string) => void;
  transcript: (text: string) => void;
  issue: (message: string) => void;
  idle: () => void;
};
export function recognitionConstructor(): (new () => RecognitionLike) | undefined {
  const w = window as unknown as {
    SpeechRecognition?: new () => RecognitionLike;
    webkitSpeechRecognition?: new () => RecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
export function microphoneError(error: string): string {
  if (['not-allowed', 'service-not-allowed', 'NotAllowedError', 'SecurityError'].includes(error))
    return 'Microphone access is off. Allow it in your browser settings, or type instead.';
  if (['audio-capture', 'NotFoundError'].includes(error))
    return 'No microphone was found. You can type instead.';
  if (error === 'network') return 'Voice input could not connect. Try again, or type instead.';
  if (error === 'no-speech')
    return 'I did not catch that. Tap the microphone to try again, or type instead.';
  return 'Voice input stopped. Tap the microphone to try again, or type instead.';
}

export function startBrowserRecognition(
  callbacks: Callbacks,
): { cancel: () => void; finish: () => void } | null {
  const Constructor = recognitionConstructor();
  if (!Constructor) return null;
  const recognition = new Constructor();
  let cancelled = false,
    failed = false,
    completed = false,
    hasPartial = false;
  const finals = new Map<number, string>();
  const finalText = () =>
    [...finals.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, text]) => text)
      .join(' ')
      .trim()
      .slice(0, 2000);
  let timer = 0;
  const complete = () => {
    if (cancelled || completed) return;
    completed = true;
    clearTimeout(timer);
    callbacks.idle();
    const text = finalText();
    if (text) callbacks.transcript(text);
    else if (!failed) callbacks.issue(microphoneError('no-speech'));
  };
  recognition.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-US';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onstart = () => {
    if (!cancelled && !completed) callbacks.listening();
  };
  recognition.onresult = (event) => {
    if (cancelled || completed) return;
    let partial = '';
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i],
        text = result[0]?.transcript ?? '';
      if (result.isFinal) finals.set(i, text);
      else partial += text;
    }
    hasPartial = !!partial.trim();
    callbacks.interim((finalText() + ' ' + partial).trim().slice(0, 2000));
    // Final means the recognition service has committed this non-continuous
    // utterance. Do not wait seconds more for its separate onend notification.
    // Never send an interim result or discard a trailing unfinished segment.
    if (finalText() && !hasPartial) {
      complete();
      try {
        recognition.abort();
      } catch {
        /* already ended */
      }
    }
  };
  recognition.onerror = (event) => {
    if (!cancelled && !completed && event.error !== 'aborted') {
      failed = true;
      callbacks.issue(microphoneError(event.error));
    }
  };
  timer = window.setTimeout(() => {
    try {
      recognition.stop();
    } catch {
      complete();
    }
  }, 30000);
  recognition.onend = complete;
  try {
    recognition.start();
  } catch {
    clearTimeout(timer);
    failed = true;
    completed = true;
    callbacks.issue('Tap the microphone to start, or type instead.');
  }
  return {
    cancel: () => {
      cancelled = true;
      clearTimeout(timer);
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      recognition.onstart = null;
      try {
        recognition.abort();
      } catch {
        /* already stopped */
      }
    },
    finish: () => {
      if (finalText() && !hasPartial) {
        complete();
        try {
          recognition.abort();
        } catch {
          /* ended */
        }
      } else
        try {
          recognition.stop();
        } catch {
          complete();
        }
    },
  };
}

/** A fallback for browsers without Web Speech. Stops tracks before any upload. */
export async function recordMicrophone(
  callbacks: Callbacks & { recording: (blob: Blob) => void },
  signal: AbortSignal,
): Promise<{ cancel: () => void; finish: () => void }> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    throw new Error('Voice input is not available in this browser. You can type instead.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: false,
  });
  if (signal.aborted) {
    stream.getTracks().forEach((t) => t.stop());
    throw new DOMException('Cancelled', 'AbortError');
  }
  let cancelled = false,
    done = false;
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  let timer = 0,
    raf = 0,
    context: AudioContext | null = null;
  const started = performance.now();
  let voiced = false,
    lastVoice = started;
  const release = () => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    signal.removeEventListener('abort', cancel);
  };
  const finish = () => {
    if (done) return;
    done = true;
    if (recorder.state !== 'inactive') recorder.stop();
    release();
  };
  const cancel = () => {
    cancelled = true;
    finish();
  };
  signal.addEventListener('abort', cancel, { once: true });
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onerror = () => {
    if (!cancelled) callbacks.issue('Recording stopped. Please try again, or type instead.');
    cancel();
  };
  recorder.onstop = () => {
    release();
    if (cancelled || signal.aborted) return;
    callbacks.idle();
    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
    if (blob.size > 6 * 1024 * 1024)
      callbacks.issue('That recording was too long. Try a shorter message.');
    else if (blob.size > 32) callbacks.recording(blob);
    else callbacks.issue('I did not catch that. Tap the microphone to try again.');
  };
  recorder.start(250);
  callbacks.listening();
  timer = window.setTimeout(finish, 30000);
  try {
    context = new AudioContext();
    await context.resume();
    if (done || signal.aborted) {
      release();
      return { cancel, finish };
    }
    const input = context.createMediaStreamSource(stream),
      analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    input.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const measure = () => {
      if (done) return;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const now = performance.now();
      if (Math.sqrt(sum / samples.length) > 0.018) {
        voiced = true;
        lastVoice = now;
      }
      if (voiced && now - lastVoice > 1400) {
        finish();
        return;
      }
      if (!voiced && now - started > 12000) {
        callbacks.issue('I did not catch that. Tap the microphone to try again.');
        cancel();
        return;
      }
      raf = requestAnimationFrame(measure);
    };
    measure();
  } catch {
    /* Recorder remains available via Done speaking and the 30s limit. */
  }
  return { cancel, finish };
}
