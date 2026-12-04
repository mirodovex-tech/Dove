import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Mic,
  MicOff,
  Music,
  Plus,
  Square,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import { DoveOrb3D } from '../components/DoveBubble3D';
import { HabitIcon } from '../components/HabitIcon';
import { TypingLoader } from '../components/TypingLoader';
import { Alert, Badge, Button, ErrorAlert, cx } from '../components/ui';
import { useAuth, useUser } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { ApiError, api } from '../lib/api';
import { getDailyInspiration, songListenUrl } from '../lib/dailyInspiration';
import { describeSchedule } from '../lib/dates';
import type { OnboardingResponse } from '../lib/types';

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

const GENDER_OPTIONS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say'];

const AGE_PRESETS = [
  { label: '18–24', value: 21 },
  { label: '25–34', value: 29 },
  { label: '35–44', value: 39 },
  { label: '45–54', value: 49 },
  { label: '55+', value: 58 },
];

const EDUCATION_OPTIONS = [
  'High School',
  'Vocational / Diploma',
  "Bachelor's Degree",
  "Master's / Doctorate",
  'Self-Taught / Lifelong Learner',
];

const SKILL_OPTIONS = [
  'Software & AI',
  'Business & Sales',
  'Digital Marketing',
  'Graphic Design',
  'Financial Literacy',
  'Public Speaking',
  'Writing & Content',
  'Productivity & Habits',
  'Health & Fitness',
  'Languages',
];

const TOTAL_STEPS = 5;

