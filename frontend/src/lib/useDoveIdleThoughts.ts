import { useEffect, useRef, useState } from 'react';
import {
  canShowIdleThought,
  DOVE_IDLE_THOUGHTS,
  IDLE_THOUGHT_DURATION_MS,
} from './doveIdleThoughts';

/** Authored, local, text-only asides. No camera, microphone, API request or user profiling. */
export function useDoveIdleThoughts(active: boolean) {
  const [thought, setThought] = useState<(typeof DOVE_IDLE_THOUGHTS)[number] | null>(null);
  const shown = useRef(0),
    lastShown = useRef<number | null>(null);
  const next = useRef(Math.floor(Math.random() * DOVE_IDLE_THOUGHTS.length));
  useEffect(() => {
    setThought(null);
    if (!active) return;
    let lastActivity = Date.now(),
      expiry = 0;
    const clear = () => {
      clearTimeout(expiry);
      setThought(null);
    };
    const activity = () => {
      lastActivity = Date.now();
      clear();
    };
    const visibility = () => {
      activity();
    };
    const tick = window.setInterval(() => {
      const element = document.activeElement;
      const editing = !!element?.matches('input,textarea,select,[contenteditable="true"]');
      const now = Date.now();
      if (
        !canShowIdleThought({
          idleMs: now - lastActivity,
          sinceLastMs: lastShown.current === null ? Infinity : now - lastShown.current,
          shown: shown.current,
          visible: !document.hidden,
          blocked: editing || !!document.querySelector('[role="dialog"]'),
        })
      )
        return;
      setThought(DOVE_IDLE_THOUGHTS[next.current % DOVE_IDLE_THOUGHTS.length]);
      next.current++;
      shown.current++;
      lastShown.current = now;
      expiry = window.setTimeout(() => setThought(null), IDLE_THOUGHT_DURATION_MS);
    }, 1000);
    const events = ['pointerdown', 'keydown', 'scroll', 'input'] as const;
    events.forEach((event) =>
      window.addEventListener(event, activity, { capture: true, passive: true }),
    );
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(tick);
      clearTimeout(expiry);
      events.forEach((event) => window.removeEventListener(event, activity, true));
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [active]);
  return { thought: active ? thought : null, dismiss: () => setThought(null) };
}
