#!/usr/bin/env node
/**
 * Frontend speech module checks.
 *
 * The frontend has no test runner configured, so this stands in for one. It
 * imports the real modules through tsx/esbuild-compatible TypeScript and
 * asserts the behaviours that keep voice and text in sync.
 *
 * Run: node --experimental-strip-types scripts/test-frontend-speech.mjs
 *  or: npx tsx scripts/test-frontend-speech.mjs
 */
import assert from 'node:assert/strict';

const { createSentencePipeline, speakReplyThroughPipeline } = await import(
  '../frontend/src/lib/speech-pipeline.ts'
);
const { ttsCacheKey, canSpeakFromCache, statusNeedsRefresh, shouldDuckSpeech } = await import(
  '../frontend/src/lib/voice-sync.ts'
);

let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}\n       ${err.message}`);
    process.exitCode = 1;
  }
};

console.log('\nsentence pipeline');
check('splits a reply into sentences', () => {
  const out = [];
  speakReplyThroughPipeline('Alpha done. Beta done. Gamma done.', (s) => out.push(s));
  assert.deepEqual(out, ['Alpha done.', 'Beta done.', 'Gamma done.']);
});
check('emits the first sentence before the second arrives', () => {
  const out = [];
  const p = createSentencePipeline((s) => out.push(s));
  p.push('Great job today. You');
  assert.deepEqual(out, ['Great job today.']);
  p.push(' finished all three.');
  assert.equal(out.length, 2);
});
check('protects decimals', () => {
  const out = [];
  speakReplyThroughPipeline('You hit 3.5 hours today. Nice.', (s) => out.push(s));
  assert.equal(out[0], 'You hit 3.5 hours today.');
});
check('a superseded reply goes quiet', () => {
  const out = [];
  const p = createSentencePipeline((s) => out.push(s));
  p.push('Old reply.');
  p.reset();
  p.push('New reply.');
  p.flush();
  assert.deepEqual(out, ['Old reply.']);
});
check('flush speaks an unterminated tail', () => {
  const out = [];
  const p = createSentencePipeline((s) => out.push(s));
  p.push('No punctuation here');
  p.flush();
  assert.deepEqual(out, ['No punctuation here']);
});

console.log('\ncache keys');
check('same audio gets the same key across paths', () => {
  const a = ttsCacheKey({ provider: 'edge', voice: 'v', mood: 'encouraging', rate: 1, text: ' Hi. ' });
  const b = ttsCacheKey({ provider: 'edge', voice: 'v', mood: 'encouraging', rate: 1, text: 'Hi.' });
  assert.equal(a, b);
});
check('different moods never collide', () => {
  const a = ttsCacheKey({ provider: 'edge', voice: 'v', mood: 'encouraging', rate: 1, text: 'Hi.' });
  const b = ttsCacheKey({ provider: 'edge', voice: 'v', mood: 'focused', rate: 1, text: 'Hi.' });
  assert.notEqual(a, b);
});

console.log('\nplayback guards');
check('speaks without a network status check', () => {
  assert.equal(canSpeakFromCache({ browserSupported: true, cloudConfigured: false, voiceboxEnabled: false }), true);
});
check('stays silent when no engine exists', () => {
  assert.equal(canSpeakFromCache({ browserSupported: false, cloudConfigured: false, voiceboxEnabled: false }), false);
});
check('status is refreshed in the background, not inline', () => {
  assert.equal(statusNeedsRefresh({ lastCheckedAt: 0, now: 10 * 60_000 }), true);
  assert.equal(statusNeedsRefresh({ lastCheckedAt: 1000, now: 2000 }), false);
});
check('ducks other audio only while speaking', () => {
  assert.equal(shouldDuckSpeech(true), true);
  assert.equal(shouldDuckSpeech(false), false);
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures)' : ''}\n`);
