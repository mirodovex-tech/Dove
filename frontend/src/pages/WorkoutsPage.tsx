import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  ChevronDown,
  Dumbbell,
  Flame,
  Play,
  Sparkles,
  Timer,
} from 'lucide-react';
import { WorkoutPlayer } from '../components/WorkoutPlayer';
import { DoveThinking3D } from '../components/DoveThinking3D';
import { AiDisclaimerBanner } from '../components/ComplianceChrome';
import { Button, ErrorAlert, PageHeader, WorkoutsSkeleton, cx } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { useAsync, useDelayedLoading, useDraftState } from '../lib/hooks';
import type {
  BodyRegion,
  ExerciseDifficulty,
  ExerciseEquipment,
  WorkoutDay,
  WorkoutExercise,
} from '../lib/types';
import { getTodayWorkoutDayIndex } from '../lib/workoutCatalog';

const REGION_LABELS: Array<{ id: BodyRegion | 'all'; label: string }> = [
  { id: 'all', label: 'All body parts' },
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back & Posture' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'arms', label: 'Arms' },
  { id: 'core', label: 'Core & Abs' },
  { id: 'legs', label: 'Legs & Glutes' },
  { id: 'cardio_mobility', label: 'Cardio & Mobility' },
];

const GOAL_PRESETS = [
  'Full-Body Strength & Fitness',
  'Fat Loss & Conditioning',
  'Muscle Growth & Definition',
  'Core, Abs & Posture',
];

