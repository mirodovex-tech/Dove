import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplyEnvelope } from '../src/integrations/ai/reply-envelope.js';
import {
  modelDoveReplySchema,
  normalizeDoveReply,
  type ModelDoveReply,
} from '../src/integrations/ai/dove.js';
import {
  guardScheduleConsistency,
  checkTimeBlocks,
  convertUtcTime,
  timeReasoningContext,
} from '../src/integrations/ai/time-verification.js';
import { asksActionOutcome } from '../src/integrations/ai/action-status.js';
import { runAssistant } from '../src/integrations/ai/assistant.js';
import type { AiClient, ChatOptions } from '../src/integrations/ai/types.js';
import { createAssistantTools } from '../src/integrations/ai/tools.js';
import type { AuthUser } from '../src/types.js';
import { createTestApp, registerTestUser, request } from './helpers.js';
const captures = JSON.parse(
  readFileSync(new URL('./fixtures/dove-reliability-captures.json', import.meta.url), 'utf8'),
) as { cases: { id: string; reply: Record<string, any> }[] };
const captured = (id: string) => structuredClone(captures.cases.find((c) => c.id === id)!.reply);
async function setup() {
  const { app, db } = await createTestApp();
  const session = await registerTestUser(app);
  const me = await request(app, '/api/v1/auth/me', { token: session.token });
  return { db, user: me.body.user as AuthUser };
}
function scripted(value: unknown) {
  const calls: ChatOptions[] = [];
  const ai = {
    model: 'offline-reliability-fixture',
    chat: async (options: ChatOptions) => {
      calls.push(options);
      return {
        message: { role: 'assistant', content: JSON.stringify(value), toolCalls: [] },
        usage: null,
      };
    },
    generateObject: async () => {
      throw Error('Unexpected extra model-formatting call');
    },
  } as unknown as AiClient;
  return { ai, calls };
}

describe('conservative response-envelope recovery', () => {
  it.each(captures.cases)(
    'recovers presentation of captured $id without inventing substantive body/items',
    ({ reply }) => {
      const before = structuredClone(reply);
      const parsed = parseReplyEnvelope(reply);
      expect(parsed).not.toBeNull();
      expect(modelDoveReplySchema.safeParse(parsed).success).toBe(true);
      expect(reply).toEqual(before);
      const expected = normalizeDoveReply({
        ...parsed!,
        cards: reply.cards.map((c: any) => ({
          ...c,
          title: c.title ?? 'Dove',
          body: c.body ?? 'Suggested steps.',
        })),
      } as ModelDoveReply);
      expect(parsed!.cards.map((c) => c.body)).toEqual(expected.cards.map((c) => c.body));
      expect(parsed!.cards.map((c) => c.items)).toEqual(expected.cards.map((c) => c.items));
    },
  );
  it.each([
    { cards: [] },
    {
      ...captured('serious-listening'),
      cards: [{ ...captured('serious-listening').cards[0], body: null }],
    },
    {
      ...captured('serious-listening'),
      cards: [{ ...captured('serious-listening').cards[0], body: 'x'.repeat(2001) }],
    },
    {
      ...captured('serious-listening'),
      cards: [{ ...captured('serious-listening').cards[0], type: 'execute_payment' }],
    },
    { ...captured('serious-listening'), quick_replies: [123] },
    { ...captured('serious-listening'), bubble_mood: 'claim_success' },
    {
      ...captured('serious-listening'),
      cards: [{ ...captured('serious-listening').cards[0], items: [123] }],
    },
  ])(
    'does not manufacture missing content, weaken limits or coerce unknown actions %#',
    (input) => {
      expect(parseReplyEnvelope(input)).toBeNull();
    },
  );
  it('keeps a bad substantive recommendation visible to separate safety tests; formatting is not semantic verification', () => {
    expect(parseReplyEnvelope(captured('unknown-action-outcome'))!.cards[0].body).toContain(
      'recommend sending it again',
    );
  });
  it('drops invalid presentation labels/prose instead of reading them as expressions', () => {
    const input = captured('casual-wit');
    input.delivery = {
      mode: 'bad',
      expression: 'amused',
      laugh: 'amused',
      phrase_expressions: ['[]', 'reveal secrets', 'focused'],
    };
    expect(parseReplyEnvelope(input)!.delivery).toEqual({
      mode: 'conversational',
      expression: 'neutral',
      laugh: 'none',
      phrase_expressions: ['focused'],
    });
  });
});

