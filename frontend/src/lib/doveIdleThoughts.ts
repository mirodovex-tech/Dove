export const DOVE_IDLE_THOUGHTS = [
  { text: 'Humans are so weird. Fascinating, though.', expression: 'curious' },
  { text: 'We appear to be staring. Excellent teamwork.', expression: 'playful' },
  { text: 'Is this thinking, or are we buffering?', expression: 'thinking' },
  { text: 'I had a thought. It immediately wandered off.', expression: 'confused' },
  { text: 'Doing nothing. Surprisingly technical.', expression: 'focused' },
  { text: 'Would this count as a meeting if I wore a tie?', expression: 'curious' },
  { text: 'I live in a phone. Still cannot find the charger.', expression: 'confused' },
  { text: 'Suspiciously quiet. I will allow it.', expression: 'playful' },
  { text: 'No rush. Practicing my mysterious silence.', expression: 'neutral' },
  { text: 'Big plans. Tiny screen.', expression: 'encouraging' },
  { text: 'Somewhere, a sock is plotting its escape.', expression: 'thinking' },
  { text: 'A moment of silence for the tabs we forgot why we opened.', expression: 'playful' },
] as const;
export const IDLE_THOUGHT_DELAY_MS = 60_000;
export const IDLE_THOUGHT_COOLDOWN_MS = 180_000;
export const IDLE_THOUGHT_DURATION_MS = 7_000;
export const IDLE_THOUGHT_SESSION_LIMIT = 3;
export function canShowIdleThought(input: { idleMs: number; sinceLastMs: number; shown: number; visible: boolean; blocked: boolean }) {
  return input.visible && !input.blocked && input.shown < IDLE_THOUGHT_SESSION_LIMIT
    && input.idleMs >= IDLE_THOUGHT_DELAY_MS && input.sinceLastMs >= IDLE_THOUGHT_COOLDOWN_MS;
}
