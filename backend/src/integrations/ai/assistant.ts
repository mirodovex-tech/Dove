import type { AppDatabase } from '../../db/client.js';
import { dayOfWeek, todayInTimezone } from '../../lib/dates.js';
import type { AuthUser } from '../../types.js';
import { buildAssistantPrompt } from './prompts.js';
import { ToolError, createAssistantTools } from './tools.js';
import type { AiClient, ChatMessage } from './types.js';

/** How many times the model may call tools before it has to answer. */
const MAX_TOOL_ROUNDS = 6;

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type AssistantAction = {
  tool: string;
  /** What the tool did, in a sentence for the user. */
  summary: string;
};

export type AssistantReply = {
  reply: string;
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

/**
 * Runs one turn of the chat assistant.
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
}): Promise<AssistantReply> {
  const { ai, db, user, message, history } = options;

  const today = todayInTimezone(user.timezone);
  const tools = createAssistantTools(db, user);
  const actions: AssistantAction[] = [];

  // The full conversation for the model, including tool calls and their
  // results. `history` below is the readable part that the client keeps.
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: buildAssistantPrompt(today, dayOfWeek(today), user.weekStartsOn),
    },
    ...history.map((turn): ChatMessage => ({ role: turn.role, content: turn.content })),
    { role: 'user', content: message },
  ];

  const finish = (content: string | null): AssistantReply => {
    const reply = content?.trim() || 'I could not finish that request. Please try again.';
    return {
      reply,
      actions,
      history: [...history, { role: 'user', content: message }, { role: 'assistant', content: reply }],
    };
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const result = await ai.chat({ messages, tools: tools.definitions, maxTokens: 700 });
    messages.push({
      role: 'assistant',
      content: result.message.content,
      // Some providers reject an empty list, so it is only sent when present.
      ...(result.message.toolCalls.length > 0 && { tool_calls: result.message.toolCalls }),
    });

    if (result.message.toolCalls.length === 0) {
      return finish(result.message.content);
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

  // The model kept calling tools. Ask it to wrap up without any.
  const closing = await ai.chat({
    messages: [
      ...messages,
      {
        role: 'user',
        content: 'Stop calling tools. In one or two sentences, tell the user what you just did.',
      },
    ],
    maxTokens: 300,
  });
  return finish(closing.message.content);
}
