import { ApiError, api } from './api';
import { createHabitSchedule, type HabitSchedule } from './habitPresentation';
export type DayPlanItem = {
  kind: 'task'; name: string; startTime: string | null; durationMinutes: number;
} | {
  kind: 'habit'; name: string; startTime: string | null; durationMinutes: number; schedule: HabitSchedule;
};
export type DayPlanDraft = { date: string; items: DayPlanItem[] };
export type SavedDayPlanItem = {
  id: string; kind: 'task' | 'habit'; name: string; startTime: string | null;
  durationMinutes: number; schedule: HabitSchedule | null; habitId: string | null; completed: boolean;
};
export type SavedDayPlan = {
  id: string; requestId: string; date: string; version: number; createdAt: string; updatedAt: string;
  request: DayPlanDraft; items: SavedDayPlanItem[];
};
export type DayPlanAttempt = { requestId: string; plan: DayPlanDraft };
export type DayPlanRequest = (path: string, options?: {
  method?: 'GET' | 'POST' | 'PUT'; body?: unknown; signal?: AbortSignal;
}) => Promise<unknown>;
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function normalizeSchedule(schedule: HabitSchedule): HabitSchedule {
  if (!schedule || typeof schedule !== 'object') throw Error('Choose a routine schedule.');
  switch (schedule.type) {
    case 'daily': return { type: 'daily' };
    case 'specific_days': return createHabitSchedule(schedule.type, schedule.daysOfWeek, '');
    case 'times_per_week': return createHabitSchedule(schedule.type, [], String(schedule.targetPerWeek));
    case 'every_n_days': return createHabitSchedule(schedule.type, [], String(schedule.intervalDays));
    case 'monthly': return createHabitSchedule(schedule.type, [], String(schedule.dayOfMonth));
    default: throw Error('Choose a supported routine schedule.');
  }
}
export function validateDayPlan(value: DayPlanDraft): DayPlanDraft {
  if (!value || typeof value.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
      new Date(value.date + 'T00:00:00Z').toISOString().slice(0, 10) !== value.date)
    throw Error('Refresh Today to get the current planning date.');
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 3)
    throw Error('Choose one to three small steps for this focus plan.');
  const names = new Set<string>();
  const items = value.items.map((item): DayPlanItem => {
    if (!item || typeof item.name !== 'string') throw Error('Give each step a name.');
    const name = item.name.trim();
    if (!name || name.length > 80) throw Error('Step names must contain 1–80 characters.');
    // The review must match server sanitization: ask for plain text rather than
    // silently saving a different name than the one the person reviewed.
    if (/[<>\u0000-\u001f\u007f]|\b(?:javascript|vbscript|data:text\/html)\s*:|\bon[a-z]{2,20}\s*=/i.test(name))
      throw Error('Use a plain-text step name without markup or control characters.');
    if (names.has(name.toLocaleLowerCase())) throw Error('Give each step a distinct name.');
    names.add(name.toLocaleLowerCase());
    if (!Number.isInteger(item.durationMinutes) || item.durationMinutes < 5 || item.durationMinutes > 480)
      throw Error('Use a whole duration from 5 to 480 minutes.');
    if (item.startTime !== null && (typeof item.startTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.startTime)))
      throw Error('Use a 24-hour start time or leave it blank.');
    const fields = { name, startTime: item.startTime, durationMinutes: item.durationMinutes };
    if (item.kind === 'task') return { kind: 'task', ...fields };
    if (item.kind === 'habit') return { kind: 'habit', ...fields, schedule: normalizeSchedule(item.schedule) };
    throw Error('Choose Today only or Recurring habit for every step.');
  });
  const timed = items.filter((item) => item.startTime).map((item) => {
    const [hours, minutes] = item.startTime!.split(':').map(Number);
    return { start: hours * 60 + minutes, duration: item.durationMinutes };
  }).sort((a, b) => a.start - b.start);
  for (let index = 0; index < timed.length; index++) {
    if (timed[index].start + timed[index].duration > 1440) throw Error('A timed step runs into tomorrow. Adjust its start or duration.');
    if (index > 0 && timed[index].start < timed[index - 1].start + timed[index - 1].duration)
      throw Error('These timed steps overlap. Adjust them before saving.');
  }
  return { date: value.date, items };
}
export function parseSavedDayPlan(value: unknown): SavedDayPlan {
  const plan = value as SavedDayPlan | null;
  if (!plan || !uuid(plan.id) || !uuid(plan.requestId) || !Number.isInteger(plan.version) || plan.version < 1 ||
      typeof plan.createdAt !== 'string' || typeof plan.updatedAt !== 'string')
    throw Error('The saved plan could not be verified. Refresh its status.');
  const draft = validateDayPlan(plan.request);
  if (draft.date !== plan.date || !Array.isArray(plan.items) || plan.items.length !== draft.items.length)
    throw Error('The saved plan does not match its receipt.');
  const ids = new Set<string>();
  plan.items.forEach((item, index) => {
    const expected = draft.items[index];
    if (!item || !uuid(item.id) || ids.has(item.id) || item.kind !== expected.kind || item.name !== expected.name ||
        item.startTime !== expected.startTime || item.durationMinutes !== expected.durationMinutes || typeof item.completed !== 'boolean' ||
        (item.kind === 'task' && (item.habitId !== null || item.schedule !== null)) ||
        (item.kind === 'habit' && (!uuid(item.habitId) || JSON.stringify(normalizeSchedule(item.schedule!)) !== JSON.stringify(expected.kind === 'habit' ? expected.schedule : null))))
      throw Error('A saved step could not be verified. Refresh its status.');
    ids.add(item.id);
  });
  return plan;
}

export async function dayPlanRequest(path: string, options?: Parameters<DayPlanRequest>[1], request: DayPlanRequest = api, timeoutMs = 15_000) {
  const abort = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request(path, { ...options, signal: abort.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(Error('The plan request timed out. Its outcome may still need checking.')); abort.abort(); }, timeoutMs);
      }),
    ]);
  } finally { clearTimeout(timer); }
}
export type SaveCheck = { status: 'confirmed'; plan: SavedDayPlan } | {
  status: 'unconfirmed' | 'rejected'; message: string; notFound?: boolean;
};
export async function checkDayPlanSave(attempt: DayPlanAttempt, request: DayPlanRequest = api): Promise<SaveCheck> {
  try {
    const plan = parseSavedDayPlan(await dayPlanRequest(`/day-plans/requests/${attempt.requestId}`, undefined, request));
    if (plan.requestId !== attempt.requestId || JSON.stringify(validateDayPlan(plan.request)) !== JSON.stringify(attempt.plan))
      throw Error('The receipt does not match the plan you reviewed.');
    return { status: 'confirmed', plan };
  } catch (error) {
    return { status: 'unconfirmed', message: error instanceof Error ? error.message : 'The save status is not confirmed.',
      notFound: error instanceof ApiError && error.status === 404 };
  }
}
export async function saveReviewedDayPlan(attempt: DayPlanAttempt, request: DayPlanRequest = api): Promise<SaveCheck> {
  try {
    await dayPlanRequest('/day-plans', { method: 'POST', body: { requestId: attempt.requestId, confirmed: true, plan: attempt.plan } }, request);
  } catch (error) {
    if (error instanceof ApiError && [400, 401, 403, 409].includes(error.status))
      return { status: 'rejected', message: error.message };
    // A network error is not a failed transaction. Never automatically POST again.
  }
  return checkDayPlanSave(attempt, request);
}
