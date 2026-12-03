import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { checkins, habits } from '../src/db/schema.js';
import type {
  AiClient,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
  ToolCall,
} from '../src/integrations/ai/types.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { AppError } from '../src/lib/errors.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

const today = todayInTimezone('UTC');

type StubAi = AiClient & {
  chatCalls: ChatOptions[];
  objectCalls: Array<GenerateObjectOptions<unknown>>;
};

/**
 * A stand-in for the AI service. Tests script what the "model" says, so no
 * test ever calls a real provider.
 */
function createStubAi(
  script: {
    chat?: ChatResult[] | ((options: ChatOptions) => ChatResult);
    generateObject?: (options: GenerateObjectOptions<unknown>) => unknown;
  } = {},
): StubAi {
  const chatCalls: ChatOptions[] = [];
  const objectCalls: Array<GenerateObjectOptions<unknown>> = [];

  return {
    model: 'stub-model',
    chat: async (options) => {
      // Recorded as a copy, so later changes to the conversation do not
      // rewrite what this call was given.
      chatCalls.push({ ...options, messages: [...options.messages] });
      if (typeof script.chat === 'function') return script.chat(options);
      const next = script.chat?.shift();
      if (!next) throw new Error('The model was called more times than the test expected');
      return next;
    },
    generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
      objectCalls.push(options as GenerateObjectOptions<unknown>);
      if (!script.generateObject) throw new Error('generateObject was not expected in this test');
      return script.generateObject(options as GenerateObjectOptions<unknown>) as T;
    },
    chatCalls,
    objectCalls,
  };
}

function says(content: string): ChatResult {
  return { message: { role: 'assistant', content, toolCalls: [] }, usage: null };
}

function calls(...toolCalls: ToolCall[]): ChatResult {
  return { message: { role: 'assistant', content: null, toolCalls }, usage: null };
}

function toolCall(id: string, name: string, args: unknown): ToolCall {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

const modelHabit = (overrides: Record<string, unknown> = {}) => ({
  name: 'Run',
  description: null,
  icon: '🏃',
  color: '#16A34A',
  schedule: { type: 'specific_days', daysOfWeek: [5, 1, 3], targetPerWeek: null },
  reason: 'You named three days.',
  ...overrides,
});

describe('GET /api/v1/ai/status', () => {
  it('reports the model when AI is configured', async () => {
    const { app } = createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/status', { token });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ configured: true, model: 'stub-model' });
  });

  it('reports when AI is not configured', async () => {
    const { app } = createTestApp();
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/status', { token });

    expect(result.body).toEqual({ configured: false, model: null });
  });

  it('requires authentication', async () => {
    const { app } = createTestApp();

    const result = await request(app, '/api/v1/ai/status');

    expect(result.status).toBe(401);
  });
});

describe('when no AI service is configured', () => {
  it.each([
    ['/api/v1/ai/habits/from-text', { text: 'run daily' }],
    ['/api/v1/ai/habits/suggestions', { goal: 'sleep better' }],
    ['/api/v1/ai/coach', {}],
    ['/api/v1/ai/chat', { message: 'Hello' }],
  ])('POST %s answers 503', async (path, body) => {
    const { app } = createTestApp();
    const { token } = await registerTestUser(app);

    const result = await request(app, path, { method: 'POST', token, body });

    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('AI_NOT_CONFIGURED');
  });
});

describe('POST /api/v1/ai/habits/from-text', () => {
  it('returns habits the habits API would accept', async () => {
    const ai = createStubAi({
      generateObject: () => ({
        notes: null,
        habits: [
          modelHabit({ color: 'green', description: '  ', reason: '  ' }),
          modelHabit({
            name: 'Read 20 pages',
            icon: 'a very long icon name that is too long',
            schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
            reason: null,
          }),
        ],
      }),
    });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run Mon Wed Fri, read every night' },
    });

    expect(result.status).toBe(200);
    expect(result.body.notes).toBeNull();
    expect(result.body.habits).toEqual([
      {
        name: 'Run',
        description: null,
        icon: '🏃',
        // "green" is not a hex colour, so it is dropped.
        color: null,
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        reason: null,
      },
      {
        name: 'Read 20 pages',
        description: null,
        icon: null,
        color: '#16A34A',
        schedule: { type: 'daily' },
        reason: null,
      },
    ]);
  });

  it('sends only the text the user typed', async () => {
    const ai = createStubAi({ generateObject: () => ({ notes: null, habits: [] }) });
    const { app } = createTestApp({ ai });
    const { token, user } = await registerTestUser(app, { name: 'Alice Example' });

    await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run daily' },
    });

    const messages = ai.objectCalls[0].messages;
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    expect(messages[1]).toEqual({ role: 'user', content: 'run daily' });
    const sent = JSON.stringify(messages);
    expect(sent).not.toContain(user.email);
    expect(sent).not.toContain('Alice Example');
    expect(sent).not.toContain('UTC');
  });

  it('passes back the AI\'s note when nothing could be created', async () => {
    const ai = createStubAi({
      generateObject: () => ({ notes: 'That sounds like a goal rather than a habit.', habits: [] }),
    });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'I want to be healthier' },
    });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ habits: [], notes: 'That sounds like a goal rather than a habit.' });
  });

  it('rejects empty text', async () => {
    const { app } = createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: '   ' },
    });

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('passes a provider outage through as a 503', async () => {
    const ai = createStubAi({
      generateObject: () => {
        throw new AppError(503, 'AI_UNAVAILABLE', 'The AI service is temporarily unavailable. Try again shortly.');
      },
    });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run daily' },
    });

    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('AI_UNAVAILABLE');
  });
});

