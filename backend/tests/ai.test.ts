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

function doveJson(overrides: Record<string, unknown> = {}) {
  return {
    bubble_mood: 'encouraging',
    cards: [
      {
        type: 'dove_message',
        title: 'Fresh start today',
        body: 'You are off to a steady start. Keep each habit small and doable.',
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: ['Log a habit', 'Show my progress'],
    ...overrides,
  };
}

function saysDove(overrides: Record<string, unknown> = {}): ChatResult {
  return {
    message: { role: 'assistant', content: JSON.stringify(doveJson(overrides)), toolCalls: [] },
    usage: null,
  };
}

function saysRaw(content: string): ChatResult {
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
    const { app } = await createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/status', { token });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ configured: true, model: 'stub-model', videoSearch: false });
  });

  it('reports videoSearch when a video lookup is provided', async () => {
    const { app } = await createTestApp({
      ai: createStubAi(),
      videoLookup: async (query) => ({
        title: query,
        channel: 'Test Channel',
        url: 'https://www.youtube.com/watch?v=abc123',
        thumbnailUrl: null,
        isDirectVideo: true,
      }),
    });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/status', { token });

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ configured: true, model: 'stub-model', videoSearch: true });
  });

  it('reports when AI is not configured', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/status', { token });

    expect(result.body).toEqual({ configured: false, model: null, videoSearch: false });
  });

  it('requires authentication', async () => {
    const { app } = await createTestApp();

    const result = await request(app, '/api/v1/ai/status');

    expect(result.status).toBe(401);
  });
});

describe('when no AI service is configured', () => {
  it.each([
    ['/api/v1/ai/habits/from-text', { text: 'run daily' }],
    ['/api/v1/ai/habits/suggestions', { goal: 'sleep better' }],
    ['/api/v1/ai/habits/from-checklist', { items: ['Read 10 pages'] }],
    ['/api/v1/ai/chat', { message: 'Explain light scattering' }],
    ['/api/v1/ai/customer-test', { pitch: 'Fresh roasted coffee delivered every Monday.' }],
  ])('POST %s answers 503', async (path, body) => {
    const { app } = await createTestApp();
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
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run Mon Wed Fri, read every night' },
    });

    expect(result.status).toBe(200);
    expect(result.body.notes).toBeNull();
    expect(result.body.habits).toEqual([
      expect.objectContaining({
        name: 'Run',
        description: null,
        icon: '🏃',
        color: null,
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        reason: null,
      }),
      expect.objectContaining({
        name: 'Read 20 pages',
        description: null,
        icon: null,
        color: '#16A34A',
        schedule: { type: 'daily' },
        reason: null,
      }),
    ]);
  });

  it('rejects empty text', async () => {
    const { app } = await createTestApp({ ai: createStubAi() });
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
        throw new AppError(
          503,
          'AI_UNAVAILABLE',
          'The AI service is temporarily unavailable. Try again shortly.',
        );
      },
    });
    const { app } = await createTestApp({ ai });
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
      modelHabit({
        name: `Habit ${index + 1}`,
        schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
      }),
    );

  it('returns four suggestions by default and respects count', async () => {
    const ai = createStubAi({ generateObject: () => ({ suggestions: sixSuggestions() }) });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const defaultResult = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'Sleep better' },
    });
    expect(defaultResult.status).toBe(200);
    expect(defaultResult.body.suggestions).toHaveLength(4);

    const limitedResult = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'Sleep better', count: 2 },
    });
    expect(limitedResult.body.suggestions).toHaveLength(2);
  });
});

