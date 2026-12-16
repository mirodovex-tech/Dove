import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/lib/api';
import { validateDayPlan, parseSavedDayPlan, saveReviewedDayPlan, checkDayPlanSave, dayPlanRequest,
  type DayPlanAttempt, type SavedDayPlan, type DayPlanDraft } from '../src/lib/dayPlans';
const id = '11111111-1111-4111-8111-111111111111';
const taskId = '22222222-2222-4222-8222-222222222222';
const planId = '33333333-3333-4333-8333-333333333333';
const draft = (): DayPlanDraft => ({ date: '2026-12-03', items: [{ kind: 'task', name: 'Finish application', startTime: null, durationMinutes: 20 }] });
const attempt = (): DayPlanAttempt => ({ requestId: id, plan: draft() });
const receipt = (): SavedDayPlan => ({ id: planId, requestId: id, date: '2026-12-03', version: 1, createdAt: '2026-12-03T10:00:00Z', updatedAt: '2026-12-03T10:00:00Z', request: draft(), items: [{ id: taskId, ...draft().items[0], schedule: null, habitId: null, completed: false }] });

test('a today-only review never gains a recurring schedule', () => {
  assert.deepEqual(validateDayPlan(draft()).items[0], draft().items[0]);
  assert.equal('schedule' in validateDayPlan(draft()).items[0], false);
});
test('recurring review retains the chosen frequency instead of flattening it to daily', () => {
  const plan = draft(); plan.items = [{ ...plan.items[0], kind: 'habit', schedule: { type: 'specific_days', daysOfWeek: [5, 1] } }];
  assert.deepEqual(validateDayPlan(plan).items[0], { ...plan.items[0], schedule: { type: 'specific_days', daysOfWeek: [1, 5] } });
});
test('validation never mutates the editable source draft', () => {
  const plan = draft(); plan.items[0].name = ' Finish application ';
  assert.equal(validateDayPlan(plan).items[0].name, 'Finish application');
  assert.equal(plan.items[0].name, ' Finish application ');
});
test('invalid dates, markup, controls, unknown kinds and invalid durations never reach confirmation', () => {
  for (const value of [
    { ...draft(), date: '2026-02-30' }, { ...draft(), items: [] }, { ...draft(), items: Array(4).fill(draft().items[0]) },
    ...['', '<b>Task</b>', 'Task\u0000', 'onclick=run', 'javascript:run'].map((name) => ({ ...draft(), items: [{ ...draft().items[0], name }] })),
    ...[NaN, 0, 4, 481, 20.5].map((durationMinutes) => ({ ...draft(), items: [{ ...draft().items[0], durationMinutes }] })),
    { ...draft(), items: [{ ...draft().items[0], kind: 'send_email' }] },
  ]) assert.throws(() => validateDayPlan(value as DayPlanDraft));
});
test('overlap, overnight times and duplicated step names require an edit', () => {
  assert.throws(() => validateDayPlan({ ...draft(), items: [{ ...draft().items[0], startTime: '23:50' }] }));
  assert.throws(() => validateDayPlan({ ...draft(), items: [{ ...draft().items[0], startTime: '09:00' }, { ...draft().items[0], name: 'Next', startTime: '09:10' }] }));
  assert.throws(() => validateDayPlan({ ...draft(), items: [draft().items[0], draft().items[0]] }));
});
test('POST alone is not treated as verified success; a matching owned receipt is read back', async () => {
  const calls: { path: string; method?: string }[] = [];
  const result = await saveReviewedDayPlan(attempt(), async (path, options) => {
    calls.push({ path, method: options?.method }); return receipt();
  });
  assert.equal(result.status, 'confirmed');
  assert.deepEqual(calls.map((call) => call.path), ['/day-plans', `/day-plans/requests/${id}`]);
  assert.deepEqual(calls.map((call) => call.method), ['POST', undefined]);
});
test('a lost POST response is reconciled with GET, never automatically resent', async () => {
  let posts = 0, reads = 0;
  const result = await saveReviewedDayPlan(attempt(), async (_, options) => {
    if (options?.method === 'POST') { posts++; throw Error('Lost response'); }
    reads++; return receipt();
  });
  assert.equal(result.status, 'confirmed'); assert.equal(posts, 1); assert.equal(reads, 1);
});
test('a missing receipt is unconfirmed, not a failed or cancelled save', async () => {
  const result = await saveReviewedDayPlan(attempt(), async (_, options) => {
    if (options?.method) throw Error('Timeout');
    throw new ApiError('No committed receipt is visible yet', 404);
  });
  assert.equal(result.status, 'unconfirmed');
  if (result.status !== 'confirmed') assert.equal(result.notFound, true);
});
test('status recovery performs GET only', async () => {
  let calls = 0;
  const result = await checkDayPlanSave(attempt(), async (_, options) => {
    assert.equal(options?.method, undefined); calls++; return receipt();
  });
  assert.equal(calls, 1); assert.equal(result.status, 'confirmed');
});
test('a quota rejection is surfaced without pretending a partial plan was saved', async () => {
  let calls = 0;
  const result = await saveReviewedDayPlan(attempt(), async () => { calls++; throw new ApiError('Routine limit reached', 403); });
  assert.equal(calls, 1); assert.equal(result.status, 'rejected');
});
test('a receipt for different content or request is never accepted', async () => {
  for (const value of [{ ...receipt(), requestId: planId }, { ...receipt(), request: { ...draft(), date: '2026-12-04' } }]) {
    const result = await checkDayPlanSave(attempt(), async () => value);
    assert.equal(result.status, 'unconfirmed');
  }
});
test('malformed receipts and invented links are rejected before rendering', () => {
  for (const value of [null, {}, '<html>ok</html>', { ...receipt(), version: -1 },
    { ...receipt(), items: [] }, { ...receipt(), items: [{ ...receipt().items[0], habitId: planId }] },
    { ...receipt(), items: [{ ...receipt().items[0], name: 'Unreviewed task' }] },
  ]) assert.throws(() => parseSavedDayPlan(value));
});
test('a hung request is aborted and bounded without a retry', async () => {
  let calls = 0; let signal: AbortSignal | undefined;
  await assert.rejects(dayPlanRequest('/day-plans', undefined, async (_, options) => {
    calls++; signal = options?.signal; return new Promise(() => {});
  }, 10), /timed out/);
  assert.equal(calls, 1); assert.equal(signal!.aborted, true);
});
test('an explicit replay sends the exact same reviewed reference and payload', async () => {
  const original = attempt(); const bodies: unknown[] = [];
  const request = async (_: string, options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }) => {
    if (options?.method === 'POST') bodies.push(options.body);
    return receipt();
  };
  await saveReviewedDayPlan(original, request); await saveReviewedDayPlan(original, request);
  assert.deepEqual(bodies[0], bodies[1]);
  assert.deepEqual(bodies[0], { requestId: id, confirmed: true, plan: original.plan });
});
