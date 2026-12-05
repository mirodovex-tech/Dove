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
import { useVoice } from './VoiceContext';

export type PermissionLevel = 'granted' | 'prompt' | 'denied' | 'unsupported';

export type DovePermissionsState = {
  microphone: PermissionLevel;
  storage: PermissionLevel;
  location: PermissionLevel;
  notifications: PermissionLevel;
  overlay: PermissionLevel;
  batteryUnrestricted: boolean;
  nativeAndroid: boolean;
  serviceRunning: boolean;
};

type NativeDoveWakePlugin = {
  getPermissionStatus: () => Promise<{
    microphone: PermissionLevel;
    storage: PermissionLevel;
    location?: PermissionLevel;
    notifications: PermissionLevel;
    overlay: PermissionLevel;
    batteryUnrestricted: boolean;
    serviceRunning: boolean;
  }>;
  requestAllPermissions: () => Promise<{
    microphone: PermissionLevel;
    storage: PermissionLevel;
    location?: PermissionLevel;
    notifications: PermissionLevel;
    overlay: PermissionLevel;
    batteryUnrestricted: boolean;
    serviceRunning: boolean;
  }>;
  startBackgroundWakeWord: () => Promise<{ serviceRunning: boolean }>;
  stopBackgroundWakeWord: () => Promise<{ serviceRunning: boolean }>;
  openOverlaySettings: () => Promise<void>;
  openBatterySettings: () => Promise<void>;
  checkLaunchWakeIntent: () => Promise<{ shouldOpenBubble: boolean; transcript: string }>;
  addListener: (
    eventName: 'doveWakeDetected',
    cb: (data: { transcript?: string; timestamp?: number }) => void,
  ) => { remove: () => Promise<void> } | Promise<{ remove: () => Promise<void> }>;
};

function getNativeWakePlugin(): NativeDoveWakePlugin | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { DoveWake?: NativeDoveWakePlugin };
    };
  };
  if (!win.Capacitor?.isNativePlatform?.()) return null;
  return win.Capacitor.Plugins?.DoveWake ?? null;
}

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const STORAGE_WAKE_ENABLED = 'dove.wakeWordEnabled';
const WAKE_PHRASE_RE = /\b(dove|hey dove|ok dove|open dove)\b/i;

function readSavedWakeEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_WAKE_ENABLED) === '1';
  } catch {
    return false;
  }
}

type WakeWordValue = {
  permissions: DovePermissionsState;
  wakeWordEnabled: boolean;
  listening: boolean;
  speechSupported: boolean;
  bubbleOpen: boolean;
  justWoke: boolean;
  lastTranscript: string | null;
  setBubbleOpen: (open: boolean) => void;
  openBubble: (transcript?: string) => void;
  setWakeWordEnabled: (enabled: boolean) => Promise<void>;
  requestAllPermissions: () => Promise<DovePermissionsState>;
  requestMicrophonePermission: () => Promise<PermissionLevel>;
  requestStoragePermission: () => Promise<PermissionLevel>;
  requestLocationPermission: () => Promise<PermissionLevel>;
  openOverlaySettings: () => Promise<void>;
  openBatterySettings: () => Promise<void>;
  refreshPermissions: () => Promise<void>;
  pauseWakeListener: (paused: boolean) => void;
};

const WakeWordContext = createContext<WakeWordValue | null>(null);

