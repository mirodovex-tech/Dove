import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cx } from './ui';

type Slot = { time: string; label: string; kind: 'deep' | 'body' | 'admin' | 'rest' };

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Dove building the week, in front of you.
 * The days fill in one at a time, blocks land on real times, and the
 * morning/evening anchor lines draw themselves. Nothing here awards points
 * or shows confetti — it just looks like someone competent is working.
 */
export function BuildingSchedule({
  progress,
  city,
  firstName,
  onDone,
}: {
  progress: number;
  city: string;
  firstName: string;
  /** Fired when the schedule has fully drawn. */
  onDone?: () => void;
}) {
  const [drawn, setDrawn] = useState(0);
  const firedRef = useRef(false);

  // 7 days, filled in step with progress
  useEffect(() => {
    const target = Math.min(7, Math.floor((progress / 100) * 7.4));
    const id = window.setTimeout(() => setDrawn(target), 140);
    return () => window.clearTimeout(id);
  }, [progress]);

  useEffect(() => {
    if (drawn >= 7 && !firedRef.current) {
      firedRef.current = true;
      const id = window.setTimeout(() => onDone?.(), 620);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [drawn, onDone]);

  const week = useMemo<Slot[][]>(
    () => [
      [
        { time: '06:00', label: 'Body — movement', kind: 'body' },
        { time: '09:00', label: 'Deep work', kind: 'deep' },
        { time: '20:30', label: 'Close the day', kind: 'rest' },
      ],
      [
        { time: '06:00', label: 'Body — movement', kind: 'body' },
        { time: '10:00', label: 'Deep work', kind: 'deep' },
        { time: '18:00', label: 'Review the week', kind: 'admin' },
      ],
      [
        { time: '07:00', label: 'Sleep in', kind: 'rest' },
        { time: '11:00', label: 'Money admin', kind: 'admin' },
      ],
      [
        { time: '06:00', label: 'Body — movement', kind: 'body' },
        { time: '09:30', label: 'Deep work', kind: 'deep' },
      ],
      [
        { time: '08:00', label: 'Deep work', kind: 'deep' },
        { time: '17:00', label: 'People & follow-ups', kind: 'admin' },
      ],
      [
        { time: '09:00', label: 'Free — you earned it', kind: 'rest' },
      ],
      [
        { time: '10:00', label: 'Plan next week', kind: 'admin' },
        { time: '19:00', label: 'Wind down', kind: 'rest' },
      ],
    ],
    [],
  );

  const kindClass = {
    deep: 'bg-[#2E5E4E]',
    body: 'bg-[#C4703F]',
    admin: 'bg-[#B8862F]',
    rest: 'bg-[#CFE0D6]',
  } as const;

  const lines = [
    'Reading what you told me…',
    'Finding your quiet hours…',
    'Placing the things that matter first…',
    'Leaving room to breathe…',
    'Making it repeat every day…',
  ];
  const lineIndex = Math.min(lines.length - 1, Math.floor(progress / 21));

  return (
    <div className="w-full">
      {/* the assistant orb, breathing while it thinks */}
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-5 h-20 w-20">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#2E5E4E]/10" />
          <span className="absolute inset-2 rounded-full bg-[radial-gradient(circle_at_32%_28%,#ffffff,#E7EFEA_42%,#9DBBAC_78%,#5D8574)] shadow-[0_10px_26px_-8px_rgba(46,94,78,.5),inset_0_-6px_14px_rgba(46,94,78,.25)]" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight text-[#1F2421] dark:text-white sm:text-2xl">
          Laying out your week, {firstName}
        </h2>
        <p
          className="mt-1.5 h-5 text-sm text-[#4A554E] transition-opacity duration-300 dark:text-zinc-400"
          aria-live="polite"
        >
          {lines[lineIndex]}
        </p>
      </div>

      {/* the week drawing itself */}
      <div className="mt-7 grid grid-cols-7 gap-1.5 sm:gap-2">
        {DAY_LABELS.map((day, dayIdx) => {
          const filled = dayIdx < drawn;
          return (
            <div key={day} className="min-w-0">
              <p
                className={cx(
                  'mb-1.5 text-center text-[10px] font-bold tracking-wide uppercase transition-colors duration-300',
                  filled ? 'text-[#2E5E4E] dark:text-zinc-200' : 'text-[#B9C4BC] dark:text-zinc-600',
                )}
              >
                {day}
              </p>
              <div
                className={cx(
                  'min-h-[86px] space-y-1 rounded-xl border p-1 transition-all duration-500',
                  filled
                    ? 'border-[#CFE0D6] bg-white shadow-sm dark:border-white/15 dark:bg-white/[0.06]'
                    : 'border-[#EDF1EE] bg-[#FAFCFA] dark:border-white/[0.05] dark:bg-white/[0.02]',
                )}
              >
                {filled
                  ? week[dayIdx].map((slot, slotIdx) => (
                      <span
                        key={slot.label}
                        className="block rounded-md px-1 py-0.5"
                        style={{
                          animation: `dove-slot-in .38s cubic-bezier(.22,1,.36,1) ${
                            slotIdx * 90
                          }ms both`,
                        }}
                      >
                        <span className="block font-mono text-[8px] leading-tight tabular-nums text-[#8A9189]">
                          {slot.time}
                        </span>
                        <span className="block text-[8.5px] leading-tight font-semibold text-[#1F2421] dark:text-zinc-100">
                          {slot.label}
                        </span>
                        <span
                          className={cx(
                            'mt-0.5 block h-[3px] w-full rounded-full',
                            kindClass[slot.kind],
                          )}
                        />
                      </span>
                    ))
                  : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* progress, stated plainly */}
      <div className="mx-auto mt-6 w-full max-w-sm">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4ECE7] dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-[#2E5E4E] transition-all duration-700 ease-out dark:bg-white"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-[#8A9189]">
          <span className="inline-flex items-center gap-1.5">
            {drawn >= 7 ? (
              <>
                <Check className="h-3 w-3 stroke-[3] text-[#2E5E4E]" aria-hidden />
                Week built
              </>
            ) : (
              `Day ${Math.min(7, drawn + 1)} of 7`
            )}
          </span>
          <span className="font-mono tabular-nums">{progress}%</span>
        </div>
      </div>

      <p className="mt-4 text-center text-[11px] text-[#8A9189]">
        Planning in your clock — {city}. This takes about five seconds.
      </p>
    </div>
  );
}