export default function OnboardingPage() {
  const user = useUser();
  const { updateUser } = useAuth();
  const toast = useToast();
  const voice = useVoice();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [gender, setGender] = useState('');
  const [customGender, setCustomGender] = useState('');
  const [age, setAge] = useState<string>('');
  const [educationLevel, setEducationLevel] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [customSkill, setCustomSkill] = useState('');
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
        // Ignore cleanup errors when recognition already stopped.
      }
    };
  }, []);

  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const effectiveGender = gender === 'Other' ? customGender.trim() : gender;
  const parsedAge = Number(age);
  const dailyInspiration = getDailyInspiration();

  const toggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill)
        ? prev.filter((item) => item !== skill)
        : prev.length >= 12
          ? prev
          : [...prev, skill],
    );
  };

  const addCustomSkill = () => {
    const trimmed = customSkill.trim();
    if (!trimmed) return;
    if (!selectedSkills.includes(trimmed) && selectedSkills.length < 12) {
      setSelectedSkills((prev) => [...prev, trimmed]);
    }
    setCustomSkill('');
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
        'Voice input is not supported in this browser. You can type or edit your dream below.',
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
          setVoiceError('Could not capture voice cleanly. You can keep speaking or edit the text below.');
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

  const canAdvance = (): boolean => {
    if (step === 1) return effectiveGender.length > 0;
    if (step === 2) return Number.isInteger(parsedAge) && parsedAge >= 10 && parsedAge <= 120;
    if (step === 3) return educationLevel.trim().length > 0;
    if (step === 4) return selectedSkills.length > 0;
    if (step === 5) return dreamsText.trim().length >= 5;
    return false;
  };

  const submit = async () => {
    if (submitting || !canAdvance()) return;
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
      const data = await api.completeOnboarding({
        gender: effectiveGender,
        age: parsedAge,
        educationLevel: educationLevel.trim(),
        interestedSkills: selectedSkills,
        dreamsText: dreamsText.trim(),
      });
      updateUser(data.user);
      setResult(data);
      toast.show('Your personal Dove schedule is ready!', 'success');
      if (voice.autoSpeak && data.strategyNote) {
        voice.speakText('onboarding-plan', `Your daily plan is ready, ${firstName}. ${data.strategyNote}`);
      }
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const isSpeakingPlan = voice.speakingId === 'onboarding-plan';
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050507] px-4 py-10 text-zinc-100">
        <div className="w-full max-w-xl space-y-6">
          <div className="flex flex-col items-center text-center">
            <DoveOrb3D size="lg" mood="celebratory" speaking={isSpeakingPlan} />
            <span className="mt-4 chip border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              Personal schedule ready
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Your daily plan, {firstName}
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
              {result.strategyNote}
            </p>
            {voice.supported && result.strategyNote && (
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
                        `Your daily plan is ready, ${firstName}. ${result.strategyNote}`,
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

          {result.warning && (
            <Alert tone="info" title="Starter plan created">
              Dove generated a tailored starter schedule from your skills and dream so you can begin
              ticking right away.
            </Alert>
          )}

          <div className="card divide-y divide-white/[0.06] overflow-hidden">
            <div className="bg-white/[0.03] px-4 py-3 text-xs font-semibold tracking-wide text-zinc-400 uppercase">
              Daily activities added to Today ({result.habits.length})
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
                    {habit.minimumLabel && (
                      <p className="mt-1 text-xs text-amber-300/90">
                        Busy-day minimum: {habit.minimumLabel}
                      </p>
                    )}
                  </div>
                  <span className="chip border border-white/10 bg-white/[0.05] text-zinc-300">
                    Ready to tick
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
            Go to Today & start ticking
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050507] px-4 py-10 text-zinc-100">
      <div className="w-full max-w-lg space-y-6">
        {/* Dove Orb + Progress */}
        <div className="flex flex-col items-center text-center">
          <DoveOrb3D
            size="md"
            mood={submitting ? 'celebratory' : step === 5 ? 'focused' : 'encouraging'}
          />
          <p className="mt-4 text-xs font-semibold tracking-wide text-[#99a3ff] uppercase">
            Question {step} of {TOTAL_STEPS}
          </p>
          <div className="mt-2 h-2 w-48 overflow-hidden rounded-full bg-white/10">
            <div
              className="xp-shimmer relative h-full rounded-full bg-gradient-to-r from-[#5E6AD2] to-emerald-400 transition-all duration-300"
              style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
            />
          </div>
        </div>

        {/* Question Card */}
        <section className="card-tactile p-6 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.95)] sm:p-7">
          {submitting ? (
            <div className="flex flex-col items-center space-y-5 py-4 text-center">
              <TypingLoader label="Processing your dreams and goals" />
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Dove is building your structured plan…
                </h2>
                <p className="mt-1 max-w-sm text-sm text-zinc-400">
                  Crafting proven routines, sets, and weekly schedules tailored to your background,
                  skills, and goals.
                </p>
              </div>

              <div className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left space-y-3">
                <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                  Today&apos;s motivational words
                </p>
                <p className="text-sm leading-relaxed text-zinc-200 italic">
                  “{dailyInspiration.quote}”
                </p>
                <p className="text-xs text-zinc-400">
                  — <strong className="text-zinc-200">{dailyInspiration.speaker}</strong>
                </p>
                <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Music className="h-3.5 w-3.5 shrink-0 text-zinc-300" aria-hidden />
                    <span className="truncate text-xs text-zinc-300">
                      <strong className="text-white">Song of the Day:</strong>{' '}
                      {dailyInspiration.song.title} — {dailyInspiration.song.artist}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone="neutral">{dailyInspiration.song.genre}</Badge>
                    <a
                      href={songListenUrl(dailyInspiration.song)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.1]"
                    >
                      Listen
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                      <UserIcon className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <h1 className="text-xl font-semibold text-white">
                        Welcome, {firstName}. What is your gender?
                      </h1>
                      <p className="text-xs text-zinc-400">
                        Helps Dove tailor tone and personal examples for you.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {[...GENDER_OPTIONS, 'Other'].map((option) => {
                      const active = gender === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setGender(option)}
                          className={cx(
                            'flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition',
                            active
                              ? 'border-white bg-white text-zinc-950'
                              : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06]',
                          )}
                        >
                          <span>{option}</span>
                          {active && <Check className="h-4 w-4" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>

                  {gender === 'Other' && (
                    <input
                      type="text"
                      className="input"
                      value={customGender}
                      onChange={(e) => setCustomGender(e.target.value)}
                      placeholder="Enter how you identify"
                      maxLength={60}
                      autoFocus
                    />
                  )}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <h1 className="text-xl font-semibold text-white">How old are you?</h1>
                    <p className="mt-1 text-xs text-zinc-400">
                      Dove adjusts pacing and life-stage recommendations around your age.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="onboarding-age" className="label">
                      Your age
                    </label>
                    <input
                      id="onboarding-age"
                      type="number"
                      min={10}
                      max={120}
                      className="input text-lg font-semibold"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="26"
                      autoFocus
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {AGE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setAge(String(preset.value))}
                        className={cx(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                          Number(age) === preset.value
                            ? 'border-white bg-white text-zinc-950'
                            : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25',
                        )}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                      <GraduationCap className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <h1 className="text-xl font-semibold text-white">
                        What is your level of education?
                      </h1>
                      <p className="text-xs text-zinc-400">
                        So Dove picks learning steps and guides at the right depth.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {EDUCATION_OPTIONS.map((option) => {
                      const active = educationLevel === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setEducationLevel(option)}
                          className={cx(
                            'flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition',
                            active
                              ? 'border-white bg-white text-zinc-950'
                              : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06]',
                          )}
                        >
                          <span>{option}</span>
                          {active && <Check className="h-4 w-4" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div>
                    <h1 className="text-xl font-semibold text-white">
                      Which skills are you interested in learning?
                    </h1>
                    <p className="mt-1 text-xs text-zinc-400">
                      Pick one or more skills — Dove will weave them into your daily activities.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {SKILL_OPTIONS.map((skill) => {
                      const active = selectedSkills.includes(skill);
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => toggleSkill(skill)}
                          className={cx(
                            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition',
                            active
                              ? 'border-white bg-white text-zinc-950'
                              : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-white/25',
                          )}
                        >
                          {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                          {skill}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom skill pills */}
                  {selectedSkills.filter((s) => !SKILL_OPTIONS.includes(s)).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedSkills
                        .filter((s) => !SKILL_OPTIONS.includes(s))
                        .map((skill) => (
                          <button
                            key={skill}
                            type="button"
                            onClick={() => toggleSkill(skill)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300"
                          >
                            <Check className="h-3 w-3" aria-hidden />
                            {skill}
                          </button>
                        ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="input flex-1"
                      value={customSkill}
                      onChange={(e) => setCustomSkill(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomSkill();
                        }
                      }}
                      placeholder="Add another skill (e.g. Video Editing, Accounting)"
                      maxLength={60}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={addCustomSkill}
                      disabled={!customSkill.trim()}
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                      Add
                    </Button>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-4">
                  <div>
                    <h1 className="text-xl font-semibold text-white">
                      Speak your dreams & desires
                    </h1>
                    <p className="mt-1 text-xs text-zinc-400">
                      Tap the microphone and tell Dove what you want to achieve. Your voice turns
                      straight into text, and Dove builds your daily schedule from it.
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
                      Your dreams & desires (voice transcript / editable)
                    </label>
                    <textarea
                      id="onboarding-dream"
                      className="input min-h-28 resize-y"
                      value={dreamsText}
                      onChange={(e) => setDreamsText(e.target.value)}
                      placeholder="Example: I want to learn digital marketing and software skills so I can launch my own business this year and stay healthy every day."
                      maxLength={2000}
                    />
                  </div>
                </div>
              )}

              <ErrorAlert error={error} />

              <div className="mt-6 flex items-center justify-between gap-3 pt-2">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Back
                  </Button>
                ) : (
                  <span />
                )}

                {step < TOTAL_STEPS ? (
                  <Button
                    type="button"
                    disabled={!canAdvance()}
                    onClick={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={!canAdvance()}
                    onClick={() => void submit()}
                  >
                    Build My Daily Schedule
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
