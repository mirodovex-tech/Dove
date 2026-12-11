/**
 * Voice/text synchronisation helpers.
 *
 * The audit found the spoken path drifting away from the visible text in three
 * concrete ways:
 *
 *  1. A status round-trip (api.voiceStatus()) was awaited *inside* speakText,
 *     on the hot path, the first time a session spoke.
 *  2. Every TTS path built its own cache key, so the same sentence was
 *     re-synthesised when it travelled a different route.
 *  3. Nothing paused other audio when Dove starts talking.
 *
 * These helpers make the fix testable rather than buried in a 1000-line
 * component.
 */

/**
 * One cache-key shape for every TTS route (cloud stream, cloud buffered,
 * local Voicebox). Same sentence + same voice + same mood + same rate is the
 * same audio, so it must be the same key whichever path asked for it.
 */
export function ttsCacheKey(parts: {
  provider: string;
  voice: string | null | undefined;
  mood: string;
  rate: number;
  text: string;
}): string {
  return [
    parts.provider || 'none',
    parts.voice || 'default',
    parts.mood,
    parts.rate.toFixed(2),
    parts.text.trim(),
  ].join('|');
}

/**
 * Whether speakText may proceed without waiting on the network. Previously the
 * hot path awaited api.voiceStatus() when the cached status was not configured,
 * adding a full round trip to the first reply of every session. Status is now
 * warmed at startup; the hot path only ever reads it.
 */
export function canSpeakFromCache(args: {
  browserSupported: boolean;
  cloudConfigured: boolean;
  voiceboxEnabled: boolean;
}): boolean {
  return args.browserSupported || args.cloudConfigured || args.voiceboxEnabled;
}

/**
 * Decides whether the cached status is fresh enough to trust, or whether the
 * background refresher should run. The refresher never blocks speech.
 */
export function statusNeedsRefresh(args: {
  lastCheckedAt: number;
  now: number;
  ttlMs?: number;
}): boolean {
  const ttl = args.ttlMs ?? 5 * 60_000;
  return args.now - args.lastCheckedAt > ttl;
}

/**
 * True when speech should duck other audio. Anything below "audible" should be
 * treated as a duck signal, not a mute.
 */
export function shouldDuckSpeech(isSpeaking: boolean): boolean {
  return isSpeaking;
}

/**
 * Audio-session hint for mobile. Ducking means music keeps playing quietly
 * instead of stopping dead, and navigation prompts stay intelligible.
 */
export const DUCKING_AUDIO_SESSION = {
  category: 'playback',
  ducking: true,
  mixWithOthers: true,
} as const;
