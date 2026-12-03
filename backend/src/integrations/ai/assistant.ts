import { and, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { habits } from '../../db/schema.js';
import { dayOfWeek, todayInTimezone } from '../../lib/dates.js';
import type { AuthUser } from '../../types.js';
import { buildCoachInput } from './coach.js';
import {
  buildDovePrompt,
  modelDoveReplySchema,
  normalizeDoveReply,
  type ModelDoveReply,
} from './dove.js';
import { classifyChatComplexity } from './router.js';
import { ToolError, createAssistantTools } from './tools.js';
import type { AiCallMeta, AiClient, ChatMessage } from './types.js';
import { createVideoLookup, enrichDoveCards, type EnrichedDoveCard, type VideoLookup } from './videos.js';

/** How many times the model may call tools before it has to answer. */
const MAX_TOOL_ROUNDS = 6;

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type AssistantAction = {
  tool: string;
  /** What the tool did, in a sentence for the user. */
  summary: string;
};

export type AssistantReply = {
  bubble_mood: ModelDoveReply['bubble_mood'];
  cards: EnrichedDoveCard[];
  quick_replies: string[];
  actions: AssistantAction[];
  /** The conversation so far, for the client to send back next time. */
  history: ChatTurn[];
};

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new ToolError('The arguments were not valid JSON.');
  }
}

function tryParseDoveReply(content: string | null): ModelDoveReply | null {
  if (!content) return null;
  let text = content.trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();

  try {
    const parsed = JSON.parse(text) as unknown;
    const validated = modelDoveReplySchema.safeParse(parsed);
    if (validated.success) {
      return normalizeDoveReply(validated.data);
    }
  } catch {
    // Fall through to structured generation.
  }
  return null;
}

function serializeReplyForHistory(reply: ModelDoveReply): string {
  const serialized = JSON.stringify(reply);
  if (serialized.length <= 7800) return serialized;
  const compact: ModelDoveReply = {
    bubble_mood: reply.bubble_mood,
    cards: reply.cards.map((card) => ({
      ...card,
      body: card.body.slice(0, 240),
      items: card.items ? card.items.slice(0, 5) : null,
    })),
    quick_replies: reply.quick_replies,
  };
  return JSON.stringify(compact).slice(0, 7800);
}

/**
 * Runs one turn of Dove.
 *
 * The model may call tools several times before it answers; each call is run
 * against the user's own data and its result is handed back to the model.
 * The conversation itself is not stored: the client sends the history back
 * with every message.
 */
export async function runAssistant(options: {
  ai: AiClient;
  db: AppDatabase;
  user: AuthUser;
  message: string;
  history: ChatTurn[];
  intent?: 'chat' | 'check_in';
  videoLookup?: VideoLookup;
}): Promise<AssistantReply> {
  const { ai, db, user, message, history, intent = 'chat', videoLookup = createVideoLookup() } =
    options;

  const today = todayInTimezone(user.timezone);
  const firstName = user.name.trim().split(/\s+/)[0] || null;
  const checkInInput = intent === 'check_in' ? buildCoachInput(db, user, 14) : null;
  const hasHabits =
    intent === 'check_in'
      ? checkInInput !== null
      : db
          .select({ id: habits.id })
          .from(habits)
          .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
          .get() !== undefined;

  const tools = createAssistantTools(db, user);
  const actions: AssistantAction[] = [];
  const meta: AiCallMeta = {
    task: intent === 'check_in' ? 'dove_check_in' : 'dove_chat',
    complexity: classifyChatComplexity({ message, historyCount: history.length, intent }),
    tier: user.subscriptionTier,
  };

  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: buildDovePrompt({
        today,
        weekday: dayOfWeek(today),
        weekStartsOn: user.weekStartsOn,
        firstName,
        hasHabits,
      }),
    },
    ...(intent === 'check_in'
      ? [
          {
            role: 'system' as const,
            content: checkInInput
              ? `The user asked for a progress check-in. Base your review strictly on these 14-day habit stats: ${JSON.stringify(checkInInput)}`
              : 'The user asked for a progress check-in, but they have no active habits yet. Welcome them warmly and offer a simple New Year starter roadmap.',
          },
        ]
      : []),
    ...history.map((turn): ChatMessage => ({ role: turn.role, content: turn.content })),
    { role: 'user', content: message },
  ];

  const finish = async (rawReply: ModelDoveReply): Promise<AssistantReply> => {
    const normalized = normalizeDoveReply(rawReply);
    const cards = await enrichDoveCards(normalized.cards, videoLookup);
    return {
      bubble_mood: normalized.bubble_mood,
      cards,
      quick_replies: normalized.quick_replies,
      actions,
      history: [
        ...history,
        { role: 'user', content: message },
        { role: 'assistant', content: serializeReplyForHistory(normalized) },
      ],
    };
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const result = await ai.chat({ messages, tools: tools.definitions, maxTokens: 900, meta });
    messages.push({
      role: 'assistant',
      content: result.message.content,
      // Some providers reject an empty list, so it is only sent when present.
      ...(result.message.toolCalls.length > 0 && { tool_calls: result.message.toolCalls }),
    });

    if (result.message.toolCalls.length === 0) {
      const direct = tryParseDoveReply(result.message.content);
      if (direct) return finish(direct);

      const formatted = await ai.generateObject({
        name: 'dove_reply',
        schema: modelDoveReplySchema,
        maxTokens: 900,
        meta,
        messages: [
          ...messages,
          {
            role: 'user',
            content: 'Reply now using only the required Dove JSON object.',
          },
        ],
      });
      return finish(formatted);
    }

    for (const call of result.message.toolCalls) {
      let content: string;
      try {
        const outcome = tools.execute(call.function.name, parseArguments(call.function.arguments));
        actions.push({ tool: call.function.name, summary: outcome.summary });
        content = JSON.stringify(outcome.data);
      } catch (error) {
        // A failed tool is reported to the model, which can then correct itself.
        content = JSON.stringify({
          error: error instanceof Error ? error.message : 'The tool failed.',
        });
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }

  // The model kept calling tools. Ask it to wrap up as a Dove JSON object.
  const closing = await ai.generateObject({
    name: 'dove_reply',
    schema: modelDoveReplySchema,
    maxTokens: 900,
    meta,
    messages: [
      ...messages,
      {
        role: 'user',
        content:
          'Stop calling tools. Reply now with the Dove JSON object summarizing what you just did.',
      },
    ],
  });
  return finish(closing);
}
