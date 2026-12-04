import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  Cpu,
  Crown,
  Loader2,
  MessageCircleHeart,
  Mic,
  MicOff,
  Sparkles,
  Square,
  Users,
  Volume2,
} from 'lucide-react';
import { DoveOrb3D } from '../components/DoveBubble3D';
import { HabitIcon } from '../components/HabitIcon';
import { TypingLoader } from '../components/TypingLoader';
import { Alert, Badge, Button, ErrorAlert, TierBadge, cx } from '../components/ui';
import { useAuth, useUser } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { ApiError, api } from '../lib/api';
import { describeSchedule } from '../lib/dates';
import {
  PRIMARY_MODE_OPTIONS,
  PURPOSE_OPTIONS,
  getModeOption,
  getThinkingPowerInfo,
} from '../lib/modes';
import type { OnboardingResponse, PrimaryModeId } from '../lib/types';

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const MODE_ICONS: Record<PrimaryModeId, typeof MessageCircleHeart> = {
  chat: MessageCircleHeart,
  coach: Sparkles,
  business: Briefcase,
  secretary: CalendarClock,
};

const DEFAULT_USE_CASE_BY_MODE: Record<PrimaryModeId, string[]> = {
  chat: ['chat_friend'],
  coach: ['personal_coach', 'fitness_workouts'],
  business: ['business_market', 'finance_hustle'],
  secretary: ['personal_secretary', 'career_productivity'],
};

type OnboardingStage = 'options' | 'building' | 'dream';