describe('POST /api/v1/ai/habits/from-checklist', () => {
  it('saves checklist items as real habits and returns stats', async () => {
    const ai = createStubAi({
      generateObject: () => ({
        notes: null,
        habits: [
          modelHabit({
            name: 'Read 10 pages before bed',
            icon: '📖',
            color: '#2563EB',
            schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
            reason: null,
          }),
          modelHabit({
            name: 'Stretch for 5 minutes',
            icon: '🧘',
            color: '#16A34A',
            schedule: { type: 'times_per_week', daysOfWeek: null, targetPerWeek: 4 },
            reason: null,
          }),
        ],
      }),
    });
    const { app, db } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-checklist', {
      method: 'POST',
      token,
      body: { items: ['Read 10 pages before bed', 'Stretch for 5 minutes'] },
    });

    expect(result.status).toBe(200);
    expect(result.body.habits).toHaveLength(2);
    expect(result.body.habits[0]).toMatchObject({
      name: 'Read 10 pages before bed',
      schedule: { type: 'daily' },
      stats: { currentStreak: 0, completedToday: false },
    });
    expect(await db.select().from(habits)).toHaveLength(2);
  });

  it('rejects an empty checklist', async () => {
    const { app } = await createTestApp({ ai: createStubAi() });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/habits/from-checklist', {
      method: 'POST',
      token,
      body: { items: [] },
    });

    expect(result.status).toBe(400);
  });
});

