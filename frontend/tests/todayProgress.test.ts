import test from 'node:test';
import assert from 'node:assert/strict';
import { createTodayProgress, localDate, parseToday } from '../src/lib/todayProgress';

const now = () => new Date('2026-12-03T10:00:00Z');
const snapshot = (completed = false, date = '2026-12-03') => ({
  date, timezone: 'Africa/Lusaka',
  habits: [{ id: 'habit-one', name: 'Finish application', description: null, icon: null,
    startTime: null, durationMinutes: null, effectiveSection: 'anytime',
    completed, status: completed ? 'completed' : 'pending' }],
  summary: { total: 1, completed: completed ? 1 : 0, remaining: completed ? 0 : 1 },
});
const receipt = { habitId: 'habit-one', date: '2026-12-03', status: 'completed' };
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

test('does not mark a habit complete until a server read confirms it', async () => {
  const write = deferred<unknown>(); let reads = 0;
  const store = createTodayProgress(async (_, options) => options?.method === 'PUT'
    ? write.promise : snapshot(++reads > 1), now);
  await store.refresh(); const saving = store.toggle('habit-one');
  assert.equal(store.getSnapshot().data!.summary.completed, 0);
  assert.equal(store.getSnapshot().pendingId, 'habit-one');
  assert.equal(store.getSnapshot().verified, false);
  write.resolve(receipt); await saving;
  assert.equal(store.getSnapshot().data!.summary.completed, 1);
  assert.equal(store.getSnapshot().verified, true);
  assert.match(store.getSnapshot().notice, /Today confirms/);
});

test('synchronous lock prevents double clicks and focus reads during a write', async () => {
  const write = deferred<unknown>(); let reads = 0, writes = 0;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method === 'PUT') { writes++; return write.promise; }
    return snapshot(++reads > 1);
  }, now);
  await store.refresh(); const saving = store.toggle('habit-one');
  await store.toggle('habit-one'); await store.refresh();
  assert.equal(writes, 1); assert.equal(reads, 1);
  write.resolve(receipt); await saving; assert.equal(reads, 2);
});

test('lost write response reconciles committed state without resending or promising rewards', async () => {
  let reads = 0, writes = 0;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method === 'PUT') { writes++; throw Error('Connection lost after commit'); }
    return snapshot(++reads > 1);
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(writes, 1); assert.equal(store.getSnapshot().error, null);
  assert.equal(store.getSnapshot().data!.summary.completed, 1);
  assert.doesNotMatch(store.getSnapshot().notice, /reward|token/i);
});

test('write failure plus old server state never claims completion', async () => {
  const store = createTodayProgress(async (_, options) => {
    if (options?.method) throw Error('Unavailable');
    return snapshot();
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(store.getSnapshot().data!.summary.completed, 0);
  assert.match(store.getSnapshot().error!, /not confirmed/);
});

test('unknown write and failed reconciliation lock controls; refresh only reads', async () => {
  let reads = 0, writes = 0, recovered = false;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method) { writes++; throw Error('Timeout'); }
    if (++reads > 1 && !recovered) throw Error('Offline');
    return snapshot(recovered);
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(store.getSnapshot().verified, false);
  assert.match(store.getSnapshot().error!, /nothing will be resent automatically/);
  await store.toggle('habit-one'); assert.equal(writes, 1);
  recovered = true; await store.refresh();
  assert.equal(writes, 1); assert.equal(store.getSnapshot().verified, true);
  assert.equal(store.getSnapshot().data!.summary.completed, 1);
});

test('undo uses DELETE, not a missed check-in, and reconciles server totals', async () => {
  const methods: string[] = []; let reads = 0;
  const store = createTodayProgress(async (path, options) => {
    if (options?.method) {
      methods.push(options.method); assert.equal(path, '/habits/habit-one/checkins/2026-12-03');
      return null;
    }
    return snapshot(++reads === 1);
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.deepEqual(methods, ['DELETE']);
  assert.equal(store.getSnapshot().data!.summary.remaining, 1);
  assert.match(store.getSnapshot().notice, /still to do/);
});

test('an HTTP success with mismatched readback is not completion evidence', async () => {
  const store = createTodayProgress(async (_, options) => options?.method ? receipt : snapshot(), now);
  await store.refresh(); await store.toggle('habit-one');
  assert.match(store.getSnapshot().error!, /does not show the expected change/);
  assert.equal(store.getSnapshot().notice, '');
});

test('malformed or unrelated PUT receipt still requires actual state verification', async () => {
  const store = createTodayProgress(async (_, options) => options?.method
    ? { ...receipt, habitId: 'someone-else' } : snapshot(), now);
  await store.refresh(); await store.toggle('habit-one');
  assert.match(store.getSnapshot().error!, /not confirmed/);
});

test('latest read wins when refresh responses arrive out of order', async () => {
  const first = deferred<unknown>(), second = deferred<unknown>(); let calls = 0;
  const store = createTodayProgress(async () => ++calls === 1 ? first.promise : second.promise, now);
  const a = store.refresh(), b = store.refresh();
  second.resolve(snapshot(true)); await b;
  first.resolve(snapshot(false)); await a;
  assert.equal(store.getSnapshot().data!.summary.completed, 1);
});

test('a stale read failure cannot erase a newer successful refresh', async () => {
  const first = deferred<unknown>(); let calls = 0;
  const store = createTodayProgress(async () => ++calls === 1 ? first.promise : snapshot(true), now);
  const a = store.refresh(); await store.refresh(); first.reject(Error('Old failure')); await a;
  assert.equal(store.getSnapshot().error, null); assert.equal(store.getSnapshot().verified, true);
});

test('date rollover before clicking only refreshes, never writes to yesterday', async () => {
  let reads = 0, writes = 0;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method) writes++;
    return snapshot(false, ++reads === 1 ? '2026-12-02' : '2026-12-03');
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(writes, 0); assert.equal(store.getSnapshot().data!.date, '2026-12-03');
  assert.match(store.getSnapshot().notice, /new day/);
});

test('rollover while saving does not verify yesterday using today’s state', async () => {
  let reads = 0;
  const store = createTodayProgress(async (_, options) => options?.method ? receipt
    : snapshot(false, ++reads === 1 ? '2026-12-03' : '2026-12-04'), now);
  await store.refresh(); await store.toggle('habit-one');
  assert.match(store.getSnapshot().notice, /previous day’s change is not verified/);
});

test('invalid totals and duplicate IDs are rejected rather than celebrated', () => {
  assert.throws(() => parseToday({ ...snapshot(), summary: { total: 1, completed: 1, remaining: 0 } }));
  const duplicate = snapshot(); duplicate.habits.push(duplicate.habits[0]);
  assert.throws(() => parseToday(duplicate));
  for (const value of [null, {}, '<html>error</html>', { ...snapshot(), timezone: 'not-a-zone' }])
    assert.throws(() => parseToday(value));
});

test('initial read failure leaves no actionable or invented empty day', async () => {
  let writes = 0;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method) writes++;
    throw Error('Offline');
  }, now);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(store.getSnapshot().data, null); assert.equal(writes, 0);
  assert.equal(store.getSnapshot().loading, false);
});

