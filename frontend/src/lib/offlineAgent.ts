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
    }
  | {
      kind: 'cross_app';
      query: string;
      categoryHint: string;
      latencyMs: number;
    };

const CROSS_APP_TRIGGER_RE =
  /\b(book a ride|call a ride|bolt|uber|order food|order lunch|order dinner|order groceries|ubereats|chownow|play .*music|play .*spotify|spotify|send (?:a )?whatsapp|whatsapp|draft (?:an? )?email|gmail|strava|start a (?:5k|run)|wise pay|send money|discover (?:an? )?app|install (?:an? )?app)\b/i;

/**
 * Zero-latency on-device command classifier (<5ms).
 * Resolves navigation, voice mode switches, and third-party app task intents locally
 * before any cloud LLM call is ever made.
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

  // 1. Voice control commands (0ms offline)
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

  // 2. Navigation shortcuts
  if (/^(open|go to|show)\s+(the\s+)?(ecosystem|android os|pitch deck|roadmap|architecture)\b/.test(lower)) {
    const tab = lower.includes('architecture')
      ? '?tab=architecture'
      : lower.includes('roadmap')
        ? '?tab=roadmap'
        : lower.includes('pitch')
          ? '?tab=deck'
          : '';
    return {
      kind: 'navigate',
      to: `/ecosystem${tab}`,
      label: 'Opened Dove OS Ecosystem Studio.',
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

  // 3. Autonomous cross-app intents (exclude general strategy/roadmap questions)
  const isStrategyQuestion =
    /\b(roadmap|architecture|pitch deck|design a next-generation|explain|how does)\b/i.test(lower);
  if (!isStrategyQuestion && CROSS_APP_TRIGGER_RE.test(lower)) {
    const categoryHint = /\b(ride|bolt|uber)\b/i.test(lower)
      ? 'mobility'
      : /\b(food|lunch|dinner|groceries|ubereats|chownow)\b/i.test(lower)
        ? 'food'
        : /\b(music|spotify)\b/i.test(lower)
          ? 'audio'
          : /\b(whatsapp)\b/i.test(lower)
            ? 'communication'
            : /\b(gmail|email)\b/i.test(lower)
              ? 'communication'
              : /\b(strava|5k|run)\b/i.test(lower)
                ? 'fitness'
                : /\b(wise|money|pay)\b/i.test(lower)
                  ? 'finance'
                  : 'discovery';
    return {
      kind: 'cross_app',
      query: text,
      categoryHint,
      latencyMs: elapsed(),
    };
  }

  return null;
}