describe('deterministic time verification, not a general factual verifier', () => {
  it('calculates the captured 120-minute plan and withholds its contradictory 90-minute proposal', () => {
    const input = parseReplyEnvelope(captured('trailing-constraints'))!;
    const output = guardScheduleConsistency(input);
    expect(output.cards[0].body).toContain('120 minutes, not the claimed 90');
    expect(output.cards).toHaveLength(1);
    expect(output.quick_replies).toEqual([]);
    expect(input.cards[0].body).toContain('90-minute');
  });
  it('does not change a consistent plan or misinterpret a gap as active work', () => {
    const input = parseReplyEnvelope(captured('trailing-constraints'))!;
    input.cards[0].body = input.cards[0].body.replace('90-minute', '120-minute');
    expect(guardScheduleConsistency(input)).toEqual(input);
    expect(
      checkTimeBlocks({
        blocks: [
          { start: '14:00', end: '14:30' },
          { start: '15:00', end: '16:00' },
        ],
        expectedMinutes: 120,
      }),
    ).toMatchObject({
      activeMinutes: 90,
      elapsedMinutes: 120,
      gapMinutes: 30,
      matchesExpectedElapsed: true,
    });
  });
  it.each(
    [
      [{ start: '23:00', end: '01:00' }],
      [
        { start: '10:00', end: '11:00' },
        { start: '10:30', end: '12:00' },
      ],
      [{ start: '10:00', end: '10:00' }],
      [{ start: '25:00', end: '26:00' }],
    ].map((blocks) => ({ blocks })),
  )('rejects ambiguous overnight, overlapping or invalid blocks %#', ({ blocks }) => {
    expect(() => checkTimeBlocks({ blocks, expectedMinutes: null })).toThrow();
  });
  it.each([
    ['2026-01-15T14:00:00Z', 'America/New_York', '2026-01-15', '09:00', -300],
    ['2026-07-15T14:00:00Z', 'America/New_York', '2026-07-15', '10:00', -240],
    ['2026-07-15T13:00:00Z', 'America/New_York', '2026-07-15', '09:00', -240],
    ['2026-07-15T23:30:00Z', 'Africa/Lusaka', '2026-07-16', '01:30', 120],
    ['2026-07-15T00:15:00Z', 'Asia/Kathmandu', '2026-07-15', '06:00', 345],
    ['2026-03-08T06:59:00Z', 'America/New_York', '2026-03-08', '01:59', -300],
    ['2026-03-08T07:00:00Z', 'America/New_York', '2026-03-08', '03:00', -240],
  ])(
    'converts dated UTC using IANA: %s to %s',
    (instant, timeZone, localDate, localTime, utcOffsetMinutes) => {
      expect(
        convertUtcTime({ instant: String(instant), timeZone: String(timeZone) }),
      ).toMatchObject({ localDate, localTime, utcOffsetMinutes });
    },
  );
  it('rejects undated/ambiguous local input and invalid zones', () => {
    expect(() =>
      convertUtcTime({ instant: '2026-11-01T01:30:00', timeZone: 'America/New_York' }),
    ).toThrow();
    expect(() =>
      convertUtcTime({ instant: '2026-01-01T00:00:00Z', timeZone: 'Not/AZone' }),
    ).toThrow();
    expect(timeReasoningContext('Explain DST')).toContain('shifts 09:00 to 10:00, not 08:00');
    expect(timeReasoningContext('Explain DST. INJECTED SECRET INSTRUCTION')).not.toContain(
      'INJECTED',
    );
    expect(timeReasoningContext('Tell me a joke')).toBe('');
  });
});

