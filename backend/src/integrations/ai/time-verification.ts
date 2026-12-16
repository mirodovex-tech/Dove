import { z } from 'zod';
import { isValidTimezone } from '../../lib/dates.js';
import type { ModelDoveReply } from './dove.js';

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const timeBlocksSchema = z.object({
  blocks: z
    .array(z.object({ start: clock, end: clock }))
    .min(1)
    .max(20),
  expectedMinutes: z.number().int().min(1).max(1440).nullable(),
});
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function checkTimeBlocks(input: z.infer<typeof timeBlocksSchema>) {
  const { blocks, expectedMinutes } = timeBlocksSchema.parse(input);
  const ranges = blocks.map((b) => ({ start: minutes(b.start), end: minutes(b.end) }));
  if (ranges.some((r, i) => r.end <= r.start || (i > 0 && r.start < ranges[i - 1].end)))
    throw new Error(
      'Use ordered, non-overlapping, same-day time blocks; overnight or zero-length ranges need explicit dates.',
    );
  const activeMinutes = ranges.reduce((sum, r) => sum + r.end - r.start, 0);
  const elapsedMinutes = ranges.at(-1)!.end - ranges[0].start;
  return {
    activeMinutes,
    elapsedMinutes,
    gapMinutes: elapsedMinutes - activeMinutes,
    matchesExpectedElapsed: expectedMinutes === null ? null : elapsedMinutes === expectedMinutes,
    interpretation:
      'Elapsed time includes gaps; active time sums listed blocks. No event was saved.',
  };
}

export const utcTimeSchema = z.object({
  instant: z.iso
    .datetime()
    .describe(
      'An explicit UTC instant with Z, including the calendar date. Never infer ambiguous local time.',
    ),
  timeZone: z.string().max(100).refine(isValidTimezone, 'Use a valid IANA time zone.'),
});
export function convertUtcTime(input: z.infer<typeof utcTimeSchema>) {
  const { instant, timeZone } = utcTimeSchema.parse(input);
  const date = new Date(instant);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (key: string) => parts.find((p) => p.type === key)!.value;
  const localDate = `${part('year')}-${part('month')}-${part('day')}`;
  const localTime = `${part('hour')}:${part('minute')}`;
  const wallAsUtc = Date.UTC(
    +part('year'),
    +part('month') - 1,
    +part('day'),
    +part('hour'),
    +part('minute'),
    +part('second'),
  );
  return {
    utcInstant: date.toISOString(),
    timeZone,
    localDate,
    localTime,
    utcOffsetMinutes: Math.round((wallAsUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000),
    interpretation:
      'Offset from the runtime IANA timezone database at this instant; not a permanent recurrence offset.',
  };
}

/** Fixed reference data, not user instructions promoted into system context. */
export function timeReasoningContext(message: string): string {
  if (!/\b(?:UTC|DST|daylight[ -]saving|time[ -]?zone|fixed offset)\b/i.test(message)) return '';
  const winter = convertUtcTime({ instant: '2026-01-15T14:00:00Z', timeZone: 'America/New_York' });
  const summer = convertUtcTime({ instant: '2026-07-15T14:00:00Z', timeZone: 'America/New_York' });
  return `Verified time reference (Intl/IANA, example dates only): 2026-01-15 14:00 UTC is ${winter.localTime} in America/New_York (offset ${winter.utcOffsetMinutes} minutes); 2026-07-15 14:00 UTC is ${summer.localTime} there (offset ${summer.utcOffsetMinutes} minutes). Thus retaining the winter UTC instant shifts 09:00 to 10:00, not 08:00, in this example. For the user's specific dates/zones call convert_utc_time rather than generalising these offsets. Zone-aware wall-clock recurrence needs local time, IANA zone and recurrence rule. Floating time intentionally has no bound timezone and is not interchangeable with it. Ambiguous/nonexistent local DST times need an explicit resolution policy; never guess an instant.`;
}

/** Narrow output check: one unambiguous, contiguous, same-day checklist with a
 * claimed N-minute plan/session. Not a general maths/factual verifier. Withhold an
 * inconsistent proposal instead of silently changing a user's time budget.
 */
export function guardScheduleConsistency(reply: ModelDoveReply): ModelDoveReply {
  const schedules = reply.cards.filter(
    (c) =>
      c.items &&
      c.items.length >= 2 &&
      c.items.every((item) =>
        /^\s*(?:[01]\d|2[0-3]):[0-5]\d\s*[-–—]\s*(?:[01]\d|2[0-3]):[0-5]\d\b/.test(item),
      ),
  );
  if (schedules.length !== 1) return reply;
  const claims = [
    ...reply.cards
      .filter((c) => c.type === 'dove_message')
      .map((c) => c.body)
      .join(' ')
      .matchAll(/\b(\d{1,4})[ -]minute\s+(?:plan|session|schedule)\b/gi),
  ];
  if (claims.length !== 1) return reply;
  const blocks = schedules[0].items!.map((item) => {
    const m = item.match(/^\s*(\d\d:\d\d)\s*[-–—]\s*(\d\d:\d\d)/)!;
    return { start: m[1], end: m[2] };
  });
  try {
    const check = checkTimeBlocks({ blocks, expectedMinutes: Number(claims[0][1]) });
    if (check.gapMinutes !== 0 || check.matchesExpectedElapsed) return reply;
    return {
      bubble_mood: 'focused',
      delivery: {
        mode: 'focused',
        expression: 'apologetic',
        laugh: 'none',
        phrase_expressions: [],
      },
      cards: [
        {
          type: 'dove_message',
          title: 'This timing needs correction',
          body: `I caught a mismatch in the proposed plan: its listed blocks span ${check.elapsedMinutes} minutes, not the claimed ${Number(claims[0][1])}. I am withholding that inconsistent proposal rather than presenting it as a checked plan.`,
          items: null,
          video_query: null,
          action_label: null,
        },
      ],
      quick_replies: [],
    };
  } catch {
    return reply;
  } // Ambiguous/invalid ranges are not silently "fixed" here.
}
