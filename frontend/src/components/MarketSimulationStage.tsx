import { useEffect, useMemo, useState } from 'react';
import { Briefcase, CheckCircle2, Layers, MapPin, Send, Sparkles, Users } from 'lucide-react';
import { SafetyActionMenu } from './SafetyActions';
import { cx } from './ui';

export type IncomeClass = 'Low' | 'Modest' | 'Middle' | 'Upper-middle' | 'High';

export type SimulatedPersonaSeed = {
  id: number;
  name: string;
  age: number;
  role: string;
  income: IncomeClass;
  location: string;
};

const FIRST_NAMES = [
  'Liam', 'Emma', 'Noah', 'Olivia', 'Mateo', 'Sofia', 'Kenji', 'Mei', 'Arjun', 'Priya',
  'Lucas', 'Clara', 'Daniel', 'Hannah', 'Benjamin', 'Lydia', 'Patrick', 'Faith', 'Samuel', 'Miriam',
  'Amina', 'Kofi', 'Zainab', 'Tunde', 'Wanjiku', 'Brian', 'Elena', 'Marcus', 'Chloe', 'Ethan',
  'Tariq', 'Nadia', 'Hassan', 'Rachel', 'Isaac', 'Fatima', 'Yusuf', 'Zoe', 'Victor', 'Grace',
  'Gabriel', 'Camila', 'Hugo', 'Amara', 'Soren', 'Freya', 'Rohan', 'Ananya', 'Diego', 'Lucia',
];

const LAST_NAMES = [
  'Miller', 'Brooks', 'Garcia', 'Silva', 'Tanaka', 'Kim', 'Patel', 'Sharma', 'Chen', 'Lim',
  'Rossi', 'Weber', 'Dubois', 'Bennett', 'Hughes', 'Novak', 'Kowalski', 'Santos', 'Al-Mansoor', 'Khoury',
  'Okafor', 'Mensah', 'Kamau', 'Ndlovu', 'Adeyemi', 'Diallo', 'Haddad', 'Farouk', 'Nakamura', 'Park',
  'Lindqvist', 'Jensen', 'Moreau', 'Costa', 'Fernandez', 'Wright', 'Campbell', 'Murphy', 'Nguyen', 'Tran',
];

const ROLES = [
  'Primary school teacher',
  'University student',
  'Small grocery shop owner',
  'Registered nurse',
  'Software developer',
  'Civil engineer',
  'Accountant',
  'Market trader',
  'Café owner',
  'Freelance graphic designer',
  'Logistics coordinator',
  'Human resources officer',
  'Commercial farmer',
  'Pharmacist',
  'Operations manager',
  'Electrician',
  'Stay-at-home parent',
  'Marketing consultant',
  'Retired civil servant',
  'Bank teller',
];

const INCOMES: readonly IncomeClass[] = ['Low', 'Modest', 'Middle', 'Upper-middle', 'High'];

const LOCATIONS = [
  'New York, USA',
  'San Francisco, USA',
  'Austin, USA',
  'London, UK',
  'Toronto, Canada',
  'Berlin, Germany',
  'Paris, France',
  'Tokyo, Japan',
  'Seoul, South Korea',
  'Singapore',
  'Dubai, UAE',
  'Sydney, Australia',
  'São Paulo, Brazil',
  'Nairobi, Kenya',
  'Johannesburg, South Africa',
  'Lagos, Nigeria',
  'Accra, Ghana',
  'Bangalore, India',
  'Melbourne, Australia',
  'Berlin, Germany',
];

export const SIMULATED_PERSONA_PANEL: SimulatedPersonaSeed[] = Array.from(
  { length: 100 },
  (_, index) => {
    const id = index + 1;
    const first = FIRST_NAMES[(index * 7 + 3) % FIRST_NAMES.length];
    const last = LAST_NAMES[(index * 11 + 5) % LAST_NAMES.length];
    const age = 19 + ((index * 13 + 7) % 49);
    const role = ROLES[index % ROLES.length];
    const income = INCOMES[(index * 3 + Math.floor(index / 10)) % INCOMES.length];
    const location = LOCATIONS[(index * 5 + Math.floor(index / 20)) % LOCATIONS.length];
    return {
      id,
      name: `${first} ${last}`,
      age,
      role,
      income,
      location,
    };
  },
);

export const CLASS_STYLES: Record<
  IncomeClass,
  { badge: string; dot: string; bar: string; short: string }