describe('POST /api/v1/ai/habits/suggestions', () => {
  const sixSuggestions = () =>
    Array.from({ length: 6 }, (_, index) =>
      modelHabit({ name: `Habit ${index + 1}`, schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null } }),
    );

  it('returns four suggestions by default', async () => {
    const ai = createStubAi({ generateObject: () => ({ suggestions: sixSuggestions() }) });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'Sleep better' },
    });

    expect(result.status).toBe(200);
    expect(result.body.suggestions.map((habit: { name: string }) => habit.name)).toEqual([
      'Habit 1',
      'Habit 2',
      'Habit 3',
      'Habit 4',
    ]);
  });

  it('never returns more than the count asked for', async () => {
    const ai = createStubAi({ generateObject: () => ({ suggestions: sixSuggestions() }) });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'Sleep better', count: 2 },
    });

    expect(result.body.suggestions).toHaveLength(2);
    expect(ai.objectCalls[0].messages[1].content).toContain('Sleep better');
  });
});

describe('POST /api/v1/ai/coach', () => {
  async function seedProgress(app: ReturnType<typeof createTestApp>['app']) {
    const session = await registerTestUser(app);
    const read = await createTestHabit(app, session.token, { name: 'Read 20 pages' });
    await createTestHabit(app, session.token, { name: 'Morning run' });
    for (const daysAgo of [2, 1, 0]) {
      await request(app, `/api/v1/habits/${read.id}/checkins/${addDays(today, -daysAgo)}`, {
        method: 'PUT',
        token: session.token,
        body: {},
      });
    }
    return session;
  }

  it('reviews the user\'s habits without leaking account details', async () => {
    const ai = createStubAi({
      generateObject: () => ({
        thinking: 'Reading is going well; running has no check-ins.',
        headline: 'Reading is on a roll.',
        wins: ['Read 20 pages: 3-day streak.'],
        watchOuts: ['Morning run has no check-ins this period.'],
        nextSteps: ['Put your running shoes by the door tonight.'],
        focusHabit: 'Morning run',
      }),
    });
    const { app } = createTestApp({ ai });
    const { token, user } = await seedProgress(app);

    const result = await request(app, '/api/v1/ai/coach', { method: 'POST', token, body: { days: 14 } });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      period: { from: addDays(today, -13), to: today },
      habitsReviewed: 2,
      headline: 'Reading is on a roll.',
      wins: ['Read 20 pages: 3-day streak.'],
      watchOuts: ['Morning run has no check-ins this period.'],
      nextSteps: ['Put your running shoes by the door tonight.'],
      focusHabit: 'Morning run',
    });
    // The model's private reasoning is not part of the response.
    expect(result.body.thinking).toBeUndefined();

    // The coach is shown habit names and numbers, nothing else.
    const coachData = JSON.parse(String(ai.objectCalls[0].messages[1].content)) as {
      habits: Array<{ name: string; currentStreak: number }>;
    };
    expect(coachData.habits.map((habit) => habit.name)).toEqual(['Read 20 pages', 'Morning run']);
    expect(coachData.habits[0].currentStreak).toBe(3);
    const sent = JSON.stringify(ai.objectCalls[0].messages);
    expect(sent).not.toContain(user.email);
    expect(sent).not.toContain('UTC');
  });

  it('ignores a focus habit that does not exist', async () => {
    const ai = createStubAi({
      generateObject: () => ({
        thinking: '',
        headline: 'Good start.',
        wins: [],
        watchOuts: [],
        nextSteps: [],
        focusHabit: 'Learn French',
      }),
    });
    const { app } = createTestApp({ ai });
    const { token } = await seedProgress(app);

    const result = await request(app, '/api/v1/ai/coach', { method: 'POST', token, body: {} });

    expect(result.body.focusHabit).toBeNull();
  });

  it('does not call the AI when the user has no habits', async () => {
    const ai = createStubAi();
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/coach', { method: 'POST', token, body: {} });

    expect(result.status).toBe(200);
    expect(result.body.habitsReviewed).toBe(0);
    expect(result.body.nextSteps).toEqual([]);
    expect(ai.objectCalls).toHaveLength(0);
  });

  it('rejects a review period that is too short', async () => {
    const { app } = createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/coach', { method: 'POST', token, body: { days: 3 } });

    expect(result.status).toBe(400);
  });
});

