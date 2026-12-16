import { describe, expect, it } from 'vitest';
import {
  createAiCache,
  createCostTracker,
  estimateCallMicroUsd,
  matchOnboardingTemplate,
} from '../src/integrations/ai/cost-control.js';
import { generateDreamSchedule } from '../src/integrations/ai/onboarding.js';
import { createRoutedAiClient, type RoutedSlot } from '../src/integrations/ai/router.js';
import type {
  AiClient,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
} from '../src/integrations/ai/types.js';
import { AppError } from '../src/lib/errors.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

function doveJson() {
  return {
    bubble_mood: 'encouraging' as const,
    cards: [
      {
        type: 'dove_message' as const,
        title: 'Keep going',
        body: 'You are building real consistency.',
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: ['View habits', 'Next step'],
  };
}

function saysDove(): ChatResult {
  return {
    message: {
      role: 'assistant',
      content: JSON.stringify(doveJson()),
      toolCalls: [],
    },
    usage: { promptTokens: 120, completionTokens: 40, totalTokens: 160 },
  };
}

function createStubAi(
  script: {
    chat?: ChatResult[];
    generateObject?: (options: GenerateObjectOptions<unknown>) => unknown;
  } = {},
) {
  const chatCalls: ChatOptions[] = [];
  const objectCalls: Array<GenerateObjectOptions<unknown>> = [];
  const queue = [...(script.chat ?? [])];

  const client: AiClient & {
    chatCalls: ChatOptions[];
    objectCalls: Array<GenerateObjectOptions<unknown>>;
  } = {
    model: 'stub-model',
    chatCalls,
    objectCalls,
    async chat(options) {
      chatCalls.push(options);
      const next = queue.shift();
      if (!next) throw new Error('Unexpected chat call');
      return next;
    },
    async generateObject<T>(options: GenerateObjectOptions<T>): Promise<T> {
      objectCalls.push(options as GenerateObjectOptions<unknown>);
      if (script.generateObject) {
        return script.generateObject(options as GenerateObjectOptions<unknown>) as T;
      }
      throw new Error('Unexpected generateObject call');
    },
  };

  return client;
}

function okChat(content: string): ChatResult {
  return { message: { role: 'assistant', content, toolCalls: [] }, usage: null };
}

function fakeSlotClient(model: string, onChat: () => Promise<ChatResult>): AiClient {
  return {
    model,
    chat: onChat,
    async generateObject() {
      throw new Error('not used');
    },
  };
}

describe('AI Cost-Control Suite', () => {
  it(
    'handles simple greetings, habit lists, and check-offs locally at $0 AI cost',
    { timeout: 60_000 },
    async () => {
      const ai = createStubAi({ chat: [saysDove()] });
      const { app } = await createTestApp({ ai });
      const { token } = await registerTestUser(app);
      await createTestHabit(app, token, { name: 'Read 20 pages' });

      const greet = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: 'Hi Dove!' },
      });
      expect(greet.status).toBe(200);
      expect(greet.body.cards[0].body).toContain('What is on your mind?');
      expect(greet.body.actions).toEqual([]);
      expect(greet.body.response_plan.mode).toBe('conversational');

      const list = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: 'List my habits' },
      });
      expect(list.status).toBe(200);
      expect(list.body.cards.some((c: { type: string }) => c.type === 'task_checklist')).toBe(true);

      const mark = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: 'Mark Read 20 pages done' },
      });
      expect(mark.status).toBe(200);
      expect(mark.body.actions[1].tool).toBe('log_checkin');

      const undo = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: 'Undo Read 20 pages' },
      });
      expect(undo.status).toBe(200);
      expect(undo.body.actions[1].tool).toBe('undo_checkin');

      // Zero paid AI provider calls were made for any of those 4 turns.
      expect(ai.chatCalls).toHaveLength(0);
      expect(ai.objectCalls).toHaveLength(0);
    },
  );

  it('caches habit parsing, goal suggestions, and check-in digests in SQLite', async () => {
    const ai = createStubAi({
      chat: [saysDove(), saysDove()],
      generateObject: (options) => {
        if (options.name === 'parsed_habits') {
          return {
            habits: [
              {
                name: 'Run 2km',
                description: null,
                icon: null,
                color: null,
                schedule: { type: 'daily' },
                reason: null,
              },
            ],
            notes: null,
          };
        }
        return {
          suggestions: [
            {
              name: 'Lights out at 10pm',
              description: null,
              icon: null,
              color: null,
              schedule: { type: 'daily' },
              reason: 'Rest.',
            },
          ],
        };
      },
    });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    // 1. Parse cache hit
    const p1 = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'Run 2km every day' },
    });
    const p2 = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: '  run 2km every day  ' },
    });
    expect(p1.status).toBe(200);
    expect(p2.status).toBe(200);
    expect(p2.body).toEqual(p1.body);
    expect(ai.objectCalls).toHaveLength(1);

    // 2. Suggestions cache hit
    const s1 = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'Sleep better', count: 1 },
    });
    const s2 = await request(app, '/api/v1/ai/habits/suggestions', {
      method: 'POST',
      token,
      body: { goal: 'sleep better', count: 1 },
    });
    expect(s1.status).toBe(200);
    expect(s2.status).toBe(200);
    expect(ai.objectCalls).toHaveLength(2);

    // 3. Check-in digest cache invalidates automatically when habits change
    const c1 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Check in', intent: 'check_in' },
    });
    const c2 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Check in', intent: 'check_in' },
    });
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);
    expect(ai.chatCalls).toHaveLength(1);

    // Creating a habit changes 14-day stats, so the next check-in refreshes.
    await createTestHabit(app, token, { name: 'Stretch' });
    const c3 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Check in', intent: 'check_in' },
    });
    expect(c3.status).toBe(200);
    expect(ai.chatCalls).toHaveLength(2);
  });

  it('caches identical 100-customer Market Test pitches for 24h', { timeout: 60_000 }, async () => {
    const ai = createStubAi({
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
              maxPrice: 20,
              liked: 'Great value.',
              objection: 'Want free trial.',
            })),
          };
        }
        return doveJson();
      },
    });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'ultra' },
    });

    const r1 = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic tea subscription delivered monthly in Ndola.' },
    });
    const r2 = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic tea subscription delivered monthly in Ndola.' },
    });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r2.body.stats).toEqual(r1.body.stats);
    expect(ai.objectCalls).toHaveLength(5);
  });

  it('locks Free tier away from flagship models and auto-downgrades on monthly budget cap', async () => {
    let budgetHit = false;
    const calls: string[] = [];

    const slots: RoutedSlot[] = [
      {
        slot: 1,
        name: 'cheap-low',
        complexity: 'low',
        model: 'gpt-4o-mini',
        client: fakeSlotClient('gpt-4o-mini', async () => {
          calls.push('cheap-low');
          return okChat('from-low');
        }),
      },
      {
        slot: 5,
        name: 'cheap-med',
        complexity: 'medium',
        model: 'deepseek-flash',
        client: fakeSlotClient('deepseek-flash', async () => {
          calls.push('cheap-med');
          throw new AppError(502, 'AI_RATE_LIMITED', 'Rate limited');
        }),
      },
      {
        slot: 10,
        name: 'expensive-high',
        complexity: 'high',
        model: 'claude-sonnet-5.5',
        client: fakeSlotClient('claude-sonnet-5.5', async () => {
          calls.push('expensive-high');
          return okChat('from-high');
        }),
      },
    ];

    const router = createRoutedAiClient(slots, {
      isBudgetDowngraded: () => budgetHit,
    });

    // Free user on high complexity AND even deep thinkingMode NEVER touches expensive-high!
    await router.chat({
      messages: [{ role: 'user', content: 'Build my business strategy' }],
      meta: { task: 'dove_chat', complexity: 'high', thinkingMode: 'deep', tier: 'free' },
    });
    expect(calls).toEqual(['cheap-med', 'cheap-low']);

    // Ultra user normally goes straight to expensive-high
    calls.length = 0;
    await router.chat({
      messages: [{ role: 'user', content: 'Build my business strategy' }],
      meta: { task: 'dove_chat', complexity: 'high', tier: 'ultra' },
    });
    expect(calls).toEqual(['expensive-high']);

    // Once monthly budget cap is reached, even Ultra auto-downgrades away from expensive-high
    budgetHit = true;
    calls.length = 0;
    await router.chat({
      messages: [{ role: 'user', content: 'Build my business strategy' }],
      meta: { task: 'dove_chat', complexity: 'high', tier: 'ultra' },
    });
    expect(calls).toEqual(['cheap-low']);
  });

  it(
    'tracks token usage, enforces daily token caps, and switches onboarding to templates at monthly USD cap',
    { timeout: 90_000 },
    async () => {
      const { db } = await createTestApp({ ai: null });
      const tracker = createCostTracker(db, {
        monthlyBudgetUsd: 1,
        userDailyTokenLimit: 1000,
      });

      expect(estimateCallMicroUsd('openai/gpt-4o-mini', 1000, 500)).toBe(450);
      expect(await tracker.isMonthlyBudgetDowngraded()).toBe(false);

      const { app, db: userDb } = await createTestApp({ ai: null });
      const { user } = await registerTestUser(app);
      const userTracker = createCostTracker(userDb, {
        monthlyBudgetUsd: 1,
        userDailyTokenLimit: 1000,
      });
      await userTracker.recordUsage({
        userId: user.id,
        task: 'dove_chat',
        model: 'openai/gpt-4o-mini',
        slotName: 'openrouter-fast',
        promptTokens: 700,
        completionTokens: 300,
      });
      await expect(userTracker.assertUserWithinTokenBudget(user.id, 'free')).rejects.toThrow(
        /Daily token allowance/,
      );
      await expect(
        userTracker.assertUserWithinTokenBudget(user.id, 'plus'),
      ).resolves.toBeUndefined();

      // Push monthly spend over $1.00 on `db`
      await tracker.recordUsage({
        userId: null,
        task: 'customer_test_summary',
        model: 'anthropic/claude-sonnet-5.5',
        slotName: 'openrouter-flagship',
        promptTokens: 200_000,
        completionTokens: 50_000,
      });
      expect(await tracker.isMonthlyBudgetDowngraded()).toBe(true);

      // When monthly budget is downgraded, onboarding uses curated templates without calling AI
      const ai = createStubAi();
      const schedule = await generateDreamSchedule({
        ai,
        profile: {
          firstName: 'Mwila',
          gender: 'Female',
          age: 26,
          educationLevel: 'University',
          interestedSkills: ['Software Engineering', 'Marketing'],
          dreamsText: 'Launch my own web app business this year.',
        },
        maxActivities: 3,
        tier: 'plus',
        isBudgetDowngraded: true,
      });
      expect(schedule.generatedBy).toBe('fallback');
      expect(schedule.activities).toHaveLength(3);
      expect(ai.objectCalls).toHaveLength(0);

      // Quick sanity check on template matching & cache TTL expiry
      const tpl = matchOnboardingTemplate(
        {
          firstName: 'A',
          educationLevel: 'College',
          interestedSkills: ['Fitness'],
          dreamsText: 'Run a marathon',
        },
        3,
      );
      expect(tpl.activities[0].name.toLowerCase()).toContain('strength');
      expect(tpl.activities[0].description).toMatch(/\d+x\d+/);

      const cache = createAiCache(db);
      await cache.set('ns', 'expired', { ok: true }, -1000);
      expect(await cache.get('ns', 'expired')).toBeNull();
    },
  );

  it('reports live savings, local $0 hits, and thinkingMode routing on GET /api/v1/ai/usage', async () => {
    const ai = createStubAi({ chat: [saysDove()] });
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app);

    const localTurn = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Hey Dove!', thinkingMode: 'auto' },
    });
    expect(localTurn.status).toBe(200);
    expect(localTurn.body.routing).toMatchObject({
      thinkingMode: 'auto',
      localZeroCost: true,
      model: 'local',
    });

    // Pure code social replies intentionally write no AI usage rows. Keep the
    // existing local-tool usage accounting covered separately, without claiming
    // that offline browser replies can be measured by server usage logs.
    const beforeTool = await request(app, '/api/v1/ai/usage', { token });
    expect(beforeTool.body.localZeroCostHits).toBe(0);
    const toolTurn = await request(app, '/api/v1/ai/chat', { method: 'POST', token, body: { message: 'List my habits' } });
    expect(toolTurn.status).toBe(200);
    const usage = await request(app, '/api/v1/ai/usage', { token });
    expect(usage.status).toBe(200);
    expect(usage.body).toMatchObject({
      localZeroCostHits: 1,
      budgetStatus: 'healthy',
    });
  });
});
