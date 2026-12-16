import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canShowIdleThought,
  DOVE_IDLE_THOUGHTS,
  IDLE_THOUGHT_COOLDOWN_MS,
  IDLE_THOUGHT_SESSION_LIMIT,
} from '../src/lib/doveIdleThoughts';
import { EXPRESSION_IDS } from '../src/lib/doveExpressions';
const ready = { idleMs: 60000, sinceLastMs: Infinity, shown: 0, visible: true, blocked: false };
test('a passing thought requires a full idle minute and a visible, unblocked app', () => {
  assert.equal(canShowIdleThought(ready), true);
  assert.equal(canShowIdleThought({ ...ready, idleMs: 59999 }), false);
  assert.equal(canShowIdleThought({ ...ready, visible: false }), false);
  assert.equal(canShowIdleThought({ ...ready, blocked: true }), false);
});
test('passing thoughts are infrequent and capped per session', () => {
  assert.equal(canShowIdleThought({ ...ready, sinceLastMs: IDLE_THOUGHT_COOLDOWN_MS - 1 }), false);
  assert.equal(canShowIdleThought({ ...ready, sinceLastMs: IDLE_THOUGHT_COOLDOWN_MS }), true);
  assert.equal(canShowIdleThought({ ...ready, shown: IDLE_THOUGHT_SESSION_LIMIT }), false);
});
test('authored thoughts have unique short lines and supported expressions', () => {
  assert.ok(DOVE_IDLE_THOUGHTS.length >= 10);
  assert.equal(new Set(DOVE_IDLE_THOUGHTS.map((t) => t.text)).size, DOVE_IDLE_THOUGHTS.length);
  for (const thought of DOVE_IDLE_THOUGHTS) {
    assert.ok(thought.text.length < 120);
    assert.ok((EXPRESSION_IDS as readonly string[]).includes(thought.expression));
    assert.doesNotMatch(thought.text, /camera|watching you|you owe|disappointed in you/i);
  }
});
