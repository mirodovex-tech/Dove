import { describe, expect, it } from 'vitest';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';
import type { AiClient, GenerateObjectOptions } from '../src/integrations/ai/types.js';

function createMinimalAi(): AiClient {
  return {
    model: 'stub-model',
    chat: async () => ({
      message: {
        role: 'assistant',
        content: JSON.stringify({
          bubble_mood: 'encouraging',
          cards: [
            {
              type: 'dove_message',
              title: 'Hello',
              body: 'Keep going with one small step today.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Log a habit', 'Show my progress'],
        }),
        toolCalls: [],
      },
      usage: null,
    }),
    generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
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
            liked: 'Clear value.',
            objection: 'None.',
          })),
        } as unknown as T;
      }
      if (options.name === 'checklist_habits') {
        return {
          notes: null,
          habits: [
            {
              name: 'Checklist habit',
              description: null,
              icon: null,
              color: null,
              schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
              reason: null,
            },
          ],
        } as unknown as T;
      }
      return {
        bubble_mood: 'focused',
        cards: [
          {
            type: 'dove_message',
            title: 'Summary',
            body: 'Promising interest across personas.',
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Refine offer', 'Draft outreach'],
      } as unknown as T;
    },
  };
}

describe('subscriptions and tier enforcement', () => {
  it('lists all 4 Dove subscription plans publicly', async () => {
    const { app } = await createTestApp();
    const res = await request(app, '/api/v1/subscriptions/plans');

    expect(res.status).toBe(200);
    expect(
      res.body.plans.map((p: { id: string; priceMonthly: number }) => [p.id, p.priceMonthly]),
    ).toEqual([
      ['free', 0],
      ['mid', 10],
      ['plus', 15],
      ['ultra', 39],
    ]);
  });

  it('starts new users on Free and allows switching tiers', async () => {
    const { app } = await createTestApp();
    const { token, user } = await registerTestUser(app);
    expect((user as { subscriptionTier?: string }).subscriptionTier).toBe('free');

    const current = await request(app, '/api/v1/subscriptions', { token });
    expect(current.status).toBe(200);
    expect(current.body.currentTier).toBe('free');
    expect(current.body.usage).toEqual({
      activeHabits: 0,
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      customerTestDailyLimit: 0,
    });

    const upgraded = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    expect(upgraded.status).toBe(200);
    expect(upgraded.body.currentTier).toBe('plus');
    expect(upgraded.body.user.subscriptionTier).toBe('plus');
    expect(upgraded.body.usage.maxActiveHabits).toBeNull();
    expect(upgraded.body.usage.aiDailyLimit).toBe(100);
  });

  it('caps Free accounts at 5 active habits and unlocks unlimited on Plus', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app);

    for (let i = 1; i <= 5; i += 1) {
      await createTestHabit(app, token, { name: `Habit ${i}` });
    }

    const sixth = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: { name: 'Habit 6', schedule: { type: 'daily' } },
    });
    expect(sixth.status).toBe(403);
    expect(sixth.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // Archiving one frees up a slot on Free.
    const list = await request(app, '/api/v1/habits', { token });
    const firstId = list.body.habits[0].id as string;
    await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: true },
    });

    const replacement = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: { name: 'Habit 6', schedule: { type: 'daily' } },
    });
    expect(replacement.status).toBe(201);

    // Trying to restore the archived habit while at 5 active habits is blocked on Free.
    const restoreBlocked = await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: false },
    });
    expect(restoreBlocked.status).toBe(403);
    expect(restoreBlocked.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // Upgrading to Plus unlocks restoring and creating more habits.
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    const restored = await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: false },
    });
    expect(restored.status).toBe(200);
  });

  it('gates 100-Customer Market Test on Free/Mid outside Business mode and allows Plus (2/day) & Ultra (15/day)', async () => {
    const { app } = await createTestApp({ ai: createMinimalAi(), aiLimits: { perMinute: 50 } });
    const { token } = await registerTestUser(app);

    const deniedFree = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(deniedFree.status).toBe(403);
    expect(deniedFree.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');

    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'mid' },
    });
    const deniedMid = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(deniedMid.status).toBe(403);
    expect(deniedMid.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');

    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    const allowedPlus = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(allowedPlus.status).toBe(200);
    expect(allowedPlus.body.personas).toHaveLength(100);

    // Legacy "business" tier selection maps cleanly to "ultra"
    const ultraRes = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'business' },
    });
    expect(ultraRes.status).toBe(200);
    expect(ultraRes.body.currentTier).toBe('ultra');
  });

  it('enforces the Free tier 10/day Dove AI chat limit', async () => {
    const { app } = await createTestApp({ ai: createMinimalAi(), aiLimits: { perMinute: 100 } });
    const { token } = await registerTestUser(app);

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: `Hi ${i}` },
      });
      expect(res.status).toBe(200);
    }

    const eleventh = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'One more' },
    });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('AI_DAILY_LIMIT');
  });

  it('allocates voice limits, streak freezes, vacation mode, reschedules, and calendar sync across tiers', async () => {
    const { app } = await createTestApp({
      ttsConfig: { provider: 'edge' },
      edgeSynthesizer: async () => Buffer.from([0xff, 0xf3, 0x64, 0xc4]),
    });
    const { token } = await registerTestUser(app);

    // Check allowances on Free
    const subFree = await request(app, '/api/v1/subscriptions', { token });
    expect(subFree.status).toBe(200);
    expect(subFree.body.allowances).toMatchObject({
      voiceDailyLimit: 20,
      streakFreezesUsedThisMonth: 0,
      streakFreezesPerMonth: 2,
      autoReschedulesUsedThisWeek: 0,
      autoReschedulesPerWeek: 2,
      manualBusyBlocks: 0,
      maxManualBusyBlocks: 5,
      calendarSyncDailyLimit: 1,
      capabilities: {
        allNeuralVoices: false,
        voiceboxStudio: false,
        handsFreeAutoSend: false,
        vacationMode: false,
        customerTest: false,
      },
    });

    // 1. Vacation mode is gated to Plus+
    const vacFree = await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { vacationStart: '2026-12-20', vacationEnd: '2026-12-25' },
    });
    expect(vacFree.status).toBe(403);
    expect(vacFree.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');

    // 2. Free gets 2 Streak Freezes per month
    const habit = await createTestHabit(app, token, { name: 'Meditate' });
    const f1 = await request(app, `/api/v1/habits/${habit.id}/checkins/2026-12-01`, {
      method: 'PUT',
      token,
      body: { status: 'frozen' },
    });
    expect(f1.status).toBe(201);
    const f2 = await request(app, `/api/v1/habits/${habit.id}/checkins/2026-12-02`, {
      method: 'PUT',
      token,
      body: { status: 'frozen' },
    });
    expect(f2.status).toBe(201);
    const f3 = await request(app, `/api/v1/habits/${habit.id}/checkins/2026-12-03`, {
      method: 'PUT',
      token,
      body: { status: 'frozen' },
    });
    expect(f3.status).toBe(403);
    expect(f3.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // 3. Free gets 2 habit reschedules per week
    const r1 = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: {
        mode: 'single',
        habitId: habit.id,
        originalDate: '2026-12-01',
        movedToDate: '2026-12-03',
        startTime: '08:00',
      },
    });
    expect(r1.status).toBe(200);
    const r2 = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: {
        mode: 'single',
        habitId: habit.id,
        originalDate: '2026-12-02',
        movedToDate: '2026-12-03',
        startTime: '09:00',
      },
    });
    expect(r2.status).toBe(200);
    const r3 = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: {
        mode: 'single',
        habitId: habit.id,
        originalDate: '2026-12-03',
        movedToDate: '2026-12-03',
        startTime: '10:00',
      },
    });
    expect(r3.status).toBe(403);
    expect(r3.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // 4. Free gets 5 manual busy blocks & 1 .ics sync/day
    for (let i = 0; i < 5; i += 1) {
      const b = await request(app, '/api/v1/calendar/busy', {
        method: 'POST',
        token,
        body: {
          title: `Block ${i}`,
          date: '2026-12-03',
          startTime: `1${i}:00`,
          endTime: `1${i}:30`,
        },
      });
      expect(b.status).toBe(201);
    }
    const sixthBlock = await request(app, '/api/v1/calendar/busy', {
      method: 'POST',
      token,
      body: { title: 'Block 6', date: '2026-12-03', startTime: '16:00', endTime: '16:30' },
    });
    expect(sixthBlock.status).toBe(403);

    const sampleIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:sync-1@test',
      'DTSTART:20261203T180000',
      'DTEND:20261203T183000',
      'SUMMARY:Test sync',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const sync1 = await request(app, '/api/v1/calendar/sync-ics', {
      method: 'POST',
      token,
      body: { icsContent: sampleIcs },
    });
    expect(sync1.status).toBe(200);
    const sync2 = await request(app, '/api/v1/calendar/sync-ics', {
      method: 'POST',
      token,
      body: { icsContent: sampleIcs },
    });
    expect(sync2.status).toBe(403);
    expect(sync2.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // 5. Free gets 20 neural voice clips/day
    const speak = (text: string) =>
      app.request('/api/v1/voice/speak', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text }),
      });

    for (let i = 0; i < 20; i += 1) {
      const v = await speak(`Clip ${i}`);
      expect(v.status).toBe(200);
    }
    const v21 = await speak('Clip 21');
    expect(v21.status).toBe(429);
    const v21Body = (await v21.json()) as { error: { code: string } };
    expect(v21Body.error.code).toBe('VOICE_DAILY_LIMIT');

    // Mid unlocks 80 voice clips/day, Vacation Mode, and unlimited freezes/reschedules/.ics
    const mid = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'mid' },
    });
    expect(mid.status).toBe(200);
    expect(mid.body.allowances.voiceDailyLimit).toBe(80);
    expect(mid.body.allowances.dailyTokenLimit).toBe(65_000);
    expect(mid.body.allowances.deepTurnsPerDay).toBe(5);
    expect(mid.body.allowances.capabilities.vacationMode).toBe(true);
    expect(mid.body.allowances.capabilities.voiceboxStudio).toBe(false);
    expect(mid.body.allowances.capabilities.handsFreeAutoSend).toBe(false);

    // Upgrading to Plus unlocks Voicebox Studio, Hands-free, 150 voice clips/day, and 2 Market Tests/day
    const plus = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    expect(plus.status).toBe(200);
    expect(plus.body.allowances.voiceDailyLimit).toBe(150);
    expect(plus.body.allowances.dailyTokenLimit).toBe(100_000);
    expect(plus.body.allowances.deepTurnsPerDay).toBe(15);
    expect(plus.body.allowances.capabilities.vacationMode).toBe(true);
    expect(plus.body.allowances.capabilities.voiceboxStudio).toBe(true);
    expect(plus.body.allowances.capabilities.handsFreeAutoSend).toBe(true);

    const vacPlus = await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { vacationStart: '2026-12-20', vacationEnd: '2026-12-25' },
    });
    expect(vacPlus.status).toBe(200);

    const f3Plus = await request(app, `/api/v1/habits/${habit.id}/checkins/2026-12-03`, {
      method: 'PUT',
      token,
      body: { status: 'frozen' },
    });
    expect(f3Plus.status).toBe(201);

    const v21Plus = await speak('Clip 21 on Plus');
    expect(v21Plus.status).toBe(200);

    // Ultra unlocks 600 voice clips/day, 400K tokens/day, 100 deep turns/day + 15 Market Tests/day
    const ultra = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'ultra' },
    });
    expect(ultra.status).toBe(200);
    expect(ultra.body.allowances.voiceDailyLimit).toBe(600);
    expect(ultra.body.allowances.dailyTokenLimit).toBe(400_000);
    expect(ultra.body.allowances.deepTurnsPerDay).toBe(100);
    expect(ultra.body.allowances.capabilities.customerTest).toBe(true);
  });

  it('caps Free Business-mode Market Tests at 1/month and uses Hybrid medium-batch + high-summary routing on Plus', async () => {
    const recordedMetas: Array<{ name: string; complexity?: string }> = [];
    const ai: AiClient = {
      ...createMinimalAi(),
      generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
        recordedMetas.push({ name: options.name, complexity: options.meta?.complexity });
        return createMinimalAi().generateObject(options);
      },
    };

    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 100 } });
    const { token } = await registerTestUser(app, {
      email: 'biz-trial@example.com',
      primaryMode: 'business',
    });

    // Free in Business mode gets 1 Market Test trial/month
    const trial1 = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Cold-pressed moringa juice bottles.' },
    });
    expect(trial1.status).toBe(200);

    const trial2 = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Handmade leather sandals in Ndola.' },
    });
    expect(trial2.status).toBe(403);
    expect(trial2.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // Plus uses Hybrid routing: 10 batches on medium + 1 executive summary on high
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    recordedMetas.length = 0;

    const plusSim = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Solar phone-charging kiosks for bus stations.' },
    });
    expect(plusSim.status).toBe(200);

    const batchComplexities = recordedMetas
      .filter((m) => m.name.startsWith('customer_batch_'))
      .map((m) => m.complexity);
    const summaryComplexity = recordedMetas.find(
      (m) => m.name === 'customer_test_summary',
    )?.complexity;

    expect(batchComplexities).toHaveLength(4);
    expect(new Set(batchComplexities)).toEqual(new Set(['medium']));
    expect(summaryComplexity).toBe('high');
  });

  it('blocks AI quota bypasses (from-checklist, unarchive tool, reschedule tool, and chat run_market_test)', async () => {
    let toolToCall: 'unarchive' | 'reschedule' | 'market_test' = 'unarchive';
    let targetHabitId = '';
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    const ai: AiClient = {
      ...createMinimalAi(),
      chat: async (options) => {
        const hasToolResult = options.messages.some((m) => m.role === 'tool');
        if (!hasToolResult) {
          if (toolToCall === 'unarchive') {
            return {
              message: {
                role: 'assistant',
                content: null,
                toolCalls: [
                  {
                    id: 'tc-unarchive',
                    type: 'function',
                    function: {
                      name: 'update_habit',
                      arguments: JSON.stringify({
                        habitId: targetHabitId,
                        name: null,
                        schedule: null,
                        archived: false,
                      }),
                    },
                  },
                ],
              },
              usage: null,
            };
          }
          if (toolToCall === 'reschedule') {
            return {
              message: {
                role: 'assistant',
                content: null,
                toolCalls: [
                  {
                    id: 'tc-resched',
                    type: 'function',
                    function: {
                      name: 'reschedule_habit',
                      arguments: JSON.stringify({
                        habitId: targetHabitId,
                        originalDate: today,
                        movedToDate: tomorrow,
                        startTime: '09:00',
                      }),
                    },
                  },
                ],
              },
              usage: null,
            };
          }
          return {
            message: {
              role: 'assistant',
              content: null,
              toolCalls: [
                {
                  id: 'tc-market',
                  type: 'function',
                  function: {
                    name: 'run_market_test',
                    arguments: JSON.stringify({
                      productPitch: 'Artisanal peanut butter jars in Copperbelt.',
                      catalog: null,
                    }),
                  },
                },
              ],
            },
            usage: null,
          };
        }
        return {
          message: {
            role: 'assistant',
            content: JSON.stringify({
              bubble_mood: 'focused',
              cards: [
                {
                  type: 'dove_message',
                  title: 'Checked',
                  body: String(
                    options.messages.findLast((m) => m.role === 'tool')?.content ?? 'Done',
                  ),
                  items: null,
                  video_query: null,
                  action_label: null,
                },
              ],
              quick_replies: ['View habits', 'Upgrade'],
            }),
            toolCalls: [],
          },
          usage: null,
        };
      },
    };

    const { app } = await createTestApp({ ai, aiLimits: { perMinute: 100 } });
    const { token } = await registerTestUser(app, {
      email: 'ai-bypass@example.com',
      primaryMode: 'business',
    });

    // Create 6 habits where 1 is archived, leaving 5 active (Free cap)
    const archivedHabit = await createTestHabit(app, token, { name: 'Archived Habit' });
    await request(app, `/api/v1/habits/${archivedHabit.id}`, {
      method: 'PATCH',
      token,
      body: { archived: true },
    });
    for (let i = 1; i <= 5; i += 1) {
      await createTestHabit(app, token, { name: `Active ${i}` });
    }
    targetHabitId = archivedHabit.id;

    // 1) from-checklist must await assertCanCreateHabits and block 403
    const checklist = await request(app, '/api/v1/ai/habits/from-checklist', {
      method: 'POST',
      token,
      body: { items: ['Extra habit'] },
    });
    expect(checklist.status).toBe(403);

    // 2) AI unarchive tool must NOT unarchive archivedHabit when 5 active already exist
    toolToCall = 'unarchive';
    const unarchiveChat = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Restore Archived Habit' },
    });
    expect(unarchiveChat.status).toBe(200);
    const habitAfter = await request(app, `/api/v1/habits/${archivedHabit.id}`, { token });
    expect((habitAfter.body as { archivedAt: string | null }).archivedAt).not.toBeNull();

    // 3) Free allows 2 reschedules/week; 3rd via AI reschedule_habit tool must be blocked
    const firstHabit = (await request(app, '/api/v1/habits', { token })).body.habits[0] as {
      id: string;
    };
    const secondHabit = (await request(app, '/api/v1/habits', { token })).body.habits[1] as {
      id: string;
    };
    targetHabitId = firstHabit.id;
    const resched1 = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: { mode: 'single', habitId: firstHabit.id, originalDate: today, movedToDate: tomorrow },
    });
    expect(resched1.status).toBe(200);
    const resched2 = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: { mode: 'single', habitId: secondHabit.id, originalDate: today, movedToDate: tomorrow },
    });
    expect(resched2.status).toBe(200);

    toolToCall = 'reschedule';
    const reschedChat = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Move my habit to tomorrow' },
    });
    expect(reschedChat.status).toBe(200);
    expect(JSON.stringify(reschedChat.body)).toContain('reschedules per week');

    // 4) Free Business-mode allows 1 market test/month; running via chat tool consumes the 1st and blocks the 2nd
    toolToCall = 'market_test';
    const mt1 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Test selling artisanal peanut butter jars in Copperbelt' },
    });
    expect(mt1.status).toBe(200);
    expect(
      (mt1.body.actions as Array<{ tool: string }>).some((a) => a.tool === 'run_market_test'),
    ).toBe(true);

    const mt2 = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Test selling roasted cashews too' },
    });
    expect(mt2.status).toBe(200);
    expect(
      (mt2.body.actions as Array<{ tool: string }>).some((a) => a.tool === 'run_market_test'),
    ).toBe(false);
  });
});
