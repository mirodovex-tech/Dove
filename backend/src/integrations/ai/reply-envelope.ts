import { modelDoveReplySchema, normalizeDoveReply, type ModelDoveReply } from './dove.js';
import { DOVE_EXPRESSIONS } from './persona.js';

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const absent = (value: unknown) => value === undefined || value === null;
const expression = (value: unknown) => typeof value === 'string' && (DOVE_EXPRESSIONS as readonly string[]).includes(value);

/** Repair presentation only. Never invent missing answer text, coerce numbers, trim
 * substantive content to fit, weaken schema limits, or turn an unknown card into a valid action.
 * Caller must still use semantic/action checks; schema-valid never means factually true.
 */
export function parseReplyEnvelope(value: unknown): ModelDoveReply | null {
  if (!object(value) || !Array.isArray(value.cards)) return null;
  const candidate = { ...value };
  if (absent(candidate.bubble_mood) || expression(candidate.bubble_mood)) {
    if (!['encouraging', 'focused', 'celebratory'].includes(String(candidate.bubble_mood))) candidate.bubble_mood = 'encouraging';
  }
  if (!absent(candidate.delivery)) {
    if (!object(candidate.delivery)) return null;
    const d = candidate.delivery;
    const validExpression = expression(d.expression);
    candidate.delivery = {
      mode: d.mode === 'focused' ? 'focused' : 'conversational',
      expression: validExpression ? d.expression : 'neutral',
      laugh: validExpression && d.laugh === 'amused' ? 'amused' : 'none',
      phrase_expressions: Array.isArray(d.phrase_expressions) ? d.phrase_expressions.filter(expression) : [],
    };
  } else delete candidate.delivery;
  candidate.cards = value.cards.map(card => {
    if (!object(card)) return card;
    return { ...card,
      title: absent(card.title) || card.title === '' ? 'Dove' : card.title,
      // A checklist already has substantive items. This is only its display caption.
      body: absent(card.body) && card.type === 'task_checklist' && Array.isArray(card.items) && card.items.length ? 'Suggested steps.' : card.body,
      items: card.items === undefined ? null : card.items,
      video_query: card.video_query === undefined ? null : card.video_query,
      action_label: card.action_label === undefined ? null : card.action_label,
    };
  });
  if (candidate.quick_replies === undefined) candidate.quick_replies = [];
  const checked = modelDoveReplySchema.safeParse(candidate);
  return checked.success ? normalizeDoveReply(checked.data) : null;
}
