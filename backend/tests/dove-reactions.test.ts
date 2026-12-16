import { describe, it, expect } from 'vitest';
import {
  deliverySchema,
  createResponsePlan,
  DOVE_REACTIONS,
} from '../src/integrations/ai/persona.js';
import { parseReplyEnvelope } from '../src/integrations/ai/reply-envelope.js';
import { applyTurnJudgment } from '../src/integrations/ai/response-judgment.js';
import { buildTurnGuide } from '../src/integrations/ai/turn-guide.js';
function reply(reaction: unknown, expression = 'focused') {
  return {
    bubble_mood: 'focused',
    delivery: {
      mode: 'conversational',
      expression,
      laugh: 'none',
      phrase_expressions: [],
      reaction,
    },
    cards: [
      {
        type: 'dove_message',
        title: 'Dove',
        body: 'Let us investigate the detail before deciding.',
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: [],
  };
}
describe('AI response reaction routing', () => {
  it('keeps the choice through the real envelope and semantic plan, no text keyword classifier', () => {
    for (const reaction of DOVE_REACTIONS) {
      const value = parseReplyEnvelope(reply(reaction, 'happy'))!;
      expect(value).toBeTruthy();
      expect(createResponsePlan(value).reaction).toBe(reaction);
    }
    const first = parseReplyEnvelope(reply('detective'))!;
    const second = {
      ...first,
      cards: first.cards.map((c) => ({
        ...c,
        body: 'Glasses confetti boss detective. These words do not select the reaction.',
      })),
    };
    expect(createResponsePlan(second).reaction).toBe('detective');
  });
  it('unknown model values cannot select arbitrary animations', () => {
    expect(deliverySchema.safeParse(reply('arbitrary').delivery).success).toBe(false);
    expect(createResponsePlan(parseReplyEnvelope(reply('arbitrary'))!).reaction).toBeUndefined();
  });
  it('care and repair turn judgment suppresses theatrical props', () => {
    for (const user of [
      'My father died and I am grieving.',
      'That is wrong. Stop joking and fix your mistake.',
    ]) {
      const guide = buildTurnGuide(user, []);
      const checked = applyTurnJudgment(
        parseReplyEnvelope(reply('confetti', 'celebrating'))!,
        guide,
      );
      expect(createResponsePlan(checked).reaction).toBe('none');
    }
  });
  it('confetti cannot decorate an uncertain or apologetic answer or an action draft', () => {
    for (const exp of ['focused', 'curious', 'concerned', 'apologetic'])
      expect(createResponsePlan(parseReplyEnvelope(reply('confetti', exp))!).reaction).toBe('none');
    const value = parseReplyEnvelope(reply('confetti', 'celebrating'))!;
    value.cards.push({
      type: 'action_draft',
      title: 'Draft',
      body: 'Not sent.',
      items: null,
      video_query: null,
      action_label: null,
    });
    expect(createResponsePlan(value).reaction).toBe('none');
  });
  it('banter is optional, situational and never a serious-mode flourish', () => {
    for (const reaction of ['knowing_wink', 'raised_brow', 'playful_challenge']) {
      const value = parseReplyEnvelope(reply(reaction, 'playful'))!;
      expect(createResponsePlan(value).reaction).toBe(reaction);
      expect(
        createResponsePlan({ ...value, delivery: { ...value.delivery!, mode: 'focused' } })
          .reaction,
      ).toBe('none');
      for (const user of [
        'I missed my habits and feel ashamed.',
        'My father died and I am grieving.',
        'Stop joking. Please be serious.',
      ]) {
        expect(
          createResponsePlan(applyTurnJudgment(value, buildTurnGuide(user, []))).reaction,
        ).toBe('none');
      }
    }
  });
  it('a serious phrase later in a positive reply suppresses the whole flourish', () => {
    const value = parseReplyEnvelope(reply('knowing_wink', 'playful'))!;
    value.delivery!.phrase_expressions = ['playful', 'concerned'];
    expect(createResponsePlan(value).reaction).toBe('none');
  });
  it('absent reaction remains optional for existing clients', () => {
    const value = reply('none');
    delete (value.delivery as Record<string, unknown>).reaction;
    expect(createResponsePlan(parseReplyEnvelope(value)!).reaction).toBeUndefined();
  });
});
