export type OfflineIntent =
  | {
      kind: 'navigate';
      to: string;
      label: string;
      latencyMs: number;
    }
  | {
      kind: 'voice_control';
      action: 'female' | 'male' | 'instant' | 'neural' | 'stop';
      message: string;
      latencyMs: number;
    };

/**
 * Zero-latency on-device command classifier (<5ms).
 * Resolves navigation and voice mode switches locally before any cloud call.
 */
export function routeOfflineIntent(raw: string): OfflineIntent | null {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const text = raw.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  const elapsed = () => {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Math.max(1, Math.round((end - start) * 10) / 10);
  };

  if (/^(stop|quiet|mute|shut up|pause voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'stop',
      message: 'Stopped voice playback locally.',
      latencyMs: elapsed(),
    };
  }
  if (/\b(male voice|andrew voice|switch to male|use andrew)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'male',
      message: 'Switched Dove voice to Male (Andrew).',
      latencyMs: elapsed(),
    };
  }
  if (/\b(female voice|ava voice|switch to female|use ava)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'female',
      message: 'Switched Dove voice to Female (Ava).',
      latencyMs: elapsed(),
    };
  }
  if (/\b(offline voice|instant voice|instant mode|zero latency voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'instant',
      message: 'Switched to 0ms Instant offline voice mode.',
      latencyMs: elapsed(),
    };
  }
  if (/\b(neural voice|neural mode|studio voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'neural',
      message: 'Switched to Neural expressive voice mode.',
      latencyMs: elapsed(),
    };
  }

  if (/^(open|go to|show)\s+(the\s+)?(today|home|dashboard)\b/.test(lower)) {
    return { kind: 'navigate', to: '/', label: 'Opened Today.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?habits\b/.test(lower)) {
    return { kind: 'navigate', to: '/habits', label: 'Opened Habits.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?settings\b/.test(lower)) {
    return { kind: 'navigate', to: '/settings', label: 'Opened Settings.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?plans\b/.test(lower)) {
    return { kind: 'navigate', to: '/plans', label: 'Opened Plans.', latencyMs: elapsed() };
  }

  return null;
}
