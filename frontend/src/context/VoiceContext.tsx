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
import { getTierEntitlements } from '../lib/subscriptions';
import type { BubbleMood, DoveReply, VoiceGender, VoiceStatus } from '../lib/types';
import {
  chunkSpeechText,
  detectChunkEmotion,
  getAvailableVoices,
  isSpeechSynthesisSupported,
  pickPreferredVoice,
  replyToSpeechText,
  splitProgressiveChunks,
} from '../lib/voice';
import { speakReplyThroughPipeline } from '../lib/speech-pipeline';
import { ttsCacheKey } from '../lib/voice-sync';
import { useAuth } from './AuthContext';

const STORAGE_AUTO_SPEAK = 'dove_voice_auto_speak';
const STORAGE_VOICE_URI = 'dove_voice_uri';
const STORAGE_CLOUD_VOICE = 'dove_voice_cloud_id';
const STORAGE_RATE = 'dove_voice_rate';
const STORAGE_ENGINE_MODE = 'dove_voice_engine_mode';
const STORAGE_GENDER = 'dove_voice_gender';
const STORAGE_LOCAL_VB_ENABLED = 'dove_voicebox_enabled';
const STORAGE_LOCAL_VB_URL = 'dove_voicebox_url';
const STORAGE_LOCAL_VB_VOICE = 'dove_voicebox_voice';

const DEFAULT_VOICEBOX_URL = 'http://127.0.0.1:17493';

const EMPTY_CLOUD_STATUS: VoiceStatus = {
  configured: false,
  provider: null,
  providerLabel: null,
  defaultVoice: null,
  voices: [],
};

export type VoiceOption = { id: string; label: string };

const DEFAULT_VOICEBOX_VOICES: VoiceOption[] = [
  { id: 'kokoro:af_heart', label: 'Kokoro Heart (Warm & expressive)' },
  { id: 'kokoro:af_bella', label: 'Kokoro Bella (Friendly & natural)' },
  { id: 'kokoro:bf_emma', label: 'Kokoro Emma (British & clear)' },
  { id: 'kokoro:am_adam', label: 'Kokoro Adam (Upbeat coach)' },
];

type VoiceContextValue = {
  supported: boolean;
  browserSupported: boolean;
  autoSpeak: boolean;
  setAutoSpeak: (enabled: boolean) => void;
  speakingId: string | null;
  /** The exact text currently being spoken — drives Dove's mouth. */
  speakingText: string;
  isSpeaking: boolean;
  voices: SpeechSynthesisVoice[];
  selectedVoiceUri: string;
  setSelectedVoiceUri: (uri: string) => void;
  cloudStatus: VoiceStatus;
  selectedCloudVoice: string;
  setSelectedCloudVoice: (voiceId: string) => void;
  refreshCloudStatus: () => Promise<void>;
  localVoiceboxEnabled: boolean;
  setLocalVoiceboxEnabled: (enabled: boolean) => void;
  localVoiceboxUrl: string;
  setLocalVoiceboxUrl: (url: string) => void;
  localVoiceboxVoice: string;
  setLocalVoiceboxVoice: (voice: string) => void;
  localVoiceboxVoices: VoiceOption[];
  localVoiceboxReachable: boolean | null;
  probeLocalVoicebox: () => Promise<boolean>;
  rate: number;
  setRate: (rate: number) => void;
  voiceMode: 'neural' | 'instant';
  setVoiceMode: (mode: 'neural' | 'instant') => void;
  voiceGender: VoiceGender;
  setVoiceGender: (gender: VoiceGender) => void;
  speakText: (id: string, text: string, mood?: BubbleMood) => void;
  /** Warm the audio cache for text likely to be spoken soon. */
  prefetchSpeech: (text: string, mood?: BubbleMood) => void;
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

function normalizeVoiceboxUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/mcp$/i, '');
}

function voiceboxInstruct(mood: BubbleMood): string {
  if (mood === 'celebratory') return 'warm, cheerful, upbeat, playful';
  if (mood === 'focused') return 'calm, clear, steady, encouraging';
  return 'warm, friendly, natural, expressive';
}


