import { browserTimezone, cityForTimezone } from './dates';

/**
 * The ONLY thing Dove takes from the device automatically is the clock and the
 * timezone it implies. Country and language are never auto-chosen — the person
 * picks those themselves, on the last screen.
 *
 * If we ever add real GPS, it goes here and nowhere else, and it may only be
 * used to confirm the time — never to fill in nationality, country or language.
 */
export type DeviceHints = {
  timezone: string;
  city: string;
  /** True when the browser gave us a real IANA zone rather than falling back to UTC. */
  confident: boolean;
};

export function readDeviceHints(): DeviceHints {
  const timezone = browserTimezone();
  return {
    timezone,
    city: cityForTimezone(timezone),
    confident: timezone !== 'UTC',
  };
}