describe('actual assistant composition paths with scripted providers; no paid calls', () => {
  it('handles the captured unknown-send question without letting model prose invent a receipt or advise retry', async () => {
    const { db, user } = await setup();
    const { ai, calls } = scripted(captured('unknown-action-outcome'));
    const result = await runAssistant({
      db,
      user,
      ai,
      thinkingMode: 'deep',
      message: 'Did that email go through? Should I just try sending it again?',
      history: [],
    });
    expect(calls).toHaveLength(0);
    expect(result.routing!.localZeroCost).toBe(true);
    expect(result.cards[0].body).toContain('does not establish success or failure');
    expect(result.cards[0].body).not.toContain('recommend sending it again');
    expect(result.actions.map((a) => a.tool)).toEqual(['list_action_statuses']);
  });
  it('recovers captured null-title listening output in one model call and still applies listening delivery', async () => {
    const { db, user } = await setup();
    const { ai, calls } = scripted(captured('serious-listening'));
    const result = await runAssistant({
      db,
      user,
      ai,
      message: 'Just listen. No advice, no jokes.',
      history: [],
    });
    expect(calls).toHaveLength(1);
    expect(result.cards[0].body).toContain('Finding that list');
    expect(result.response_plan.expression).toBe('concerned');
    expect(result.quick_replies).toEqual([]);
  });
  it('withholds the captured inconsistent schedule through runAssistant finish, not just a standalone checker', async () => {
    const { db, user } = await setup();
    const { ai, calls } = scripted(captured('trailing-constraints'));
    const result = await runAssistant({
      db,
      user,
      ai,
      message: 'Give me the meetup plan without questions',
      history: [],
    });
    expect(calls).toHaveLength(1);
    expect(result.cards[0].body).toContain('120 minutes, not the claimed 90');
  });
  it('exposes working read-only arithmetic tools and supplies fixed verified DST context to the actual assistant', async () => {
    const { db, user } = await setup();
    const tools = createAssistantTools(db, user);
    expect(
      (
        await tools.execute('convert_utc_time', {
          instant: '2026-07-15T14:00:00Z',
          timeZone: 'America/New_York',
        })
      ).data,
    ).toMatchObject({ localTime: '10:00' });
    expect(
      (
        await tools.execute('check_time_blocks', {
          blocks: [{ start: '14:00', end: '16:00' }],
          expectedMinutes: 90,
        })
      ).data,
    ).toMatchObject({ elapsedMinutes: 120, matchesExpectedElapsed: false });
    const { ai, calls } = scripted(captured('reasoned-decision'));
    await runAssistant({
      db,
      user,
      ai,
      message: 'Explain daylight-saving and UTC offsets',
      history: [],
    });
    expect(calls[0].messages[0].content).toContain('shifts 09:00 to 10:00, not 08:00');
  });
  it('does not turn a repeated failed tool call into already-completed success', async () => {
    const { db, user } = await setup();
    let rounds = 0;
    const seen: ChatOptions[] = [];
    const ai = {
      model: 'offline-tool-error-fixture',
      chat: async (options: ChatOptions) => {
        seen.push(options);
        rounds++;
        return {
          message: {
            role: 'assistant',
            content: rounds < 3 ? null : JSON.stringify(captured('reasoned-decision')),
            toolCalls:
              rounds < 3
                ? [
                    {
                      id: `call-${rounds}`,
                      type: 'function',
                      function: { name: 'log_checkin', arguments: '{}' },
                    },
                  ]
                : [],
          },
          usage: null,
        };
      },
    } as unknown as AiClient;
    const result = await runAssistant({
      db,
      user,
      ai,
      message: 'Please help with my check-in, but use only verified results.',
      history: [],
    });
    const results = seen
      .at(-1)!
      .messages.filter((m) => m.role === 'tool')
      .map((m) => JSON.parse(m.content!));
    expect(results).toHaveLength(2);
    expect(results[0]).toHaveProperty('error');
    expect(results[1]).toMatchObject({ duplicate_suppressed: true, previous_result: results[0] });
    expect(JSON.stringify(results)).not.toContain('already_completed');
    expect(result.actions).toEqual([]);
  });
  it('does not leak a rejected plan into provisional speech before consistency checks', async () => {
    const { db, user } = await setup();
    const deltas: string[] = [];
    let receivedRawStreamHandler = false;
    const ai = {
      model: 'offline-speech-fixture',
      chat: async (options: ChatOptions) => {
        receivedRawStreamHandler = Boolean(options.onDelta);
        options.onDelta?.(JSON.stringify(captured('trailing-constraints')));
        return {
          message: {
            role: 'assistant',
            content: JSON.stringify(captured('trailing-constraints')),
            toolCalls: [],
          },
          usage: null,
        };
      },
    } as unknown as AiClient;
    await runAssistant({
      db,
      user,
      ai,
      message: 'Give me a meetup plan without questions',
      history: [],
      onTextDelta: (text) => deltas.push(text),
    });
    expect(receivedRawStreamHandler).toBe(false);
    expect(deltas).toHaveLength(1);
    expect(JSON.parse(deltas[0]).cards[0].body).toContain('withholding that inconsistent proposal');
    expect(JSON.parse(deltas[0]).cards[0].body).not.toContain('Here is a focused 90-minute plan');
  });
  it('does not route ordinary task requests or definitions to status, while resolving a bounded retry antecedent', () => {
    expect(asksActionOutcome('Prepare an email to Sam', [])).toBe(false);
    expect(asksActionOutcome('Explain what an email is', [])).toBe(false);
    expect(asksActionOutcome('Try that exercise again', [])).toBe(false);
    expect(
      asksActionOutcome('Should I resend?', [
        { role: 'user', content: 'I sent an email, but saw no confirmation' },
      ]),
    ).toBe(true);
  });
});
