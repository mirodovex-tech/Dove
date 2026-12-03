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
import { api } from '../lib/api';
import type { BubbleMood, DoveReply, VoiceStatus } from '../lib/types';
import {
  chunkSpeechText,
  getAvailableVoices,
  isSpeechSynthesisSupported,
  pickPreferredVoice,
  replyToSpeechText,
} from '../lib/voice';
import { useAuth } from './AuthContext';

const STORAGE_AUTO_SPEAK = 'dove_voice_auto_speak';
const STORAGE_VOICE_URI = 'dove_voice_uri';
const STORAGE_CLOUD_VOICE = 'dove_voice_cloud_id';
const STORAGE_RATE = 'dove_voice_rate';

const EMPTY_CLOUD_STATUS: VoiceStatus = {
  configured: false,
  provider: null,
  providerLabel: null,
  defaultVoice: null,
  voices: [],
};

type VoiceContextValue = {
  supported: boolean;
  browserSupported: boolean;
  autoSpeak: boolean;
  setAutoSpeak: (enabled: boolean) => void;
  speakingId: string | null;
  isSpeaking: boolean;
  voices: SpeechSynthesisVoice[];
  selectedVoiceUri: string;
  setSelectedVoiceUri: (uri: string) => void;
  cloudStatus: VoiceStatus;
  selectedCloudVoice: string;
  setSelectedCloudVoice: (voiceId: string) => void;
  refreshCloudStatus: () => Promise<void>;
  rate: number;
  setRate: (rate: number) => void;
  speakText: (id: string, text: string, mood?: BubbleMood) => void;
  speakReply: (id: string, reply: Pick<DoveReply, 'cards'> & { bubble_mood?: BubbleMood }) => void;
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
  const { status: authStatus } = useAuth();
  const browserSupported = isSpeechSynthesisSupported();
  const [autoSpeak, setAutoSpeakState] = useState(() => readBool(STORAGE_AUTO_SPEAK, true));
  const [selectedVoiceUri, setSelectedVoiceUriState] = useState(() =>
    readString(STORAGE_VOICE_URI, ''),
  );
  const [selectedCloudVoice, setSelectedCloudVoiceState] = useState(() =>
    readString(STORAGE_CLOUD_VOICE, ''),
  );
  const [rate, setRateState] = useState(() => readNumber(STORAGE_RATE, 1));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getAvailableVoices());
  const [cloudStatus, setCloudStatus] = useState<VoiceStatus>(EMPTY_CLOUD_STATUS);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const runTokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);

  const supported = browserSupported || cloudStatus.configured;

  useEffect(() => {
    if (!browserSupported) return;
    const refresh = () => setVoices(getAvailableVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    };
  }, [browserSupported]);

  const refreshCloudStatus = useCallback(async () => {
    if (authStatus !== 'authenticated') {
      setCloudStatus(EMPTY_CLOUD_STATUS);
      return;
    }
    try {
      const next = await api.voiceStatus();
      setCloudStatus(next);
    } catch {
      setCloudStatus(EMPTY_CLOUD_STATUS);
    }
  }, [authStatus]);

  useEffect(() => {
    void refreshCloudStatus();
  }, [refreshCloudStatus]);

  const cleanupAudio = useCallback(() => {
    fetchControllerRef.current?.abort();
    fetchControllerRef.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      try {
        audioRef.current.pause();
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    runTokenRef.current += 1;
    setSpeakingId(null);
    cleanupAudio();
    if (browserSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
      }
    }
  }, [browserSupported, cleanupAudio]);

  useEffect(() => {
    return () => {
      cleanupAudio();
      if (browserSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [browserSupported, cleanupAudio]);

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

  const setSelectedCloudVoice = useCallback((voiceId: string) => {
    setSelectedCloudVoiceState(voiceId);
    try {
      if (voiceId) localStorage.setItem(STORAGE_CLOUD_VOICE, voiceId);
      else localStorage.removeItem(STORAGE_CLOUD_VOICE);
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

  const speakWithBrowser = useCallback(
    (id: string, text: string, mood: BubbleMood, token: number) => {
      if (!browserSupported) {
        setSpeakingId((curr) => (curr === id ? null : curr));
        return;
      }
      const chunks = chunkSpeechText(text);
      if (chunks.length === 0) {
        setSpeakingId((curr) => (curr === id ? null : curr));
        return;
      }

      const activeVoices = voices.length > 0 ? voices : getAvailableVoices();
      const chosenVoice = pickPreferredVoice(activeVoices, selectedVoiceUri || null);
      const moodPitch = mood === 'celebratory' ? 1.07 : mood === 'focused' ? 0.97 : 1.02;
      const moodRate =
        mood === 'celebratory' ? Math.min(1.45, rate * 1.04) : rate;

      const speakChunk = (index: number) => {
        if (runTokenRef.current !== token) return;
        if (index >= chunks.length) {
          setSpeakingId((curr) => (curr === id ? null : curr));
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        if (chosenVoice) utterance.voice = chosenVoice;
        utterance.rate = moodRate;
        utterance.pitch = moodPitch;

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
    [browserSupported, voices, selectedVoiceUri, rate],
  );

  const speakText = useCallback(
    (id: string, text: string, mood: BubbleMood = 'encouraging') => {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (!browserSupported && !cloudStatus.configured) return;

      runTokenRef.current += 1;
      const token = runTokenRef.current;

      cleanupAudio();
      if (browserSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }

      setSpeakingId(id);

      if (cloudStatus.configured) {
        const controller = new AbortController();
        fetchControllerRef.current = controller;

        void (async () => {
          try {
            const blob = await api.voiceSpeak(
              {
                text: cleaned.slice(0, 1500),
                mood,
                ...(selectedCloudVoice ? { voice: selectedCloudVoice } : {}),
                rate,
              },
              controller.signal,
            );
            if (runTokenRef.current !== token) return;

            const objectUrl = URL.createObjectURL(blob);
            audioUrlRef.current = objectUrl;
            const audio = new Audio(objectUrl);
            audioRef.current = audio;
            if (cloudStatus.provider !== 'openai' && cloudStatus.provider !== 'speechma') {
              audio.playbackRate = rate;
            }
            audio.onended = () => {
              if (runTokenRef.current !== token) return;
              cleanupAudio();
              setSpeakingId((curr) => (curr === id ? null : curr));
            };
            audio.onerror = () => {
              if (runTokenRef.current !== token) return;
              cleanupAudio();
              speakWithBrowser(id, cleaned, mood, token);
            };
            await audio.play();
          } catch {
            if (runTokenRef.current !== token) return;
            cleanupAudio();
            speakWithBrowser(id, cleaned, mood, token);
          }
        })();
        return;
      }

      speakWithBrowser(id, cleaned, mood, token);
    },
    [
      browserSupported,
      cloudStatus.configured,
      cloudStatus.provider,
      cleanupAudio,
      rate,
      selectedCloudVoice,
      speakWithBrowser,
    ],
  );

  const speakReply = useCallback(
    (id: string, reply: Pick<DoveReply, 'cards'> & { bubble_mood?: BubbleMood }) => {
      const script = replyToSpeechText(reply);
      if (script) speakText(id, script, reply.bubble_mood ?? 'encouraging');
    },
    [speakText],
  );

  const value = useMemo<VoiceContextValue>(
    () => ({
      supported,
      browserSupported,
      autoSpeak,
      setAutoSpeak,
      speakingId,
      isSpeaking: speakingId !== null,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      cloudStatus,
      selectedCloudVoice,
      setSelectedCloudVoice,
      refreshCloudStatus,
      rate,
      setRate,
      speakText,
      speakReply,
      stop,
    }),
    [
      supported,
      browserSupported,
      autoSpeak,
      setAutoSpeak,
      speakingId,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      cloudStatus,
      selectedCloudVoice,
      setSelectedCloudVoice,
      refreshCloudStatus,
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
