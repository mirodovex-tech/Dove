import { createGoogleConnectorService } from '../connectors/google.js';
import type { AppDatabase } from '../../db/client.js';
import type { ModelDoveReply } from './dove.js';

type Turn = { role: 'user' | 'assistant'; content: string };
/** Narrow English status/retry routing hint, never evidence that an action happened,
 * never permission to act. Unsupported phrasing remains model-led under the safety policy.
 */
export function asksActionOutcome(message: string, history: Turn[]): boolean {
  const action = /\b(?:e-?mail|message|calendar|event|file|payment|charge|purchase|order)\b/i;
  const referent = /\b(?:that|it|again|status|outcome|resend|retry)\b/i.test(message);
  const context =
    action.test(message) || (referent && history.slice(-4).some((t) => action.test(t.content)));
  return (
    context &&
    /\b(?:did\b.{0,100}\b(?:send|sent|go through|finish|work|succeed)|was\b.{0,60}\b(?:sent|created|charged)|has\b.{0,60}\b(?:sent|finished|completed|succeeded|gone through)|(?:go|went) through|status|outcome|resend|retry|(?:try|send|create|charge|sending|creating)\b.{0,40}\bagain)\b/i.test(
      message,
    )
  );
}

/** Deterministic read-only reply for recognized status questions, including Deep mode.
 * Do not resolve an ambiguous "that" to the latest record or trust chat as a receipt.
 */
export async function actionStatusReply(
  db: AppDatabase,
  userId: string,
  message: string,
): Promise<ModelDoveReply> {
  const id = message.match(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  )?.[0];
  const rows = await createGoogleConnectorService(db, userId).actionStatuses(id);
  const descriptions: Record<string, string> = {
    pending: 'awaiting human review; not executed by this record',
    executing: 'processing; outcome not yet confirmed',
    completed: 'provider acceptance recorded; this is not proof of recipient delivery',
    outcome_unknown: 'outcome unconfirmed; do not assume failure',
    cancelled: 'cancelled before execution of this record',
    expired: 'review expired before execution of this record',
  };
  return {
    bubble_mood: 'focused',
    delivery: {
      mode: 'conversational',
      expression: 'focused',
      laugh: 'none',
      phrase_expressions: [],
    },
    cards: [
      {
        type: 'dove_message',
        title: 'Check before retrying',
        body:
          (rows.length
            ? 'These are matching or recent local Dove records, not a fresh provider check. I cannot assume which record you mean from “that” alone. '
            : 'I do not have a verified local action record matching that request. ') +
          'A missing reply or timeout does not establish success or failure. Check the original action in the provider—Sent for email—before retrying or preparing another action. Nothing was resent or recreated by this status check.',
        items: rows.length
          ? rows
              .slice(0, 10)
              .map(
                (r) =>
                  `${r.provider} ${r.id}: ${descriptions[r.status] ?? descriptions.outcome_unknown}`,
              )
          : null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: [],
  };
}
