/**
 * Dove's blink.
 *
 * The face is a drawn loop, and the loop blinks twice in eleven seconds. That is
 * too rare to read as alive and too rigid to react to anything. This hook owns a
 * blink of its own, on a human rhythm:
 *
 *   - every 2.6–5.8 s, jittered so it is never metronomic
 *   - 90 ms to shut, a 40 ms hold, 110 ms to open: the shape of a real blink
 *   - now and then a double blink, which is how people blink when they are
 *     thinking or reading
 *   - nothing at all when the tab is hidden, or when the reader asked for
 *     reduced motion
 *
 * `signal` fires exactly one blink per new value, so any component can make him
 * blink in response to something (a new message, an answer, an error).
 */
import { useEffect, useRef, useState } from 'react';

type Options = {
  /** Enable automatic blinking. Explicit signals still work when false. */
  enabled?: boolean;
  signal?: number;
};

/** 0 shut → 1 open, over one blink's ~240 ms. */
function blinkAmountAt(elapsed: number): number {
  const SHUT = 90;
  const HOLD = 40;
  const OPEN = 110;

  if (elapsed < SHUT) {
    // Ease in: the lid accelerates into the blink.
    const t = elapsed / SHUT;
    return t * t;
  }
  if (elapsed < SHUT + HOLD) return 1;
  if (elapsed < SHUT + HOLD + OPEN) {
    const t = (elapsed - SHUT - HOLD) / OPEN;
    // Ease out: the lid drops back open and settles.
    return 1 - (1 - Math.pow(1 - t, 2.2));
  }
  return 0;
}

export function useDoveBlink({ enabled = true, signal }: Options = {}) {
  const [amount, setAmount] = useState(0);
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const startRef = useRef<number | null>(null);
  const queueRef = useRef<number[]>([]);
  const nextAtRef = useRef(0);
  const lastSignal = useRef(signal);

  /** Queue one blink, or two in quick succession for a double blink. */
  const fire = (double = false) => {
    const now = performance.now();
    queueRef.current.push(now);
    if (double) queueRef.current.push(now + 340);
  };

  // A new signal value means "blink now".
  useEffect(() => {
    if (signal === undefined || signal === lastSignal.current) return;
    lastSignal.current = signal;
    fire();
  }, [signal]);

  useEffect(() => {
    if (reduced) {
      setAmount(0);
      startRef.current = null;
      queueRef.current = [];
      nextAtRef.current = 0;
      return undefined;
    }
    if (!enabled) nextAtRef.current = 0;
    if (!enabled && queueRef.current.length === 0 && startRef.current === null) return undefined;
    if (enabled && nextAtRef.current === 0) {
      nextAtRef.current = performance.now() + 1800 + Math.random() * 2200;
    }

    let raf = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        raf = requestAnimationFrame(tick);
        return;
      }

      // Start the next blink when it is due. Sometimes twice.
      if (enabled && startRef.current === null && now >= nextAtRef.current) {
        const double = Math.random() < 0.18;
        fire(double);
        nextAtRef.current = now + (double ? 340 : 0) + 2600 + Math.random() * 3200;
      }

      // Take the next queued blink.
      if (startRef.current === null && queueRef.current.length > 0) {
        startRef.current = queueRef.current.shift()!;
      }

      if (startRef.current !== null) {
        const elapsed = now - startRef.current;
        const next = blinkAmountAt(elapsed);
        setAmount((prev) => (Math.abs(prev - next) < 0.02 ? prev : next));
        if (elapsed > 260) {
          startRef.current = null;
          setAmount(0);
        }
      }

      // Thumbnails with auto-blink off do no continuous animation work.
      if (enabled || startRef.current !== null || queueRef.current.length > 0) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, signal, reduced]);

  return amount;
}