export default function OnboardingPage() {
  const user = useUser();
  const { updateUser } = useAuth();
  const toast = useToast();
  const voice = useVoice();
  const navigate = useNavigate();

  const initialMode: PrimaryModeId = user.primaryMode ?? 'coach';
  const [stage, setStage] = useState<OnboardingStage>('options');
  const [primaryMode, setPrimaryMode] = useState<PrimaryModeId>(initialMode);
  const [selectedUseCases, setSelectedUseCases] = useState<string[]>(() =>
    user.useCases && user.useCases.length > 0
      ? user.useCases
      : DEFAULT_USE_CASE_BY_MODE[initialMode],
  );

  const [buildProgress, setBuildProgress] = useState(0);
  const [dreamsText, setDreamsText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');

  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const speechSupported = getSpeechRecognitionCtor() !== null;
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<OnboardingResponse | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, []);

  const modeOption = getModeOption(primaryMode);

  const buildSteps = useMemo(() => {
    const pickedLabels = PURPOSE_OPTIONS.filter((o) => selectedUseCases.includes(o.id)).map(
      (o) => o.label,
    );
    const focusSummary =
      pickedLabels.length > 0 ? pickedLabels.slice(0, 3).join(', ') : modeOption.title;

    return [
      `Setting primary interface to "${modeOption.title}" mode`,
      primaryMode === 'chat'
        ? 'Stripping away distractions for a pure Dove chatting friend canvas'
        : primaryMode === 'business'
          ? 'Activating mandatory 100 AI Persons Market Test engine'
          : primaryMode === 'secretary'
            ? 'Calibrating schedule conflicts, calendar sync & daily task blocks'
            : 'Preparing Personal Coach workspace with Daily Advice engine',
      `Tailoring modules for ${focusSummary}`,
      'Preparing intelligent tier & thinking-power calibration…',
    ];
  }, [modeOption.title, primaryMode, selectedUseCases]);

  // Animate the "Building your app" loading screen and advance cleanly to Dream prompt
  useEffect(() => {
    if (stage !== 'building') return;
    setBuildProgress(12);
    const timers = [
      window.setTimeout(() => setBuildProgress(38), 550),
      window.setTimeout(() => setBuildProgress(68), 1150),
      window.setTimeout(() => setBuildProgress(94), 1750),
      window.setTimeout(() => {
        setBuildProgress(100);
        setStage('dream');
      }, 2400),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [stage]);

  const firstName = user.name.trim().split(/\s+/)[0] || user.name;

  const toggleUseCase = (id: string) => {
    setSelectedUseCases((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleModeSwitch = (nextMode: PrimaryModeId) => {
    setPrimaryMode(nextMode);
    setSelectedUseCases((prev) => {
      const defaults = DEFAULT_USE_CASE_BY_MODE[nextMode];
      const merged = new Set(prev);
      defaults.forEach((id) => merged.add(id));
      return Array.from(merged).slice(0, 10);
    });
  };

  const toggleVoice = () => {
    setVoiceError(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors.
      }
      setListening(false);
      setInterimTranscript('');
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice input is not supported in this browser. Type or edit your dream below.',
      );
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i]?.[0]?.transcript ?? '';
          if (event.results[i]?.isFinal) {
            finalChunk += piece;
          } else {
            interimChunk += piece;
          }
        }
        if (finalChunk.trim()) {
          setDreamsText((prev) => {
            const base = prev.trim();
            return base ? `${base} ${finalChunk.trim()}` : finalChunk.trim();
          });
        }
        setInterimTranscript(interimChunk.trim());
      };

      recognition.onerror = (event) => {
        setListening(false);
        setInterimTranscript('');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Microphone access was blocked. Allow mic permission or type your dream below.');
        } else if (event.error && event.error !== 'aborted') {
          setVoiceError('Could not capture voice cleanly. You can keep speaking or edit below.');
        }
      };

      recognition.onend = () => {
        setListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError('Could not start voice recognition. Please type your dream below.');
    }
  };

  const submitDreamAndAllocateTier = async () => {
    if (submitting || dreamsText.trim().length < 5) return;
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors.
      }
      setListening(false);
    }

    setSubmitting(true);
    setError(null);
    try {
      const skills = PURPOSE_OPTIONS.filter((o) => selectedUseCases.includes(o.id)).map(
        (o) => o.skillHint,
      );
      const data = await api.completeOnboarding({
        primaryMode,
        useCases: selectedUseCases,
        interestedSkills: skills.length > 0 ? skills : ['Productivity & Habits'],
        dreamsText: dreamsText.trim(),
      });
      updateUser(data.user);
      setResult(data);
      toast.show(`Allocated ${data.allocatedTier.toUpperCase()} tier for your Dove app!`, 'success');
      if (voice.autoSpeak) {
        voice.speakText(
          'onboarding-plan',
          `Welcome to Dove, ${firstName}. Based on your goals and dream, we allocated the ${data.allocatedTier} tier with ${data.thinkingPower}. ${data.strategyNote}`,
        );
      }
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const isSpeakingPlan = voice.speakingId === 'onboarding-plan';
    const power = getThinkingPowerInfo(result.allocatedTier);
    const chosenMode = getModeOption(result.user.primaryMode);

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050507] px-4 py-10 text-zinc-100">
        <div className="w-full max-w-xl space-y-6">
          <div className="flex flex-col items-center text-center">
            <DoveOrb3D size="lg" mood="celebratory" speaking={isSpeakingPlan} />
            <span className="mt-4 chip border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              Your tailored Dove app is ready
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Allocated for you, {firstName}
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
              {result.strategyNote}
            </p>
            {voice.supported && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() =>
                  isSpeakingPlan
                    ? voice.stop()
                    : voice.speakText(
                        'onboarding-plan',
                        `Welcome to Dove, ${firstName}. We allocated the ${result.allocatedTier} tier. ${result.tierAllocationReason}`,
                      )
                }
              >
                {isSpeakingPlan ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                    Stop speaking
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4" aria-hidden />
                    Listen to Dove
                  </>
                )}
              </Button>
            )}
          </div>

          {/* Intelligent Tier Allocation Card */}
          <div className="card-tactile space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#5E6AD2]/20 text-[#99a3ff]">
                  <Crown className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <p className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    Intelligent Tier Allocation
                  </p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="text-base font-bold text-white capitalize">
                      {result.allocatedTier === 'free' ? 'Starter (Free)' : result.allocatedTier} Plan
                    </span>
                    <TierBadge tier={result.allocatedTier} />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs">
                <Cpu className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                <span className="font-semibold text-white">{power.shortLabel}</span>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-zinc-300">{result.tierAllocationReason}</p>

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
              <Badge tone="neutral">Mode: {chosenMode.title}</Badge>
              <Badge tone="emerald">{power.label}</Badge>
              {result.user.primaryMode === 'business' && (
                <Badge tone="amber">
                  <Users className="mr-1 h-3 w-3" aria-hidden />
                  100 AI Persons Market Test Active
                </Badge>
              )}
            </div>
          </div>

          {result.user.primaryMode !== 'chat' && result.habits.length > 0 && (
            <div className="card divide-y divide-white/[0.06] overflow-hidden">
              <div className="bg-white/[0.03] px-4 py-3 text-xs font-semibold tracking-wide text-zinc-400 uppercase">
                Tailored daily structure ({result.habits.length})
              </div>
              <ul className="divide-y divide-white/[0.06]">
                {result.habits.map((habit) => (
                  <li key={habit.id} className="flex items-start gap-3 p-4">
                    <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-white">{habit.name}</p>
                      <p className="text-xs text-zinc-400">
                        {describeSchedule(habit.schedule, user.weekStartsOn)}
                        {habit.startTime ? ` · ${habit.startTime}` : ''}
                        {habit.durationMinutes ? ` (${habit.durationMinutes} min)` : ''}
                      </p>
                      {habit.description && (
                        <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
                          {habit.description}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.warning && (
            <Alert tone="info" title="Starter setup ready">
              Dove tailored your workspace from your selected mode, options, and dream.
            </Alert>
          )}

          <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
            {result.user.primaryMode === 'chat'
              ? 'Open Dove Chat'
              : result.user.primaryMode === 'coach'
                ? 'Open Personal Coach & Daily Advice'
                : result.user.primaryMode === 'business'
                  ? 'Open Business Studio (100 AI Persons)'
                  : 'Open Personal Secretary Workspace'}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  const stageStepNum = stage === 'options' ? 1 : stage === 'building' ? 2 : 3;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050507] px-4 py-10 text-zinc-100">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <DoveOrb3D
            size="md"
            mood={stage === 'building' || submitting ? 'celebratory' : stage === 'dream' ? 'focused' : 'encouraging'}
          />
          <p className="mt-4 text-xs font-semibold tracking-wide text-[#99a3ff] uppercase">
            {stage === 'options'
              ? 'Step 1 of 3 · Personalize Dove'
              : stage === 'building'
                ? 'Step 2 of 3 · Building Your App'
                : 'Step 3 of 3 · Share Your Dream'}
          </p>
          <div className="mt-2 h-2 w-56 overflow-hidden rounded-full bg-white/10">
            <div
              className="xp-shimmer relative h-full rounded-full bg-gradient-to-r from-[#5E6AD2] to-emerald-400 transition-all duration-500"
              style={{ width: `${(stageStepNum / 3) * 100}%` }}
            />
          </div>
        </div>

        <section className="card-tactile p-6 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.95)] sm:p-7">
          {stage === 'options' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-semibold text-white sm:text-2xl">
                  Welcome, {firstName}. Let&apos;s tailor Dove to you.
                </h1>
                <p className="mt-1 text-sm text-zinc-400">
                  Confirm your primary mode and tick all options below that apply to your goals.
                </p>
              </div>

              {/* Confirm 4 Primary Modes */}
              <div>
                <p className="label">Your primary Dove mode</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PRIMARY_MODE_OPTIONS.map((option) => {
                    const Icon = MODE_ICONS[option.id];
                    const active = primaryMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => handleModeSwitch(option.id)}
                        className={cx(
                          'flex items-start gap-3 rounded-xl border p-3 text-left transition',
                          active
                            ? 'border-white bg-white text-zinc-950'
                            : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06]',
                        )}
                      >
                        <Icon
                          className={cx(
                            'mt-0.5 h-4 w-4 shrink-0',
                            active ? 'text-zinc-950' : 'text-[#99a3ff]',
                          )}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{option.title}</span>
                            {active && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                          </div>
                          <p
                            className={cx(
                              'mt-0.5 text-xs',
                              active ? 'text-zinc-700' : 'text-zinc-400',
                            )}
                          >
                            {option.tagline}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 10 Checkable Purpose Options */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="label mb-0">
                    What will you use Dove for? (Tick all that apply — 10 options)
                  </p>
                  <span className="text-xs font-semibold text-emerald-400">
                    {selectedUseCases.length} / 10 ticked
                  </span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PURPOSE_OPTIONS.map((opt) => {
                    const checked = selectedUseCases.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggleUseCase(opt.id)}
                        className={cx(
                          'flex items-start gap-3 rounded-xl border p-3 text-left transition',
                          checked
                            ? 'border-emerald-400/50 bg-emerald-500/10 text-white'
                            : 'border-white/[0.09] bg-white/[0.02] text-zinc-300 hover:border-white/25 hover:bg-white/[0.05]',
                        )}
                      >
                        <span
                          className={cx(
                            'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                            checked
                              ? 'border-emerald-400 bg-emerald-400 text-zinc-950'
                              : 'border-white/25 bg-black/40',
                          )}
                        >
                          {checked && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium leading-tight">{opt.label}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-400">{opt.description}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <p className="text-xs text-zinc-500">
                  Pick at least 1 option so Dove can configure your workspace.
                </p>
                <Button
                  type="button"
                  disabled={selectedUseCases.length === 0}
                  onClick={() => setStage('building')}
                >
                  Build My Dove App
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}

          {stage === 'building' && (
            <div className="flex flex-col items-center space-y-6 py-6 text-center">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#99a3ff]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Tailoring Dove to your needs…
              </div>

              <div>
                <h2 className="text-xl font-semibold text-white sm:text-2xl">
                  Building your custom {modeOption.title} experience
                </h2>
                <p className="mt-1 max-w-md text-sm text-zinc-400">
                  Configuring your layout, AI reasoning pipelines, and {selectedUseCases.length}{' '}
                  selected modules.
                </p>
              </div>

              <div className="w-full max-w-md space-y-2.5">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="xp-shimmer h-full rounded-full bg-gradient-to-r from-[#5E6AD2] via-sky-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${buildProgress}%` }}
                  />
                </div>
                <p className="text-xs font-medium text-zinc-400">{buildProgress}% configured</p>
              </div>

              <ul className="w-full max-w-md space-y-2 text-left">
                {buildSteps.map((stepText, idx) => {
                  const threshold = (idx + 1) * 24;
                  const done = buildProgress >= threshold;
                  return (
                    <li
                      key={stepText}
                      className={cx(
                        'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition',
                        done
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                          : 'border-white/[0.08] bg-white/[0.02] text-zinc-400',
                      )}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
                      ) : (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-500" aria-hidden />
                      )}
                      <span>{stepText}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {stage === 'dream' && (
            <div className="space-y-5">
              {submitting ? (
                <div className="flex flex-col items-center space-y-4 py-8 text-center">
                  <TypingLoader label="Allocating your tier & building your workspace" />
                  <h2 className="text-lg font-semibold text-white">
                    Analyzing your dream & allocating the ideal Dove tier…
                  </h2>
                  <p className="max-w-sm text-sm text-zinc-400">
                    Matching your mode ({modeOption.title}), {selectedUseCases.length} options, and
                    dream to the right AI thinking power and plan.
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <h1 className="text-xl font-semibold text-white sm:text-2xl">
                      One final step: What is your dream?
                    </h1>
                    <p className="mt-1 text-sm text-zinc-400">
                      Tell Dove what you truly want to achieve. Dove uses your mode, options, and
                      dream to intelligently allocate your subscription tier and thinking power.
                    </p>
                  </div>

                  {/* Voice-to-Text control */}
                  <div
                    className={cx(
                      'flex flex-col items-center justify-center rounded-2xl border p-5 text-center transition',
                      listening
                        ? 'border-sky-400/50 bg-sky-500/10'
                        : 'border-white/[0.08] bg-white/[0.03]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={toggleVoice}
                      aria-label={listening ? 'Stop voice recording' : 'Speak your dream'}
                      className={cx(
                        'relative flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c0c10]',
                        listening
                          ? 'bg-sky-500 text-zinc-950 ring-8 ring-sky-500/25 animate-pulse'
                          : 'bg-white text-zinc-950 hover:bg-zinc-200',
                      )}
                    >
                      {listening ? (
                        <MicOff className="h-7 w-7" aria-hidden />
                      ) : (
                        <Mic className="h-7 w-7" aria-hidden />
                      )}
                    </button>
                    <p className="mt-3 text-sm font-medium text-white">
                      {listening
                        ? 'Listening… speak your dream clearly (tap to stop)'
                        : speechSupported
                          ? 'Tap microphone to speak your dream'
                          : 'Voice-to-text unavailable here — type your dream below'}
                    </p>
                    {interimTranscript && (
                      <p className="mt-1 text-xs italic text-sky-300">“{interimTranscript}”</p>
                    )}
                  </div>

                  {voiceError && <Alert tone="info">{voiceError}</Alert>}

                  <div>
                    <label htmlFor="onboarding-dream" className="label">
                      Your dream & goal
                    </label>
                    <textarea
                      id="onboarding-dream"
                      className="input min-h-28 resize-y"
                      value={dreamsText}
                      onChange={(e) => setDreamsText(e.target.value)}
                      placeholder="Example: I dream of launching my own skincare brand and validating it with real customers, while staying fit and organized every day."
                      maxLength={2000}
                    />
                  </div>

                  <ErrorAlert error={error} />

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setStage('options')}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden />
                      Edit options
                    </Button>

                    <Button
                      type="button"
                      disabled={dreamsText.trim().length < 5}
                      onClick={() => void submitDreamAndAllocateTier()}
                    >
                      Allocate My Tier & Launch Dove
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
