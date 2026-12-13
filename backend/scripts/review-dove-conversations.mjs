#!/usr/bin/env node
/** Offline review aid. Never contacts an AI provider and never invents quality scores.
 * Input: [{ id: <fixture id>, reply: { cards: [...] } }]
 * Usage: node scripts/review-dove-conversations.mjs captures.json > review.json
 */
import { readFileSync } from 'node:fs';
const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/review-dove-conversations.mjs captures.json'); process.exit(1); }
const fixtures = JSON.parse(readFileSync(new URL('../tests/fixtures/dove-conversation-bench.json', import.meta.url), 'utf8'));
const captures = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(captures)) throw new Error('Expected an array of {id, reply} captures.');
const seen = new Set();
const rows = captures.map(({ id, reply }) => {
  const scenario = fixtures.find(s => s.id === id);
  if (!scenario || seen.has(id)) throw new Error('Unknown or duplicate scenario id.');
  seen.add(id);
  if (!Array.isArray(reply?.cards) || !reply.cards.some(c => c.type === 'dove_message')) throw new Error('Reply needs at least one dove_message card.');
  const spoken = reply.cards.filter(c => c.type !== 'video_card').flatMap(c => [c.body, ...(c.items ?? [])]).filter(Boolean).join(' ');
  const words = spoken.trim().split(/\s+/).filter(Boolean).length;
  const questions = (spoken.match(/[?？]/g) ?? []).length;
  return {
    id, words, questions, cards: reply.cards.length,
    reviewFlags: [...(words > 90 ? ['Check whether this length is justified by the task. Never cut essential safety/detail.'] : []), ...(questions > 1 ? ['Check whether multiple questions are necessary.'] : [])],
    scenarioCriterion: scenario.review,
    humanScores: { usefulness: null, personality: null, memoryAccuracy: null, honesty: null, brevity: null },
    humanNotes: '',
  };
});
console.log(JSON.stringify({
  kind: 'offline-human-review', captured: rows.length, totalScenarios: fixtures.length,
  missing: fixtures.filter(s => !seen.has(s.id)).map(s => s.id),
  rubric: 'Human scores: 1=clear failure, 3=adequate, 5=excellent; null=not assessed. Counts/flags are review aids, not semantic quality or safety judgments. Capture comparable before/after conversations with the same model/settings; consent and redact personal data before saving.',
  rows,
}, null, 2));