describe('POST /api/v1/ai/chat (Dove)', () => {
  it('returns structured Dove cards, mood, quick replies, and history', async () => {
    const ai = createStubAi({
      chat: [
        saysDove({
          bubble_mood: 'celebratory',
          cards: [
            {
              type: 'dove_message',
              title: 'Happy New Year',
              body: '**Great job** starting fresh today.',
              items: null,
              video_query: null,
              action_label: null,
            },
            {
              type: 'quote_banner',
              title: 'Daily spark',
              body: 'Small steps every day build lasting change.',
              items: null,
              video_query: null,
              action_label: null,
            },
            {
              type: 'video_card',
              title: 'Quick warm up',
              body: 'Follow a gentle five minute stretch.',
              items: null,
              video_query: '5 minute morning stretch routine',
              action_label: null,
            },
          ],
          quick_replies: ['Add these habits', 'Test my idea'],
        }),
      ],
    });
    const { app } = await createTestApp({ ai });
    const { token, user } = await registerTestUser(app, { name: 'Alice Example' });

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Happy New Year Dove!' },
    });

    expect(result.status).toBe(200);
    expect(result.body.reply).toBeUndefined();
    expect(result.body.bubble_mood).toBe('celebratory');
    expect(result.body.cards).toHaveLength(3);
    // Markdown symbols are stripped cleanly.
    expect(result.body.cards[0].body).toBe('Great job starting fresh today.');
    // Video card falls back to a YouTube search link when no API key is configured.
    expect(result.body.cards[2].video).toEqual({
      title: null,
      channel: null,
      url: 'https://www.youtube.com/results?search_query=5%20minute%20morning%20stretch%20routine',
      thumbnailUrl: null,
      isDirectVideo: false,
    });
    expect(result.body.quick_replies).toEqual(['Add these habits', 'Test my idea']);
    expect(result.body.history).toHaveLength(2);

    // Privacy check: email and timezone are never sent to the model.
    const sent = JSON.stringify(ai.chatCalls[0].messages);
    expect(sent).toContain(today);
    expect(sent).toContain('Alice');
    expect(sent).not.toContain(user.email);
    expect(sent).not.toContain('UTC');
  });

  it('uses the configured video lookup for video cards', async () => {
    const ai = createStubAi({
      chat: [
        saysDove({
          cards: [
            {
              type: 'dove_message',
              title: 'Here is a guide',
              body: 'Watch this quick demonstration first.',
              items: null,
              video_query: null,
              action_label: null,
            },
            {
              type: 'video_card',
              title: 'Latte art basics',
              body: 'Short pouring technique walkthrough.',
              items: null,
              video_query: 'how to pour latte art beginner',
              action_label: null,
            },
          ],
        }),
      ],
    });
    const { app } = await createTestApp({
      ai,
      videoLookup: async () => ({
        title: 'Latte Art Basics',
        channel: 'Coffee Lab',
        url: 'https://www.youtube.com/watch?v=xyz999',
        thumbnailUrl: 'https://i.ytimg.com/vi/xyz999/mqdefault.jpg',
        isDirectVideo: true,
      }),
    });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'How do I practice latte art?' },
    });

    expect(result.status).toBe(200);
    expect(result.body.cards[1].video).toEqual({
      title: 'Latte Art Basics',
      channel: 'Coffee Lab',
      url: 'https://www.youtube.com/watch?v=xyz999',
      thumbnailUrl: 'https://i.ytimg.com/vi/xyz999/mqdefault.jpg',
      isDirectVideo: true,
    });
  });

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
        saysDove({
          bubble_mood: 'celebratory',
          cards: [
            {
              type: 'dove_message',
              title: 'Morning run added',
              body: 'I added Morning run for Monday, Wednesday, and Friday.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Log today', 'Add another habit'],
        }),
      ],
    });
    const { app, db } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Add a morning run on Mon, Wed and Fri' },
    });

    expect(result.status).toBe(200);
    expect(result.body.cards[0].title).toBe('Morning run added');
    expect(result.body.actions).toEqual([
      { tool: 'create_habit', summary: 'Created habit "Morning run" (Mon, Wed, Fri)' },
    ]);
    expect(await db.select().from(habits)).toMatchObject([
      { name: 'Morning run', scheduleType: 'specific_days', daysOfWeek: [1, 3, 5], icon: '🏃' },
    ]);
  });

  it('falls back to structured output if chat returns plain text', async () => {
    const ai = createStubAi({
      chat: [saysRaw('Sure, you are doing great today!')],
      generateObject: () => doveJson({ bubble_mood: 'focused' }),
    });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'How am I doing?' },
    });

    expect(result.status).toBe(200);
    expect(result.body.bubble_mood).toBe('focused');
    expect(ai.objectCalls).toHaveLength(1);
    expect(ai.objectCalls[0].name).toBe('dove_reply');
  });

  it('includes 14-day stats when intent is check_in without leaking account details', async () => {
    const ai = createStubAi({ chat: [saysDove()] });
    const { app } = await createTestApp({ ai });
    const { token, user } = await registerTestUser(app);
    const read = await createTestHabit(app, token, { name: 'Read 20 pages' });
    await request(app, `/api/v1/habits/${read.id}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: {},
    });

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Review my habits', intent: 'check_in' },
    });

    expect(result.status).toBe(200);
    const sent = JSON.stringify(ai.chatCalls[0].messages);
    expect(String(ai.chatCalls[0].messages[1].content)).toContain('Read 20 pages');
    expect(String(ai.chatCalls[0].messages[1].content)).toContain('"currentStreak":1');
    expect(sent).not.toContain(user.email);
    expect(sent).not.toContain('UTC');
  });

  it('logs and undoes a check-in', async () => {
    const ai = createStubAi({
      chat: [
        calls(toolCall('call_1', 'log_checkin', { habitId: 'Read', date: null })),
        saysDove(),
        calls(toolCall('call_2', 'undo_checkin', { habitId: 'Read', date: today })),
        saysDove(),
      ],
    });
    const { app, db } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await createTestHabit(app, token, { name: 'Read' });

    const logged = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'I read today' },
    });
    expect(logged.body.actions[0].summary).toBe(`Marked "Read" done on ${today}`);
    expect(await db.select().from(checkins)).toHaveLength(1);

    const undone = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Actually no I did not' },
    });
    expect(undone.body.actions[0].summary).toBe(`Removed the check-in for "Read" on ${today}`);
    expect(await db.select().from(checkins)).toHaveLength(0);
  });

  it('reports a failed tool back to the model instead of failing the request', async () => {
    const ai = createStubAi({
      chat: (options) => {
        if (options.messages.length === 2) {
          return calls(
            toolCall('call_1', 'log_checkin', { habitId: 'Read', date: addDays(today, 1) }),
          );
        }
        const toolMessage = options.messages.at(-1);
        expect(toolMessage?.role).toBe('tool');
        expect(String(toolMessage?.content)).toContain('in the future');
        return saysDove();
      },
    });
    const { app, db } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await createTestHabit(app, token, { name: 'Read' });

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Log my reading for tomorrow' },
    });

    expect(result.status).toBe(200);
    expect(result.body.actions).toEqual([]);
    expect(await db.select().from(checkins)).toHaveLength(0);
  });

  it("cannot touch another user's habits", async () => {
    let targetId = '';
    const ai = createStubAi({
      chat: (options) => {
        if (options.messages.length === 2) {
          return calls(toolCall('call_1', 'delete_habit', { habitId: targetId }));
        }
        expect(String(options.messages.at(-1)?.content)).toContain('No habit has the id or name');
        return saysDove();
      },
    });
    const { app, db } = await createTestApp({ ai });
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
    expect(await db.select().from(habits).where(eq(habits.id, aliceHabit.id))).toHaveLength(1);
  });

  it('makes the model wrap up with structured Dove cards if it hits the tool limit', async () => {
    const ai = createStubAi({
      chat: (options) =>
        calls(
          toolCall(`call_${options.messages.length}`, 'list_habits', { includeArchived: false }),
        ),
      generateObject: () => doveJson({ bubble_mood: 'focused' }),
    });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Analyze my habits and suggest improvements' },
    });

    expect(result.status).toBe(200);
    expect(result.body.bubble_mood).toBe('focused');
    expect(ai.chatCalls).toHaveLength(6);
    expect(ai.objectCalls).toHaveLength(1);
  });
});

describe('POST /api/v1/ai/customer-test', () => {
  it('simulates 100 diverse personas, computes stats, and returns Dove insights', async () => {
    const ai = createStubAi({
      generateObject: (options) => {
        if (options.name.startsWith('customer_batch_')) {
          const payload = JSON.parse(String(options.messages[1].content)) as {
            personas: Array<{ id: number }>;
          };
          return {
            currency: 'ZMW',
            results: payload.personas.map((p) => {
              const bucket = (p.id - 1) % 10;
              return {
                id: p.id,
                interest: bucket < 4 ? 5 : bucket < 7 ? 3 : 1,
                wouldBuy: bucket < 4 ? 'yes' : bucket < 7 ? 'maybe' : 'no',
                maxPrice: bucket < 7 ? 120 + bucket * 10 : null,
                liked: 'Fresh local beans roasted to order.',
                objection:
                  bucket < 4
                    ? 'Delivery schedule clarity.'
                    : 'Price feels high for monthly budget.',
              };
            }),
          };
        }
        return doveJson({
          bubble_mood: 'focused',
          cards: [
            {
              type: 'dove_message',
              title: 'Solid local interest',
              body: 'Forty out of one hundred personas would buy right away.',
              items: null,
              video_query: null,
              action_label: null,
            },
            {
              type: 'insight_stat',
              title: 'Market Test Breakdown',
              body: 'Strong interest from urban coffee drinkers with price sensitivity in lower tiers.',
              items: [
                'Strength: Freshness and local sourcing appeal strongly.',
                'Pricing objection: Monthly commitment feels steep for modest incomes.',
                'Weakness: Unclear delivery frequency and bag size.',
                'Improvement: Offer a smaller bi-weekly starter bag.',
              ],
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Draft customer email', 'Adjust my pitch'],
        });
      },
    });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'ultra' },
    });

    const result = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Monthly box of Zambian specialty coffee beans roasted to order in Ndola.' },
    });

    expect(result.status).toBe(200);
    expect(result.body.personas).toHaveLength(100);
    expect(result.body.stats).toEqual({
      tested: 100,
      wouldBuy: 40,
      maybe: 30,
      wouldNot: 30,
      averageInterest: 3.2,
      currency: 'ZMW',
      typicalPrice: 150,
      priceLow: 130,
      priceHigh: 170,
    });
    expect(result.body.cards).toHaveLength(2);
    expect(result.body.simulationDepth.daysSimulated).toBe(3);
    expect(result.body.simulationDepth.day1Passes).toBe(5);
    expect(result.body.simulationDepth.day1Rounds).toHaveLength(5);
    expect(result.body.simulationDepth.days).toHaveLength(3);
    expect(ai.objectCalls).toHaveLength(5);
  });

  it('scales Market Simulation depth across Free (1d/1x), Mid (1d/2x), Plus (3d/3x), and Ultra (3d/5x)', async () => {
    const ai = createStubAi({
      generateObject: (options) => {
        if (options.name.startsWith('customer_batch_')) {
          const payload = JSON.parse(String(options.messages[1].content)) as {
            personas: Array<{ id: number }>;
          };
          return {
            currency: 'USD',
            results: payload.personas.map((p) => {
              const bucket = (p.id - 1) % 10;
              return {
                id: p.id,
                interest: bucket < 4 ? 4 : bucket < 8 ? 3 : 1,
                wouldBuy: bucket < 4 ? 'yes' : bucket < 8 ? 'maybe' : 'no',
                maxPrice: bucket < 8 ? 20 : null,
                liked: 'Convenient daily nutrition.',
                objection: bucket < 4 ? 'Delivery schedule clarity.' : 'Monthly price feels steep.',
              };
            }),
          };
        }
        return doveJson();
      },
    });
    const { app } = await createTestApp({
      ai,
      aiLimits: { perMinute: 50, perDay: 50, simulationPerDay: 20 },
    });

    const checkDepth = async (
      tier: 'free' | 'mid' | 'plus' | 'ultra',
      primaryMode: 'business' | 'coach',
    ) => {
      const { token } = await registerTestUser(app, {
        email: `sim-depth-${tier}-${Date.now()}@example.com`,
        primaryMode,
      });
      if (tier !== 'free') {
        await request(app, '/api/v1/subscriptions/select', {
          method: 'POST',
          token,
          body: { tier },
        });
      }
      const res = await request(app, '/api/v1/ai/customer-test', {
        method: 'POST',
        token,
        body: { pitch: `Cold-pressed green juice subscription (${tier})` },
      });
      expect(res.status).toBe(200);
      return res.body.simulationDepth;
    };

    const freeDepth = await checkDepth('free', 'business');
    expect(freeDepth.daysSimulated).toBe(1);
    expect(freeDepth.day1Passes).toBe(1);
    expect(freeDepth.day1Rounds).toHaveLength(1);
    expect(freeDepth.days).toHaveLength(1);
    expect(freeDepth.day3RetentionPct).toBeNull();

    const midDepth = await checkDepth('mid', 'business');
    expect(midDepth.daysSimulated).toBe(1);
    expect(midDepth.day1Passes).toBe(2);
    expect(midDepth.day1Rounds).toHaveLength(2);
    expect(midDepth.days).toHaveLength(1);

    const plusDepth = await checkDepth('plus', 'coach');
    expect(plusDepth.daysSimulated).toBe(3);
    expect(plusDepth.day1Passes).toBe(3);
    expect(plusDepth.day1Rounds).toHaveLength(3);
    expect(plusDepth.days).toHaveLength(3);
    expect(plusDepth.isPremiumMultiDay).toBe(true);
    expect(plusDepth.day3RetentionPct).toBeTypeOf('number');

    const ultraDepth = await checkDepth('ultra', 'coach');
    expect(ultraDepth.daysSimulated).toBe(3);
    expect(ultraDepth.day1Passes).toBe(5);
    expect(ultraDepth.day1Rounds).toHaveLength(5);
    expect(ultraDepth.days).toHaveLength(3);
    expect(ultraDepth.isPremiumMultiDay).toBe(true);
    expect(ultraDepth.day3RetentionPct).toBeTypeOf('number');
  });

  it('enforces its own daily simulation limit separate from chat', async () => {
    const ai = createStubAi({
      chat: [saysDove()],
      generateObject: (options) => {
        if (options.name.startsWith('customer_batch_')) {
          const payload = JSON.parse(String(options.messages[1].content)) as {
            personas: Array<{ id: number }>;
          };
          return {
            currency: 'USD',
            results: payload.personas.map((p) => ({
              id: p.id,
              interest: 4,
              wouldBuy: 'yes',
              maxPrice: 25,
              liked: 'Useful idea.',
              objection: 'Needs trial option.',
            })),
          };
        }
        return doveJson();
      },
    });
    const { app } = await createTestApp({
      ai,
      aiLimits: { perMinute: 50, perDay: 50, simulationPerDay: 1 },
    });
    const { token } = await registerTestUser(app);
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'ultra' },
    });

    const first = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'A weekly fresh fruit basket delivered to Copperbelt offices.' },
    });
    expect(first.status).toBe(200);

    const second = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Another product idea to test right now.' },
    });
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('AI_DAILY_LIMIT');

    // Regular chat still has its own daily budget.
    const chat = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Hello Dove' },
    });
    expect(chat.status).toBe(200);
  });
});

describe('AI rate limits', () => {
  it('limits requests per minute and returns Retry-After', async () => {
    const ai = createStubAi({ generateObject: () => ({ notes: null, habits: [] }) });
    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 2, perDay: 100 } });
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
    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 100, perDay: 1 } });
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

  it('does not count the free status check', async () => {
    const ai = createStubAi();
    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 1, perDay: 100 } });
    const { token } = await registerTestUser(app);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await request(app, '/api/v1/ai/status', { token })).status).toBe(200);
    }
  });
});

describe('Conversational in-chat 100-person market test', () => {
  it('asks what product to sell first, then automatically simulates 100 artificial people in chat', async () => {
    const ai = createStubAi({
      chat: [
        // Turn 1: user asks about starting a business and deciding what to sell -> Dove asks for the product
        saysDove({
          bubble_mood: 'focused',
          cards: [
            {
              type: 'dove_message',
              title: 'What would you like to sell?',
              body: 'Tell me the exact product and target price you are considering so I can test demand with 100 simulated buyers.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Handmade soy candles', 'Roasted coffee bags'],
        }),
        // Turn 2: user specifies a product -> Dove triggers run_market_test automatically
        calls(
          toolCall('mkt-1', 'run_market_test', {
            productPitch: 'Handmade lavender soy candles for $18 each',
            catalog: null,
          }),
        ),
        // Turn 2 follow-up: Dove summarizes the 100-person simulation stats
        saysDove({
          bubble_mood: 'focused',
          cards: [
            {
              type: 'dove_message',
              title: '100-Person Market Results',
              body: 'Out of 100 simulated people, 52 are likely to buy, 28 are maybe, and 20 would not buy.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Lower the price', 'Test another product'],
        }),
      ],
      generateObject: (options) => {
        if (options.name.startsWith('customer_batch_')) {
          const payload = JSON.parse(String(options.messages[1].content)) as {
            personas: Array<{ id: number }>;
          };
          return {
            currency: 'USD',
            results: payload.personas.map((p, idx) => ({
              id: p.id,
              interest: idx % 5 === 0 ? 2 : idx % 3 === 0 ? 3 : 5,
              wouldBuy: idx % 5 === 0 ? 'no' : idx % 3 === 0 ? 'maybe' : 'yes',
              maxPrice: idx % 5 === 0 ? 10 : 18,
              liked: 'Natural lavender scent and gift appeal.',
              objection:
                idx % 5 === 0
                  ? '$18 feels steep for an everyday candle.'
                  : 'Would want free local delivery.',
            })),
          };
        }
        throw new Error(`Unexpected generateObject call: ${options.name}`);
      },
    });

    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 50, perDay: 100 } });
    const { token } = await registerTestUser(app);
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });

    const turn1 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'I want to start a business and decide what to sell.' },
    });
    expect(turn1.status).toBe(200);
    expect(turn1.body.marketTest).toBeUndefined();
    expect(turn1.body.cards[0].title).toBe('What would you like to sell?');

    const turn2 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: {
        message: 'I want to sell handmade lavender soy candles for $18 each.',
        history: turn1.body.history,
      },
    });
    expect(turn2.status).toBe(200);
    expect(turn2.body.actions[0].tool).toBe('run_market_test');
    expect(turn2.body.marketTest).toBeDefined();
    expect(turn2.body.marketTest.stats.tested).toBe(100);
    expect(turn2.body.marketTest.stats.wouldBuy).toBe(52);
    expect(turn2.body.marketTest.stats.maybe).toBe(28);
    expect(turn2.body.marketTest.stats.wouldNot).toBe(20);
    expect(turn2.body.marketTest.topPositiveFeedback.length).toBeGreaterThan(0);
    expect(turn2.body.marketTest.topReasonsNotToBuy.length).toBeGreaterThan(0);
    expect(turn2.body.marketTest.personas).toHaveLength(100);
  });
});
