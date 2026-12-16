import { AppError } from '../../lib/errors.js';

const MAX_RETRY_AFTER_MS = 300_000;

/** Only normalized, bounded seconds ever leave the server. Never copy a raw
 * upstream header (or response body) into a public error. */
export function retryAfterHeaders(
  raw: string | null,
  nowMs = Date.now(),
): Record<string, string> | undefined {
  if (!raw?.trim()) return undefined;
  const value = raw.trim();
  const milliseconds = /^\d+(?:\.\d+)?$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - nowMs;
  if (!Number.isFinite(milliseconds)) return undefined;
  return {
    'Retry-After': String(
      Math.ceil(Math.max(1000, Math.min(MAX_RETRY_AFTER_MS, milliseconds)) / 1000),
    ),
  };
}

/** Deliberately exclude malformed/model-specific 400/404/invalid-output errors:
 * a compatible peer model on the same credentials can still be useful. */
export function isSharedUpstreamFailure(error: unknown): error is AppError {
  return (
    error instanceof AppError &&
    ['AI_RATE_LIMITED', 'AI_AUTH_ERROR', 'AI_QUOTA_EXCEEDED', 'AI_UNAVAILABLE'].includes(error.code)
  );
}

type State = {
  active: number;
  peak: number;
  epoch: number;
  failures: number;
  windowStart: number;
  openUntil: number;
  probeInFlight: boolean;
};
export type UpstreamHealth = {
  scope: 'process-local';
  groups: number;
  active: number;
  peakPerGroup: number;
  capacityRejected: number;
  maxActivePerGroup: number;
  closed: number;
  open: number;
  halfOpen: number;
  blockedAttempts: number;
  opened: number;
  probes: number;
};
export type CircuitPermit = {
  success(): void;
  failure(error: unknown): void;
};

/** One breaker per opaque configured credential/origin group, not per user.
 * Synchronous acquire admits exactly one half-open probe. No timer releases
 * actual work; older completions cannot close a newer open generation.
 * This is NOT a distributed/account-global quota manager or spend reservation.
 */
export function createUpstreamCircuit(domains: object[], now: () => number, maxActivePerGroup = 8) {
  if (!Number.isInteger(maxActivePerGroup) || maxActivePerGroup < 1)
    throw Error('Invalid upstream capacity');
  const states = new Map<object, State>();
  for (const domain of domains)
    states.set(domain, {
      active: 0,
      peak: 0,
      epoch: 0,
      failures: 0,
      windowStart: 0,
      openUntil: 0,
      probeInFlight: false,
    });
  let blockedAttempts = 0;
  let capacityRejected = 0;
  let opened = 0;
  let probes = 0;

  function stateFor(domain: object): State {
    const state = states.get(domain);
    if (!state) throw new Error('Unknown configured upstream domain');
    return state;
  }
  function retrySeconds(state: State): number {
    return Math.max(1, Math.ceil((state.openUntil - now()) / 1000));
  }
  function close(state: State) {
    state.epoch++;
    state.failures = 0;
    state.windowStart = 0;
    state.openUntil = 0;
    state.probeInFlight = false;
  }
  function open(state: State, durationMs: number) {
    state.epoch++;
    state.openUntil = now() + durationMs;
    state.probeInFlight = false;
    state.failures = 0;
    state.windowStart = 0;
    opened++;
  }

  return {
    acquire(
      domain: object,
    ):
      | { permit: CircuitPermit; retryAfterSeconds?: never }
      | { permit: null; retryAfterSeconds: number; reason: 'circuit' | 'capacity' } {
      const state = stateFor(domain);
      if (state.openUntil > now() || state.probeInFlight) {
        blockedAttempts++;
        return { permit: null, retryAfterSeconds: retrySeconds(state), reason: 'circuit' };
      }
      if (state.active >= maxActivePerGroup) {
        capacityRejected++;
        return { permit: null, retryAfterSeconds: 1, reason: 'capacity' };
      }
      state.active++;
      state.peak = Math.max(state.peak, state.active);
      const probe = state.openUntil !== 0;
      if (probe) {
        state.probeInFlight = true;
        probes++;
      }
      const epoch = state.epoch;
      let settled = false;
      const settle = (error?: unknown) => {
        if (settled) return;
        settled = true;
        state.active--;
        if (epoch !== state.epoch) return;
        if (!error || !isSharedUpstreamFailure(error)) {
          // A model/request-specific response still establishes reachability.
          if (probe) close(state);
          else if (!error) {
            state.failures = 0;
            state.windowStart = 0;
          }
          return;
        }
        const rawHint = Number(error.headers?.['Retry-After']);
        const hintMs =
          Number.isFinite(rawHint) && rawHint > 0
            ? Math.min(MAX_RETRY_AFTER_MS, Math.max(1000, rawHint * 1000))
            : undefined;
        if (error.code === 'AI_AUTH_ERROR' || error.code === 'AI_QUOTA_EXCEEDED') {
          open(state, MAX_RETRY_AFTER_MS);
          return;
        }
        if (error.code === 'AI_RATE_LIMITED') {
          open(state, hintMs ?? 60_000);
          return;
        }
        if (now() - state.windowStart > 10_000 || state.failures === 0) {
          state.windowStart = now();
          state.failures = 0;
        }
        state.failures++;
        if (probe || state.failures >= 3) open(state, Math.max(15_000, hintMs ?? 0));
      };
      return { permit: { success: () => settle(), failure: (error) => settle(error) } };
    },
    snapshot(): UpstreamHealth {
      let closed = 0,
        open = 0,
        halfOpen = 0,
        active = 0,
        peakPerGroup = 0;
      for (const state of states.values()) {
        active += state.active;
        peakPerGroup = Math.max(peakPerGroup, state.peak);
        if (state.probeInFlight || (state.openUntil !== 0 && state.openUntil <= now())) halfOpen++;
        else if (state.openUntil > now()) open++;
        else closed++;
      }
      return {
        scope: 'process-local',
        groups: states.size,
        active,
        peakPerGroup,
        capacityRejected,
        maxActivePerGroup,
        closed,
        open,
        halfOpen,
        blockedAttempts,
        opened,
        probes,
      };
    },
  };
}
