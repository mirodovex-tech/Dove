import { aiPowerFor } from './power-policy.js';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';
import type { AiComplexity, ThinkingMode } from './types.js';

type Turn = { role: 'user' | 'assistant'; content: string };
const OMIT = '\n[… omitted …]\n';
const STOP = new Set(
  'the and for that this with from what your have about please give make want need would could should already told said those these them then just only more than into using'.split(
    ' ',
  ),
);
const words = (text: string) => [
  ...new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !STOP.has(w))),
];
const constraint =
  /\b(?:budget|deadline|no more than|at most|must|must not|do not|don'?t|instead|actually|correction|only have|finish by|due|by (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b|[$€£]\s*\d|\b\d{1,2}:\d{2}\b/gi;

function anchors(text: string, queryWords: string[]): { index: number; score: number }[] {
  const lower = text.toLowerCase();
  const result: { index: number; score: number }[] = [];
  for (const match of text.matchAll(new RegExp(constraint.source, constraint.flags)))
    result.push({ index: match.index!, score: 3 });
  for (const word of queryWords) {
    // Bounded work: one occurrence per distinct current-request word.
    const index = lower.indexOf(word);
    if (index >= 0) result.push({ index, score: 5 });
  }
  return result
    .map((a) => ({
      ...a,
      score:
        a.score +
        queryWords.filter((w) => lower.slice(Math.max(0, a.index - 90), a.index + 160).includes(w))
          .length,
    }))
    .sort((a, b) => b.score - a.score || b.index - a.index);
}

/** Original text excerpts only, in original order with explicit omission markers.
 * Not a summary, factual memory, authorization source, or semantic constraint parser.
 */
export function excerptConversationTurn(text: string, limit: number, queryWords: string[]): string {
  if (text.length <= limit) return text;
  if (limit < 80)
    return (
      text.slice(0, Math.max(0, limit - OMIT.length)) + OMIT.slice(0, Math.min(limit, OMIT.length))
    );
  const room = limit - 2 * OMIT.length;
  const head = Math.floor(room * 0.2),
    tail = head;
  const middle = room - head - tail;
  const anchor = anchors(text, queryWords).find(
    (a) => a.index > head && a.index < text.length - tail,
  );
  if (!anchor) {
    const available = limit - OMIT.length;
    const start = Math.floor(available / 2);
    return text.slice(0, start) + OMIT + text.slice(-(available - start));
  }
  const start = Math.max(
    head,
    Math.min(text.length - tail - middle, anchor.index - Math.floor(middle / 2)),
  );
  return text.slice(0, head) + OMIT + text.slice(start, start + middle) + OMIT + text.slice(-tail);
}

export type ConversationContext = {
  turns: Turn[];
  stats: {
    inputMessages: number;
    selectedMessages: number;
    omittedMessages: number;
    excerptedMessages: number;
    inputCharacters: number;
    selectedCharacters: number;
    budgetCharacters: number;
  };
};

/** Session-only bounded working set. No database/LLM, no inferred facts promoted to
 * system messages. Current request remains separate; latest corrections outrank old data.
 * Character counts are NOT token counts. Selection is deliberately lossy.
 */
export function selectConversationContext(
  history: Turn[],
  message: string,
  complexity: AiComplexity,
  mode: ThinkingMode,
  tier?: SubscriptionTierId,
): ConversationContext {
  // Optional legacy defaults keep non-assistant callers stable; runtime always supplies the authenticated tier.
  const power = tier ? aiPowerFor(tier, complexity, mode) : undefined;
  const budget =
    power?.historyCharacters ??
    (mode === 'deep' ? 16000 : mode === 'fast' || complexity === 'low' ? 8000 : 11000);
  const maxMessages = power?.historyMessages ?? (mode === 'deep' ? 10 : 8);
  const input = history.slice(-20);
  const query = words(message).slice(0, 40);
  const topicReset = /^\s*(?:new topic|different topic|unrelated (?:topic|question))\b/i.test(
    message,
  );
  const referential =
    !topicReset &&
    /\b(?:budget|deadline|constraints?|earlier|previous|already|that|those|same|you said|i said|i told|i gave)\b/i.test(
      message,
    );
  const recentStart = Math.max(0, input.length - 2);
  const candidates = input
    .slice(0, recentStart)
    .map((turn, index) => {
      const overlap = words(turn.content).filter((w) => query.includes(w)).length;
      const hasConstraint = turn.role === 'user' && anchors(turn.content, []).length > 0;
      const score =
        overlap * 6 + (referential && hasConstraint ? 8 : 0) + (turn.role === 'user' ? 1 : 0);
      return {
        index,
        score,
        eligible: !topicReset && (overlap > 0 || (referential && hasConstraint)),
      };
    })
    .filter((c) => c.eligible)
    .sort((a, b) => b.score - a.score || b.index - a.index);
  const selected = new Set<number>();
  for (let i = recentStart; i < input.length; i++) selected.add(i);
  for (const candidate of candidates) {
    if (selected.size >= maxMessages) break;
    selected.add(candidate.index);
  }
  // Fill spare slots by recency, except on explicit topic resets.
  if (!topicReset)
    for (let i = recentStart - 1; i >= 0 && selected.size < maxMessages; i--) selected.add(i);
  const indices = [...selected].sort((a, b) => a - b);
  const limits = new Map(indices.map((i) => [i, Math.min(160, input[i].content.length)]));
  let remaining = budget - [...limits.values()].reduce((a, b) => a + b, 0);
  const allocationOrder = [
    ...indices.filter((i) => i >= recentStart).reverse(),
    ...candidates.map((c) => c.index),
    ...indices.slice().reverse(),
  ];
  const allocated = new Set<number>();
  for (const i of allocationOrder) {
    if (!selected.has(i) || allocated.has(i)) continue;
    allocated.add(i);
    const desired =
      i >= recentStart ? Math.floor(budget * 0.34) : input[i].role === 'user' ? 900 : 550;
    const extra = Math.max(
      0,
      Math.min(remaining, desired - limits.get(i)!, input[i].content.length - limits.get(i)!),
    );
    limits.set(i, limits.get(i)! + extra);
    remaining -= extra;
  }
  const turns = indices.map((i) => ({
    role: input[i].role,
    content: excerptConversationTurn(input[i].content, limits.get(i)!, query),
  }));
  return {
    turns,
    stats: {
      inputMessages: input.length,
      selectedMessages: turns.length,
      omittedMessages: input.length - turns.length,
      excerptedMessages: indices.filter((i, n) => turns[n].content !== input[i].content).length,
      inputCharacters: input.reduce((n, t) => n + t.content.length, 0),
      selectedCharacters: turns.reduce((n, t) => n + t.content.length, 0),
      budgetCharacters: budget,
    },
  };
}
