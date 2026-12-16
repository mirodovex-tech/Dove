import { describe, expect, it } from 'vitest';
import { createAssistantTools } from '../src/integrations/ai/tools.js';
import type {
  AiClient,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
} from '../src/integrations/ai/types.js';
import { todayInTimezone } from '../src/lib/dates.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

function createCapturingAi(): AiClient & { chatCalls: ChatOptions[] } {
  const chatCalls: ChatOptions[] = [];
  return {
    model: 'stub-flagship',
    chatCalls,
    async chat(options: ChatOptions): Promise<ChatResult> {
      chatCalls.push(options);
      return {
        message: {
          role: 'assistant',
          content: JSON.stringify({
            bubble_mood: 'focused',
            cards: [
              {
                type: 'dove_message',
                title: 'Executive Readout',
                body: 'Your routine is active and tracked.',
                items: null,
                video_query: null,
                action_label: null,
              },
            ],
            quick_replies: ['Consistency score', 'Complete all today'],
          }),
          toolCalls: [],
        },
        usage: { promptTokens: 100, completionTokens: 40, totalTokens: 140 },
      };
    },
    async generateObject<T>(_options: GenerateObjectOptions<T>): Promise<T> {
      throw new Error('Unexpected generateObject');
    },
  };
}

describe('Dove AI Potency & New Tools', () => {
  it('resolves "consistency score" and "complete all today" locally at $0 AI cost', async () => {
    const ai = createCapturingAi();
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app, { email: 'potency@example.com' });

    await createTestHabit(app, token, { name: 'Deep Work' });
    await createTestHabit(app, token, { name: 'Evening Walk' });

    const scoreRes = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'consistency score', history: [] },
    });
    expect(scoreRes.status).toBe(200);
    const scoreBody = scoreRes.body as {
      cards: Array<{ type: string; title: string; items: string[] | null }>;
      actions: Array<{ tool: string }>;
    };
    expect(scoreBody.actions[0]?.tool).toBe('get_consistency_report');
    expect(scoreBody.cards.some((c) => c.type === 'insight_stat')).toBe(true);
    expect(ai.chatCalls.length).toBe(0);

    const batchRes = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'complete all today', history: [] },
    });
    expect(batchRes.status).toBe(200);
    const batchBody = batchRes.body as {
      bubble_mood: string;
      actions: Array<{ tool: string }>;
    };
    expect(batchBody.bubble_mood).toBe('celebratory');
    expect(batchBody.actions[0]?.tool).toBe('batch_checkin');
    expect(ai.chatCalls.length).toBe(0);
  });

  it('injects executive snapshot context and exposes new tools to the AI model', async () => {
    const ai = createCapturingAi();
    const { app } = await createTestApp({ ai });
    const { token } = await registerTestUser(app, { email: 'exec-ctx@example.com' });

    await createTestHabit(app, token, { name: 'Zone 2 Run', startTime: '07:00' });

    const res = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Optimize my afternoon schedule around my workouts', history: [] },
    });
    expect(res.status).toBe(200);
    expect(ai.chatCalls.length).toBe(1);

    const call = ai.chatCalls[0];
    const systemPrompt = call.messages[0]?.content ?? '';
    expect(systemPrompt).toContain('7d consistency=');
    expect(systemPrompt).toContain('today=');

    const toolNames = (call.tools ?? []).map((t) => t.function.name);
    expect(toolNames).toContain('get_consistency_report');
    expect(toolNames).toContain('batch_checkin');
    expect(toolNames).toContain('suggest_free_slot');
    expect(toolNames).toContain('get_habit_history');
  });

  it('executes suggest_free_slot and get_habit_history accurately', async () => {
    const { app, db } = await createTestApp();
    const { token, user } = await registerTestUser(app, { email: 'slots@example.com' });
    const today = todayInTimezone('UTC');

    const habit = await createTestHabit(app, token, {
      name: 'Morning Run',
      startTime: '07:00',
      durationMinutes: 60,
    });

    await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: { status: 'completed', note: 'Felt fast' },
    });

    const tools = createAssistantTools(db, {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarId: null,
      bodyWeightKg: null,
      heightCm: null,
      timezone: 'UTC',
      weekStartsOn: 1,
      subscriptionTier: 'free',
      primaryMode: 'coach',
      useCases: [],
      tierAllocationReason: null,
      onboardingCompleted: false,
      wakeTime: '06:30',
      sleepTime: '22:30',
      workHoursJson: [],
      calendarIcsUrl: null,
      vacationStart: null,
      vacationEnd: null,
      calendarFeedToken: 'test-feed-token',
      createdAt: new Date().toISOString(),
    });

    const freeSlots = await tools.execute('suggest_free_slot', {
      date: today,
      durationMinutes: 45,
    });
    const slotData = freeSlots.data as { openSlots: Array<{ startTime: string; endTime: string }> };
    expect(slotData.openSlots.length).toBeGreaterThan(0);

    const history = await tools.execute('get_habit_history', {
      habitIdOrName: 'Morning Run',
      limit: 10,
    });
    const historyData = history.data as { recentCheckins: Array<{ note: string | null }> };
    expect(historyData.recentCheckins.length).toBe(1);
    expect(historyData.recentCheckins[0]?.note).toBe('Felt fast');
  });
});
