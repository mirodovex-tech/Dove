/** Today is a server-backed view, never an optimistic completion receipt.
 * Writes are not retried automatically: a lost response may hide a completed
 * check-in/reward. A read reconciles the result before another action is allowed.
 */
export type TodayHabit = {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  effectiveSection: string | null;
  completed: boolean;
  status: 'pending' | 'completed' | 'partial' | 'frozen';
};
export type TodayResponse = {
  date: string;
  timezone: string;
  habits: TodayHabit[];
  summary: { total: number; completed: number; remaining: number };
};
export type TodayState = {
  data: TodayResponse | null;
  loading: boolean;
  pendingId: string | null;
  verified: boolean;
  error: string | null;
  notice: string;
};
type Request = (path: string, options?: {
  method?: 'GET' | 'PUT' | 'DELETE'; body?: unknown; signal?: AbortSignal;
}) => Promise<unknown>;

export function parseToday(value: unknown): TodayResponse {
  const day = value as TodayResponse | null;
  if (!day || typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
      typeof day.timezone !== 'string' || !Array.isArray(day.habits) || !day.summary)
    throw Error('Could not verify Today’s response. Refresh before making changes.');
  if (new Date(day.date + 'T00:00:00Z').toISOString().slice(0, 10) !== day.date)
    throw Error('Today’s date could not be verified.');
  // Also rejects an invalid IANA timezone before it reaches the rollover check.
  new Intl.DateTimeFormat('en-GB', { timeZone: day.timezone }).format(new Date());
  const ids = new Set<string>();
  for (const habit of day.habits) {
    if (!habit || typeof habit.id !== 'string' || !habit.id || ids.has(habit.id) ||
        typeof habit.name !== 'string' || typeof habit.completed !== 'boolean' ||
        !['pending', 'completed', 'partial', 'frozen'].includes(habit.status) ||
        habit.completed !== (habit.status === 'completed') ||
        ![habit.description, habit.icon, habit.startTime, habit.effectiveSection].every(
          (field) => field === null || typeof field === 'string') ||
        !(habit.durationMinutes === null || (Number.isFinite(habit.durationMinutes) && habit.durationMinutes > 0)))
      throw Error('Could not verify Today’s habits. Refresh before making changes.');
    ids.add(habit.id);
  }
  const completed = day.habits.filter((habit) => habit.completed).length;
  if (day.summary.total !== day.habits.length || day.summary.completed !== completed ||
      day.summary.remaining !== day.habits.filter((habit) => habit.status === 'pending' || habit.status === 'partial').length)
    throw Error('Today’s totals could not be verified. Refresh before making changes.');
  return day;
}

export function localDate(timezone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function createTodayProgress(
  request: Request, now: () => Date = () => new Date(), timeoutMs = 15_000,
) {
  async function boundedRequest(path: string, options?: Parameters<Request>[1]) {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        request(path, { ...options, signal: abort.signal }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(Error('Today’s status request timed out.'));
            abort.abort();
          }, timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  let state: TodayState = {
    data: null, loading: true, pendingId: null, verified: false, error: null, notice: '',
  };
  const listeners = new Set<() => void>();
  let readVersion = 0;
  const publish = (patch: Partial<TodayState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  async function refresh() {
    if (state.pendingId) return; // Never race a focus refresh against a write.
    const version = ++readVersion;
    publish({ loading: true, verified: false, notice: '' });
    try {
      const data = parseToday(await boundedRequest('/today'));
      if (version === readVersion)
        publish({ data, verified: true, error: null, notice: '' });
    } catch (error) {
      if (version === readVersion)
        publish({ verified: false, error: error instanceof Error ? error.message : 'Could not load Today.' });
    } finally {
      if (version === readVersion) publish({ loading: false });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh,
    async toggle(id: string) {
      // Synchronous lock stops double-clicks before React has rendered disabled.
      if (!state.verified || state.loading || state.pendingId || !state.data) return;
      const original = state.data;
      if (localDate(original.timezone, now()) !== original.date) {
        await refresh();
        publish({ notice: 'A new day has started. Review Today before checking anything off.' });
        return;
      }
      const habit = original.habits.find((item) => item.id === id);
      if (!habit) return;
      const completed = !habit.completed;
      publish({ pendingId: id, verified: false, error: null, notice: `Saving “${habit.name}”…` });
      let writeError = false;
      try {
        const receipt = await boundedRequest(`/habits/${encodeURIComponent(id)}/checkins/${original.date}`,
          completed ? { method: 'PUT', body: { status: 'completed' } } : { method: 'DELETE' });
        if (completed) {
          const result = receipt as { habitId?: string; date?: string; status?: string } | null;
          if (!result || result.habitId !== id || result.date !== original.date || result.status !== 'completed')
            throw Error('Check-in receipt could not be verified.');
        }
      } catch {
        writeError = true;
      }
      // Always reconcile actual totals/statuses, including server reward/skip rules.
      try {
        const data = parseToday(await boundedRequest('/today'));
        const savedHabit = data.habits.find((item) => item.id === id);
        if (data.date !== original.date) {
          publish({ data, verified: true, notice: 'A new day has started. Today is refreshed; the previous day’s change is not verified here.' });
        } else if (savedHabit?.status === (completed ? 'completed' : 'pending')) {
          publish({ data, verified: true, error: null,
            notice: `Today confirms “${habit.name}” is ${completed ? 'complete' : 'still to do'}.` });
        } else {
          publish({ data, verified: true, notice: '',
            error: writeError
              ? 'The save was not confirmed. Today has been refreshed. Review the current state before trying again.'
              : 'Today does not show the expected change. Review the refreshed state before making another change.' });
        }
      } catch {
        publish({ verified: false, notice: '', error: 'Could not verify the save. The last loaded view may be out of date. Refresh status before making another change; nothing will be resent automatically.' });
      } finally {
        publish({ pendingId: null });
      }
    },
  };
}
