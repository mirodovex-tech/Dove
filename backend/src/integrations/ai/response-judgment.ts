import type { ModelDoveReply } from './dove.js';
import type { Delivery } from './persona.js';
import type { TurnGuide } from './turn-guide.js';

/** Conservative delivery/UI guard, not an emotion classifier or semantic correctness check.
 * Never rewrite/truncate substantive model text or grant tool permissions here.
 */
export function applyTurnJudgment(reply: ModelDoveReply, guide: TurnGuide): ModelDoveReply {
  const repairing = guide.repair !== 'none';
  const sober = guide.humor === 'off' || repairing;
  const fallback = guide.care ? 'concerned' : repairing ? 'apologetic' : 'neutral';
  const expression = (value: Delivery['expression']): Delivery['expression'] => {
    if (value === 'disappointed') return guide.care ? 'concerned' : 'encouraging';
    if (value === 'sleepy') return 'neutral';
    if (sober && ['playful', 'celebrating', 'surprised'].includes(value)) return fallback;
    if ((guide.care || repairing) && value === 'happy') return fallback;
    return value;
  };
  const original: Delivery = reply.delivery ?? {
    mode: reply.bubble_mood === 'focused' ? 'focused' : 'conversational',
    expression:
      guide.care || repairing
        ? fallback
        : reply.bubble_mood === 'celebratory'
          ? 'celebrating'
          : reply.bubble_mood === 'focused'
            ? 'focused'
            : 'encouraging',
    laugh: 'none',
    phrase_expressions: [],
  };
  return {
    ...reply,
    bubble_mood: sober && reply.bubble_mood === 'celebratory' ? 'encouraging' : reply.bubble_mood,
    delivery: {
      ...original,
      ...(sober || guide.care ? { reaction: 'none' as const } : {}),
      expression: expression(original.expression),
      laugh: sober ? 'none' : original.laugh,
      phrase_expressions: original.phrase_expressions.map(expression),
    },
    quick_replies:
      guide.questions === 'avoid' || guide.approach === 'listen' ? [] : reply.quick_replies,
  };
}
