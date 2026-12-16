import test from 'node:test';
import assert from 'node:assert/strict';
import { createClipQueue } from '../src/lib/doveClipQueue';
import { splitConversationalSpeech, conversationThinkingMode } from '../src/lib/doveLiveAudio';
test('first checked speech packet is small and every word remains ordered', () => {
  const text = 'A useful complete sentence. Another important detail. '.repeat(80).trim();
  const chunks = splitConversationalSpeech(text);
  assert.ok(chunks[0].length <= 220);
  assert.ok(chunks.every((c) => c.length <= 600));
  assert.equal(chunks.join(' '), text);
  assert.deepEqual(splitConversationalSpeech('Short answer.'), ['Short answer.']);
  assert.equal(splitConversationalSpeech('x'.repeat(1700)).join(''), 'x'.repeat(1700));
});
test('voice conversational turns use Fast without downgrading explicit depth or planning', () => {
  assert.equal(
    conversationThinkingMode('That sounds interesting, tell me something fun.', 'voice'),
    'fast',
  );
  for (const text of [
    'Compare these options',
    'Give me a plan',
    'Explain in detail',
    'Think deeply',
    'x'.repeat(221),
  ])
    assert.equal(conversationThinkingMode(text, 'voice'), 'auto');
  assert.equal(conversationThinkingMode('Brief answer', 'text'), 'auto');
});
test('lookahead starts the next clip before current playback ends; never fans out', async () => {
  const calls: string[] = [];
  const queue = createClipQueue(['one', 'two', 'three'], async (text) => {
    calls.push(text);
    return text + ' audio';
  });
  assert.equal((await queue.take())?.text, 'one');
  assert.deepEqual(calls, ['one']);
  queue.prefetch();
  queue.prefetch();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, ['one', 'two']);
  assert.equal((await queue.take())?.value, 'two audio');
  assert.deepEqual(calls, ['one', 'two']);
  queue.prefetch();
  await Promise.resolve();
  assert.deepEqual(calls, ['one', 'two', 'three']);
  assert.equal((await queue.take())?.text, 'three');
  assert.equal(queue.take(), null);
  queue.cancel();
});
test('stop aborts lookahead and late preparation can never be handed to playback', async () => {
  let release!: (v: string) => void, signal!: AbortSignal;
  const queue = createClipQueue(['one', 'two'], async (_text, s) => {
    signal = s;
    return new Promise<string>((r) => {
      release = r;
    });
  });
  const first = queue.take()!;
  await Promise.resolve();
  queue.cancel();
  assert.equal(signal.aborted, true);
  release('late audio');
  await assert.rejects(first, { name: 'AbortError' });
  assert.equal(queue.take(), null);
});
test('a failed prefetch is observed and surfaced only when taken, not retried', async () => {
  let calls = 0;
  const queue = createClipQueue(['one'], async () => {
    calls++;
    throw Error('voice failed');
  });
  queue.prefetch();
  await Promise.resolve();
  await Promise.resolve();
  await assert.rejects(queue.take()!, /voice failed/);
  assert.equal(calls, 1);
  queue.cancel();
});
