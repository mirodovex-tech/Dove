/**
 * DoveFactsFeed — one place that tells Dove what is actually going on.
 *
 * `DoveBubble` renders in the layout and knows nothing about the user. Rather
 * than thread a provider through every page, this hook fetches the two things
 * that matter (today's checklist and the habit list) and publishes them as a
 * `dove:facts` event whenever they change.
 *
 * It is deliberately cheap and quiet:
 *   - re-fetches only when the data version bumps (a check-in, a new habit)
 *   - every failure is swallowed; a missing fact is `undefined`, which the
 *     inference reads as "unknown" rather than "bad news"
 *   - it never fetches in the signup/onboarding flow
 */
import { useEffect, useRef } from 'react';
import { api } from '../../lib/api';
import { useData } from '../../context/DataContext';
import type { DoveFacts } from './doveContext';

export function useDoveFactsFeed(enabled: boolean) {
  const { version } = useData();
  const lastVersion = useRef(-1);

  useEffect(() => {
    if (!enabled) return;
    if (lastVersion.current === version) return;
    lastVersion.current = version;

    let cancelled = false;

    void (async () => {
      let today: Awaited<ReturnType<typeof api.today>> | null = null;
      let habits: Awaited<ReturnType<typeof api.habits>> | null = null;

      try {
        today = await api.today();
      } catch {
        // No plan yet, offline, or mid-signup. Unknown is a valid answer.
      }
      try {
        habits = await api.habits(false);
      } catch {
        // Same.
      }
      if (cancelled) return;

      const summary = today?.summary;
      const streak = habits?.habits?.reduce(
        (best: number, h: { stats?: { currentStreak?: number } }) =>
          Math.max(best, h.stats?.currentStreak ?? 0),
        0,
      );

      const anyEver = (habits?.habits ?? []).some((h) => (h.stats?.totalCheckins ?? 0) > 0);
      const touchedToday = summary
        ? summary.completed > 0
        : (habits?.habits ?? []).some((h) => h.stats?.completedToday);

      const facts: DoveFacts = {
        hour: new Date().getHours(),
        completed: summary?.completed,
        total: summary?.total,
        streak,
        touchedToday,
        // "Returning" needs a gap in days, which this payload does not carry.
        // Left undefined on purpose: he does not claim to know what he cannot.
        daysInARow: anyEver ? streak : 0,
      };

      window.dispatchEvent(new CustomEvent('dove:facts', { detail: facts }));
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, version]);

  /* Keep the clock honest: the hour is a fact too, and "it is late" should
     start being true at 23:00 without waiting for a data change. */
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      window.dispatchEvent(
        new CustomEvent('dove:facts', { detail: { hour: new Date().getHours() } }),
      );
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
}