export function WakeWordProvider({ children }: { children: ReactNode }) {
  const voice = useVoice();
  const nativePlugin = getNativeWakePlugin();
  const speechSupported = getSpeechRecognitionCtor() !== null || nativePlugin !== null;

  const [permissions, setPermissions] = useState<DovePermissionsState>(() => ({
    microphone: 'prompt',
    storage: typeof navigator !== 'undefined' && navigator.storage ? 'prompt' : 'unsupported',
    location:
      typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unsupported',
    notifications: 'prompt',
    overlay: nativePlugin ? 'prompt' : 'unsupported',
    batteryUnrestricted: !nativePlugin,
    nativeAndroid: Boolean(nativePlugin),
    serviceRunning: false,
  }));

  const [wakeWordEnabled, setWakeWordEnabledState] = useState<boolean>(() => readSavedWakeEnabled());
  const [listening, setListening] = useState(false);
  const [bubbleOpen, setBubbleOpenState] = useState(false);
  const [justWoke, setJustWoke] = useState(false);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [pausedExternal, setPausedExternal] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastTriggerAtRef = useRef(0);
  const wakeTimerRef = useRef<number | null>(null);

  const openBubble = useCallback((transcript?: string) => {
    const now = Date.now();
    if (now - lastTriggerAtRef.current < 1200) return;
    lastTriggerAtRef.current = now;
    setBubbleOpenState(true);
    setJustWoke(true);
    setLastTranscript(transcript ?? 'Dove');
    if (wakeTimerRef.current) window.clearTimeout(wakeTimerRef.current);
    wakeTimerRef.current = window.setTimeout(() => setJustWoke(false), 4500);
  }, []);

  const setBubbleOpen = useCallback((open: boolean) => {
    setBubbleOpenState(open);
    if (!open) setJustWoke(false);
  }, []);

  const refreshPermissions = useCallback(async () => {
    if (nativePlugin) {
      try {
        const status = await nativePlugin.getPermissionStatus();
        setPermissions({
          ...status,
          location: status.location ?? 'prompt',
          nativeAndroid: true,
        });
      } catch {
        // Ignore transient bridge errors
      }
      return;
    }

    let mic: PermissionLevel = 'prompt';
    let loc: PermissionLevel =
      typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unsupported';
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const result = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        mic = result.state;
      } catch {
        mic = 'prompt';
      }
      try {
        const geoResult = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        loc = geoResult.state;
      } catch {
        // Keep geolocation state as prompt/unsupported
      }
    }

    let storage: PermissionLevel = 'unsupported';
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      try {
        const persisted = await navigator.storage.persisted();
        storage = persisted ? 'granted' : 'prompt';
      } catch {
        storage = 'prompt';
      }
    } else if (typeof localStorage !== 'undefined') {
      storage = 'granted';
    }

    setPermissions((prev) => ({
      ...prev,
      microphone: mic,
      storage,
      location: loc,
      nativeAndroid: false,
    }));
  }, [nativePlugin]);

  useEffect(() => {
    void refreshPermissions();
  }, [refreshPermissions]);

  // Listen for native Android background wake-word events & launch intent
  useEffect(() => {
    if (!nativePlugin) return;
    let active = true;
    let removeFn: (() => Promise<void>) | null = null;

    if (typeof nativePlugin.checkLaunchWakeIntent === 'function') {
      Promise.resolve(nativePlugin.checkLaunchWakeIntent())
        .then((res) => {
          if (active && res?.shouldOpenBubble) {
            openBubble(res.transcript || 'Dove');
          }
        })
        .catch(() => {});
    }

    if (typeof nativePlugin.addListener === 'function') {
      try {
        const handleOrPromise = nativePlugin.addListener('doveWakeDetected', (data) => {
          if (active) openBubble(data?.transcript || 'Dove');
        });
        Promise.resolve(handleOrPromise)
          .then((handle) => {
            if (!handle || typeof handle.remove !== 'function') return;
            if (!active) {
              void handle.remove();
            } else {
              removeFn = handle.remove;
            }
          })
          .catch(() => {});
      } catch {
        // Ignore bridge listener errors
      }
    }

    return () => {
      active = false;
      if (removeFn) void removeFn();
    };
  }, [nativePlugin, openBubble]);

  const requestStoragePermission = useCallback(async (): Promise<PermissionLevel> => {
    if (nativePlugin) {
      const res = await nativePlugin.requestAllPermissions();
      setPermissions({ ...res, location: res.location ?? 'prompt', nativeAndroid: true });
      return res.storage;
    }

    let level: PermissionLevel = 'granted';
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      try {
        const granted = await navigator.storage.persist();
        level = granted ? 'granted' : 'granted';
      } catch {
        level = typeof localStorage !== 'undefined' ? 'granted' : 'prompt';
      }
    }
    setPermissions((prev) => ({ ...prev, storage: level }));
    return level;
  }, [nativePlugin]);

  const requestMicrophonePermission = useCallback(async (): Promise<PermissionLevel> => {
    if (nativePlugin) {
      const res = await nativePlugin.requestAllPermissions();
      setPermissions({ ...res, location: res.location ?? 'prompt', nativeAndroid: true });
      return res.microphone;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissions((prev) => ({ ...prev, microphone: 'unsupported' }));
      return 'unsupported';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setPermissions((prev) => ({ ...prev, microphone: 'granted' }));
      return 'granted';
    } catch {
      setPermissions((prev) => ({ ...prev, microphone: 'denied' }));
      return 'denied';
    }
  }, [nativePlugin]);

  const requestLocationPermission = useCallback(async (): Promise<PermissionLevel> => {
    if (nativePlugin) {
      const res = await nativePlugin.requestAllPermissions();
      const loc = res.location ?? 'prompt';
      setPermissions({ ...res, location: loc, nativeAndroid: true });
      if (loc === 'granted') return 'granted';
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermissions((prev) => ({ ...prev, location: 'unsupported' }));
      return 'unsupported';
    }

    return new Promise<PermissionLevel>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          setPermissions((prev) => ({ ...prev, location: 'granted' }));
          resolve('granted');
        },
        (err) => {
          const level: PermissionLevel = err.code === 1 ? 'denied' : 'prompt';
          setPermissions((prev) => ({ ...prev, location: level }));
          resolve(level);
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 },
      );
    });
  }, [nativePlugin]);

  const requestAllPermissions = useCallback(async (): Promise<DovePermissionsState> => {
    if (nativePlugin) {
      const res = await nativePlugin.requestAllPermissions();
      const next: DovePermissionsState = {
        ...res,
        location: res.location ?? 'prompt',
        nativeAndroid: true,
      };
      setPermissions(next);
      return next;
    }
    const [mic, storage, location] = await Promise.all([
      requestMicrophonePermission(),
      requestStoragePermission(),
      requestLocationPermission(),
    ]);
    const next: DovePermissionsState = {
      ...permissions,
      microphone: mic,
      storage,
      location,
      nativeAndroid: false,
    };
    setPermissions(next);
    return next;
  }, [
    nativePlugin,
    permissions,
    requestLocationPermission,
    requestMicrophonePermission,
    requestStoragePermission,
  ]);

  const setWakeWordEnabled = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        const status = await requestAllPermissions();
        if (status.microphone === 'denied') {
          setWakeWordEnabledState(false);
          try {
            localStorage.setItem(STORAGE_WAKE_ENABLED, '0');
          } catch {
            // ignore
          }
          return;
        }
        if (nativePlugin) {
          try {
            const svc = await nativePlugin.startBackgroundWakeWord();
            setPermissions((prev) => ({ ...prev, serviceRunning: svc.serviceRunning }));
          } catch {
            // Fall back to in-app foreground speech listener if service rejected
          }
        }
      } else if (nativePlugin) {
        try {
          const svc = await nativePlugin.stopBackgroundWakeWord();
          setPermissions((prev) => ({ ...prev, serviceRunning: svc.serviceRunning }));
        } catch {
          // ignore
        }
      }

      setWakeWordEnabledState(enabled);
      try {
        localStorage.setItem(STORAGE_WAKE_ENABLED, enabled ? '1' : '0');
      } catch {
        // ignore
      }
    },
    [nativePlugin, requestAllPermissions],
  );

  // Foreground continuous wake-word listener ("Dove") on Web / PWA (and active app window)
  useEffect(() => {
    const shouldListen =
      wakeWordEnabled &&
      !pausedExternal &&
      !voice.isSpeaking &&
      permissions.microphone !== 'denied';

    if (!shouldListen) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    let restartTimer: number | null = null;

    const startListener = () => {
      if (cancelled) return;
      try {
        const recognition = new Ctor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const transcript = event.results[i]?.[0]?.transcript ?? '';
            if (WAKE_PHRASE_RE.test(transcript)) {
              openBubble(transcript.trim());
              break;
            }
          }
        };

        recognition.onerror = (event) => {
          setListening(false);
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setPermissions((prev) => ({ ...prev, microphone: 'denied' }));
            cancelled = true;
          }
        };

        recognition.onend = () => {
          setListening(false);
          if (!cancelled) {
            restartTimer = window.setTimeout(startListener, 650);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setListening(true);
      } catch {
        setListening(false);
      }
    };

    startListener();

    return () => {
      cancelled = true;
      if (restartTimer) window.clearTimeout(restartTimer);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setListening(false);
    };
  }, [wakeWordEnabled, pausedExternal, voice.isSpeaking, permissions.microphone, openBubble]);

  const pauseWakeListener = useCallback((paused: boolean) => {
    if (paused && recognitionRef.current) {
      try {
        if (recognitionRef.current.abort) recognitionRef.current.abort();
        else recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setListening(false);
    }
    setPausedExternal(paused);
  }, []);

  const openOverlaySettings = useCallback(async () => {
    try {
      if (nativePlugin) await nativePlugin.openOverlaySettings();
    } catch {
      // ignore native settings intent errors
    }
  }, [nativePlugin]);

  const openBatterySettings = useCallback(async () => {
    try {
      if (nativePlugin) await nativePlugin.openBatterySettings();
    } catch {
      // ignore native settings intent errors
    }
  }, [nativePlugin]);

  const value = useMemo<WakeWordValue>(
    () => ({
      permissions,
      wakeWordEnabled,
      listening,
      speechSupported,
      bubbleOpen,
      justWoke,
      lastTranscript,
      setBubbleOpen,
      openBubble,
      setWakeWordEnabled,
      requestAllPermissions,
      requestMicrophonePermission,
      requestStoragePermission,
      requestLocationPermission,
      openOverlaySettings,
      openBatterySettings,
      refreshPermissions,
      pauseWakeListener,
    }),
    [
      permissions,
      wakeWordEnabled,
      listening,
      speechSupported,
      bubbleOpen,
      justWoke,
      lastTranscript,
      setBubbleOpen,
      openBubble,
      setWakeWordEnabled,
      requestAllPermissions,
      requestMicrophonePermission,
      requestStoragePermission,
      requestLocationPermission,
      openOverlaySettings,
      openBatterySettings,
      refreshPermissions,
    ],
  );

  return <WakeWordContext.Provider value={value}>{children}</WakeWordContext.Provider>;
}

export function useWakeWord(): WakeWordValue {
  const ctx = useContext(WakeWordContext);
  if (!ctx) throw new Error('useWakeWord must be used inside WakeWordProvider');
  return ctx;
}
