import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Dumbbell,
  Flame,
  Mic,
  MicOff,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { api, errorMessage } from '../lib/api';
import { triggerHaptic } from '../lib/gamification';
import type { WorkoutDay, WorkoutExercise } from '../lib/types';
import { Button, cx } from './ui';

type PlayerPhase = 'countdown' | 'exercising' | 'rest' | 'complete';

const MID_EXERCISE_ENCOURAGEMENTS = [
  'Keep on, you can do this! Stay strong!',
  'Great form! Keep pushing, you have got this!',
  'Control your breathing and keep going!',
  'Stay locked in — every single rep counts!',
  'You are doing awesome, keep that pace!',
];

const POST_EXERCISE_ENCOURAGEMENTS = [
  'Awesome job! Shake it out and keep going — you are unstoppable!',
  'Crushed it! Catch your breath and let us roll into the next move!',
  'Strong finish! Stay proud and keep moving forward!',
  'Way to push through! Next exercise is coming right up — you can do this!',
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function formatSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function WorkoutPlayer({
  planId,
  day,
  onClose,
  onCompleted,
}: {
  planId: string | null;
  day: WorkoutDay;
  onClose: () => void;
  onCompleted?: () => void;
}) {
  const voice = useVoice();
  const toast = useToast();

  const exercises = day.exercises;
  const [phase, setPhase] = useState<PlayerPhase>('countdown');
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [setIdx, setSetIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(true);
  const [countdownSeconds, setCountdownSeconds] = useState(4);
  const [exerciseSecondsLeft, setExerciseSecondsLeft] = useState<number>(
    exercises[0]?.type === 'timed' ? (exercises[0].durationSeconds ?? 30) : 0,
  );
  const [restSecondsLeft, setRestSecondsLeft] = useState(15);
  const [elapsedWorkoutSeconds, setElapsedWorkoutSeconds] = useState(0);
  const [repActiveSeconds, setRepActiveSeconds] = useState(0);
  const [completedSets, setCompletedSets] = useState<Record<number, boolean[]>>(() => {
    const init: Record<number, boolean[]> = {};
    exercises.forEach((ex, idx) => {
      init[idx] = Array.from({ length: ex.sets }, () => false);
    });
    return init;
  });
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [savedXp, setSavedXp] = useState<number | null>(null);
  const [lastCoachLine, setLastCoachLine] = useState<string>(
    'Get ready! Your Dove coach will guide every move.',
  );

  // Voice Command ("Done" / "Next" / "Finished")
  const wake = useWakeWord();
  const recognitionSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const [micEnabled, setMicEnabled] = useState(() => getSpeechRecognitionCtor() !== null);
  const [heardPhrase, setHeardPhrase] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    wake.pauseWakeListener(micEnabled);
    return () => wake.pauseWakeListener(false);
  }, [micEnabled, wake]);

  const spokenFiveSecRef = useRef<string | null>(null);
  const spokenHalfwayRef = useRef<string | null>(null);
  const encouragementIdxRef = useRef(0);

  const currentExercise: WorkoutExercise | undefined = exercises[exerciseIdx];

  const speakCoach = useCallback(
    (id: string, text: string, mood: 'encouraging' | 'focused' | 'celebratory' = 'encouraging') => {
      setLastCoachLine(text);
      if (!voiceCoachEnabled) return;
      voice.speakText(`workout-${id}`, text, mood);
    },
    [voice, voiceCoachEnabled],
  );

  // Initial intro speech when player opens
  useEffect(() => {
    const first = exercises[0];
    if (!first) return;
    speakCoach(
      'intro',
      `Starting ${day.focusTitle}! First up: ${first.name}, helping your ${first.bodyPartLabel}. ${first.instructions[0]} Ready in 3, 2, 1!`,
      'encouraging',
    );
    return () => {
      voice.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track total active workout seconds
  useEffect(() => {
    if (paused || phase === 'complete') return;
    const id = window.setInterval(() => {
      setElapsedWorkoutSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, phase]);

  // Countdown phase (4s -> GO!)
  useEffect(() => {
    if (phase !== 'countdown' || paused) return;
    const id = window.setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          const ex = exercises[exerciseIdx];
          if (ex) {
            setExerciseSecondsLeft(ex.type === 'timed' ? (ex.durationSeconds ?? 30) : 0);
            setRepActiveSeconds(0);
            spokenFiveSecRef.current = null;
            spokenHalfwayRef.current = null;
            setPhase('exercising');
            if (ex.type === 'timed') {
              speakCoach(
                `start-${exerciseIdx}`,
                `Go! ${ex.name} for ${ex.durationSeconds ?? 30} seconds. Keep on, you can do it!`,
                'focused',
              );
            } else {
              speakCoach(
                `start-${exerciseIdx}`,
                `Go! ${ex.name}, ${ex.reps ?? 12} reps. ${ex.breathingCue} Say done when you finish!`,
                'focused',
              );
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, paused, exerciseIdx, exercises, speakCoach]);

  const finishWorkout = useCallback(async () => {
    setPhase('complete');
    triggerHaptic('celebrate');
    speakCoach(
      'complete',
      `Amazing job! You completed all ${exercises.length} exercises in ${day.focusTitle}. You earned plus 2 XP — keep this momentum going!`,
      'celebratory',
    );
    setSavingCompletion(true);
    try {
      const res = await api.completeWorkout({
        planId,
        dayIndex: day.dayIndex,
        focusTitle: day.focusTitle,
        exercisesCompleted: exercises.length,
        durationSeconds: Math.max(30, elapsedWorkoutSeconds),
      });
      setSavedXp(res.xpEarned);
      toast.show(`Workout complete! +${res.xpEarned} XP earned`, 'success');
      onCompleted?.();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSavingCompletion(false);
    }
  }, [day.dayIndex, day.focusTitle, elapsedWorkoutSeconds, exercises.length, onCompleted, planId, speakCoach, toast]);

  const completeCurrentSet = useCallback(() => {
    if (!currentExercise || phase !== 'exercising') return;
    triggerHaptic('tap');

    // Tick the current set in checklist state
    setCompletedSets((prev) => {
      const copy = { ...prev };
      const arr = [...(copy[exerciseIdx] ?? [])];
      arr[setIdx] = true;
      copy[exerciseIdx] = arr;
      return copy;
    });

    const hasMoreSets = setIdx + 1 < currentExercise.sets;
    if (hasMoreSets) {
      const nextSet = setIdx + 1;
      setSetIdx(nextSet);
      const restSec = Math.min(20, Math.max(10, Math.round(currentExercise.restSeconds / 2)));
      setRestSecondsLeft(restSec);
      setPhase('rest');
      speakCoach(
        `set-done-${exerciseIdx}-${setIdx}`,
        `Set ${setIdx + 1} done! Quick ${restSec} second breather, then keep pushing for set ${nextSet + 1}!`,
        'encouraging',
      );
      return;
    }

    // Completed all sets of this exercise!
    const nextExIdx = exerciseIdx + 1;
    if (nextExIdx >= exercises.length) {
      void finishWorkout();
      return;
    }

    const nextEx = exercises[nextExIdx];
    const postCue =
      POST_EXERCISE_ENCOURAGEMENTS[exerciseIdx % POST_EXERCISE_ENCOURAGEMENTS.length];
    const restSec = currentExercise.restSeconds || 20;
    setExerciseIdx(nextExIdx);
    setSetIdx(0);
    setRestSecondsLeft(restSec);
    setPhase('rest');
    speakCoach(
      `ex-done-${exerciseIdx}`,
      `${postCue} Next up is ${nextEx.name} for your ${nextEx.bodyPartLabel}. Rest ${restSec} seconds and get ready!`,
      'celebratory',
    );
  }, [currentExercise, exerciseIdx, exercises, finishWorkout, phase, setIdx, speakCoach]);

  // Keep a ref to completeCurrentSet for SpeechRecognition & timers
  const completeSetRef = useRef(completeCurrentSet);
  completeSetRef.current = completeCurrentSet;

  // Timed Exercise Countdown + "Only 5 more seconds!" + Midpoint encouragement
  useEffect(() => {
    if (phase !== 'exercising' || paused || !currentExercise) return;

    if (currentExercise.type === 'timed') {
      const total = currentExercise.durationSeconds ?? 30;
      const halfway = Math.floor(total / 2);
      const setKey = `${exerciseIdx}-${setIdx}`;

      const id = window.setInterval(() => {
        setExerciseSecondsLeft((prev) => {
          const next = prev - 1;
          if (next === halfway && total >= 16 && spokenHalfwayRef.current !== setKey) {
            spokenHalfwayRef.current = setKey;
            speakCoach(
              `half-${setKey}`,
              'Halfway there! Keep on, you can do it!',
              'encouraging',
            );
          }
          if (next === 5 && spokenFiveSecRef.current !== setKey) {
            spokenFiveSecRef.current = setKey;
            speakCoach(`five-${setKey}`, 'Only 5 more seconds!', 'celebratory');
          }
          if (next <= 0) {
            window.setTimeout(() => completeSetRef.current(), 80);
            return 0;
          }
          return next;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }

    // Rep-based exercise: periodic voice encouragement while exercising
    const id = window.setInterval(() => {
      setRepActiveSeconds((prev) => {
        const next = prev + 1;
        if (next > 0 && next % 15 === 0) {
          const cue =
            MID_EXERCISE_ENCOURAGEMENTS[
              encouragementIdxRef.current % MID_EXERCISE_ENCOURAGEMENTS.length
            ];
          encouragementIdxRef.current += 1;
          speakCoach(`rep-cue-${exerciseIdx}-${setIdx}-${next}`, cue, 'encouraging');
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, paused, currentExercise, exerciseIdx, setIdx, speakCoach]);

  // Rest countdown -> transitions into next set or exercise
  useEffect(() => {
    if (phase !== 'rest' || paused) return;
    const id = window.setInterval(() => {
      setRestSecondsLeft((prev) => {
        if (prev <= 1) {
          const ex = exercises[exerciseIdx];
          if (ex) {
            setExerciseSecondsLeft(ex.type === 'timed' ? (ex.durationSeconds ?? 30) : 0);
            setRepActiveSeconds(0);
            spokenFiveSecRef.current = null;
            spokenHalfwayRef.current = null;
            setPhase('exercising');
            if (ex.type === 'timed') {
              speakCoach(
                `go-${exerciseIdx}-${setIdx}`,
                `Go! ${ex.name}, set ${setIdx + 1}, ${ex.durationSeconds ?? 30} seconds! Keep pushing!`,
                'focused',
              );
            } else {
              speakCoach(
                `go-${exerciseIdx}-${setIdx}`,
                `Go! ${ex.name}, set ${setIdx + 1} — ${ex.reps ?? 12} reps. ${ex.instructions[0]}`,
                'focused',
              );
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, paused, exerciseIdx, setIdx, exercises, speakCoach]);

  // Hands-free SpeechRecognition listener ("done", "finished", "complete", "next")
  useEffect(() => {
    if (!micEnabled || !recognitionSupported || phase !== 'exercising' || paused) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    let stopped = false;
    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i]?.[0]?.transcript?.trim().toLowerCase() ?? '';
        if (!transcript) continue;
        if (/\b(done|finished|finish|complete|completed|next|ready)\b/.test(transcript)) {
          setHeardPhrase(transcript);
          window.setTimeout(() => setHeardPhrase(null), 1800);
          completeSetRef.current();
          break;
        }
      }
    };
    rec.onerror = () => {
      // Quietly handle mic permission denial or no-speech timeout
    };
    rec.onend = () => {
      if (!stopped && micEnabled && phase === 'exercising' && !paused) {
        try {
          rec.start();
        } catch {
          // ignore restart errors
        }
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
    } catch {
      setMicEnabled(false);
    }

    return () => {
      stopped = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, [micEnabled, recognitionSupported, phase, paused]);

  const skipRest = () => {
    if (phase !== 'rest') return;
    const ex = exercises[exerciseIdx];
    if (!ex) return;
    setRestSecondsLeft(0);
    setExerciseSecondsLeft(ex.type === 'timed' ? (ex.durationSeconds ?? 30) : 0);
    setRepActiveSeconds(0);
    spokenFiveSecRef.current = null;
    spokenHalfwayRef.current = null;
    setPhase('exercising');
    speakCoach(
      `skip-${exerciseIdx}-${setIdx}`,
      ex.type === 'timed'
        ? `Go! ${ex.name} for ${ex.durationSeconds ?? 30} seconds!`
        : `Go! ${ex.name}, ${ex.reps ?? 12} reps! Say done when finished.`,
      'focused',
    );
  };

  const toggleManualExerciseTick = (targetExIdx: number, targetSetIdx: number) => {
    setCompletedSets((prev) => {
      const copy = { ...prev };
      const arr = [...(copy[targetExIdx] ?? [])];
      arr[targetSetIdx] = !arr[targetSetIdx];
      copy[targetExIdx] = arr;
      return copy;
    });
    triggerHaptic('tap');
  };

  const totalSetsCount = exercises.reduce((sum, ex) => sum + ex.sets, 0);
  const doneSetsCount = Object.values(completedSets).reduce(
    (sum, arr) => sum + arr.filter(Boolean).length,
    0,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guided workout player"
      className="fixed inset-0 z-50 flex flex-col bg-[#050507] text-zinc-100"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.1] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wider text-[#99a3ff] uppercase">
            {day.dayLabel} · Guided Workout
          </p>
          <h2 className="truncate text-base font-bold text-white sm:text-lg">{day.focusTitle}</h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !voiceCoachEnabled;
              setVoiceCoachEnabled(next);
              if (!next) voice.stop();
            }}
            aria-label={voiceCoachEnabled ? 'Mute Dove voice coach' : 'Enable Dove voice coach'}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
              voiceCoachEnabled
                ? 'border-[#5E6AD2]/40 bg-[#5E6AD2]/15 text-[#99a3ff]'
                : 'border-white/[0.12] bg-white/[0.04] text-zinc-400',
            )}
          >
            {voiceCoachEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{voiceCoachEnabled ? 'Coach ON' : 'Muted'}</span>
          </button>

          {recognitionSupported && (
            <button
              type="button"
              onClick={() => setMicEnabled((v) => !v)}
              aria-label={micEnabled ? 'Turn off hands-free Done voice listener' : 'Turn on hands-free Done voice listener'}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                micEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/[0.12] bg-white/[0.04] text-zinc-400',
              )}
            >
              {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{micEnabled ? 'Say "Done"' : 'Mic off'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              voice.stop();
              onClose();
            }}
            aria-label="Exit workout"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Progress Bar */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
              <span>
                Exercise {Math.min(exerciseIdx + 1, exercises.length)} of {exercises.length} ·{' '}
                {doneSetsCount}/{totalSetsCount} sets ticked
              </span>
              <span className="font-mono tabular-nums">{formatSeconds(elapsedWorkoutSeconds)}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#151717] transition-all duration-300 dark:bg-gradient-to-r dark:from-[#5E6AD2] dark:to-emerald-400"
                style={{
                  width: `${Math.round((doneSetsCount / Math.max(1, totalSetsCount)) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Live AI Voice Coach Banner */}
          <div className="flex items-center gap-3 rounded-xl border border-[#5E6AD2]/30 bg-[#5E6AD2]/10 px-4 py-3">
            <Sparkles className="h-4 w-4 shrink-0 text-[#99a3ff]" aria-hidden />
            <p className="flex-1 text-xs font-medium text-zinc-200 sm:text-sm">{lastCoachLine}</p>
            {heardPhrase && (
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                Heard: “{heardPhrase}”
              </span>
            )}
          </div>

          {/* Phase Views */}
          {phase === 'complete' ? (
            <div className="card-tactile space-y-4 p-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="text-2xl font-bold text-white">Workout Complete!</h3>
              <p className="text-sm text-zinc-400">
                You completed {exercises.length} exercises ({doneSetsCount} sets) in{' '}
                {formatSeconds(elapsedWorkoutSeconds)}.
              </p>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1.5 text-sm font-bold text-emerald-300">
                <Flame className="h-4 w-4" />
                {savingCompletion ? 'Saving session…' : `+${savedXp ?? 2} XP Earned`}
              </div>
              <div className="pt-2">
                <Button
                  onClick={() => {
                    voice.stop();
                    onClose();
                  }}
                >
                  Back to Dove
                </Button>
              </div>
            </div>
          ) : (
            currentExercise && (
              <div className="card-tactile space-y-5 p-5 sm:p-6">
                {/* Exercise Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-[#5E6AD2]/40 bg-[#5E6AD2]/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[#99a3ff] uppercase">
                        {currentExercise.bodyPartLabel}
                      </span>
                      <span className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300">
                        Set {setIdx + 1} of {currentExercise.sets}
                      </span>
                    </div>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      {currentExercise.name}
                    </h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      Helps: {currentExercise.howItHelps}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {currentExercise.musclesTargeted.map((m) => (
                        <span
                          key={m}
                          className="rounded-md border border-white/[0.1] bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-300"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Active Countdown / Timer / Rep Controls */}
                <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-5 text-center">
                  {phase === 'countdown' && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold tracking-widest text-amber-300 uppercase">
                        Get Ready
                      </p>
                      <p className="font-mono text-6xl font-bold text-white tabular-nums">
                        {countdownSeconds}
                      </p>
                      <p className="text-xs text-zinc-400">Starting exercise countdown…</p>
                    </div>
                  )}

                  {phase === 'rest' && (
                    <div className="space-y-3">
                      <p className="text-xs font-bold tracking-widest text-sky-300 uppercase">
                        Rest &amp; Catch Your Breath
                      </p>
                      <p className="font-mono text-5xl font-bold text-white tabular-nums">
                        {formatSeconds(restSecondsLeft)}
                      </p>
                      <div className="flex justify-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setPaused((p) => !p)}>
                          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                          {paused ? 'Resume' : 'Pause'}
                        </Button>
                        <Button size="sm" onClick={skipRest}>
                          <SkipForward className="h-4 w-4" />
                          Skip rest &amp; go
                        </Button>
                      </div>
                    </div>
                  )}

                  {phase === 'exercising' && currentExercise.type === 'timed' && (
                    <div className="space-y-3">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest text-emerald-300 uppercase">
                        <Timer className="h-4 w-4" />
                        Timed Hold / Interval
                      </div>
                      <p
                        className={cx(
                          'font-mono text-6xl font-bold tabular-nums',
                          exerciseSecondsLeft <= 5 ? 'text-amber-300' : 'text-white',
                        )}
                      >
                        {formatSeconds(exerciseSecondsLeft)}
                      </p>
                      {exerciseSecondsLeft <= 5 && exerciseSecondsLeft > 0 && (
                        <p className="text-sm font-bold text-amber-300">
                          Only {exerciseSecondsLeft} more second
                          {exerciseSecondsLeft === 1 ? '' : 's'}!
                        </p>
                      )}
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <Button size="sm" variant="secondary" onClick={() => setPaused((p) => !p)}>
                          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                          {paused ? 'Resume' : 'Pause'}
                        </Button>
                        <Button size="sm" onClick={completeCurrentSet}>
                          <Check className="h-4 w-4" />
                          Finish early &amp; tick ✓
                        </Button>
                      </div>
                    </div>
                  )}

                  {phase === 'exercising' && currentExercise.type === 'reps' && (
                    <div className="space-y-3">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest text-[#99a3ff] uppercase">
                        <Dumbbell className="h-4 w-4" />
                        Rep-Based Set
                      </div>
                      <p className="text-5xl font-bold text-white tabular-nums">
                        {currentExercise.reps ?? 12} reps
                      </p>
                      <p className="text-xs text-zinc-400">
                        {micEnabled
                          ? 'Say “Done” out loud when finished, or tap below to tick off.'
                          : 'Tap below when you finish all reps for this set.'}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <Button size="sm" variant="secondary" onClick={() => setPaused((p) => !p)}>
                          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                          {paused ? 'Resume' : 'Pause'}
                        </Button>
                        <Button size="md" onClick={completeCurrentSet}>
                          <Check className="h-4 w-4" />
                          I’m Done · Tick Set {setIdx + 1} ✓
                        </Button>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        Active set time: {formatSeconds(repActiveSeconds)}
                      </p>
                    </div>
                  )}
                </div>

                {/* Step-by-Step Form Instructions */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold tracking-wider text-zinc-400 uppercase">
                    How to do {currentExercise.name}
                  </h4>
                  <ol className="space-y-2">
                    {currentExercise.instructions.map((step, i) => (
                      <li key={step} className="flex items-start gap-2.5 text-sm text-zinc-200">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#5E6AD2]/20 text-[11px] font-bold text-[#99a3ff]">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs text-zinc-400">
                    <strong className="text-zinc-200">Breathing:</strong>{' '}
                    {currentExercise.breathingCue}
                  </p>
                </div>
              </div>
            )
          )}

          {/* Full Workout Checklist (All Exercises & Sets — ticked off as owner finishes) */}
          <section className="card p-4 sm:p-5">
            <h4 className="mb-3 text-xs font-bold tracking-wider text-zinc-400 uppercase">
              Exercise &amp; Rep Checklist
            </h4>
            <div className="space-y-2.5">
              {exercises.map((ex, idx) => {
                const setsArr = completedSets[idx] ?? [];
                const allSetsDone = setsArr.length > 0 && setsArr.every(Boolean);
                const isCurrent = idx === exerciseIdx && phase !== 'complete';
                return (
                  <div
                    key={`${ex.id}-${idx}`}
                    className={cx(
                      'rounded-xl border p-3 transition',
                      isCurrent
                        ? 'border-[#5E6AD2]/50 bg-[#5E6AD2]/10'
                        : allSetsDone
                          ? 'border-emerald-500/30 bg-emerald-500/10'
                          : 'border-white/[0.08] bg-white/[0.02]',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {idx + 1}. {ex.name}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {ex.bodyPartLabel} ·{' '}
                          {ex.type === 'timed'
                            ? `${ex.sets} × ${ex.durationSeconds}s`
                            : `${ex.sets} × ${ex.reps} reps`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {setsArr.map((checked, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => toggleManualExerciseTick(idx, sIdx)}
                            aria-label={`Tick ${ex.name} set ${sIdx + 1}`}
                            aria-pressed={checked}
                            className={cx(
                              'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition',
                              checked
                                ? 'border-emerald-400/70 bg-emerald-500 text-zinc-950'
                                : 'border-white/[0.15] bg-white/[0.03] text-zinc-300 hover:border-white/30',
                            )}
                          >
                            <Check className="h-3 w-3" />
                            S{sIdx + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