describe('POST /api/v1/ai/chat', () => {
  it('creates a habit when the model calls the tool', async () => {
    const ai = createStubAi({
      chat: [
        calls(
          toolCall('call_1', 'create_habit', {
            name: 'Morning run',
            description: null,
            icon: '🏃',
            color: '#16A34A',
            schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5], targetPerWeek: null },
            reminderTime: null,
          }),
        ),
        says('Done. I added "Morning run" on Mon, Wed and Fri.'),
      ],
    });
    const { app, db } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Add a morning run on Mon, Wed and Fri' },
    });

    expect(result.status).toBe(200);
    expect(result.body.reply).toBe('Done. I added "Morning run" on Mon, Wed and Fri.');
    expect(result.body.actions).toEqual([
      { tool: 'create_habit', summary: 'Created habit "Morning run" (Mon, Wed, Fri)' },
    ]);
    expect(result.body.history).toEqual([
      { role: 'user', content: 'Add a morning run on Mon, Wed and Fri' },
      { role: 'assistant', content: 'Done. I added "Morning run" on Mon, Wed and Fri.' },
    ]);
    expect(db.select().from(habits).all()).toMatchObject([
      { name: 'Morning run', scheduleType: 'specific_days', daysOfWeek: [1, 3, 5], icon: '🏃' },
    ]);
  });

  it('offers the tools to the model', async () => {
    const ai = createStubAi({ chat: [says('Hello!')] });
    const { app } = createTestApp({ ai });
    const { token, user } = await registerTestUser(app, { name: 'Alice Example' });

    await request(app, '/api/v1/ai/chat', { method: 'POST', token, body: { message: 'Hi' } });

    const names = ai.chatCalls[0].tools?.map((tool) => tool.function.name);
    expect(names).toEqual([
      'list_habits',
      'create_habit',
      'update_habit',
      'delete_habit',
      'log_checkin',
      'undo_checkin',
    ]);
    // The prompt carries the date and the user's message, not their identity.
    const sent = JSON.stringify(ai.chatCalls[0].messages);
    expect(sent).toContain(today);
    expect(sent).not.toContain(user.email);
    expect(sent).not.toContain('Alice Example');
    expect(sent).not.toContain('UTC');
  });

  it('logs and undoes a check-in', async () => {
    const ai = createStubAi({
      chat: [
        calls(toolCall('call_1', 'log_checkin', { habitId: 'Read', date: null })),
        says('Marked as done.'),
        calls(toolCall('call_2', 'undo_checkin', { habitId: 'Read', date: today })),
        says('Undone.'),
      ],
    });
    const { app, db } = createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await createTestHabit(app, token, { name: 'Read' });

    const logged = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'I read today' },
    });
    expect(logged.body.actions[0].summary).toBe(`Marked "Read" done on ${today}`);
    expect(db.select().from(checkins).all()).toHaveLength(1);
    // The tool result tells the model what happened.
    expect(ai.chatCalls[1].messages.at(-1)).toMatchObject({
      role: 'tool',
      tool_call_id: 'call_1',
    });

    const undone = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Actually no I did not' },
    });
    expect(undone.body.actions[0].summary).toBe(`Removed the check-in for "Read" on ${today}`);
    expect(db.select().from(checkins).all()).toHaveLength(0);
  });

  it('reports a failed tool back to the model instead of failing the request', async () => {
    const ai = createStubAi({
      chat: (options) => {
        if (options.messages.length === 2) {
          return calls(toolCall('call_1', 'log_checkin', { habitId: 'Read', date: addDays(today, 1) }));
        }
        // The model can now see what went wrong.
        const toolMessage = options.messages.at(-1);
        expect(toolMessage?.role).toBe('tool');
        expect(String(toolMessage?.content)).toContain('in the future');
        return says('I can only check in for today or earlier.');
      },
    });
    const { app, db } = createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await createTestHabit(app, token, { name: 'Read' });

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Log my reading for tomorrow' },
    });

    expect(result.status).toBe(200);
    expect(result.body.actions).toEqual([]);
    expect(db.select().from(checkins).all()).toHaveLength(0);
  });

  it('cannot touch another user\'s habits', async () => {
    // The script needs the habit's id, which only exists once it is created.
    let targetId = '';
    const ai = createStubAi({
      chat: (options) => {
        if (options.messages.length === 2) {
          return calls(toolCall('call_1', 'delete_habit', { habitId: targetId }));
        }
        expect(String(options.messages.at(-1)?.content)).toContain('No habit has the id or name');
        return says('I could not find that habit.');
      },
    });
    const { app, db } = createTestApp({ ai });
    const alice = await registerTestUser(app, { email: 'alice@example.com' });
    const bob = await registerTestUser(app, { email: 'bob@example.com' });
    const aliceHabit = await createTestHabit(app, alice.token, { name: 'Alice private habit' });
    targetId = aliceHabit.id;

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token: bob.token,
      body: { message: 'Delete that habit' },
    });

    expect(result.status).toBe(200);
    expect(result.body.actions).toEqual([]);
    expect(db.select().from(habits).where(eq(habits.id, aliceHabit.id)).all()).toHaveLength(1);
  });

  it('sends the history and returns it extended', async () => {
    const ai = createStubAi({ chat: [says('You said hello.')] });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: {
        message: 'What did I say?',
        history: [
          { role: 'user', content: 'Hello' },
          { role: 'assistant', content: 'Hi there!' },
        ],
      },
    });

    expect(ai.chatCalls[0].messages.slice(1)).toEqual([
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
      { role: 'user', content: 'What did I say?' },
    ]);
    expect(result.body.history).toHaveLength(4);
    expect(result.body.history.at(-1)).toEqual({ role: 'assistant', content: 'You said hello.' });
  });

  it('rejects a history that is too long', async () => {
    const { app } = createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);
    const history = Array.from({ length: 21 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `Message ${index}`,
    }));

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Hi', history },
    });

    expect(result.status).toBe(400);
  });

  it('makes the model wrap up if it keeps calling tools', async () => {
    const ai = createStubAi({
      chat: (options) => {
        if (options.tools) {
          return calls(toolCall(`call_${options.messages.length}`, 'list_habits', { includeArchived: false }));
        }
        // The closing call has no tools and asks for a summary.
        expect(options.messages.at(-1)?.content).toContain('Stop calling tools');
        return says('I listed your habits.');
      },
    });
    const { app } = createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'What are my habits?' },
    });

    expect(result.status).toBe(200);
    expect(result.body.reply).toBe('I listed your habits.');
    // Six rounds of tool calls, then one closing call.
    expect(ai.chatCalls).toHaveLength(7);
  });
});