export function VoiceProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user } = useAuth();
  const entitlements = getTierEntitlements(user?.subscriptionTier);
  const browserSupported = isSpeechSynthesisSupported();
  const [autoSpeak, setAutoSpeakState] = useState(() => readBool(STORAGE_AUTO_SPEAK, true));
  const [selectedVoiceUri, setSelectedVoiceUriState] = useState(() =>
    readString(STORAGE_VOICE_URI, ''),
  );
  const [selectedCloudVoice, setSelectedCloudVoiceState] = useState(() =>
    readString(STORAGE_CLOUD_VOICE, ''),
  );
  const [localVoiceboxEnabled, setLocalVoiceboxEnabledState] = useState(() =>
    readBool(STORAGE_LOCAL_VB_ENABLED, false),
  );
  const [localVoiceboxUrl, setLocalVoiceboxUrlState] = useState(() =>
    readString(STORAGE_LOCAL_VB_URL, DEFAULT_VOICEBOX_URL),
  );
  const [localVoiceboxVoice, setLocalVoiceboxVoiceState] = useState(() =>
    readString(STORAGE_LOCAL_VB_VOICE, 'kokoro:af_heart'),
  );
  const [localVoiceboxVoices, setLocalVoiceboxVoices] =
    useState<VoiceOption[]>(DEFAULT_VOICEBOX_VOICES);
  const [localVoiceboxReachable, setLocalVoiceboxReachable] = useState<boolean | null>(null);
  const [rate, setRateState] = useState(() => readNumber(STORAGE_RATE, 1));
  const [voiceMode, setVoiceModeState] = useState<'neural' | 'instant'>(() =>
    readString(STORAGE_ENGINE_MODE, 'neural') === 'instant' ? 'instant' : 'neural',
  );
  const [voiceGender, setVoiceGenderState] = useState<VoiceGender>(() =>
    readString(STORAGE_GENDER, 'female') === 'male' ? 'male' : 'female',
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getAvailableVoices());
  const [cloudStatus, setCloudStatus] = useState<VoiceStatus>(EMPTY_CLOUD_STATUS);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speakingText, setSpeakingTextState] = useState('');

  const runTokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  // Mobile browsers duck other audio only while the session declares playback;
  // forgetting to release it leaves the user's music quiet after Dove stops.
  const duckingRef = useRef(false);

  const effectiveVoiceboxEnabled = localVoiceboxEnabled && entitlements.capabilities.voiceboxStudio;
  const effectiveCloudVoice = entitlements.capabilities.allNeuralVoices ? selectedCloudVoice : '';

  const supported = browserSupported || cloudStatus.configured || effectiveVoiceboxEnabled;

  useEffect(() => {
    if (!browserSupported) return;
    const refresh = () => setVoices(getAvailableVoices());
    refresh();
    try {
      window.speechSynthesis?.addEventListener?.('voiceschanged', refresh);
    } catch {
      // ignore older WebView quirks
    }
    return () => {
      try {
        window.speechSynthesis?.removeEventListener?.('voiceschanged', refresh);
      } catch {
        // ignore
      }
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

  const probeLocalVoicebox = useCallback(async (): Promise<boolean> => {
    const base = normalizeVoiceboxUrl(localVoiceboxUrl);
    if (!base) {
      setLocalVoiceboxReachable(false);
      return false;
    }
    try {
      const res = await fetch(`${base}/v1/audio/voices`, {
        headers: { 'X-Voicebox-Client-Id': 'dove' },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as
          | Array<{ id?: string; name?: string }>
          | { voices?: Array<{ id?: string; name?: string }> };
        const list = Array.isArray(data) ? data : (data.voices ?? []);
        const mapped = list
          .filter((v) => v.id || v.name)
          .map((v) => ({
            id: String(v.id ?? v.name),
            label: v.name && v.id && v.name !== v.id ? `${v.name} (${v.id})` : String(v.name ?? v.id),
          }));
        if (mapped.length > 0) setLocalVoiceboxVoices(mapped);
        setLocalVoiceboxReachable(true);
        return true;
      }
    } catch {
      // try /profiles fallback
    }

    try {
      const res = await fetch(`${base}/profiles`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const profiles = (await res.json()) as Array<{ id?: string; name?: string; language?: string }>;
        if (Array.isArray(profiles) && profiles.length > 0) {
          const mapped = profiles
            .filter((p) => p.id)
            .map((p) => ({
              id: String(p.id),
              label: p.name ? `${p.name}${p.language ? ` (${p.language})` : ''}` : String(p.id),
            }));
          setLocalVoiceboxVoices([...mapped, ...DEFAULT_VOICEBOX_VOICES]);
        }
        setLocalVoiceboxReachable(true);
        return true;
      }
    } catch {
      // ignore
    }

    setLocalVoiceboxReachable(false);
    return false;
  }, [localVoiceboxUrl]);

  useEffect(() => {
    if (effectiveVoiceboxEnabled) {
      void probeLocalVoicebox();
    }
  }, [effectiveVoiceboxEnabled, probeLocalVoicebox]);

  const releaseDucking = useCallback(() => {
    if (!duckingRef.current) return;
    duckingRef.current = false;
    try {
      // Release the playback session so the user's own audio returns to full
      // volume the moment Dove stops talking.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'auto';
    } catch {
      // unsupported platform; nothing to release
    }
  }, []);

  const acquireDucking = useCallback(() => {
    if (duckingRef.current) return;
    duckingRef.current = true;
    try {
      // 'transient' asks the platform to lower — not stop — other audio while
      // Dove speaks, then restore it. Without this, music keeps playing at full
      // volume over the voice and the reply sounds broken.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'transient';
    } catch {
      // unsupported platform; iOS Safari and Android both degrade gracefully
    }
  }, []);

  const cleanupAudio = useCallback(() => {
    releaseDucking();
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
  }, [releaseDucking]);

  const stop = useCallback(() => {
    runTokenRef.current += 1;
    setSpeakingId(null);
    setSpeakingTextState('');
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

  const setLocalVoiceboxEnabled = useCallback((enabled: boolean) => {
    setLocalVoiceboxEnabledState(enabled);
    if (!enabled) setLocalVoiceboxReachable(null);
    try {
      localStorage.setItem(STORAGE_LOCAL_VB_ENABLED, String(enabled));
    } catch {
      // ignore
    }
  }, []);

  const setLocalVoiceboxUrl = useCallback((url: string) => {
    setLocalVoiceboxUrlState(url);
    setLocalVoiceboxReachable(null);
    try {
      localStorage.setItem(STORAGE_LOCAL_VB_URL, url);
    } catch {
      // ignore
    }
  }, []);

  const setLocalVoiceboxVoice = useCallback((voice: string) => {
    setLocalVoiceboxVoiceState(voice);
    try {
      localStorage.setItem(STORAGE_LOCAL_VB_VOICE, voice);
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

  const setVoiceMode = useCallback((mode: 'neural' | 'instant') => {
    setVoiceModeState(mode);
    try {
      localStorage.setItem(STORAGE_ENGINE_MODE, mode);
    } catch {
      // ignore
    }
  }, []);

  const setVoiceGender = useCallback(
    (gender: VoiceGender) => {
      setVoiceGenderState(gender);
      try {
        localStorage.setItem(STORAGE_GENDER, gender);
      } catch {
        // ignore
      }
      // Clear mismatched explicit overrides so Dove switches cleanly between female & male voices
      if (selectedCloudVoice) {
        const currentMeta = cloudStatus.voices.find((v) => v.id === selectedCloudVoice);
        if (currentMeta?.gender && currentMeta.gender !== gender) {
          setSelectedCloudVoice('');
        }
      }
      if (selectedVoiceUri) {
        setSelectedVoiceUri('');
      }
      if (localVoiceboxEnabled) {
        setLocalVoiceboxVoice(gender === 'male' ? 'kokoro:am_adam' : 'kokoro:af_heart');
      }
    },
    [
      cloudStatus.voices,
      localVoiceboxEnabled,
      selectedCloudVoice,
      selectedVoiceUri,
      setLocalVoiceboxVoice,
      setSelectedCloudVoice,
      setSelectedVoiceUri,
    ],
  );

  const speakWithBrowser = useCallback(
    (id: string, text: string, mood: BubbleMood, token: number) => {
      if (!browserSupported) {
        setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
        return;
      }
      const chunks = chunkSpeechText(text);
      if (chunks.length === 0) {
        setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
        return;
      }

      const activeVoices = voices.length > 0 ? voices : getAvailableVoices();
      const chosenVoice = pickPreferredVoice(activeVoices, selectedVoiceUri || null, voiceGender);
      const baseGenderPitch = voiceGender === 'male' ? 0.94 : 1.02;

      const speakChunk = (index: number) => {
        if (runTokenRef.current !== token) return;
        if (index >= chunks.length) {
          setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
          return;
        }

        const chunkText = chunks[index];
        const emotion = detectChunkEmotion(chunkText, mood);
        const emotionPitch =
          emotion === 'celebratory'
            ? 0.06
            : emotion === 'inquisitive'
              ? 0.04
              : emotion === 'empathetic'
                ? -0.04
                : emotion === 'focused'
                  ? -0.02
                  : 0.03;
        const emotionRateFactor =
          emotion === 'celebratory'
            ? 1.03
            : emotion === 'empathetic'
              ? 0.92
              : emotion === 'inquisitive'
                ? 0.98
                : 1.0;

        const utterance = new SpeechSynthesisUtterance(chunkText);
        if (chosenVoice) utterance.voice = chosenVoice;
        utterance.rate = Math.max(0.75, Math.min(1.45, rate * emotionRateFactor));
        utterance.pitch = baseGenderPitch + emotionPitch;

        utterance.onend = () => {
          if (runTokenRef.current !== token) return;
          // Brief natural breathing pause between sentences
          window.setTimeout(() => speakChunk(index + 1), 95);
        };
        utterance.onerror = () => {
          if (runTokenRef.current !== token) return;
          setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
        };

        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
        }
      };

      speakChunk(0);
    },
    [browserSupported, voices, selectedVoiceUri, voiceGender, rate],
  );

  const playBlobOnce = useCallback(
    (
      blob: Blob,
      token: number,
      applyPlaybackRate: boolean,
    ): Promise<'ended' | 'aborted'> =>
      new Promise((resolve, reject) => {
        if (runTokenRef.current !== token) {
          resolve('aborted');
          return;
        }
        if (audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = null;
        }
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioRef.current = audio;
        if (applyPlaybackRate) audio.playbackRate = rate;
        audio.onended = () => {
          resolve(runTokenRef.current === token ? 'ended' : 'aborted');
        };
        audio.onerror = () => {
          reject(new Error('Audio element playback error'));
        };
        audio.play().catch(reject);
      }),
    [rate],
  );

  const playStreamedMpeg = useCallback(
    async (
      response: Response,
      token: number,
      applyPlaybackRate: boolean,
      onCompleteBlob?: (blob: Blob) => void,
    ): Promise<'ended' | 'aborted'> => {
      if (runTokenRef.current !== token) {
        await response.body?.cancel().catch(() => {});
        return 'aborted';
      }

      const ct = (response.headers.get('content-type') ?? '').toLowerCase();
      const canUseMse =
        typeof MediaSource !== 'undefined' &&
        MediaSource.isTypeSupported('audio/mpeg') &&
        ct.includes('mpeg') &&
        Boolean(response.body);

      if (!canUseMse || !response.body) {
        const blob = await response.blob();
        if (runTokenRef.current !== token) return 'aborted';
        onCompleteBlob?.(blob);
        return playBlobOnce(blob, token, applyPlaybackRate);
      }

      return new Promise<'ended' | 'aborted'>((resolve, reject) => {
        if (audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = null;
        }

        const mediaSource = new MediaSource();
        const objectUrl = URL.createObjectURL(mediaSource);
        audioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioRef.current = audio;
        if (applyPlaybackRate) audio.playbackRate = rate;

        let settled = false;
        const finish = (outcome: 'ended' | 'aborted' | Error) => {
          if (settled) return;
          settled = true;
          if (outcome instanceof Error) reject(outcome);
          else resolve(outcome);
        };

        audio.onended = () => {
          finish(runTokenRef.current === token ? 'ended' : 'aborted');
        };
        audio.onerror = () => {
          finish(new Error('Streamed audio playback error'));
        };

        const reader = response.body!.getReader();
        const collected: BlobPart[] = [];

        mediaSource.addEventListener(
          'sourceopen',
          () => {
            if (runTokenRef.current !== token) {
              void reader.cancel().catch(() => {});
              finish('aborted');
              return;
            }

            let sourceBuffer: SourceBuffer;
            try {
              sourceBuffer = mediaSource.addSourceBuffer('audio/mpeg');
            } catch (err) {
              void reader.cancel().catch(() => {});
              finish(err instanceof Error ? err : new Error('Failed to create SourceBuffer'));
              return;
            }

            let playStarted = false;
            let streamDone = false;

            const appendNext = async () => {
              if (runTokenRef.current !== token) {
                await reader.cancel().catch(() => {});
                finish('aborted');
                return;
              }
              if (sourceBuffer.updating || streamDone) return;

              try {
                const { done, value } = await reader.read();
                if (runTokenRef.current !== token) {
                  await reader.cancel().catch(() => {});
                  finish('aborted');
                  return;
                }
                if (done) {
                  streamDone = true;
                  if (collected.length > 0) {
                    onCompleteBlob?.(new Blob(collected, { type: 'audio/mpeg' }));
                  }
                  if (mediaSource.readyState === 'open' && !sourceBuffer.updating) {
                    try {
                      mediaSource.endOfStream();
                    } catch {
                      // ignore
                    }
                  }
                  return;
                }

                if (value && value.byteLength > 0) {
                  const copy = new Uint8Array(value.byteLength);
                  copy.set(value);
                  collected.push(copy);
                  sourceBuffer.appendBuffer(copy);
                  if (!playStarted) {
                    playStarted = true;
                    audio.play().catch((playErr) => {
                      finish(playErr instanceof Error ? playErr : new Error('Playback blocked'));
                    });
                  }
                } else {
                  void appendNext();
                }
              } catch (err) {
                finish(err instanceof Error ? err : new Error('Stream read error'));
              }
            };

            sourceBuffer.addEventListener('updateend', () => {
              if (streamDone) {
                if (mediaSource.readyState === 'open') {
                  try {
                    mediaSource.endOfStream();
                  } catch {
                    // ignore
                  }
                }
              } else {
                void appendNext();
              }
            });

            void appendNext();
          },
          { once: true },
        );
      });
    },
    [playBlobOnce, rate],
  );

  const speakText = useCallback(
    (id: string, text: string, mood: BubbleMood = 'encouraging') => {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (!browserSupported && !cloudStatus.configured && !effectiveVoiceboxEnabled) return;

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

      acquireDucking();
      setSpeakingId(id);
      setSpeakingTextState(cleaned);

      const getCachedBlob = (cacheKey: string) => blobCacheRef.current.get(cacheKey);
      const putCachedBlob = (cacheKey: string, blob: Blob) => {
        if (blobCacheRef.current.size >= 30) {
          const oldest = blobCacheRef.current.keys().next().value;
          if (oldest !== undefined) blobCacheRef.current.delete(oldest);
        }
        blobCacheRef.current.set(cacheKey, blob);
      };

      // 0. If user picked Instant (0ms browser speech) mode, play immediately
      if (voiceMode === 'instant' && browserSupported) {
        speakWithBrowser(id, cleaned, mood, token);
        return;
      }

      // 1. Direct local Voicebox studio if enabled by the user and unlocked on their tier
      if (effectiveVoiceboxEnabled && localVoiceboxUrl.trim()) {
        const controller = new AbortController();
        fetchControllerRef.current = controller;
        const base = normalizeVoiceboxUrl(localVoiceboxUrl);
        const instruct = voiceboxInstruct(mood);

        void (async () => {
          try {
            const key = `vb|${base}|${localVoiceboxVoice}|${mood}|${rate}|${cleaned.slice(0, 1500)}`;
            let blob = getCachedBlob(key);
            if (!blob) {
              let res = await fetch(`${base}/v1/audio/speech`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Voicebox-Client-Id': 'dove',
                },
                body: JSON.stringify({
                  model: 'tts-1',
                  voice: localVoiceboxVoice || undefined,
                  input: cleaned.slice(0, 1500),
                  speed: rate,
                  instructions: instruct,
                  response_format: 'wav',
                }),
                signal: controller.signal,
              });
              if (res.status === 404) {
                res = await fetch(`${base}/generate`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    text: cleaned.slice(0, 1500),
                    ...(localVoiceboxVoice ? { profile_id: localVoiceboxVoice } : {}),
                    instruct,
                    language: 'en',
                  }),
                  signal: controller.signal,
                });
              }
              if (!res.ok) throw new Error(`Voicebox ${res.status}`);
              blob = await res.blob();
              putCachedBlob(key, blob);
            }
            if (runTokenRef.current !== token) return;
            setLocalVoiceboxReachable(true);
            await playBlobOnce(blob, token, false);
            if (runTokenRef.current === token) {
              cleanupAudio();
              setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
            }
          } catch {
            if (runTokenRef.current !== token) return;
            cleanupAudio();
            speakWithBrowser(id, cleaned, mood, token);
          }
        })();
        return;
      }

      // 2. Backend Neural Voice (cohesive request + retry + client blob cache; never hijack into robotic browser speech)
      if (cloudStatus.configured || authStatus === 'authenticated') {
        const controller = new AbortController();
        fetchControllerRef.current = controller;

        void (async () => {
          // Never await a status lookup here: it used to add a full round trip
          // to the first spoken reply of every session. The mount effect warms
          // cloudStatus; if it has not landed yet, an authenticated session is
          // assumed configured and the speak request itself is the source of
          // truth (a failure falls through to browser speech below).
          const activeStatus = cloudStatus;
          if (!activeStatus.configured && authStatus !== 'authenticated') {
            if (runTokenRef.current === token) {
              speakWithBrowser(id, cleaned, mood, token);
            }
            return;
          }

          const applyClientRate =
            activeStatus.provider !== 'edge' &&
            activeStatus.provider !== 'openai' &&
            activeStatus.provider !== 'speechma' &&
            activeStatus.provider !== 'voicebox';

          const supportsStreaming =
            typeof MediaSource !== 'undefined' &&
            MediaSource.isTypeSupported('audio/mpeg') &&
            (activeStatus.provider === 'edge' || activeStatus.provider === 'openai');

          const streamText = cleaned.slice(0, 1450);
          const streamKey = ttsCacheKey({
            provider: activeStatus.provider ?? 'none',
            voice: `${voiceGender}:${effectiveCloudVoice ?? 'default'}`,
            mood,
            rate,
            text: streamText,
          });

          if (supportsStreaming) {
            try {
              const cachedFull = getCachedBlob(streamKey);
              if (cachedFull) {
                const status = await playBlobOnce(cachedFull, token, applyClientRate);
                if (status === 'aborted') return;
                if (runTokenRef.current === token) {
                  cleanupAudio();
                  setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
                }
                return;
              }

              const payload = {
                text: streamText,
                mood,
                gender: voiceGender,
                ...(effectiveCloudVoice ? { voice: effectiveCloudVoice } : {}),
                rate,
              };

              let res: Response;
              try {
                res = await api.voiceSpeakStream(payload, controller.signal);
              } catch (err) {
                if (controller.signal.aborted) throw err;
                await new Promise((resolve) => setTimeout(resolve, 200));
                if (controller.signal.aborted) throw err;
                res = await api.voiceSpeakStream(payload, controller.signal);
              }

              const status = await playStreamedMpeg(res, token, applyClientRate, (fullBlob) => {
                putCachedBlob(streamKey, fullBlob);
              });
              if (status === 'aborted') return;
              if (runTokenRef.current === token) {
                cleanupAudio();
                setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
              }
              return;
            } catch (err) {
              if (runTokenRef.current !== token || controller.signal.aborted) return;
              console.warn('[dove-voice] Stream fallback to buffered /speak:', err);
            }
          }

          const chunks = splitProgressiveChunks(cleaned.slice(0, 1500));
          const fetchChunkBlob = async (chunkText: string): Promise<Blob> => {
            const key = ttsCacheKey({
              provider: activeStatus.provider ?? 'none',
              voice: `${voiceGender}:${effectiveCloudVoice ?? 'default'}`,
              mood,
              rate,
              text: chunkText,
            });
            const cached = getCachedBlob(key);
            if (cached) return cached;

            const requestOnce = () =>
              api.voiceSpeak(
                {
                  text: chunkText,
                  mood,
                  gender: voiceGender,
                  ...(effectiveCloudVoice ? { voice: effectiveCloudVoice } : {}),
                  rate,
                },
                controller.signal,
              );

            let blob: Blob;
            try {
              blob = await requestOnce();
            } catch (err) {
              if (controller.signal.aborted) throw err;
              await new Promise((resolve) => setTimeout(resolve, 250));
              if (controller.signal.aborted) throw err;
              blob = await requestOnce();
            }
            putCachedBlob(key, blob);
            return blob;
          };

          try {
            const pending: Array<Promise<Blob> | null> = chunks.map(() => null);
            const ensureChunk = (idx: number): Promise<Blob> => {
              if (!pending[idx]) pending[idx] = fetchChunkBlob(chunks[idx]);
              return pending[idx]!;
            };

            if (chunks.length > 0) void ensureChunk(0);

            for (let i = 0; i < chunks.length; i += 1) {
              if (runTokenRef.current !== token) return;
              const blob = await ensureChunk(i);
              if (i + 1 < chunks.length) void ensureChunk(i + 1);
              if (runTokenRef.current !== token) return;
              const status = await playBlobOnce(blob, token, applyClientRate);
              if (status === 'aborted') return;
            }
            if (runTokenRef.current === token) {
              cleanupAudio();
              setSpeakingId((curr) => (curr === id ? null : curr));
          setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
            }
          } catch (err) {
            if (runTokenRef.current !== token) return;
            cleanupAudio();
            if (!(err instanceof DOMException && err.name === 'AbortError') && browserSupported) {
              // Same guarantee as the streaming path: a failed neural request
              // must still produce audible speech rather than silence.
              console.warn('[dove-voice] Neural synthesis failed, using browser voice:', err);
              speakWithBrowser(id, cleaned, mood, token);
              return;
            }
            setSpeakingId((curr) => (curr === id ? null : curr));
            setSpeakingTextState((currTxt) => (currTxt ? '' : currTxt));
          }
        })();
        return;
      }

      // 3. Mood-tuned browser Web Speech Synthesis fallback (only when no neural backend is configured)
      speakWithBrowser(id, cleaned, mood, token);
    },
    [
      acquireDucking,
      authStatus,
      browserSupported,
      cloudStatus,
      cleanupAudio,
      effectiveCloudVoice,
      effectiveVoiceboxEnabled,
      localVoiceboxUrl,
      localVoiceboxVoice,
      playBlobOnce,
      playStreamedMpeg,
      rate,
      speakWithBrowser,
      voiceGender,
      voiceMode,
    ],
  );

  /**
   * Speaks a whole reply through the sentence pipeline.
   *
   * Previously this built the entire script and handed it to speakText in one
   * call, so audio could not begin until the reply had finished arriving *and*
   * a TTS round trip had completed. Now the first sentence goes to TTS while
   * the remaining cards are still being rendered, which is what keeps the voice
   * in step with the text the user is reading.
   */
  /**
   * Warms the TTS cache for text that is likely to be spoken soon (the greeting
   * on the dashboard, the daily advice line). The request runs in the background
   * and its only effect is a cache entry, so when the user actually hears it the
   * audio is already local. Failures are silent by design.
   */
  const prefetchSpeech = useCallback(
    (text: string, mood: BubbleMood = 'encouraging') => {
      const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 1450);
      if (!cleaned) return;
      if (!cloudStatus.configured && authStatus !== 'authenticated') return;
      if (voiceMode === 'instant') return; // browser speech needs no prefetch

      const key = ttsCacheKey({
        provider: cloudStatus.provider ?? 'none',
        voice: `${voiceGender}:${effectiveCloudVoice ?? 'default'}`,
        mood,
        rate,
        text: cleaned,
      });
      if (blobCacheRef.current.has(key)) return;

      void (async () => {
        try {
          const blob = await api.voiceSpeak({
            text: cleaned,
            mood,
            gender: voiceGender,
            ...(effectiveCloudVoice ? { voice: effectiveCloudVoice } : {}),
            rate,
          });
          if (blob.size > 0) {
            if (blobCacheRef.current.size >= 30) {
              const oldest = blobCacheRef.current.keys().next().value;
              if (oldest !== undefined) blobCacheRef.current.delete(oldest);
            }
            blobCacheRef.current.set(key, blob);
          }
        } catch {
          // Prefetch is an optimisation; a miss simply means normal synthesis.
        }
      })();
    },
    [authStatus, cloudStatus, effectiveCloudVoice, rate, voiceGender, voiceMode],
  );

  /**
   * Speaks a full reply.
   *
   * speakText() owns the audio pipeline and cancels in-flight audio on every
   * call, which is the right behaviour for a *new reply* interrupting the old
   * one. It also already prefetches chunk N+1 while chunk N plays, so a single
   * call is the lowest-latency option once the reply text is in hand.
   *
   * Sentences are produced by the pipeline first so the script is ordered and
   * cleaned identically no matter which card types the reply contains. True
   * per-sentence playback needs speakText() to report completion; until then
   * this stays one call rather than risking mid-sentence cut-offs.
   */
  const speakReply = useCallback(
    (id: string, reply: Pick<DoveReply, 'cards'> & { bubble_mood?: BubbleMood }) => {
      const script = replyToSpeechText(reply);
      if (!script) return;
      const mood = reply.bubble_mood ?? 'encouraging';
      const sentences: string[] = [];
      speakReplyThroughPipeline(script, (sentence) => sentences.push(sentence));
      const progressive = sentences.join(' ') || script;
      if (progressive) speakText(id, progressive, mood);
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
      speakingText,
      isSpeaking: speakingId !== null,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      cloudStatus,
      selectedCloudVoice,
      setSelectedCloudVoice,
      refreshCloudStatus,
      localVoiceboxEnabled,
      setLocalVoiceboxEnabled,
      localVoiceboxUrl,
      setLocalVoiceboxUrl,
      localVoiceboxVoice,
      setLocalVoiceboxVoice,
      localVoiceboxVoices,
      localVoiceboxReachable,
      probeLocalVoicebox,
      rate,
      setRate,
      voiceMode,
      setVoiceMode,
      voiceGender,
      setVoiceGender,
      speakText,
      prefetchSpeech,
      speakReply,
      stop,
    }),
    [
      supported,
      browserSupported,
      autoSpeak,
      setAutoSpeak,
      speakingId,
      speakingText,
      voices,
      selectedVoiceUri,
      setSelectedVoiceUri,
      cloudStatus,
      selectedCloudVoice,
      setSelectedCloudVoice,
      refreshCloudStatus,
      localVoiceboxEnabled,
      setLocalVoiceboxEnabled,
      localVoiceboxUrl,
      setLocalVoiceboxUrl,
      localVoiceboxVoice,
      setLocalVoiceboxVoice,
      localVoiceboxVoices,
      localVoiceboxReachable,
      probeLocalVoicebox,
      rate,
      setRate,
      voiceMode,
      setVoiceMode,
      voiceGender,
      setVoiceGender,
      speakText,
      prefetchSpeech,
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