> = {
  Low: {
    badge: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-200',
    dot: 'bg-zinc-400',
    bar: 'bg-zinc-400',
    short: 'Low',
  },
  Modest: {
    badge: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
    dot: 'bg-amber-400',
    bar: 'bg-amber-400',
    short: 'Modest',
  },
  Middle: {
    badge: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
    dot: 'bg-sky-400',
    bar: 'bg-sky-400',
    short: 'Middle',
  },
  'Upper-middle': {
    badge: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-300',
    dot: 'bg-indigo-400',
    bar: 'bg-indigo-400',
    short: 'Upper-mid',
  },
  High: {
    badge: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
    bar: 'bg-emerald-400',
    short: 'High',
  },
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function getClassBadgeClass(income: string): string {
  if (income in CLASS_STYLES) {
    return CLASS_STYLES[income as IncomeClass].badge;
  }
  return 'border-white/15 bg-white/[0.06] text-zinc-300';
}

export function MarketSimulationStage({
  pitch,
  backendReady = false,
  onAnimationComplete,
}: {
  pitch: string;
  /** True once the API response has returned and we can sprint cleanly to 100%. */
  backendReady?: boolean;
  onAnimationComplete?: () => void;
}) {
  // Progress spans 0..200:
  //   0..100   => Phase 1: Building 100 people across classes, names, roles, locations
  //   100..200 => Phase 2: Pitching the product idea to all 100 people
  const [step, setStep] = useState(0);

  useEffect(() => {
    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      setStep((prev) => {
        if (backendReady) {
          // Finish smoothly once backend data is already in hand (minimum ~3.2s full sequence)
          if (prev >= 200) return 200;
          const stepInc = elapsed > 2800 ? 8 : 5;
          return Math.min(200, prev + stepInc);
        }
        // Without backendReady yet: build 0->100 in ~1.6s, then pitch up to 192 and hold
        if (prev < 100) return Math.min(100, prev + 4);
        if (prev < 192) return Math.min(192, prev + 2);
        return 192;
      });
    }, 55);

    return () => window.clearInterval(timer);
  }, [backendReady]);

  useEffect(() => {
    if (backendReady && step >= 200 && onAnimationComplete) {
      const t = window.setTimeout(onAnimationComplete, 260);
      return () => window.clearTimeout(t);
    }
  }, [backendReady, step, onAnimationComplete]);

  const builtCount = Math.min(100, step);
  const pitchedCount = Math.max(0, step - 100);
  const isPitching = step >= 100;

  const classCounts = useMemo(() => {
    const counts: Record<IncomeClass, { built: number; total: number }> = {
      Low: { built: 0, total: 0 },
      Modest: { built: 0, total: 0 },
      Middle: { built: 0, total: 0 },
      'Upper-middle': { built: 0, total: 0 },
      High: { built: 0, total: 0 },
    };
    SIMULATED_PERSONA_PANEL.forEach((p, idx) => {
      counts[p.income].total += 1;
      if (idx < builtCount) counts[p.income].built += 1;
    });
    return counts;
  }, [builtCount]);

  // Show the latest 4 people currently being built (Phase 1) or pitched to (Phase 2)
  const activeFeed = useMemo(() => {
    const cursor = isPitching ? Math.max(1, pitchedCount) : Math.max(1, builtCount);
    const start = Math.max(0, cursor - 4);
    return SIMULATED_PERSONA_PANEL.slice(start, cursor).reverse();
  }, [isPitching, builtCount, pitchedCount]);

  const cleanPitch = pitch.trim().replace(/^["']|["']$/g, '').slice(0, 140);

  return (
    <div
      className="rounded-2xl border border-sky-500/25 bg-[#090b10] p-4 shadow-[0_20px_50px_-24px_rgba(56,189,248,0.28)] sm:p-5"
      role="status"
      aria-live="polite"
    >
      {/* Top Stage Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-500/15 text-sky-300">
            {isPitching ? (
              <Send className="h-4 w-4 animate-pulse" aria-hidden />
            ) : (
              <Users className="h-4 w-4 animate-pulse" aria-hidden />
            )}
          </span>
          <div>
            <p className="text-sm font-semibold text-white">
              {isPitching
                ? 'Step 2 · Pitching Idea to All 100 Dove Customers'
                : 'Step 1 · Building 100 Dove Customer Personas'}
            </p>
            <p className="text-xs text-zinc-400">
              {isPitching
                ? 'Distributing your product pitch across all 5 income classes & buyer roles…'
                : 'Generating diverse socioeconomic classes, job roles, ages, and cities…'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cx(
              'chip border text-[11px] font-semibold tabular-nums',
              !isPitching
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
            )}
          >
            1. Built {builtCount}/100
          </span>
          <span
            className={cx(
              'chip border text-[11px] font-semibold tabular-nums',
              isPitching
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                : 'border-white/10 bg-white/[0.04] text-zinc-400',
            )}
          >
            2. Pitched {pitchedCount}/100
          </span>
        </div>
      </div>

      {/* Pitch Target Banner (lights up cleanly in Step 2 or shows target pitch) */}
      <div
        className={cx(
          'mt-3.5 flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs transition-all',
          isPitching
            ? 'border-sky-500/35 bg-sky-500/[0.08] text-sky-100'
            : 'border-white/[0.08] bg-white/[0.025] text-zinc-300',
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles
            className={cx('h-3.5 w-3.5 shrink-0', isPitching ? 'text-sky-300' : 'text-zinc-400')}
            aria-hidden
          />
          <span className="truncate">
            <strong className="font-semibold text-white">Idea being tested:</strong>{' '}
            {cleanPitch || 'Your product pitch'}
          </span>
        </div>
        {backendReady && step < 200 && onAnimationComplete && (
          <button
            type="button"
            onClick={onAnimationComplete}
            className="shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.14]"
          >
            View results →
          </button>
        )}
      </div>

      {/* Main Grid: Class Breakdown + 10x10 Node Matrix | Live Persona Feed */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* Left: Economic Classes + 100-Buyer Matrix */}
        <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Layers className="h-3.5 w-3.5 text-sky-300" aria-hidden />
              Buyer Classes &amp; 100-Node Panel
            </span>
            <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
              {Math.round((step / 200) * 100)}%
            </span>
          </div>

          {/* 5 Socioeconomic Class Meters */}
          <div className="space-y-1.5">
            {INCOMES.map((cls) => {
              const info = classCounts[cls];
              const pct = Math.round((info.built / Math.max(1, info.total)) * 100);
              const style = CLASS_STYLES[cls];
              return (
                <div key={cls} className="flex items-center gap-2 text-[11px]">
                  <span className="w-20 shrink-0 font-medium text-zinc-300">{style.short}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={cx('h-full rounded-full transition-all duration-150', style.bar)}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-zinc-400 tabular-nums">
                    {info.built}/{info.total}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 10x10 Cohort Matrix */}
          <div className="pt-1">
            <div className="grid grid-cols-10 gap-1" aria-label="100 Dove customer nodes">
              {SIMULATED_PERSONA_PANEL.map((person, idx) => {
                const isBuilt = idx < builtCount;
                const isPitched = idx < pitchedCount;
                const isActive =
                  (!isPitching && idx === builtCount - 1) ||
                  (isPitching && idx === pitchedCount - 1);
                const clsDot = CLASS_STYLES[person.income].dot;
                return (
                  <div
                    key={person.id}
                    title={`${person.name} · ${person.income} class · ${person.role}`}
                    className={cx(
                      'h-2.5 rounded-[3px] transition-all duration-150',
                      isActive && 'scale-125 bg-white ring-2 ring-sky-400',
                      !isActive && isPitched && 'bg-emerald-400/85',
                      !isActive && !isPitched && isBuilt && clsDot,
                      !isBuilt && 'bg-white/[0.06]',
                    )}
                  />
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-500">
              <span>Each block = 1 Dove customer</span>
              <span>{isPitching ? 'Green = Pitched & scored' : 'Colored = Built by class'}</span>
            </div>
          </div>
        </div>

        {/* Right: Live Feed of Personas with Class, Name, Role & Status */}
        <div className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200">
              {isPitching ? 'Live Pitch Stream' : 'Live Persona Generator'}
            </span>
            <span className="text-[11px] text-sky-300 tabular-nums">
              {isPitching ? `Pitching #${Math.max(1, pitchedCount)}` : `Creating #${Math.max(1, builtCount)}`}
            </span>
          </div>

          <div className="space-y-2">
            {activeFeed.map((person, index) => {
              const clsStyle = CLASS_STYLES[person.income];
              const isLead = index === 0;
              return (
                <div
                  key={`${isPitching ? 'p' : 'b'}-${person.id}`}
                  className={cx(
                    'flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-all',
                    isLead
                      ? 'border-sky-500/35 bg-sky-500/[0.07]'
                      : 'border-white/[0.06] bg-white/[0.02] opacity-80',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-zinc-900 text-[11px] font-bold text-white">
                      {initialsOf(person.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-semibold text-white">
                          {person.name}, {person.age}
                        </p>
                        <span
                          className={cx(
                            'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                            clsStyle.badge,
                          )}
                        >
                          {person.income} class
                        </span>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Briefcase className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden />
                          {person.role}
                        </span>
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden />
                          {person.location}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={cx(
                      'shrink-0 text-[11px] font-medium',
                      isPitching
                        ? isLead
                          ? 'text-sky-300'
                          : 'inline-flex items-center gap-1 text-emerald-300'
                        : 'text-zinc-300',
                    )}
                  >
                    {isPitching ? (
                      isLead ? (
                        'Pitching…'
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                          Scored
                        </>
                      )
                    ) : isLead ? (
                      'Building…'
                    ) : (
                      'Ready'
                    )}
                  </span>
                  <SafetyActionMenu
                    compact
                    targetType="persona_post"
                    targetId={`sim-persona-${person.id}`}
                    reportedUserId={`sim-persona-${person.id}`}
                    authorLabel={person.name}
                    contentSnapshot={`${person.name}, ${person.role} in ${person.location}`}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