describe('AI rate limits', () => {
  it('limits requests per minute and returns Retry-After', async () => {
    const ai = createStubAi({ generateObject: () => ({ notes: null, habits: [] }) });
    const { app } = createTestApp({ ai, aiLimits: { perMinute: 2, perDay: 100 } });
    const { token } = await registerTestUser(app);
    const call = () =>
      request(app, '/api/v1/ai/habits/from-text', {
        method: 'POST',
        token,
        body: { text: 'run daily' },
      });

    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(200);

    const limited = await call();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('AI_RATE_LIMITED');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('enforces a daily limit', async () => {
    const ai = createStubAi({ generateObject: () => ({ notes: null, habits: [] }) });
    const { app } = createTestApp({ ai, aiLimits: { perMinute: 100, perDay: 1 } });
    const { token } = await registerTestUser(app);
    const call = () =>
      request(app, '/api/v1/ai/habits/from-text', {
        method: 'POST',
        token,
        body: { text: 'run daily' },
      });

    expect((await call()).status).toBe(200);
    expect((await call()).body.error.code).toBe('AI_DAILY_LIMIT');
  });

  it('gives each user their own budget', async () => {
    const ai = createStubAi({ generateObject: () => ({ notes: null, habits: [] }) });
    const { app } = createTestApp({ ai, aiLimits: { perMinute: 1, perDay: 100 } });
    const alice = await registerTestUser(app, { email: 'alice@example.com' });
    const bob = await registerTestUser(app, { email: 'bob@example.com' });
    const call = (token: string) =>
      request(app, '/api/v1/ai/habits/from-text', {
        method: 'POST',
        token,
        body: { text: 'run daily' },
      });

    expect((await call(alice.token)).status).toBe(200);
    expect((await call(alice.token)).status).toBe(429);
    expect((await call(bob.token)).status).toBe(200);
  });

  it('does not count the free status check', async () => {
    const ai = createStubAi();
    const { app } = createTestApp({ ai, aiLimits: { perMinute: 1, perDay: 100 } });
    const { token } = await registerTestUser(app);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await request(app, '/api/v1/ai/status', { token })).status).toBe(200);
    }
  });
});
