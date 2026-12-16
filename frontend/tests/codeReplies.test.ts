import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeReply } from '../src/lib/codeReplies';
test('standalone greetings, thanks and guidance are pure local replies', () => {
  for (const text of ['hi', 'Hello!', 'hey Dove', 'Dove, hello', 'good morning', 'thanks', 'thank you', 'goodbye', 'how do I plan my day?']) assert.ok(codeReply(text), text);
});
test('attached actions, sensitive statements, quotes, answers and questions are never swallowed', () => {
  for (const text of ['hi, delete my habits', 'hello I need help now', 'hi I want to die', 'thanks but that is wrong', 'hello how do birds fly?', 'yes', 'confirm', '"hello"', 'say hello to James', 'hi\nmark reading done']) assert.equal(codeReply(text), null, text);
});
test('code replies never claim a save, action execution, booking or reminder', () => {
  for (const text of ['hi', 'thanks', 'bye', 'how do I plan my day?']) assert.doesNotMatch(codeReply(text)!.text, /I (?:saved|sent|booked|scheduled|completed)/i);
});
test('browser and server allowlists remain byte-identical', () => {
  assert.equal(readFileSync(new URL('../src/lib/codeReplies.ts', import.meta.url), 'utf8'), readFileSync(new URL('../../backend/src/lib/codeReplies.ts', import.meta.url), 'utf8'));
});