export default function WorkoutsPage() {
  const user = useUser();
  const { version, invalidate } = useData();
  const toast = useToast();

  const [tab, setTab] = useState<'schedule' | 'draft' | 'study'>('schedule');
  const [selectedRegion, setSelectedRegion] = useState<BodyRegion | 'all'>('all');
  const [expandedExercises, setExpandedExercises] = useState<Record<string, boolean>>({});
  const [activeSession, setActiveSession] = useState<{
    planId: string | null;
    day: WorkoutDay;
  } | null>(null);

  // Drafter form state
  const [goal, setGoal] = useDraftState('dove.draft.workout.goal', 'Full-Body Strength & Fitness');
  const [fitnessLevel, setFitnessLevel] = useState<ExerciseDifficulty>('beginner');
  const [equipment, setEquipment] = useState<ExerciseEquipment>('bodyweight');
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [focusBodyParts, setFocusBodyParts] = useState<BodyRegion[]>([]);
  const [createDailyHabit, setCreateDailyHabit] = useState(true);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<ApiError | null>(null);

  const planQuery = useAsync((signal) => api.workoutPlan(signal), [version]);
  const libraryQuery = useAsync((signal) => api.workoutLibrary(signal), []);
  const showWorkoutsSkeleton = useDelayedLoading(planQuery.loading && !planQuery.data, 350);

  const plan = planQuery.data?.plan ?? null;
  const recentLogs = planQuery.data?.recentLogs ?? [];
  const bodyParts = libraryQuery.data?.bodyParts ?? [];
  const allExercises = libraryQuery.data?.exercises ?? [];

  const todayDayIndex = getTodayWorkoutDayIndex();
  const [selectedDayIndex, setSelectedDayIndex] = useState(todayDayIndex);

  const selectedDay = useMemo(
    () => plan?.schedule.find((d) => d.dayIndex === selectedDayIndex) ?? plan?.schedule[0] ?? null,
    [plan, selectedDayIndex],
  );

  const filteredGuides = useMemo(
    () =>
      selectedRegion === 'all'
        ? bodyParts
        : bodyParts.filter((g) => g.region === selectedRegion),
    [bodyParts, selectedRegion],
  );

  const filteredExercises = useMemo(
    () =>
      selectedRegion === 'all'
        ? allExercises
        : allExercises.filter((ex) => ex.bodyRegion === selectedRegion),
    [allExercises, selectedRegion],
  );

  const toggleFocusRegion = (region: BodyRegion) => {
    setFocusBodyParts((prev) =>
      prev.includes(region) ? prev.filter((r) => r !== region) : [...prev, region],
    );
  };

  const toggleExerciseInstructions = (key: string) => {
    setExpandedExercises((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDraftSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (drafting) return;
    setDrafting(true);
    setDraftError(null);
    try {
      const res = await api.draftWorkout({
        goal: goal.trim() || 'Full-Body Strength & Fitness',
        fitnessLevel,
        equipment,
        daysPerWeek,
        focusBodyParts: focusBodyParts.length > 0 ? focusBodyParts : undefined,
        savePlan: true,
        createDailyHabit,
      });
      invalidate();
      setSelectedDayIndex(todayDayIndex);
      setTab('schedule');
      toast.show(
        `Drafted "${res.plan.title}"${res.habitCreated ? ' & added Guided Workout to Today' : ''}`,
        'success',
      );
    } catch (caught) {
      setDraftError(caught as ApiError);
    } finally {
      setDrafting(false);
    }
  };

  const startSingleExercisePractice = (ex: WorkoutExercise) => {
    setActiveSession({
      planId: plan?.id ?? null,
      day: {
        dayIndex: todayDayIndex,
        dayLabel: 'Quick Practice',
        isRestDay: false,
        focusTitle: `${ex.name} Practice`,
        targetBodyParts: [ex.bodyPartLabel],
        estimatedMinutes: 5,
        warmupTip: 'Take 30 seconds to loosen your joints before starting.',
        cooldownTip: 'Shake out the muscles and breathe slowly.',
        exercises: [ex],
      },
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workouts & Body Coach"
        subtitle="Dove-studied exercises by body part, custom daily schedules, and voice-coached countdowns."
        actions={
          selectedDay && !selectedDay.isRestDay ? (
            <Button
              size="sm"
              onClick={() => setActiveSession({ planId: plan?.id ?? null, day: selectedDay })}
            >
              <Play className="h-4 w-4" />
              Start Workout
            </Button>
          ) : (
            <Button size="sm" onClick={() => setTab('draft')}>
              <Sparkles className="h-4 w-4" />
              Draft Schedule
            </Button>
          )
        }
      />

      {/* Section Tabs */}
      <AiDisclaimerBanner compact />
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border-[1.5px] border-white/[0.14] bg-white/[0.04] p-1.5">
        {[
          { id: 'schedule' as const, shortLabel: 'Schedule', label: 'Daily Schedule', icon: Calendar },
          { id: 'draft' as const, shortLabel: 'Draft Plan', label: 'Dove Draft Plan', icon: Sparkles },
          { id: 'study' as const, shortLabel: 'Exercises', label: 'Body & Exercises', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cx(
                'flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition sm:px-4',
                active
                  ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-black'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAILY SCHEDULE */}
      {tab === 'schedule' && (
        <div className="space-y-4">
          {planQuery.loading && !planQuery.data ? (
            showWorkoutsSkeleton ? (
              <WorkoutsSkeleton />
            ) : null
          ) : !plan ? (
            <div className="card-tactile space-y-4 p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151717] text-white dark:bg-white dark:text-black">
                <Dumbbell className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-zinc-950 dark:text-white">No workout schedule drafted yet</h2>
                <p className="mx-auto max-w-md text-sm text-zinc-600 dark:text-zinc-400">
                  Let Dove study your target body parts and draft a complete 7-day exercise
                  schedule with step-by-step instructions and live voice coaching.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button loading={drafting} onClick={() => void handleDraftSubmit()}>
                  <Sparkles className="h-4 w-4" />
                  Auto-Draft 5-Day Schedule
                </Button>
                <Button variant="secondary" onClick={() => setTab('draft')}>
                  Customize Goal &amp; Body Parts
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Plan Summary */}
              <div className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                      Active Weekly Schedule · {plan.daysPerWeek} Days/Week · {plan.equipment}
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-zinc-950 dark:text-white">{plan.title}</h2>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{plan.coachNotes}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setTab('draft')}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Redraft Plan
                  </Button>
                </div>
              </div>

              {/* 7-Day Selector */}
              <div className="grid grid-cols-7 gap-1.5">
                {plan.schedule.map((d) => {
                  const isToday = d.dayIndex === todayDayIndex;
                  const isSelected = d.dayIndex === selectedDayIndex;
                  return (
                    <button
                      key={d.dayIndex}
                      type="button"
                      onClick={() => setSelectedDayIndex(d.dayIndex)}
                      className={cx(
                        'flex flex-col items-center rounded-xl border px-1 py-2 text-center transition',
                        isSelected
                          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white/[0.14] dark:text-white'
                          : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950 dark:border-white/[0.1] dark:bg-white/[0.02] dark:text-zinc-400 dark:hover:border-white/25 dark:hover:text-white',
                      )}
                    >
                      <span className="text-[10px] font-bold uppercase">
                        {d.dayLabel.slice(0, 3)}
                      </span>
                      <span className={cx('mt-0.5 text-[10px]', isSelected ? 'text-zinc-200 dark:text-zinc-300' : 'text-zinc-500 dark:text-zinc-400')}>
                        {d.isRestDay ? 'Rest' : `${d.exercises.length} ex`}
                      </span>
                      {isToday && (
                        <span className="mt-1 rounded bg-white px-1 text-[9px] font-bold text-black">
                          Today
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Day Exercises */}
              {selectedDay && (
                <div className="card-tactile space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3.5 dark:border-white/[0.08]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold tracking-wider text-zinc-600 uppercase dark:text-zinc-300">
                          {selectedDay.dayLabel}
                        </span>
                        {selectedDay.dayIndex === todayDayIndex && (
                          <span className="rounded-full bg-[#151717] px-2 py-0.5 text-[10px] font-bold text-white dark:bg-white dark:text-black">
                            Today’s Session
                          </span>
                        )}
                      </div>
                      <h3 className="mt-0.5 text-lg font-bold text-zinc-950 dark:text-white">
                        {selectedDay.focusTitle}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {selectedDay.targetBodyParts.map((bp) => (
                          <span
                            key={bp}
                            className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-300"
                          >
                            {bp}
                          </span>
                        ))}
                        {!selectedDay.isRestDay && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-300">
                            <Timer className="h-3 w-3" /> ~{selectedDay.estimatedMinutes} min
                          </span>
                        )}
                      </div>
                    </div>

                    {!selectedDay.isRestDay && (
                      <Button
                        onClick={() => setActiveSession({ planId: plan.id, day: selectedDay })}
                      >
                        <Play className="h-4 w-4" />
                        Start Workout
                      </Button>
                    )}
                  </div>

                  {selectedDay.isRestDay ? (
                    <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-zinc-300">
                      <p className="font-semibold text-zinc-950 dark:text-white">Active Recovery Day</p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">{selectedDay.warmupTip}</p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">{selectedDay.cooldownTip}</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        <strong className="text-zinc-900 dark:text-zinc-200">Warm-up:</strong> {selectedDay.warmupTip}
                      </p>

                      {selectedDay.exercises.map((ex, idx) => {
                        const rowKey = `${selectedDay.dayIndex}-${ex.id}-${idx}`;
                        const expanded = Boolean(expandedExercises[rowKey]);
                        return (
                          <div
                            key={rowKey}
                            className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-white/[0.1] dark:bg-white/[0.02]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-zinc-950 dark:text-white">
                                    {idx + 1}. {ex.name}
                                  </span>
                                  <span className="rounded-full border border-zinc-300 bg-zinc-200/70 px-2 py-0.5 text-[10px] font-bold text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-white">
                                    {ex.type === 'timed'
                                      ? `${ex.sets} × ${ex.durationSeconds}s`
                                      : `${ex.sets} × ${ex.reps} reps`}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                  Targets: {ex.musclesTargeted.join(', ')}
                                </p>
                                <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">{ex.howItHelps}</p>
                              </div>

                              <button
                                type="button"
                                onClick={() => toggleExerciseInstructions(rowKey)}
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:text-white"
                              >
                                How to do it
                                <ChevronDown
                                  className={cx(
                                    'h-3.5 w-3.5 transition-transform',
                                    expanded && 'rotate-180',
                                  )}
                                />
                              </button>
                            </div>

                            {expanded && (
                              <div className="mt-3 space-y-2 border-t border-zinc-200 pt-3 dark:border-white/[0.08]">
                                <ol className="space-y-1.5">
                                  {ex.instructions.map((step, sIdx) => (
                                    <li key={step} className="flex gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                                      <span className="font-bold text-zinc-950 dark:text-white">{sIdx + 1}.</span>
                                      <span>{step}</span>
                                    </li>
                                  ))}
                                </ol>
                                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                  <strong className="text-zinc-900 dark:text-zinc-200">Breathing:</strong>{' '}
                                  {ex.breathingCue} ·{' '}
                                  <strong className="text-zinc-900 dark:text-zinc-200">Avoid:</strong>{' '}
                                  {ex.commonMistake}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Recent Completed Workouts */}
              {recentLogs.length > 0 && (
                <section className="card p-4">
                  <h4 className="mb-2 text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                    Recent Completed Sessions
                  </h4>
                  <div className="space-y-1.5">
                    {recentLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300"
                      >
                        <span className="truncate font-medium text-zinc-950 dark:text-white">{log.focusTitle}</span>
                        <span className="shrink-0 text-zinc-600 dark:text-zinc-200">
                          {log.exercisesCompleted} exercises · +{log.xpEarned} XP
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: AI DRAFT SCHEDULE */}
      {tab === 'draft' && (
        <form onSubmit={handleDraftSubmit} className="card-tactile space-y-5 p-5">
          <div>
            <h2 className="text-base font-bold text-zinc-950 dark:text-white">Draft Your Daily Exercise Schedule</h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Dove pairs exercises with the exact muscles and body parts they help, balancing
              recovery and progression across the week.
              {(user.bodyWeightKg || user.heightCm) && (
                <>
                  {' '}
                  Using your profile metrics (
                  {user.bodyWeightKg ? `${user.bodyWeightKg} kg` : ''}
                  {user.bodyWeightKg && user.heightCm ? ' · ' : ''}
                  {user.heightCm ? `${user.heightCm} cm` : ''}).
                </>
              )}
            </p>
          </div>

          <div>
            <label className="label" htmlFor="workout-goal">
              Training Goal
            </label>
            <input
              id="workout-goal"
              className="input"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. Build strength, tone abs, improve stamina"
              required
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {GOAL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGoal(preset)}
                  className={cx(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    goal === preset
                      ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-black'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:text-zinc-950 dark:border-white/[0.12] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white',
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <p className="label" id="workout-level-label">
                Fitness Level
              </p>
              <div role="group" aria-labelledby="workout-level-label" className="flex flex-wrap gap-2">
                {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={fitnessLevel === lvl}
                    onClick={() => setFitnessLevel(lvl)}
                    className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-semibold capitalize transition ${
                      fitnessLevel === lvl
                        ? 'border-white bg-white text-black'
                        : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="label" id="workout-equipment-label">
                Equipment
              </p>
              <div role="group" aria-labelledby="workout-equipment-label" className="flex flex-wrap gap-2">
                {[
                  { id: 'bodyweight', label: 'Bodyweight (No gear)' },
                  { id: 'dumbbells', label: 'Dumbbells + Bodyweight' },
                  { id: 'bands', label: 'Resistance Bands' },
                  { id: 'gym', label: 'Full Gym' },
                ].map((eqOpt) => (
                  <button
                    key={eqOpt.id}
                    type="button"
                    aria-pressed={equipment === eqOpt.id}
                    onClick={() => setEquipment(eqOpt.id as ExerciseEquipment)}
                    className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                      equipment === eqOpt.id
                        ? 'border-white bg-white text-black'
                        : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {eqOpt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="label" id="workout-days-label">
                Days per Week
              </p>
              <div role="group" aria-labelledby="workout-days-label" className="flex flex-wrap gap-2">
                {[3, 4, 5, 6, 7].map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={daysPerWeek === d}
                    onClick={() => setDaysPerWeek(d)}
                    className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold tabular-nums transition ${
                      daysPerWeek === d
                        ? 'border-white bg-white text-black'
                        : 'border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {d} days / wk
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="label">Priority Body Parts (optional — leave empty for balanced full body)</p>
            <div className="flex flex-wrap gap-2">
              {REGION_LABELS.filter((r) => r.id !== 'all').map((r) => {
                const regionId = r.id as BodyRegion;
                const active = focusBodyParts.includes(regionId);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleFocusRegion(regionId)}
                    aria-pressed={active}
                    className={cx(
                      'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                      active
                        ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-black'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:text-zinc-950 dark:border-white/[0.12] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white',
                    )}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={createDailyHabit}
              onChange={(e) => setCreateDailyHabit(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 bg-transparent accent-zinc-900 dark:border-white/20 dark:accent-white"
            />
            Also add a “Guided Daily Workout” block to my Today habits (+2 XP when ticked)
          </label>

          <ErrorAlert error={draftError} />

          {drafting && (
            <DoveThinking3D
              title="Drafting Workout"
              promptHint={`${goal} workout schedule ${equipment}`}
            />
          )}

          <div className="flex justify-end">
            <Button type="submit" loading={drafting}>
              <Sparkles className="h-4 w-4" />
              Draft My Schedule
            </Button>
          </div>
        </form>
      )}

      {/* TAB 3: BODY PARTS & EXERCISE STUDY GUIDE */}
      {tab === 'study' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {REGION_LABELS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRegion(r.id)}
                className={cx(
                  'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                  selectedRegion === r.id
                    ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-black'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:text-zinc-950 dark:border-white/[0.12] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* Anatomical Study Cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredGuides.map((guide) => (
              <div key={guide.region} className="card space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-950 dark:text-white">
                    <Activity className="h-4 w-4 text-zinc-900 dark:text-white" />
                    {guide.label}
                  </h3>
                  <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:border-white/[0.12] dark:text-zinc-400">
                    {guide.recoveryHours}h recovery
                  </span>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300">{guide.roleInBody}</p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  <strong className="text-zinc-900 dark:text-zinc-200">Muscles:</strong> {guide.keyMuscles.join(', ')}
                </p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  <strong className="text-zinc-900 dark:text-zinc-200">Training rule:</strong>{' '}
                  {guide.trainingPrinciples}
                </p>
              </div>
            ))}
          </div>

          {/* Exercise Library */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              Studied Exercises ({filteredExercises.length})
            </h3>
            {filteredExercises.map((ex) => (
              <div key={ex.id} className="card space-y-2.5 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-zinc-950 dark:text-white">{ex.name}</h4>
                      <span className="rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-white">
                        {ex.type === 'timed'
                          ? `${ex.sets} × ${ex.durationSeconds}s`
                          : `${ex.sets} × ${ex.reps} reps`}
                      </span>
                      <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-[10px] text-zinc-600 capitalize dark:border-white/10 dark:text-zinc-400">
                        {ex.difficulty} · {ex.equipment}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">{ex.howItHelps}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Muscles: {ex.musclesTargeted.join(', ')}
                    </p>
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => startSingleExercisePractice(ex)}
                  >
                    <Flame className="h-3.5 w-3.5" />
                    Try with Coach
                  </Button>
                </div>

                <ol className="space-y-1 border-t border-zinc-200 pt-2.5 dark:border-white/[0.08]">
                  {ex.instructions.map((step, i) => (
                    <li key={step} className="flex gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                      <span className="font-bold text-zinc-950 dark:text-white">{i + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Guided Workout Player Overlay */}
      {activeSession && (
        <WorkoutPlayer
          planId={activeSession.planId}
          day={activeSession.day}
          onClose={() => setActiveSession(null)}
          onCompleted={() => invalidate()}
        />
      )}
    </div>
  );
}
