/** A checked, fixed welcome. No model call or provider TTS request. Browser/device
 * speech may use the operating system's speech service; this is not PCM lip sync. */
export const DOVE_OPENING_GREETING = 'What would the boss like done?';

interface OpeningOptions {
  synthesis: Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices'>;
  createUtterance: (text: string) => SpeechSynthesisUtterance;
  gender: 'male' | 'female';
  onStart: () => void;
  onComplete: () => void;
  onUnavailable: () => void;
  timeoutMs?: number;
}

/** The microphone may start only after a real end event, never a guessed duration.
 * Cancellation/error/deadline must NOT transition to listening. */
export function speakOpeningGreeting(options: OpeningOptions): () => void {
  let settled = false,
    started = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let utterance: SpeechSynthesisUtterance | undefined;
  const detach = () => {
    clearTimeout(timer);
    if (utterance) {
      utterance.onstart = null;
      utterance.onend = null;
      utterance.onerror = null;
    }
  };
  const fail = () => {
    if (settled) return;
    settled = true;
    detach();
    try {
      options.synthesis.cancel();
    } catch {
      /* optional browser feature */
    }
    options.onUnavailable();
  };
  try {
    utterance = options.createUtterance(DOVE_OPENING_GREETING);
    utterance.lang = 'en';
    utterance.rate = 1;
    utterance.volume = 1;
    const voices = options.synthesis.getVoices().filter((voice) => voice.lang.startsWith('en'));
    const named =
      options.gender === 'male' ? /Daniel|David|Guy|George/i : /Samantha|Zira|Jenny|Aria|Susan/i;
    utterance.voice =
      voices.find((voice) => named.test(voice.name)) ??
      voices.find((voice) => voice.default) ??
      voices[0] ??
      null;
    utterance.onstart = () => {
      if (!settled) {
        started = true;
        options.onStart();
      }
    };
    utterance.onend = () => {
      if (!settled) {
        if (!started) {
          fail();
          return;
        }
        settled = true;
        detach();
        options.onComplete();
      }
    };
    utterance.onerror = fail;
    timer = setTimeout(fail, options.timeoutMs ?? 8000);
    options.synthesis.speak(utterance);
  } catch {
    fail();
  }
  return () => {
    if (settled) return;
    settled = true;
    detach();
    try {
      options.synthesis.cancel();
    } catch {
      /* optional browser feature */
    }
  };
}
