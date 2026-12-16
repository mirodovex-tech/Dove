import test from 'node:test';
import assert from 'node:assert/strict';
import { speakOpeningGreeting, DOVE_OPENING_GREETING } from '../src/lib/doveOpeningGreeting';
import { doveMenuGeometry } from '../src/lib/doveActionMenu';

function rig(extra: Partial<Parameters<typeof speakOpeningGreeting>[0]> = {}) {
  let utterance: any;
  const events: string[] = [];
  const cancel = speakOpeningGreeting({
    synthesis: {
      speak: () => events.push('queued'),
      cancel: () => events.push('cancelled'),
      getVoices: () => [],
    },
    createUtterance: (text) => (utterance = { text }),
    gender: 'male',
    onStart: () => events.push('started'),
    onComplete: () => events.push('listen'),
    onUnavailable: () => events.push('unavailable'),
    ...extra,
  });
  return {
    get utterance() {
      return utterance;
    },
    events,
    cancel,
  };
}

test('opening is a fixed question and listening waits for the real end event', () => {
  const r = rig();
  assert.equal(r.utterance.text, DOVE_OPENING_GREETING);
  assert.deepEqual(r.events, ['queued']);
  r.utterance.onstart();
  assert.deepEqual(r.events, ['queued', 'started']);
  r.utterance.onend();
  assert.deepEqual(r.events, ['queued', 'started', 'listen']);
  r.cancel();
});
test('cancelling opening blocks late completion and never starts the microphone', () => {
  const r = rig();
  const end = r.utterance.onend;
  r.cancel();
  end();
  r.cancel();
  assert.deepEqual(r.events, ['queued', 'cancelled']);
});
test('blocked/error speech does not start listening and cleans up only once', () => {
  const r = rig();
  const error = r.utterance.onerror,
    end = r.utterance.onend;
  error();
  error();
  end();
  r.cancel();
  assert.deepEqual(r.events, ['queued', 'cancelled', 'unavailable']);
});
test('a browser with no speech events fails boundedly without opening the microphone', async () => {
  const r = rig({ timeoutMs: 5 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(r.events, ['queued', 'cancelled', 'unavailable']);
  r.cancel();
});
test('an exception from speech setup safely falls back rather than leaving a stuck greeting', () => {
  const r = rig({
    createUtterance: () => {
      throw Error('Unsupported browser');
    },
  });
  assert.deepEqual(r.events, ['cancelled', 'unavailable']);
  r.cancel();
});
test('a completed greeting cannot complete again via a stale callback', () => {
  const r = rig();
  const end = r.utterance.onend;
  r.utterance.onstart();
  end();
  end();
  assert.equal(r.events.filter((x) => x === 'listen').length, 1);
});
test('floating menu hit targets stay in bounds and do not overlap on supported widths', () => {
  for (const width of [296, 320, 336, 350, 360]) {
    const g = doveMenuGeometry(width),
      hit = Math.max(44, g.diameter);
    assert.ok(g.mainX - hit / 2 >= 0);
    assert.ok(g.mainX + 4 * g.spacing + hit / 2 <= width);
    assert.ok(hit <= g.spacing);
    assert.ok(g.cy - hit / 2 >= 0 && g.cy + hit / 2 <= g.height);
  }
});

test('a spurious end without a speech start is not permission to listen', () => {
  const r = rig();
  r.utterance.onend();
  assert.deepEqual(r.events, ['queued', 'cancelled', 'unavailable']);
});
