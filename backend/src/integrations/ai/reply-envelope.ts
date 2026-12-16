import { modelDoveReplySchema, normalizeDoveReply, type ModelDoveReply } from './dove.js';
import { DOVE_EXPRESSIONS, DOVE_REACTIONS } from './persona.js';

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const absent = (value: unknown) => value === undefined || value === null;
const expression = (value: unknown) =>
  typeof value === 'string' && (DOVE_EXPRESSIONS as readonly string[]).includes(value);

/** Repair presentation only. Never invent missing answer text, coerce numbers, trim
 * substantive content to fit, weaken schema limits, or turn an unknown card into a valid action.
 * Caller must still use semantic/action checks; schema-valid never means factually true.
 */
export function parseReplyEnvelope(value: unknown): ModelDoveReply | null {
  if (!object(value) || !Array.isArray(value.cards)) return null;
  const candidate = { ...value };
  if (absent(candidate.bubble_mood) || expression(candidate.bubble_mood)) {
    if (!['encouraging', 'focused', 'celebratory'].includes(String(candidate.bubble_mood)))
      candidate.bubble_mood = 'encouraging';
  }
  if (!absent(candidate.delivery)) {
    if (!object(candidate.delivery)) return null;
    const d = candidate.delivery;
    const validExpression = expression(d.expression);
    candidate.delivery = {
      mode: d.mode === 'focused' ? 'focused' : 'conversational',
      expression: validExpression ? d.expression : 'neutral',
      laugh: validExpression && d.laugh === 'amused' ? 'amused' : 'none',
      phrase_expressions: Array.isArray(d.phrase_expressions)
        ? d.phrase_expressions.filter(expression)
        : [],
      ...(typeof d.reaction === 'string' &&
      (DOVE_REACTIONS as readonly string[]).includes(d.reaction)
        ? { reaction: d.reaction }
        : {}),
    };
  } else delete candidate.delivery;
  candidate.cards = value.cards.flatMap((card) => {
    if (!object(card)) return [card];
    const display = {
      ...card,
      title: absent(card.title) || card.title === '' ? 'Dove' : card.title,
      // A checklist already has substantive items. This is only its display caption.
      body:
        absent(card.body) &&
        card.type === 'task_checklist' &&
        Array.isArray(card.items) &&
        card.items.length
          ? 'Suggested steps.'
          : card.body,
      items: card.items === undefined ? null : card.items,
      video_query: card.video_query === undefined ? null : card.video_query,
      action_label: card.action_label === undefined ? null : card.action_label,
    };
    // A longer answer must not become a provider-repair loop just because a
    // single display card exceeded 2000 characters. Reflow message text only,
    // preserving every non-whitespace character, order and all items once.
    // Never reflow action/video/checklist cards or exceed the existing 4 cards.
    if (
      card.type !== 'dove_message' ||
      typeof card.body !== 'string' ||
      card.body.length <= 2000 ||
      !absent(card.video_query) ||
      !absent(card.action_label)
    )
      return [display];
    let rest = card.body;
    const parts: string[] = [];
    while (rest.length > 2000 && parts.length < 4) {
      const window = rest.slice(0, 2000);
      const paragraph = window.lastIndexOf('\n\n');
      const boundary =
        paragraph >= 500 ? paragraph : Math.max(window.lastIndexOf('\n'), window.lastIndexOf(' '));
      if (boundary < 500) return [display]; // Do not split arbitrary code/tokens.
      parts.push(rest.slice(0, boundary));
      rest = rest.slice(boundary);
      // Only whitespace at a card boundary is a presentation separator.
      rest = rest.trimStart();
    }
    if (rest.length > 2000) return [display];
    parts.push(rest);
    return parts.map((body, index) => ({
      ...display,
      body,
      items: index === parts.length - 1 ? display.items : null,
    }));
  });
  if (candidate.quick_replies === undefined) candidate.quick_replies = [];
  const checked = modelDoveReplySchema.safeParse(candidate);
  return checked.success ? normalizeDoveReply(checked.data) : null;
}
