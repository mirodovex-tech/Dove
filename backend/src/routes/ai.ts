import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { runAssistant } from '../integrations/ai/assistant.js';
import { buildCoachInput, generateCoachReview } from '../integrations/ai/coach.js';
import { HABIT_PARSER_PROMPT, HABIT_SUGGESTER_PROMPT } from '../integrations/ai/prompts.js';
import {
  habitSuggestionsSchema,
  parsedHabitsSchema,
  toHabitProposal,
} from '../integrations/ai/proposals.js';
import { createAiRateLimiter } from '../integrations/ai/rate-limit.js';
import type { AiClient } from '../integrations/ai/types.js';
import { addDays, todayInTimezone } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import { errorResponse, jsonContent } from '../openapi.js';
import {
  aiStatusSchema,
  chatRequestSchema,
  chatResponseSchema,
  coachRequestSchema,
  coachResponseSchema,
  parseHabitsRequestSchema,
  parseHabitsResponseSchema,
  suggestionsRequestSchema,
  suggestionsResponseSchema,
} from '../schemas/ai.js';
import type { AppBindings } from '../types.js';

const TAGS = ['AI'];

const aiErrors = {
  400: errorResponse('The request was invalid'),
  401: errorResponse('Missing, invalid or expired credentials'),
  429: errorResponse('The user has made too many AI requests'),
  502: errorResponse('The AI service returned an error or an unusable response'),
  503: errorResponse('AI is not configured, or the AI service is unavailable'),
} as const;

const statusRoute = createRoute({
  method: 'get',
  path: '/status',
  tags: TAGS,
  summary: 'Is AI available?',
  description: 'Lets a client hide AI features when the server has no API key.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: 'AI availability', ...jsonContent(aiStatusSchema) },
    401: aiErrors[401],
  },
});

const parseHabitsRoute = createRoute({
  method: 'post',
  path: '/habits/from-text',
  tags: TAGS,
  summary: 'Turn plain English into habits',
  description:
    'Reads a description such as "run Mon, Wed and Fri, and read every night" and returns habits with the right schedules, ready to create. Nothing is saved. Only the text you send is shared with the AI service.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(parseHabitsRequestSchema) } },
  responses: {
    200: { description: 'The habits the AI understood', ...jsonContent(parseHabitsResponseSchema) },
    ...aiErrors,
  },
});

const suggestionsRoute = createRoute({
  method: 'post',
  path: '/habits/suggestions',
  tags: TAGS,
  summary: 'Suggest habits for a goal',
  description:
    'Returns habits that would help with a goal, each with a reason. Nothing is saved. Only the goal you send is shared with the AI service.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(suggestionsRequestSchema) } },
  responses: {
    200: { description: 'Suggested habits', ...jsonContent(suggestionsResponseSchema) },
    ...aiErrors,
  },
});

const coachRoute = createRoute({
  method: 'post',
  path: '/coach',
  tags: TAGS,
  summary: 'Get a coaching review',
  description:
    "Writes a short review of the user's progress: wins, things to watch and next steps. The names of the user's habits and their stats are shared with the AI service; notes and account details are not.",
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(coachRequestSchema) } },
  responses: {
    200: { description: 'The review', ...jsonContent(coachResponseSchema) },
    ...aiErrors,
  },
});

const chatRoute = createRoute({
  method: 'post',
  path: '/chat',
  tags: TAGS,
  summary: 'Chat with the assistant',
  description:
    'The assistant can answer questions and act on the user\'s habits: list, create, update and delete them, and log or undo check-ins. The conversation is not stored; send `history` back with each message. Messages and the habit data the assistant needs are shared with the AI service.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(chatRequestSchema) } },
  responses: {
    200: { description: 'The reply and what it changed', ...jsonContent(chatResponseSchema) },
    ...aiErrors,
  },
});

/**
 * @param ai  the AI client, or null when no API key is configured
 * @param limits  per-user request budgets; defaults to the server's settings
 */
export function createAiRoutes({
  db,
  ai,
  limits = { perMinute: config.ai.rateLimitPerMinute, perDay: config.ai.dailyLimit },
}: {
  db: AppDatabase;
  ai: AiClient | null;
  limits?: { perMinute: number; perDay: number };
}) {
  const app = new OpenAPIHono<AppBindings>();
  const limiter = createAiRateLimiter(limits);

  app.use('*', createRequireAuth(db));

  const requireAi = (): AiClient => {
    if (!ai) {
      throw new AppError(
        503,
        'AI_NOT_CONFIGURED',
        'AI features are not configured on this server. Set AI_API_KEY to enable them.',
      );
    }
    return ai;
  };

  app.openapi(statusRoute, (c) => c.json({ configured: ai !== null, model: ai?.model ?? null }, 200));

  // Every route below spends money when it calls the AI, so each user gets a
  // budget. The status route above is free.
  app.use('*', async (c, next) => {
    limiter.consume(c.get('user').id);
    await next();
  });

  app.openapi(parseHabitsRoute, async (c) => {
    const client = requireAi();
    const { text } = c.req.valid('json');

    const result = await client.generateObject({
      name: 'parsed_habits',
      schema: parsedHabitsSchema,
      maxTokens: 900,
      messages: [
        { role: 'system', content: HABIT_PARSER_PROMPT },
        { role: 'user', content: text },
      ],
    });

    return c.json({ habits: result.habits.map(toHabitProposal), notes: result.notes }, 200);
  });

  app.openapi(suggestionsRoute, async (c) => {
    const client = requireAi();
    const { goal, count } = c.req.valid('json');

    const result = await client.generateObject({
      name: 'habit_suggestions',
      schema: habitSuggestionsSchema,
      maxTokens: 1000,
      messages: [
        { role: 'system', content: HABIT_SUGGESTER_PROMPT },
        { role: 'user', content: `Goal: ${goal}\nNumber of suggestions: ${count}` },
      ],
    });

    return c.json({ suggestions: result.suggestions.slice(0, count).map(toHabitProposal) }, 200);
  });

  app.openapi(coachRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const { days } = c.req.valid('json');

    const input = buildCoachInput(db, user, days);
    if (!input) {
      // Nothing to review yet, so there is no point paying for an AI call.
      const today = todayInTimezone(user.timezone);
      return c.json(
        {
          period: { from: addDays(today, -(days - 1)), to: today },
          habitsReviewed: 0,
          headline: 'Add your first habit and I will have something to review.',
          wins: [],
          watchOuts: [],
          nextSteps: [],
          focusHabit: null,
        },
        200,
      );
    }

    const review = await generateCoachReview(client, input);
    return c.json({ period: input.period, habitsReviewed: input.habits.length, ...review }, 200);
  });

  app.openapi(chatRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const { message, history } = c.req.valid('json');

    const result = await runAssistant({ ai: client, db, user, message, history });
    return c.json(result, 200);
  });

  return app;
}
