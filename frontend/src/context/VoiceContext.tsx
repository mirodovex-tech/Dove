import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { DoveReply } from '../lib/types';
import {
  chunkSpeechText,
  getAvailableVoices,
  isSpeechSynthesisSupported,
  pickPreferredVoice,
  replyToSpeechText,
} from '../lib/voice';

const STORAGE_AUTO_SPEAK = 'dove_voice_auto_speak';
const STORAGE_VOICE_URI = 'dove_voice_uri';
const STORAGE_RATE = 'dove_voice_rate';

type VoiceContextValue = {
  supported: boolean;
  autoSpeak: boolean;
  setAutoSpeak: (enabled: boolean) => void;
  speakingId: string | null;
  isSpeaking: boolean;
  voices: SpeechSynthesisVoice[];
  selectedVoiceUri: string;
  setSelectedVoiceUri: (uri: string) => void;
  rate: number;
  setRate: (rate: number) => void;
  speakText: (id: string, text: string) => void;
  speakReply: (id: string, reply: Pick<DoveReply, 'cards'>) => void;
  stop: () => void;
};

const VoiceContext = createContext<VoiceContextValue | null>(null);

function readBool(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function readString(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0.7 && parsed <= 1.6 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const supported = isSpeechSynthesisSupported();
  const [autoSpeak, setAutoSpeakState] = useState(() => readBool(STORAGE_AUTO_SPEAK, true));
  const [selectedVoiceUri, setSelectedVoiceUriState] = useState(() =>
    readString(STORAGE_VOICE_URI, ''),
  );
  const [rate, setRateState] = useState(() => readNumber(STORAGE_RATE, 1));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getAvailableVoices());
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const runTokenRef = useRef(0);

  useEffect(() => {
    if (!supported) return;
    const refresh = () => setVoices(getAvailableVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    };
  }, [supported]);

  const stop = useCallback(() => {
    runTokenRef.current += 1;
    setSpeakingId(null);
    if (supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
      }
    }
  }, [supported]);

  useEffect(() => {
    return () => {
      if (supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [supported]);

  const setAutoSpeak = useCallback(
    (enabled: boolean) => {
      setAutoSpeakState(enabled);
      try {
        localStorage.setItem(STORAGE_AUTO_SPEAK, String(enabled));
      } catch {
        // ignore
      }
      if (!enabled) stop();
    },
    [stop],
  );

  const setSelectedVoiceUri = useCallback((uri: string) => {
    setSelectedVoiceUriState(uri);
    try {
      if (uri) localStorage.setItem(STORAGE_VOICE_URI, uri);
      else localStorage.removeItem(STORAGE_VOICE_URI);
    } catch {
      // ignore
    }
  }, []);

  const setRate = useCallback((next: number) => {
    const clamped = Math.max(0.75, Math.min(1.5, next));
    setRateState(clamped);
    try {
      localStorage.setItem(STORAGE_RATE, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const speakText = useCallback(
    (id: string, text: string) => {
      if (!supported) return;
      const chunks = chunkSpeechText(text);
      if (chunks.length === 0) return;

      runTokenRef.current += 1;
      const token = runTokenRef.current;

      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      const activeVoices = voices.length > 0 ? voices : getAvailableVoices();
      const chosenVoice = pickPreferredVoice(activeVoices, selectedVoiceUri || null);

      setSpeakingId(id);

      const speakChunk = (index: number) => {
        if (runTokenRef.current !== token) return;
        if (index >= chunks.length) {
          setSpeakingId((curr) => (curr === id ? null : curr));
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        if (chosenVoice) utterance.voice = chosenVoice;
        utterance.rate = rate;
        utterance.pitch = 1;

        utterance.onend = () => {
          if (runTokenRef.current !== token) return;
          speakChunk(index + 1);
        };
        utterance.onerror = () => {
          if (runTokenRef.current !== token) return;
          setSpeakingId((curr) => (curr === id ? null : curr));
        };

        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          setSpeakingId((curr) => (curr === id ? null : curr));
        }
      };

      speakChunk(0);
    },
    [supported, voices, selectedVoiceUri, rate],
  );

  const speakReply = useCallback(
    (id: string, reply: Pick<DoveReply, 'cards'>) => {
      const script = replyToSpeechText(reply);
      if (script) speakText(id, script);
    },
    [speakText],
  );

  const value = useMemo<VoiceContextValue>(
    () => ({
      supported,
      autoSpeak,
      setAutoSpeak,
      speakingId,
      isSpeaking: speakingId !== null,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      rate,
      setRate,
      speakText,
      speakReply,
      stop,
    }),
    [
      supported,
      autoSpeak,
      setAutoSpeak,
      speakingId,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      rate,
      setRate,
      speakText,
      speakReply,
      stop,
    ],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceContextValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
