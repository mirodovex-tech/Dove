import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from './api';
import type { AiStatus } from './types';

type AsyncState<T> = {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
};

/**
 * Loads data and keeps it in state. The loader gets an AbortSignal so a
 * request is cancelled when the component unmounts or the inputs change.
 *
 * Pass `deps` as a stable list; when one changes, the data is loaded again.
 */
export function useAsync<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
): AsyncState<T> & {
  /** Change the loaded data without a request, for optimistic updates. */
  update: (change: (current: T | undefined) => T | undefined) => void;
  refresh: () => void;
} {
  const [state, setState] = useState<AsyncState<T>>({ data: undefined, error: undefined, loading: true });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    setState((current) => ({ ...current, loading: true }));
    loaderRef
      .current(controller.signal)
      .then((data) => {
        if (active) setState({ data, error: undefined, loading: false });
      })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setState({ data: undefined, error: error as ApiError, loading: false });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const update = useCallback((change: (current: T | undefined) => T | undefined) => {
    setState((current) => ({ ...current, data: change(current.data) }));
  }, []);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  return { ...state, update, refresh };
}

/**
 * Rule: "Under 1s -> show nothing."
 * Delays showing a skeleton/loader so fast cached or sub-second responses
 * never flash a loading state.
 */
export function useDelayedLoading(isLoading: boolean, delayMs = 350): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [isLoading, delayMs]);

  return isLoading && visible;
}

/**
 * Persists form input drafts in sessionStorage so navigating back or
 * switching tabs never wipes out what the user typed.
 */
export function useDraftState(
  storageKey: string | null,
  initialValue: string,
): [string, (next: string | ((prev: string) => string)) => void, () => void] {
  const [value, setValue] = useState<string>(() => {
    if (!storageKey) return initialValue;
    try {
      const saved = sessionStorage.getItem(storageKey);
      return saved !== null ? saved : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setDraft = useCallback(
    (next: string | ((prev: string) => string)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        if (storageKey) {
          try {
            if (resolved) sessionStorage.setItem(storageKey, resolved);
            else sessionStorage.removeItem(storageKey);
          } catch {
            // ignore storage errors
          }
        }
        return resolved;
      });
    },
    [storageKey],
  );

  const clearDraft = useCallback(() => {
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore storage errors
      }
    }
  }, [storageKey]);

  return [value, setDraft, clearDraft];
}

// The AI status changes only when the server is reconfigured, so it is loaded
// once and shared by every page that shows AI features.
let aiStatusRequest: Promise<AiStatus> | null = null;

export function resetAiStatus(): void {
  aiStatusRequest = null;
}

export function useAiStatus(): AsyncState<AiStatus> & { refresh: () => void } {
  const result = useAsync<AiStatus>(() => {
    // The request is shared, so it is not given a signal: one page leaving
    // must not cancel it for the next page.
    if (!aiStatusRequest) {
      aiStatusRequest = api.aiStatus().catch((error: unknown) => {
        aiStatusRequest = null;
        throw error;
      });
    }
    return aiStatusRequest;
  }, []);

  const refresh = useCallback(() => {
    resetAiStatus();
    result.refresh();
  }, [result.refresh]);

  return { data: result.data, error: result.error, loading: result.loading, refresh };
}