test('date computation uses the account timezone, not the driver/browser timezone', () => {
  const instant = new Date('2026-12-03T22:30:00Z');
  assert.equal(localDate('Africa/Lusaka', instant), '2026-12-04');
  assert.equal(localDate('America/New_York', instant), '2026-12-03');
});

test('subscriptions can detach without losing or duplicating a pending mutation', async () => {
  const write = deferred<unknown>(); let reads = 0, notifications = 0;
  const store = createTodayProgress(async (_, options) => options?.method ? write.promise : snapshot(++reads > 1), now);
  await store.refresh(); const unsubscribe = store.subscribe(() => notifications++);
  const saving = store.toggle('habit-one'); unsubscribe(); const before = notifications;
  write.resolve(receipt); await saving;
  assert.equal(notifications, before); assert.equal(store.getSnapshot().pendingId, null);
});


test('a hung write is bounded, then reconciled; it is never automatically retried', async () => {
  let reads = 0, writes = 0;
  let signal: AbortSignal | undefined;
  const store = createTodayProgress(async (_, options) => {
    if (options?.method) { writes++; signal = options.signal; return new Promise(() => {}); }
    return snapshot(++reads > 1);
  }, now, 10);
  await store.refresh(); await store.toggle('habit-one');
  assert.equal(writes, 1); assert.equal(signal!.aborted, true);
  assert.equal(store.getSnapshot().pendingId, null);
  assert.equal(store.getSnapshot().data!.summary.completed, 1);
});

test('a hung read releases the loading state but keeps completion locked', async () => {
  const store = createTodayProgress(async () => new Promise(() => {}), now, 10);
  await store.refresh();
  assert.equal(store.getSnapshot().loading, false);
  assert.equal(store.getSnapshot().verified, false);
  assert.match(store.getSnapshot().error!, /timed out/);
});


test('frozen and partial states retain actual backend meaning and totals', () => {
  const frozen = { ...snapshot(), habits: [{ ...snapshot().habits[0], status: 'frozen' }],
    summary: { total: 1, completed: 0, remaining: 0 } };
  assert.equal(parseToday(frozen).habits[0].completed, false);
  const partial = { ...snapshot(), habits: [{ ...snapshot().habits[0], status: 'partial' }] };
  assert.equal(parseToday(partial).summary.remaining, 1);
  assert.throws(() => parseToday({ ...snapshot(), habits: [{ ...snapshot().habits[0], status: 'frozen' }] }));
  assert.throws(() => parseToday({ ...snapshot(), habits: [{ ...snapshot().habits[0], status: 'completed' }] }));
});

test('invalid dates and invalid render fields are rejected before rendering', () => {
  assert.throws(() => parseToday(snapshot(false, '2026-02-30')));
  assert.throws(() => parseToday({ ...snapshot(), habits: [{ ...snapshot().habits[0], description: {} }] }));
});
