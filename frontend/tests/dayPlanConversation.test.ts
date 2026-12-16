import test from 'node:test';
import assert from 'node:assert/strict';
import { beginPlanning, planningTurn, startsDayPlanning, parsePlanningMinutes } from '../src/lib/dayPlanConversation';
const now = new Date('2026-12-03T10:00:00Z');
const today = { date: '2026-12-03', timezone: 'Africa/Lusaka', habits: [
  { id: 'habit-1', name: 'Read a few pages', description: null, icon: null, startTime: null, durationMinutes: 10, effectiveSection: null, completed: false, status: 'pending' },
  { id: 'habit-2', name: 'Walk', description: null, icon: null, startTime: null, durationMinutes: 10, effectiveSection: null, completed: false, status: 'frozen' },
], summary: { total: 2, completed: 0, remaining: 1 } };
const start = () => beginPlanning(today, now);
const budget = (minutes = '30 minutes') => planningTurn(start().session, minutes).session!;
test('explicit planning commands enter the guided lane, including spoken punctuation', () => {
  for (const text of ['Dove, help me plan my day.', 'plan my day', 'Please help me plan my day!', 'Let’s make a manageable plan.']) assert.equal(startsDayPlanning(text), true);
});
test('negated, quoted, descriptive and mixed-action chat is not commandeered', () => {
  for (const text of ['Do not help me plan my day', 'What does “plan my day” mean?', '"plan my day"', 'plan my day and delete my habits', 'help me plan tomorrow', 'I just need to talk']) assert.equal(startsDayPlanning(text), false);
});
test('owned Today context counts only unfinished, non-frozen habits; no calendar availability claim', () => {
  const value = start(); assert.match(value.message, /1 unfinished habit/); assert.match(value.message, /Read a few pages/);
  assert.doesNotMatch(value.message, /“Walk”/); assert.match(value.message, /cannot verify your calendar/);
  assert.equal(value.session.draft, null); assert.equal(value.session.stage, 'minutes');
});
test('invalid or stale Today reads fail closed', () => {
  assert.throws(() => beginPlanning({ ...today, summary: { ...today.summary, remaining: 2 } }, now));
  assert.throws(() => beginPlanning(today, new Date('2026-12-04T10:00:00Z')), /day changed/);
});
test('ambiguous budget, actions and out-of-bounds numbers do not advance', () => {
  for (const text of ['yes', 'some time', '30 or 60', '0', '181', '-30', '30 minutes and send email']) {
    const result = planningTurn(start().session, text); assert.equal(result.session?.stage, 'minutes'); assert.equal(result.session?.draft, null);
  }
});
test('explicit budget produces a question, not any saved tasks', () => {
  const result = planningTurn(start().session, 'I have 45 minutes');
  assert.equal(result.session?.minutes, 45); assert.equal(result.session?.stage, 'priorities'); assert.equal(result.session?.draft, null);
});
test('proposal preserves user step names, leaves breathing room, has no repeat or scheduled start', () => {
  const result = planningTurn(budget(), 'Finish application; Prepare notes');
  assert.deepEqual(result.session?.draft, { date: today.date, items: [
    { kind: 'task', name: 'Finish application', startTime: null, durationMinutes: 12 },
    { kind: 'task', name: 'Prepare notes', startTime: null, durationMinutes: 12 },
  ] });
  assert.match(result.message, /6 minutes unallocated/); assert.match(result.message, /not completion promises/);
  assert.match(result.message, /unsaved/);
});
test('duplicates, markup, empty steps, too many steps and too-small slices never become proposals', () => {
  for (const text of ['One;one', '<script>alert(1)</script>', 'One;', 'One;Two;Three;Four', '']) assert.equal(planningTurn(budget(), text).session?.stage, 'priorities');
  assert.equal(planningTurn(budget('10'), 'One;Two;Three').session?.stage, 'priorities');
});
test('existing Today habits are not duplicated as new work', () => {
  const result = planningTurn(budget(), ' read a few pages '); assert.equal(result.session?.stage, 'priorities'); assert.match(result.message, /already appears in Today/);
});
test('yes never confirms or saves a ready draft and cannot rewrite it', () => {
  const ready = planningTurn(budget(), 'Finish application').session!;
  for (const text of ['yes', 'confirm', 'send it', 'delete everything']) {
    const result = planningTurn(ready, text); assert.equal(result.session, ready); assert.match(result.message, /does not save/);
  }
});
test('cancel works at every guided stage without a save attempt', () => {
  for (const session of [start().session, budget(), planningTurn(budget(), 'Small step').session!]) {
    const result = planningTurn(session, 'cancel'); assert.equal(result.session, null); assert.match(result.message, /does not cancel a save/);
  }
});
test('source inputs are not mutated by drafting', () => {
  const session = budget(); const copy = JSON.stringify(session); planningTurn(session, 'Small step'); assert.equal(JSON.stringify(session), copy);
});

test('code parses explicit everyday minute/hour phrases without a model', () => {
  for (const [text, minutes] of [['half an hour',30], ['an hour',60], ['I have 1 hour and 15 minutes',75], ['2h 30m',150], ['45 mins',45], ['three hours',180]] as const) assert.equal(parsePlanningMinutes(text), minutes);
  for (const text of ['1 hour or 30 minutes', 'tomorrow', '1h 75m', '4 hours', 'around lunch']) assert.equal(parsePlanningMinutes(text), null);
});
test('phone-friendly newline and numbered priorities are code-parsed as editable names', () => {
  const result = planningTurn(budget(), '1. Finish application\n2. Prepare notes');
  assert.deepEqual(result.session?.draft?.items.map((item) => item.name), ['Finish application', 'Prepare notes']);
});
