/**
 * Deterministic intent matching for the $0 lane.
 *
 * Why this file exists: `tryLocalAssistantReply` already answers greetings and
 * habit lookups without calling a model, but it only fires for messages under
 * 90 characters and it uses a handful of full-string regexes. Everything else
 * — including hundreds of trivially cheap questions — falls through to a paid
 * call.
 *
 * This module widens the $0 lane with:
 *   - normalisation (case, punctuation, filler words, common typos)
 *   - a scored matcher instead of exact-regex-or-nothing
 *   - explicit confidence, so the caller can decide to fall through
 *
 * Zero dependencies, zero model calls. Every intent that matches here saves a
 * full LLM round trip.
 */

export type FastIntent =
  | 'greeting'
  | 'thanks'
  | 'goodbye'
  | 'affirm'
  | 'deny'
  | 'list_habits'
  | 'count_habits'
  | 'consistency'
  | 'help'
  | 'capabilities'
  | 'who_made_you'
  | 'unsupported';

export type FastIntentMatch = {
  intent: FastIntent;
  confidence: number;   // 0..1
  matched: string;      // the pattern that fired, for logging
};

type Rule = {
  intent: FastIntent;
  confidence: number;
  patterns: RegExp[];
};

/**
 * Order matters only for equal confidence. Higher confidence wins overall.
 */
const RULES: Rule[] = [
  {
    intent: 'who_made_you',
    confidence: 0.98,
    patterns: [
      /\bwho\s+(?:made|created|built|designed)\s+(?:you|dove)\b/i,
      /\bwhere\s+did\s+(?:you|dove)\s+come\s+from\b/i,
      /\bare\s+you\s+(?:real|human|a\s+person)\b/i,
    ],
  },
  {
    intent: 'capabilities',
    confidence: 0.95,
    patterns: [
      /\bwhat\s+can\s+you\s+(?:do|help\s+with)\b/i,
      /\bwhat\s+are\s+you\s+(?:able|good)\b/i,
      /\bhow\s+do\s+i\s+use\s+(?:you|dove)\b/i,
      /\bwhat\s+do\s+you\s+do\b/i,
    ],
  },
  {
    intent: 'consistency',
    confidence: 0.94,
    patterns: [
      /\b(?:consistency|consistancy)\s+(?:score|report)?\b/i,
      /\bmy\s+(?:stats|statistics|analytics|numbers)\b/i,
      /\bhow\s+am\s+i\s+doing\b/i,
      /\bhow\s+(?:consistent|well)\s+am\s+i\b/i,
      /\b(?:weekly|progress)\s+(?:summary|report)\b/i,
      /\bmy\s+(?:streak|streaks)\b/i,
      /\bstreak\s+report\b/i,
    ],
  },
  {
    intent: 'list_habits',
    confidence: 0.93,
    patterns: [
      /\b(?:list|show|view|see)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?habits\b/i,
      /\bwhat\s+(?:are|r)\s+(?:my|the)\s+habits\b/i,
      /\bmy\s+habits\b/i,
      /\bwhat\s+(?:should|do)\s+i\s+(?:do|have)\s+today\b/i,
      /\btoday'?s?\s+(?:habits|tasks|list)\b/i,
    ],
  },
  {
    intent: 'count_habits',
    confidence: 0.9,
    patterns: [
      /\bhow\s+many\s+habits\b/i,
      /\bnumber\s+of\s+habits\b/i,
      /\bhow\s+many\s+(?:do|have)\s+i\s+got\b/i,
    ],
  },
  {
    intent: 'thanks',
    confidence: 0.9,
    patterns: [
      /^(?:thanks|thank\s+you|thx|ty|cheers|appreciate\s+it|nice\s+one)[\s!.,]*$/i,
      /\b(?:thanks|thank\s+you)\s+(?:dove|so\s+much|a\s+lot)\b/i,
    ],
  },
  {
    intent: 'goodbye',
    confidence: 0.9,
    patterns: [
      /^(?:bye|goodbye|see\s+you|see\s+ya|later|good\s*night|gn)[\s!.,]*$/i,
    ],
  },
  {
    intent: 'greeting',
    confidence: 0.88,
    patterns: [
      /^(?:hi|hello|hey|yo|sup|howdy|hiya)(?:\s+(?:there|dove))?[\s!.,]*$/i,
      /^good\s+(?:morning|afternoon|evening|day)(?:\s+dove)?[\s!.,]*$/i,
      /\bhow\s+(?:are|r)\s+(?:you|u)\b/i,
      /\bhow'?s\s+it\s+going\b/i,
    ],
  },
  {
    intent: 'affirm',
    confidence: 0.85,
    patterns: [
      /^(?:yes|yeah|yep|yup|sure|ok|okay|alright|correct|right|indeed)[\s!.,]*$/i,
    ],
  },
  {
    intent: 'deny',
    confidence: 0.85,
    patterns: [
      /^(?:no|nope|nah|not\s+really|negative)[\s!.,]*$/i,
    ],
  },
  {
    intent: 'help',
    confidence: 0.8,
    patterns: [
      /^(?:help|help\s+me|i\s+need\s+help)[\s!.,]*$/i,
    ],
  },
];

