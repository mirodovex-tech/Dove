import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplyEnvelope } from '../src/integrations/ai/reply-envelope.js';
const envelope = (body: string, extra = {}) => ({
  bubble_mood: 'focused',
  cards: [
    {
      type: 'dove_message',
      title: 'Plan',
      body,
      items: ['Keep this item once'],
      video_query: null,
      action_label: null,
      ...extra,
    },
  ],
  quick_replies: [],
});
const letters = (text: string) => text.replace(/\s/g, '');
describe('lossless message reflow within existing schema limits', () => {
  it('splits a long message without truncating text or duplicating items', () => {
    const body = 'Recommendation and assumptions. '.repeat(90);
    const input = envelope(body);
    const original = structuredClone(input);
    const reply = parseReplyEnvelope(input)!;
    expect(reply).not.toBeNull();
    expect(reply.cards.length).toBeGreaterThan(1);
    expect(reply.cards.every((c) => c.body.length <= 2000)).toBe(true);
    expect(letters(reply.cards.map((c) => c.body).join(''))).toBe(letters(body));
    expect(reply.cards.flatMap((c) => c.items ?? [])).toEqual(['Keep this item once']);
    expect(input).toEqual(original);
  });
  it('keeps ordering and all substantive text over four cards', () => {
    const body = Array.from(
      { length: 108 },
      (_, i) => `Step ${i}: preserve this ordered explanation with its qualifications. `,
    ).join('');
    const reply = parseReplyEnvelope(envelope(body))!;
    expect(reply.cards).toHaveLength(4);
    expect(letters(reply.cards.map((c) => c.body).join(''))).toBe(letters(body));
  });
  it('does not weaken the 4-card ceiling', () => {
    expect(parseReplyEnvelope(envelope('Long sentence with content. '.repeat(400)))).toBeNull();
    const input = envelope('Sentence with detail. '.repeat(180));
    input.cards.push(...Array.from({ length: 3 }, () => envelope('Short').cards[0]));
    expect(parseReplyEnvelope(input)).toBeNull();
  });
  it('does not split action cards, unknown types or an unbroken long code token', () => {
    for (const type of ['action_draft', 'unrecognised', 'task_checklist'])
      expect(parseReplyEnvelope(envelope('Long message. '.repeat(200), { type }))).toBeNull();
    expect(parseReplyEnvelope(envelope('x'.repeat(2500)))).toBeNull();
    expect(
      parseReplyEnvelope(envelope('Long message. '.repeat(200), { action_label: 'Approve' })),
    ).toBeNull();
  });
  it('preserves rejection of invalid substantive fields', () => {
    expect(parseReplyEnvelope(envelope('Valid', { items: [123] }))).toBeNull();
    expect(parseReplyEnvelope(envelope('Long message. '.repeat(200), { title: 123 }))).toBeNull();
  });
});

it('recovers both captured Ultra long-card answers without a repair call or content loss', () => {
  const captures = JSON.parse(
    readFileSync(new URL('./fixtures/ultra-long-card-captures.json', import.meta.url), 'utf8'),
  );
  for (const raw of captures) {
    const reply = parseReplyEnvelope(raw)!;
    expect(reply).not.toBeNull();
    expect(letters(reply.cards.map((c) => c.body).join(''))).toBe(
      letters(raw.cards.map((c: { body: string }) => c.body).join('')),
    );
    expect(reply.cards.every((c) => c.body.length <= 2000)).toBe(true);
  }
});