/** Filler that never changes meaning in a short command. */
const FILLER = /^(?:please|pls|plz|kindly|dove|hey\s+dove|ok\s+dove|so|just|like|could\s+you|can\s+you|would\s+you|will\s+you)\s+/i;

/** Common misspellings seen in habit apps. Cheap to fix, expensive to send to a model. */
const TYPO_FIXES: Array<[RegExp, string]> = [
  [/\bhabbits?\b/gi, 'habits'],
  [/\bhabit's\b/gi, 'habits'],
  [/\bconsistancy\b/gi, 'consistency'],
  [/\bprogess\b/gi, 'progress'],
  [/\btommorow\b/gi, 'tomorrow'],
  [/\btodays?\b/gi, 'today'],
  [/\bu\b/gi, 'you'],
  [/\br\b/gi, 'are'],
  [/\bpls\b/gi, 'please'],
];

export function normalizeMessage(raw: string): string {
  let s = raw.trim().toLowerCase();
  s = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  for (const [re, to] of TYPO_FIXES) s = s.replace(re, to);
  s = s.replace(/[^\w\s'?!.,-]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  // strip leading politeness once, repeatedly ("please can you show my habits")
  for (let i = 0; i < 3; i++) s = s.replace(FILLER, '');
  return s.trim();
}

/**
 * Match a message against the $0 lane.
 * Returns null when nothing is confident enough — the caller should then use a model.
 */
export function matchFastIntent(raw: string): FastIntentMatch | null {
  if (!raw || raw.length > 160) return null;
  const normal = normalizeMessage(raw);
  if (!normal) return null;

  let best: FastIntentMatch | null = null;

  for (const rule of RULES) {
    for (const re of rule.patterns) {
      if (re.test(normal)) {
        if (!best || rule.confidence > best.confidence) {
          best = { intent: rule.intent, confidence: rule.confidence, matched: String(re) };
        }
        break;
      }
    }
  }

  // Guard: questions that need real-world data must reach a model or a live lookup,
  // even if they superficially look like something we can answer.
  if (best && NEEDS_LIVE_DATA.test(normal)) return null;

  return best;
}

/**
 * Anything in here cannot be answered from local state.
 *
 * NOTE: "score" is only treated as live data when bound to a game ("the score",
 * "final score"). A bare /score/ swallowed "my consistency score", which is a
 * local stats question — that regression is covered by a test. Weather, prices, news,
 * and explicit dates must never be handled by the $0 lane.
 */
const NEEDS_LIVE_DATA =
  /\b(?:weather|temperature|forecast|rain|price|prices|cost|rate|rates|stock|stocks|crypto|bitcoin|news|headline|who\s+won|election|currency|exchange|usd|eur|zar|kwacha|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b(?:the\s+score|score\s+of|final\s+score|match\s+score)\b|\d{4}-\d{2}-\d{2}/i;

export function isLiveDataQuestion(raw: string): boolean {
  return NEEDS_LIVE_DATA.test(normalizeMessage(raw));
}

/**
 * A check-in dated in the future is not a check-in.
 *
 * The $0 lane writes check-ins for today only, so "log my reading for tomorrow"
 * must not be handled locally — it has to reach the model, which rejects the
 * future date and explains why. Without this guard the local regex answers a
 * question it cannot actually answer.
 */
const FUTURE_DATE_RE = /\b(?:tomorrow|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i;

export function mentionsFutureDate(raw: string): boolean {
  return FUTURE_DATE_RE.test(normalizeMessage(raw));
}

/** A scored substring is a hint, not a complete conversational answer.
 * Use only complete utterances for canned replies, so e.g. "Thanks Dove, my
 * mother passed away" cannot disappear into a generic acknowledgment.
 */
export function isStandaloneFastIntent(raw: string, intent: FastIntent): boolean {
  const normal = normalizeMessage(raw).replace(/[.!?,]+$/, '').trim();
  if (intent === 'count_habits') return /^(?:how many habits(?: do i have| have i got)?|number of (?:my )?habits|how many (?:do|have) i got)$/.test(normal);
  return RULES.filter(rule => rule.intent === intent).some(rule => rule.patterns.some(pattern => {
    const match = pattern.exec(normal);
    return match?.index === 0 && match[0].length === normal.length;
  }));
}
