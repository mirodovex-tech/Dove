/*
 * From Uiverse.io by dorian_8749 - https://uiverse.io/dorian_8749/grumpy-impala-60
 * MIT License, Copyright (c) KokonutUI - https://kokonutui.com/
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Globe,
  HardDrive,
  MapPin,
  Mic,
  MicOff,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { BuildingSchedule } from '../components/BuildingSchedule';
import { DogLoader } from '../components/DogLoader';
import { CountryFlag } from '../components/CountryFlag';
import { AiDisclaimerBanner } from '../components/ComplianceChrome';
import { HabitIcon } from '../components/HabitIcon';
import { DoveThinking3D } from '../components/DoveThinking3D';
import { Logo } from '../components/Layout';
import { TierPlansShowcase, type BillingCycle } from '../components/TierPlansShowcase';
import { Alert, Button, ErrorAlert, cx } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord, type PermissionLevel } from '../context/WakeWordContext';
import { ApiError, api } from '../lib/api';
import {
  COUNTRIES,
  LANGUAGES,
  getSavedUserLocale,
  saveUserLocale,
  type CountryOption,
  type UserLocale,
} from '../lib/countries';
import { cityForTimezone, describeSchedule, browserTimezone, localTimeIn } from '../lib/dates';
// The raccoon himself, for the introduction that opens onboarding.
import { Dove3D, type Dove3DMood } from '../components/dove3d/Dove3D';
import {
  PURPOSE_OPTIONS,
  allocateTierClient,
  getThinkingPowerInfo,
} from '../lib/modes';
import {
  loadPreSignupOnboarding,
  savePreSignupOnboarding,
} from '../lib/preSignupOnboarding';
import { useSpeechInput } from '../lib/useSpeechInput';
import type {
  DreamAnalysisResponse,
  DreamClarificationAnswer,
  OnboardingResponse,
  PrimaryModeId,
  SubscriptionTierId,
} from '../lib/types';

// The first question is a plain choice. Everything else lives under "a bit more".
// The user asked for text only here: no man/woman emoji. A word is enough,
// and it keeps the card from looking like a bathroom sign.
const GENDER_QUICK = [
  { value: 'Woman', hint: 'She / her' },
  { value: 'Man', hint: 'He / him' },
];
const GENDER_DETAIL = [
  { value: 'Non-binary', hint: 'They / them' },
  { value: 'Prefer not to say', hint: 'Dove will keep it neutral' },
];

const AGE_PRESETS = [
  { label: '13–15', value: 14 },
  { label: '16–17', value: 16 },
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
  'Software & Tech',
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

const TOTAL_QUESTIONS = 4;

// Everybody gets the whole secretary: health, fitness, goals, business.
const ALL_USE_CASES = [
  'personal_secretary',
  'personal_coach',
  'health_mindfulness',
  'fitness_workouts',
  'career_productivity',
  'finance_hustle',
  'business_market',
  'education',
];

type OnboardingStage =
  | 'intro'
  | 'locale'
  | 'questions'
  | 'building'
  | 'tiers'
  | 'permissions'
  | 'dream'
  | 'dream-review';

/**
 * Dove introduces himself before anything is asked.
 *
 * The user asked for this explicitly: he should explain who he is, what the
 * person gets by joining, and what help he actually gives — then ask whether
 * they are cool with it, and only then start the questions. Four beats, each a
 * line and the animation under it. Nothing here is decorative: every line is a
 * promise the product keeps later (structure, streaks, the Coach, plans).
 */
const INTRO_BEATS: { line: string; clip: string; mood: Dove3DMood }[] = [
  { line: "I'm Dove. I live on this screen now, so we should get along.", clip: 'notice_you', mood: 'inquisitive' },
  { line: 'Here is the deal: I turn what you want into a week you can actually run — morning routine, focus blocks, and a streak that survives a bad day.', clip: 'think_hmm', mood: 'focused' },
  { line: 'I remember your goals, check in when it matters, and speak up before you drift — not after.', clip: 'listen_tilt', mood: 'encouraging' },
  { line: 'That is the whole pitch. Cool with it?', clip: 'look_up', mood: 'inquisitive' },
];

export default function OnboardingPage() {
  const { status, user, updateUser } = useAuth();
  const isPreSignup = status !== 'authenticated' || !user;
  const toast = useToast();
  const voice = useVoice();
  const wake = useWakeWord();
  const navigate = useNavigate();

  const [requestingPermissions, setRequestingPermissions] = useState(false);

  const preSignupDraft = useMemo(() => (isPreSignup ? loadPreSignupOnboarding() : null), [isPreSignup]);

  // The device's own clock is the source of truth. A country never decides
  // what time it is for the person — the phone does.
  const deviceTz = useMemo(
    () => user?.timezone || browserTimezone(),
    [user?.timezone],
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const localNow = localTimeIn(deviceTz, now);
  const savedLocale = useMemo(
    () => getSavedUserLocale(user?.id),
    [user?.id],
  );
  // Dove never opens by asking where you're from. It opens by asking about
  // you, and country & language come at the end, just before the account.
  //
  // The user asked for one change here: he introduces himself first, says what
  // the app gives you and what help he actually provides, then asks if you are
  // cool with it. Questions only start after that. He is only new to people who
  // have never answered anything — a returning draft skips straight to the work,
  // because replaying four self-introductions is how assistants get muted.
  const hasPriorAnswers = Boolean(preSignupDraft?.dreamsText || preSignupDraft?.gender);
  const [stage, setStage] = useState<OnboardingStage>(() =>
    hasPriorAnswers ? 'questions' : 'intro',
  );

  // Which introduction beat is showing, and whether he has been told "go".
  const [introBeat, setIntroBeat] = useState(0);
  const [introAccepted, setIntroAccepted] = useState(false);

  // Step 0: Country & Preferred Language
  const [countrySearch, setCountrySearch] = useState('');
  // Country is a choice, not a detection. We only pre-fill it if the person
  // already told us before (a saved draft), never from the device.
  // Nothing is pre-picked for them: they must choose a country themselves.
  const [countryConfirmed, setCountryConfirmed] = useState<boolean>(() =>
    Boolean(savedLocale?.countryCode ?? preSignupDraft?.countryCode),
  );
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(() => {
    const code = savedLocale?.countryCode ?? preSignupDraft?.countryCode;
    if (code) {
      return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
    }
    return COUNTRIES[COUNTRIES.length - 1];
  });
  const [selectedLangCode, setSelectedLangCode] = useState<string>(
    () =>
      savedLocale?.languageCode ??
      preSignupDraft?.languageCode ??
      selectedCountry.languages[0] ??
      'en-US',
  );
  const [savingLocale, setSavingLocale] = useState(false);

  // Five questions about the person (not about a mode)
  const [questionStep, setQuestionStep] = useState(1);
  // Dove is one product. `primaryMode` is now only a legacy rendering default —
  // the person never picks a mode; every account gets the full secretary.
  const primaryMode: PrimaryModeId = user?.primaryMode ?? preSignupDraft?.primaryMode ?? 'coach';
  const [selectedUseCases] = useState<string[]>(() =>
    user?.useCases && user.useCases.length > 0
      ? user.useCases
      : preSignupDraft?.useCases && preSignupDraft.useCases.length > 0
        ? preSignupDraft.useCases
        : ALL_USE_CASES,
  );
  const [gender, setGender] = useState(() => preSignupDraft?.gender ?? 'Prefer not to say');
  const [customGender, setCustomGender] = useState('');
  const [showGenderDetail, setShowGenderDetail] = useState(false);
  const [age, setAge] = useState<string>(() =>
    preSignupDraft?.age ? String(preSignupDraft.age) : '29',
  );
  const [educationLevel, setEducationLevel] = useState(
    () => preSignupDraft?.educationLevel ?? "Bachelor's Degree",
  );
  const [selectedSkills, setSelectedSkills] = useState<string[]>(() =>
    preSignupDraft?.interestedSkills && preSignupDraft.interestedSkills.length > 0
      ? preSignupDraft.interestedSkills
      : ['Productivity & Habits', 'Health & Fitness'],
  );
  const [customSkill, setCustomSkill] = useState('');

  // Step 2: Building animation
  const [buildProgress, setBuildProgress] = useState(0);

  // Step 3: Tiers selection
  const [chosenTier, setChosenTier] = useState<SubscriptionTierId>(
    user?.subscriptionTier ?? preSignupDraft?.chosenTier ?? 'free',
  );
  const [busyTier, setBusyTier] = useState<SubscriptionTierId | null>(null);

  // Step 4: Dream input (grumpy-impala-60) & Critical Review
  const [dreamsText, setDreamsText] = useState(() => preSignupDraft?.dreamsText ?? '');
  const [interimTranscript, setInterimTranscript] = useState('');
  const dreamSpokenRef = useRef(false);

  const [analyzingDream, setAnalyzingDream] = useState(false);
  const [dreamAnalysis, setDreamAnalysis] = useState<DreamAnalysisResponse | null>(null);
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<string, string>>({});
  // Dove asks them one at a time. Four cards stacked with two inputs each is
  // the exact wall we just deleted from signup.
  const [clarifyIndex, setClarifyIndex] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<OnboardingResponse | null>(null);
  const submitDreamRef = useRef<(overrideText?: string) => Promise<void>>(async () => {});

  const speech = useSpeechInput({
    lang: selectedLangCode || 'en-US',
    continuous: true,
    autoSendSilenceMs: 3000,
    onBeforeStart: () => voice.stop(),
    onPauseWake: (paused) => wake.pauseWakeListener(paused),
    onTranscript: (_fullText, meta) => {
      setDreamsText(meta.finalText);
      setInterimTranscript(meta.interimText);
    },
    onComplete: (finalText) => {
      if (finalText.trim().length >= 5) {
        void submitDreamRef.current(finalText);
      }
    },
  });

  const listening = speech.listening;
  const voiceError = speech.error;

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const effectiveGender = gender === 'Other' ? customGender.trim() : gender;
  const parsedAge = Number(age);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
  }, [countrySearch]);

  const orderedLanguages = useMemo(() => {
    const preferredSet = new Set(selectedCountry.languages);
    const local = LANGUAGES.filter((l) => preferredSet.has(l.code));
    const rest = LANGUAGES.filter((l) => !preferredSet.has(l.code));
    return [...local, ...rest];
  }, [selectedCountry]);

  const recommendedAllocation = useMemo(
    () =>
      allocateTierClient({
        primaryMode,
        useCases: selectedUseCases,
        dreamsText,
      }),
    [primaryMode, selectedUseCases, dreamsText],
  );

  const persistDraftState = (completed: boolean, overrideDream?: string) => {
    const langObj =
      LANGUAGES.find((l) => l.code === selectedLangCode) ?? LANGUAGES[0];
    const derivedUseCases = new Set(selectedUseCases);
    PURPOSE_OPTIONS.forEach((opt) => {
      if (selectedSkills.includes(opt.skillHint)) {
        derivedUseCases.add(opt.id);
      }
    });
    savePreSignupOnboarding({
      countryCode: selectedCountry.code,
      countryName: selectedCountry.name,
      flag: selectedCountry.flag,
      timezone: deviceTz || selectedCountry.timezone,
      languageCode: langObj.code,
      languageName: langObj.name,
      primaryMode,
      useCases: Array.from(derivedUseCases).slice(0, 10),
      gender: effectiveGender || 'Prefer not to say',
      age: Number.isInteger(parsedAge) ? parsedAge : 29,
      educationLevel: educationLevel.trim() || "Bachelor's Degree",
      interestedSkills: selectedSkills.length > 0 ? selectedSkills : ['Productivity & Habits'],
      chosenTier,
      dreamsText: (overrideDream ?? dreamsText).trim(),
      completedPreSignup: completed,
      savedAt: new Date().toISOString(),
    });
  };

  /**
   * He introduces himself immediately and on his own.
   *
   * The user's words: "i want him to introduce himself immediately". Making
   * someone tap through four self-introductions is the opposite of that. So
   * each beat gets a dwell time proportional to its length, then he moves on.
   * Tapping "Next" just shortens the wait. He stops at the last beat and asks
   * the question, because "cool with it?" needs an actual answer.
   */
  useEffect(() => {
    if (stage !== 'intro' || introAccepted) return;
    const atLastBeat = introBeat >= INTRO_BEATS.length - 1;
    if (atLastBeat) return;
    const line = INTRO_BEATS[introBeat]?.line ?? '';
    // Roughly reading speed, with a floor so a short line is not a flicker.
    const dwell = Math.max(3200, Math.min(9000, line.length * 52));
    const t = window.setTimeout(() => setIntroBeat((b) => b + 1), dwell);
    return () => window.clearTimeout(t);
  }, [stage, introBeat, introAccepted]);

  // Announce the introduction once, so screen readers are not left behind.
  useEffect(() => {
    if (stage !== 'intro') return;
    voice.speakText(`onboarding-intro-${introBeat}`, INTRO_BEATS[introBeat]?.line ?? '');
  }, [stage, introBeat, voice]);

  // Drive the schedule-building screen, then advance.
  useEffect(() => {
    if (stage !== 'building') return;
    setBuildProgress(6);
    // Roughly 4.6s: long enough for the week to visibly fill in, short enough
    // that nobody taps their foot.
    const timers = [
      window.setTimeout(() => setBuildProgress(22), 420),
      window.setTimeout(() => setBuildProgress(43), 980),
      window.setTimeout(() => setBuildProgress(64), 1580),
      window.setTimeout(() => setBuildProgress(82), 2180),
      window.setTimeout(() => setBuildProgress(94), 2780),
      window.setTimeout(() => setBuildProgress(100), 3400),
      window.setTimeout(() => {
        // Pre-signup: questions -> Dream -> country & language -> account.
        setStage(isPreSignup ? 'dream' : 'tiers');
      }, 4600),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [isPreSignup, stage]);

  // Dove speaks "What is your dream?" as soon as the Dream stage appears
  useEffect(() => {
    if (stage !== 'dream') {
      dreamSpokenRef.current = false;
      return;
    }
    if (dreamSpokenRef.current) return;
    dreamSpokenRef.current = true;
    voice.speakText('onboarding-dream-prompt', 'What is your dream?');
  }, [stage, voice]);

  const handleSelectCountry = (country: CountryOption) => {
    setSelectedCountry(country);
    setCountryConfirmed(true);
    if (!country.languages.includes(selectedLangCode)) {
      setSelectedLangCode(country.languages[0] ?? 'en-US');
    }
  };

  const confirmLocale = async () => {
    const langObj =
      LANGUAGES.find((l) => l.code === selectedLangCode) ?? LANGUAGES[0];
    const nextLocale: UserLocale = {
      countryCode: selectedCountry.code,
      countryName: selectedCountry.name,
      flag: selectedCountry.flag,
      // Keep the device's real timezone. A country default is only a fallback
      // for people whose browser reports nothing useful.
      timezone: deviceTz || selectedCountry.timezone,
      languageCode: langObj.code,
      languageName: langObj.name,
    };
    saveUserLocale(nextLocale, user?.id);
    if (isPreSignup) {
      persistDraftState(false);
      toast.show('Saved. Create your account to unlock your plan.', 'success');
      navigate('/login?mode=register&fromOnboarding=1', { replace: true });
      return;
    }
    setSavingLocale(true);
    try {
      const res = await api.updateProfile({ timezone: deviceTz || selectedCountry.timezone });
      updateUser(res.user);
    } catch {
      // Non-blocking: local preference is saved even if offline
    } finally {
      setSavingLocale(false);
      setStage('permissions');
    }
  };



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

  const canAdvanceQuestion = (): boolean => {
    if (questionStep === 1) return effectiveGender.length > 0;
    if (questionStep === 2) return Number.isInteger(parsedAge) && parsedAge >= 10 && parsedAge <= 120;
    if (questionStep === 3) return educationLevel.trim().length > 0;
    if (questionStep === 4) return selectedSkills.length > 0;
    return false;
  };

  const nextQuestion = () => {
    if (!canAdvanceQuestion()) return;
    if (questionStep < TOTAL_QUESTIONS) {
      setQuestionStep((s) => s + 1);
    } else {
      setStage('building');
    }
  };

  const prevQuestion = () => {
    if (questionStep > 1) {
      setQuestionStep((s) => s - 1);
    }
    // Question 1 is the first screen of Dove now — there is nothing behind it.
  };

  const handleSelectTier = async (tier: SubscriptionTierId, billing: BillingCycle) => {
    setBusyTier(tier);
    setChosenTier(tier);
    if (isPreSignup) {
      persistDraftState(false);
      setBusyTier(null);
      setStage('dream');
      return;
    }
    try {
      if (tier === 'free') {
        const updated = await api.selectSubscription('free');
        updateUser(updated.user);
      } else {
        const checkout = await api.checkoutSubscription(tier, billing, 'stripe');
        if (checkout.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }
        if (checkout.user) {
          updateUser(checkout.user);
        }
      }
    } catch {
      // Allow continuing onboarding on Free and upgrading later in Plans
    } finally {
      setBusyTier(null);
      setStage('permissions');
    }
  };

  const handleAllowAllPermissions = async () => {
    setRequestingPermissions(true);
    try {
      const resultStatus = await wake.requestAllPermissions();
      if (resultStatus.location !== 'granted') {
        await wake.requestLocationPermission();
      }
      setStage('dream');
    } finally {
      setRequestingPermissions(false);
    }
  };

  const permissionBadgeLabel = (level: PermissionLevel) => {
    if (level === 'granted') return 'Allowed';
    if (level === 'denied') return 'Blocked';
    if (level === 'unsupported') return 'Unavailable';
    return 'Needed';
  };

  const toggleVoice = () => {
    if (listening) {
      speech.stop(false);
      return;
    }
    speech.start(dreamsText);
  };

  const buildClarificationsPayload = (): DreamClarificationAnswer[] => {
    if (!dreamAnalysis) return [];
    const list: DreamClarificationAnswer[] = [];
    for (const q of dreamAnalysis.followUpQuestions) {
      const answer = (clarificationAnswers[q.id] ?? '').trim();
      if (answer) {
        list.push({ questionId: q.id, question: q.question, answer });
      }
    }
    return list;
  };

  const analyzeDreamInput = async (
    customClarifications?: DreamClarificationAnswer[],
    overrideDream?: string,
  ) => {
    const activeDream = (overrideDream ?? dreamsText).trim();
    if (analyzingDream || activeDream.length < 5) return;
    if (listening) {
      speech.stop(false);
    }

    if (isPreSignup) {
      // Save what they said, then ask where they are — country last.
      persistDraftState(true, activeDream);
      setStage('locale');
      return;
    }

    setAnalyzingDream(true);
    setError(null);
    try {
      const derivedUseCases = new Set(selectedUseCases);
      PURPOSE_OPTIONS.forEach((opt) => {
        if (selectedSkills.includes(opt.skillHint)) {
          derivedUseCases.add(opt.id);
        }
      });

      const analysis = await api.analyzeDream({
        dreamsText: activeDream,
        gender: effectiveGender || undefined,
        age: Number.isInteger(parsedAge) ? parsedAge : undefined,
        educationLevel: educationLevel.trim() || undefined,
        interestedSkills: selectedSkills.length > 0 ? selectedSkills : ['Productivity & Habits'],
        primaryMode,
        useCases: Array.from(derivedUseCases).slice(0, 10),
        country: selectedCountry.name,
        language:
          LANGUAGES.find((l) => l.code === selectedLangCode)?.name ?? selectedLangCode,
        clarifications: customClarifications,
      });

      setDreamAnalysis(analysis);
      setStage('dream-review');

      if (voice.supported) {
        const spokenLine = analysis.isSpecific || (customClarifications?.length ?? 0) > 0
          ? analysis.spokenScript
          : `${analysis.warmPraise} ${analysis.critiqueSummary} ${analysis.scheduleTransitionLine}`;
        voice.speakText(`dream-review-${Date.now()}`, spokenLine);
      }
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setAnalyzingDream(false);
    }
  };

  const submitDream = async (overrideText?: string) => {
    await analyzeDreamInput(undefined, overrideText);
  };
  submitDreamRef.current = submitDream;

  const finalizeSchedule = async () => {
    if (submitting || dreamsText.trim().length < 5) return;
    setSubmitting(true);
    setError(null);
    try {
      const derivedUseCases = new Set(selectedUseCases);
      PURPOSE_OPTIONS.forEach((opt) => {
        if (selectedSkills.includes(opt.skillHint)) {
          derivedUseCases.add(opt.id);
        }
      });

      const clarifications = buildClarificationsPayload();
      const data = await api.completeOnboarding({
        gender: effectiveGender || undefined,
        age: Number.isInteger(parsedAge) ? parsedAge : undefined,
        educationLevel: educationLevel.trim() || undefined,
        primaryMode,
        useCases: Array.from(derivedUseCases).slice(0, 10),
        interestedSkills: selectedSkills.length > 0 ? selectedSkills : ['Productivity & Habits'],
        dreamsText: dreamsText.trim(),
        clarifications: clarifications.length > 0 ? clarifications : undefined,
      });
      updateUser({ ...data.user, subscriptionTier: chosenTier || data.user.subscriptionTier });
      setResult(data);
      toast.show('Your Dove workspace is ready!', 'success');
      if (voice.autoSpeak && data.strategyNote) {
        voice.speakText('onboarding-plan', `Welcome to Dove, ${firstName}. ${data.strategyNote}`);
      }
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const finalTier = chosenTier || result.allocatedTier;
    const power = getThinkingPowerInfo(finalTier);

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fafafa] px-4 py-10 text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
        <div className="w-full max-w-xl space-y-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151717] text-white shadow-lg dark:border dark:border-white/15 dark:bg-white dark:text-black">
              <CheckCircle2 className="h-6 w-6" aria-hidden />
            </div>
            <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 shadow-xs dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200">
              <CountryFlag code={selectedCountry.code} name={selectedCountry.name} />
              <span>{selectedCountry.name} · Dove Ready</span>
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
              Your workspace is ready, {firstName}
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {result.strategyNote}
            </p>
          </div>

          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/12 dark:bg-[#0b0b0f]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Your Plan
                </p>
                <p className="mt-0.5 text-base font-bold text-zinc-950 capitalize dark:text-white">
                  {finalTier === 'free' ? 'Free · Starter' : `${finalTier} Plan`} · Personal Secretary
                </p>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs text-zinc-800 dark:border-white/12 dark:bg-white/[0.05] dark:text-zinc-200">
                <Cpu className="h-3.5 w-3.5 text-zinc-900 dark:text-white" aria-hidden />
                <span className="font-semibold">{power.shortLabel}</span>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{result.tierAllocationReason}</p>
          </div>

          {result.habits.length > 0 && (
            <div className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:divide-white/[0.08] dark:border-white/12 dark:bg-[#0b0b0f]">
              <div className="bg-zinc-50 px-4 py-3 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:bg-white/[0.03] dark:text-zinc-400">
                Tailored daily structure ({result.habits.length})
              </div>
              <ul className="divide-y divide-zinc-200 dark:divide-white/[0.06]">
                {result.habits.map((habit) => (
                  <li key={habit.id} className="flex items-start gap-3 p-4">
                    <HabitIcon icon={habit.icon} color={habit.color} name={habit.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-zinc-950 dark:text-white">{habit.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {describeSchedule(habit.schedule, user?.weekStartsOn ?? 1)}
                        {habit.startTime ? ` · ${habit.startTime}` : ''}
                        {habit.durationMinutes ? ` (${habit.durationMinutes} min)` : ''}
                      </p>
                      {habit.description && (
                        <p className="mt-1.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                          {habit.description}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
            Enter Dove
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6EE] px-4 py-10 text-[#1F2421] dark:bg-[#050507] dark:text-zinc-100">
      <div className={cx('w-full space-y-6', stage === 'tiers' ? 'max-w-5xl' : 'max-w-2xl')}>
        {/* Cream White & Botanical Sage Header Indicator */}
        <div className="flex flex-col items-center text-center">
          <div className="flex w-full items-center justify-between gap-2">
            <div className="w-24 sm:w-32" />
            <div className="flex items-center gap-2.5">
              <Logo className="h-8 w-8 shadow-sm" />
              <span className="text-base font-semibold tracking-tight text-[#1F2421] dark:text-white">Dove</span>
            </div>
            <div className="flex w-24 justify-end sm:w-32">
              {isPreSignup && (
                <Link
                  to="/login"
                  className="rounded-full border border-[#D4E0D9] bg-[#FFFDF9] px-3 py-1 text-xs font-semibold text-[#2E5E4E] transition hover:bg-[#E7EFEA] dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
          <p className="mt-3 text-xs font-semibold tracking-widest text-[#2E5E4E] uppercase dark:text-zinc-400">
            {stage === 'intro' && 'Meet Dove · What you are signing up for'}
            {stage === 'locale' && (isPreSignup ? 'Last step · Country & Language' : 'Almost done · Country & Language')}
            {stage === 'questions' &&
              (isPreSignup
                ? `Card ${questionStep} of ${TOTAL_QUESTIONS} · Teach Dove About You`
                : `Account Done + Question ${questionStep} of ${TOTAL_QUESTIONS} (${20 + questionStep * 20}% Complete)`)}
            {stage === 'building' && 'Preparing Your Blueprint'}
            {stage === 'tiers' && 'Your Preview & Plan'}
            {stage === 'permissions' && 'Protect Your Sync & Voice'}
            {stage === 'dream' && (isPreSignup ? 'Your Dream · What Dove is building for' : 'Your Dream')}
            {stage === 'dream-review' && 'Dream Review'}
          </p>
          {(stage === 'intro' || stage === 'locale' || stage === 'questions' || stage === 'dream') && (
            <div className="mt-2.5 flex flex-col items-center gap-1.5">
              <div className="h-2 w-56 overflow-hidden rounded-full bg-[#E4ECE7] dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-[#2E5E4E] transition-all duration-300 dark:bg-white"
                  style={{
                    width: `${
                      stage === 'intro'
                        ? 6
                        : stage === 'locale'
                          ? 88
                          : stage === 'dream'
                            ? 74
                            : Math.min(70, questionStep * 17)
                    }%`,
                  }}
                />
              </div>
              <span className="text-[11px] font-semibold text-[#2E5E4E] dark:text-zinc-400">
                {isPreSignup
                  ? 'No account required yet · Country comes last'
                  : 'Account created · Smart defaults pre-selected for you'}
              </span>
            </div>
          )}
        </div>

        {/* STAGE 0: Dove introduces himself, then asks permission to begin */}
        {stage === 'intro' && (
          <section className="space-y-5 rounded-2xl border border-[#DCE5DF] bg-[#FFFDF9] p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            <div className="flex flex-col items-center text-center">
              <div className="relative">
                <Dove3D
                  size="lg"
                  mood={INTRO_BEATS[introBeat]?.mood ?? 'inquisitive'}
                  speaking
                  speechText={INTRO_BEATS[introBeat]?.line ?? ''}
                  speakingKey={`intro-${introBeat}`}
                  label="Dove"
                />
              </div>
              {/* His line sits where a person would put a speech bubble. */}
              <p
                className="mt-3 max-w-md text-balance rounded-2xl border border-[#CFE0D6] bg-white px-4 py-3 text-[15px] font-medium leading-snug text-[#1F2421] shadow-sm dark:border-white/15 dark:bg-[#121214] dark:text-zinc-100"
                aria-live="polite"
              >
                {INTRO_BEATS[introBeat]?.line}
              </p>
              {/* Beat dots: he never hides how long this takes. */}
              <div className="mt-3 flex items-center gap-1.5" aria-hidden>
                {INTRO_BEATS.map((_, i) => (
                  <span
                    key={i}
                    className={cx(
                      'h-1.5 rounded-full transition-all',
                      i === introBeat
                        ? 'w-5 bg-[#2E5E4E] dark:bg-white'
                        : 'w-1.5 bg-[#D4E0D9] dark:bg-white/25',
                    )}
                  />
                ))}
              </div>
            </div>

            {!introAccepted ? (
              <div className="space-y-2.5">
                {introBeat < INTRO_BEATS.length - 1 ? (
                  <>
                    {/* He is still talking, so this is an offer to hurry him up,
                        not the only way forward. The beats advance on their own. */}
                    <Button className="w-full" onClick={() => setIntroBeat((b) => b + 1)}>
                      Next
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                    <p className="text-center text-[11px] font-medium text-[#4A554E] dark:text-zinc-400">
                      He carries on by himself in a moment — tap to speed him up.
                    </p>
                  </>
                ) : (
                  <>
                    <Button className="w-full" onClick={() => setIntroAccepted(true)}>
                      Yeah, I'm cool with it
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                    <button
                      type="button"
                      onClick={() => setStage('questions')}
                      className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-[#4A554E] underline decoration-dotted underline-offset-2 transition hover:text-[#2E5E4E] dark:text-zinc-400 dark:hover:text-white"
                    >
                      Skip the introduction, I know what this is
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-[#CFE0D6] bg-[#E7EFEA] px-4 py-2.5 text-center text-sm font-semibold text-[#2E5E4E] dark:border-white/20 dark:bg-white/10 dark:text-white">
                  Good. Then let's do this properly.
                </div>
                <Button className="w-full" onClick={() => setStage('questions')}>
                  Let's start
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            )}
          </section>
        )}

        {/* STAGE 0: Country (searchable with flags) & Preferred Language */}
        {stage === 'locale' && (
          <section className="space-y-5 rounded-2xl border border-[#DCE5DF] bg-[#FFFDF9] p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            <div>
              <h1 className="text-xl font-semibold text-[#1F2421] dark:text-white sm:text-2xl">
                {isPreSignup
                  ? 'Last thing — where are you joining from?'
                  : `Last thing, ${firstName} — where are you joining from?`}
              </h1>
              <p className="mt-1 text-sm text-[#4A554E] dark:text-zinc-400">
                This sets your language and your local clock. You can change it any time in Settings.
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#CFE0D6] bg-[#E7EFEA] px-3 py-1 text-xs font-semibold text-[#2E5E4E] dark:border-white/15 dark:bg-white/10 dark:text-zinc-200">
                <Clock className="h-3.5 w-3.5" aria-hidden />
                Your phone says {localNow.clock} · we only read the time, never your country
              </p>
            </div>

            {/* Searchable Country Input */}
            <div className="space-y-2.5">
              <label htmlFor="country-search" className="text-xs font-semibold tracking-wider text-zinc-700 uppercase dark:text-zinc-300">
                Country
              </label>
              <div className="relative flex items-center rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-zinc-900 focus-within:bg-white dark:border-white/15 dark:bg-[#0c0c0e] dark:focus-within:border-white/40">
                <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                <input
                  id="country-search"
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country..."
                  className="ml-2.5 w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
                />
                {countrySearch && (
                  <button
                    type="button"
                    onClick={() => setCountrySearch('')}
                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Matching countries list with flags */}
              <div className="max-h-52 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200 bg-white dark:divide-white/[0.06] dark:border-white/10 dark:bg-[#0c0c0e]/90">
                {filteredCountries.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-zinc-500">
                    No country matched &ldquo;{countrySearch}&rdquo;. Try another spelling.
                  </p>
                ) : (
                  filteredCountries.map((country) => {
                    const active = selectedCountry.code === country.code;
                    return (
                      <button
                        key={country.code}
                        type="button"
                        onClick={() => handleSelectCountry(country)}
                        className={cx(
                          'flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition',
                          active
                            ? 'border-l-4 border-l-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] dark:border-l-white dark:bg-white/10 dark:text-white'
                            : 'text-zinc-800 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-white/[0.06]',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <CountryFlag
                            code={country.code}
                            name={country.name}
                            className="h-4 w-6"
                          />
                          <span className="truncate">{country.name}</span>
                        </span>
                        {active && <Check className="h-4 w-4 shrink-0 text-[#2E5E4E] dark:text-white" aria-hidden />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Preferred Language selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-zinc-700 uppercase dark:text-zinc-300">
                  <Globe className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden />
                  Preferred Language
                </label>
                <span className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <CountryFlag code={selectedCountry.code} name={selectedCountry.name} className="h-3.5 w-5" />
                  <span>{selectedCountry.name}</span>
                </span>
              </div>

              <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {orderedLanguages.map((lang) => {
                  const active = selectedLangCode === lang.code;
                  const isLocal = selectedCountry.languages.includes(lang.code);
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setSelectedLangCode(lang.code)}
                      className={cx(
                        'flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition',
                        active
                          ? 'border-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] ring-1 ring-[#2E5E4E]/20 dark:border-white dark:bg-white/10 dark:text-white dark:ring-white/20'
                          : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#121214]/80 dark:text-zinc-200 dark:hover:border-white/30 dark:hover:bg-white/[0.05]',
                      )}
                    >
                      <span className="min-w-0 truncate">
                        {lang.name}
                        {lang.nativeName && lang.nativeName !== lang.name && (
                          <span
                            className={cx(
                              'ml-1.5 text-xs',
                              active ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-500',
                            )}
                          >
                            ({lang.nativeName})
                          </span>
                        )}
                      </span>
                      {active ? (
                        <Check className="h-4 w-4 shrink-0 text-[#2E5E4E] dark:text-white" aria-hidden />
                      ) : isLocal ? (
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-700 dark:bg-white/10 dark:text-zinc-300">
                          Local
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStage('dream')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Back to your dream
              </button>
              <Button
                type="button"
                loading={savingLocale}
                disabled={!countryConfirmed}
                onClick={() => void confirmLocale()}
              >
                {isPreSignup ? 'Create my account' : 'Save country & language'}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </section>
        )}

        {/* STAGE 1: The 5 Questions (Cream White & Botanical Sage) */}
        {stage === 'questions' && (
          <section className="space-y-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFDF9] p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            {questionStep === 1 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                    1. How do you identify?
                  </h1>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Helps Dove personalize tone, routines, and fitness guidance.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {GENDER_QUICK.map((option) => {
                    const active = gender === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setGender(option.value);
                          setShowGenderDetail(false);
                        }}
                        aria-pressed={active}
                        className={cx(
                          'flex flex-col items-start gap-1.5 rounded-2xl border-[1.5px] px-4 py-4 text-left transition',
                          active
                            ? 'border-[#2E5E4E] bg-[#E7EFEA] ring-2 ring-[#2E5E4E]/25 dark:border-white dark:bg-white/10 dark:ring-white/25'
                            : 'border-[#DCE5DF] bg-white hover:-translate-y-0.5 hover:border-[#9DBBAC] hover:bg-[#FAFCFA] dark:border-white/12 dark:bg-[#121214]/80 dark:hover:border-white/30',
                        )}
                      >
                        <span className="text-[15px] font-semibold text-[#1F2421] dark:text-white">
                          {option.value}
                        </span>
                        <span className="text-[11px] text-[#4A554E] dark:text-zinc-400">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>

                {!showGenderDetail ? (
                  <button
                    type="button"
                    onClick={() => setShowGenderDetail(true)}
                    className="w-full rounded-xl border border-dashed border-[#CFE0D6] px-4 py-2.5 text-xs font-semibold text-[#2E5E4E] transition hover:bg-[#F3F8F5] dark:border-white/20 dark:text-zinc-300 dark:hover:bg-white/[0.05]"
                  >
                    {gender && !GENDER_QUICK.some((g) => g.value === gender)
                      ? `You chose: ${gender} · change`
                      : 'None of these fit, or you’d rather not say'}
                  </button>
                ) : (
                  <div className="grid gap-2">
                    {GENDER_DETAIL.map((option) => {
                      const active = gender === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setGender(option.value)}
                          aria-pressed={active}
                          className={cx(
                            'flex items-center justify-between rounded-xl border-[1.5px] px-4 py-2.5 text-sm transition',
                            active
                              ? 'border-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] dark:border-white dark:bg-white/10 dark:text-white'
                              : 'border-[#DCE5DF] bg-white text-[#4A554E] hover:border-[#9DBBAC] dark:border-white/12 dark:bg-[#121214]/80 dark:text-zinc-300',
                          )}
                        >
                          <span>{option.value}</span>
                          <span className="text-[10.5px] text-[#8A9189]">{option.hint}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setGender('Other')}
                      className={cx(
                        'rounded-xl border-[1.5px] px-4 py-2.5 text-left text-sm transition',
                        gender === 'Other'
                          ? 'border-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] dark:border-white dark:bg-white/10 dark:text-white'
                          : 'border-[#DCE5DF] bg-white text-[#4A554E] hover:border-[#9DBBAC] dark:border-white/12 dark:bg-[#121214]/80 dark:text-zinc-300',
                      )}
                    >
                      Something else — I’ll type it
                    </button>
                  </div>
                )}
                {gender === 'Other' && (
                  <input
                    type="text"
                    value={customGender}
                    onChange={(e) => setCustomGender(e.target.value)}
                    placeholder="Enter how you identify"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-white/15 dark:bg-[#0c0c0e] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/40"
                  />
                )}
              </div>
            )}

            {questionStep === 2 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                    2. How old are you?
                  </h1>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Dove works for any age from 13 up — a 16-year-old gets a 16-year-old plan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {AGE_PRESETS.map((preset) => {
                    const active = Number(age) === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setAge(String(preset.value))}
                        className={cx(
                          'rounded-xl border px-4 py-2.5 text-sm font-medium transition',
                          active
                            ? 'border-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] ring-1 ring-[#2E5E4E]/20 dark:border-white dark:bg-white/10 dark:text-white dark:ring-white/20'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/12 dark:bg-[#121214]/80 dark:text-zinc-200 dark:hover:border-white/30 dark:hover:bg-white/[0.05]',
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label htmlFor="onboarding-age" className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Or enter exact age (13–120)
                  </label>
                  <input
                    id="onboarding-age"
                    type="number"
                    min={10}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 26"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-white/15 dark:bg-[#0c0c0e] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/40"
                  />
                </div>
              </div>
            )}

            {questionStep === 3 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                    3. What is your education level?
                  </h1>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Tailors explanation depth, study habits, and coaching vocabulary.
                  </p>
                </div>
                <div className="grid gap-2.5">
                  {EDUCATION_OPTIONS.map((option) => {
                    const active = educationLevel === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setEducationLevel(option)}
                        className={cx(
                          'flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition',
                          active
                            ? 'border-[#2E5E4E] bg-[#E7EFEA] font-semibold text-[#1F2421] ring-1 ring-[#2E5E4E]/20 dark:border-white dark:bg-white/10 dark:text-white dark:ring-white/20'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/12 dark:bg-[#121214]/80 dark:text-zinc-200 dark:hover:border-white/30 dark:hover:bg-white/[0.05]',
                        )}
                      >
                        <span>{option}</span>
                        {active && <Check className="h-4 w-4 text-[#2E5E4E] dark:text-white" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {questionStep === 4 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                    4. Which skills do you want to master?
                  </h1>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Pick at least one skill or focus area ({selectedSkills.length}/12 selected).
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
                          'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition',
                          active
                            ? 'border-[#2E5E4E] bg-[#E7EFEA] text-[#1F2421] ring-1 ring-[#2E5E4E]/20 dark:border-white dark:bg-white/10 dark:text-white dark:ring-white/20'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950 dark:border-white/15 dark:bg-[#121214]/80 dark:text-zinc-300 dark:hover:border-white/35 dark:hover:text-white',
                        )}
                      >
                        {active && <Check className="h-3.5 w-3.5 text-[#2E5E4E] dark:text-white" aria-hidden />}
                        {skill}
                      </button>
                    );
                  })}
                  {selectedSkills
                    .filter((s) => !SKILL_OPTIONS.includes(s))
                    .map((custom) => (
                      <button
                        key={custom}
                        type="button"
                        onClick={() => toggleSkill(custom)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#2E5E4E] bg-[#E7EFEA] px-3.5 py-2 text-xs font-semibold text-[#1F2421] ring-1 ring-[#2E5E4E]/20 dark:border-white dark:bg-white/10 dark:text-white dark:ring-white/20"
                      >
                        <Check className="h-3.5 w-3.5 text-[#2E5E4E] dark:text-white" aria-hidden />
                        {custom}
                      </button>
                    ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customSkill}
                    onChange={(e) => setCustomSkill(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomSkill();
                      }
                    }}
                    placeholder="Add another skill..."
                    className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-white/15 dark:bg-[#0c0c0e] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/40"
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={addCustomSkill}>
                    <Plus className="h-4 w-4" aria-hidden />
                    Add
                  </Button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/[0.08]">
              <Button type="button" variant="secondary" onClick={prevQuestion}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </Button>
              <Button type="button" disabled={!canAdvanceQuestion()} onClick={nextQuestion}>
                {questionStep === TOTAL_QUESTIONS ? 'Build My App' : 'Continue'}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </section>
        )}

        {/* STAGE 2: Cream White & Botanical Sage Building Animation */}
        {stage === 'building' && (
          <section className="rounded-2xl border border-[#DCE5DF] bg-[#FFFDF9] p-5 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            <BuildingSchedule
              progress={buildProgress}
              city={cityForTimezone(deviceTz)}
              firstName={firstName === 'there' ? 'friend' : firstName}
            />
          </section>
        )}

        {stage === 'tiers' && (
          <section className="space-y-8">
            <div className="mx-auto max-w-4xl rounded-3xl border-[1.5px] border-zinc-200 bg-white p-5 shadow-sm sm:p-6 dark:border-white/16 dark:bg-[#0c0c10]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-3 py-1 text-xs font-bold text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-white">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    Your Dove Is Ready
                  </span>
                  <h2 className="mt-2.5 text-lg font-bold text-zinc-950 dark:text-white sm:text-xl">
                    Here is what Dove already built for {firstName} ({selectedCountry.name})
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Tuned around {selectedSkills.slice(0, 3).join(', ')} — yours to keep even on Free.
                  </p>
                </div>
                <span className="rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-bold text-zinc-900 dark:border-white/15 dark:bg-white/[0.05] dark:text-zinc-100">
                  85% Ready
                </span>
              </div>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                {[
                  { title: '1. Morning Anchor (15m)', desc: `Starter ${selectedSkills[0] ?? 'Focus'} sprint` },
                  { title: '2. Midday Check-In', desc: 'Dove AI accountability' },
                  { title: '3. Streak Shield', desc: 'Daily review & XP token reward' },
                ].map((block) => (
                  <div
                    key={block.title}
                    className="rounded-2xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 dark:border-white/12 dark:bg-white/[0.04]"
                  >
                    <p className="text-xs font-bold text-zinc-950 dark:text-white">{block.title}</p>
                    <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">{block.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Dove's advice at the moment of decision. He is allowed an opinion
                here — this is the one screen in the app where the user is
                genuinely stuck — but he does not push: the free path is stated
                plainly and the trial is offered, not sold. */}
            <div className="mx-auto flex max-w-4xl items-start gap-3 rounded-2xl border-[1.5px] border-[#DCE5DF] bg-[#FFFDF9] p-4 dark:border-white/12 dark:bg-white/[0.04]">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#E8F0EA] text-sm dark:bg-white/10" aria-hidden>
                🦝
              </span>
              <p className="text-sm leading-relaxed text-[#2C3A33] dark:text-zinc-200">
                <strong className="font-semibold text-zinc-950 dark:text-white">Dove says:</strong>{' '}
                A doubter with a debit card — that's you. <strong>Free works</strong>, always. Want
                the good version first? Take the <strong>3-day trial</strong>.
              </p>
            </div>

            <TierPlansShowcase
              currentTier={chosenTier}
              recommendedTier={recommendedAllocation.tier}
              busyTier={busyTier}
              subtitle={`You’ve already built 85% of your workspace. Free keeps it. Or try Plus free for 3 days.`}
              onSelectTier={(tier, billing) => void handleSelectTier(tier, billing)}
            />

            {/* A live plan card is a disabled button, which reads as a dead end.
                Keep the straight road: staying on Free is one obvious click. */}
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyTier)}
                onClick={() => void handleSelectTier('free', 'monthly')}
                className="inline-flex items-center gap-2 rounded-full border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-50 active:scale-[0.985] disabled:opacity-60 dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:border-white/40"
              >
                Keep it Free and finish setup
                <span aria-hidden>→</span>
              </button>
              <p className="mx-auto max-w-4xl text-center text-xs text-zinc-500 dark:text-zinc-400">
                3-day free trial on paid plans · cancel anytime in Settings · your 85% workspace is
                never taken away for staying on Free
              </p>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setQuestionStep(TOTAL_QUESTIONS);
                  setStage('questions');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Edit my 5 answers
              </button>
            </div>
          </section>
        )}

        {/* STAGE 3.5: Device Permissions (Microphone, Storage & Location) before Dream */}
        {stage === 'permissions' && (
          <section className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-[#151717] dark:border-white/15 dark:bg-white/10 dark:text-white">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                  Enable permissions
                </h1>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Allow microphone, storage, and location so Dove can hear your dream, save offline
                  progress, and tailor local context.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {(
                [
                  {
                    id: 'microphone',
                    title: 'Microphone',
                    description: 'Speak your dream aloud and use voice conversations with Dove.',
                    icon: Mic,
                    status: wake.permissions.microphone,
                    onAllow: () => void wake.requestMicrophonePermission(),
                  },
                  {
                    id: 'storage',
                    title: 'Storage',
                    description: 'Save your routines, profile media, and offline sync queue reliably.',
                    icon: HardDrive,
                    status: wake.permissions.storage,
                    onAllow: () => void wake.requestStoragePermission(),
                  },
                  {
                    id: 'location',
                    title: 'Location',
                    description: 'Improve local weather, timezone accuracy, and daily timing.',
                    icon: MapPin,
                    status: wake.permissions.location,
                    onAllow: () => void wake.requestLocationPermission(),
                  },
                ] as const
              ).map((perm) => {
                const Icon = perm.icon;
                const granted = perm.status === 'granted';
                return (
                  <div
                    key={perm.id}
                    className={cx(
                      'flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition sm:flex-nowrap',
                      granted
                        ? 'border-[#151717] bg-zinc-50 dark:border-white/30 dark:bg-white/[0.06]'
                        : 'border-zinc-200 bg-white dark:border-white/12 dark:bg-[#121214]/70',
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cx(
                          'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                          granted
                            ? 'border-zinc-400 bg-zinc-200 text-zinc-950 dark:border-white/40 dark:bg-white/20 dark:text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300',
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                            {perm.title}
                          </p>
                          <span
                            className={cx(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                              granted
                                ? 'bg-zinc-200 text-zinc-950 dark:bg-white/20 dark:text-white'
                                : 'bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-400',
                            )}
                          >
                            {permissionBadgeLabel(perm.status)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {perm.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={granted || requestingPermissions}
                      onClick={perm.onAllow}
                      className={cx(
                        'shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                        granted
                          ? 'border-zinc-200 bg-zinc-100 text-zinc-500 cursor-default dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-400'
                          : 'border-zinc-300 bg-white text-zinc-900 hover:border-[#151717] hover:bg-zinc-50 dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/15',
                      )}
                    >
                      {granted ? 'Allowed' : 'Allow'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/[0.08]">
              <Button type="button" variant="secondary" onClick={() => setStage('tiers')}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={requestingPermissions}
                  onClick={() => setStage('dream')}
                >
                  Continue with limited mode
                </Button>
                <Button
                  type="button"
                  loading={requestingPermissions}
                  onClick={() => void handleAllowAllPermissions()}
                >
                  Protect Sync &amp; Voice — Allow All
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* STAGE 4: Dream Input (Cream White & Botanical Sage) — Dove speaks "What is your dream?" */}
        {stage === 'dream' && (
          <section className="space-y-5 rounded-2xl border border-[#DCE5DF] bg-[#FFFDF9] p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            {analyzingDream || submitting ? (
              <div className="py-4">
                <DoveThinking3D
                  variant="hero"
                  title={analyzingDream ? 'Dream Review' : 'Creating Schedule'}
                  fallbackStages={
                    analyzingDream
                      ? [
                          { stage: 'thinking', label: 'Dove is analyzing your dream…', detail: 'Checking specificity & 90-day milestones' },
                          { stage: 'checking_schedule', label: 'Evaluating daily scheduling clarity…' },
                          { stage: 'crafting_plan', label: 'Preparing tailored follow-up questions…' },
                        ]
                      : [
                          { stage: 'thinking', label: 'Analyzing your goals & wake/sleep windows…' },
                          { stage: 'creating_schedule', label: 'Creating personalized daily schedule…', detail: `Tailored for ${selectedCountry.name}` },
                          { stage: 'adding_feature', label: 'Adding starter habits & reminders…' },
                          { stage: 'crafting_plan', label: 'Finalizing your Dove workspace…' },
                        ]
                  }
                />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h1 className="text-xl font-semibold text-zinc-950 dark:text-white sm:text-2xl">
                      What is your dream?
                    </h1>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      Tap the microphone icon to speak your dream to Dove, or type it below.
                    </p>
                  </div>
                  {voice.supported && (
                    <button
                      type="button"
                      onClick={() =>
                        voice.speakText('onboarding-dream-prompt', 'What is your dream?')
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/15 dark:bg-[#0c0c0e] dark:text-zinc-300 dark:hover:border-white/30 dark:hover:text-white"
                      aria-label="Replay Dove prompt"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden />
                      Replay
                    </button>
                  )}
                </div>

                {/* Uiverse.io by dorian_8749 - grumpy-impala-60 with ONLY the speech icon + send arrow */}
                <div className="min-w-full">
                  <div className="relative">
                    <div className="relative flex flex-col rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#0c0c0e]">
                      <div className="overflow-y-auto">
                        <textarea
                          rows={3}
                          style={{ overflow: 'hidden', outline: 'none' }}
                          className="min-h-[108px] w-full resize-none border-none bg-transparent px-4 py-3 align-top leading-normal text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 dark:text-white dark:placeholder:text-white/50"
                          placeholder={
                            listening
                              ? 'Listening… speak your dream now'
                              : 'Speak or write your dream...'
                          }
                          value={dreamsText}
                          onChange={(e) => setDreamsText(e.target.value)}
                          maxLength={2000}
                        />
                      </div>

                      {interimTranscript && (
                        <p className="px-4 pb-1 text-xs italic text-zinc-500 dark:text-zinc-400">
                          “{interimTranscript}”
                        </p>
                      )}

                      <div className="h-14">
                        <div className="absolute right-3 bottom-3 left-3 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={toggleVoice}
                              aria-label={listening ? 'Stop speaking' : 'Speak your dream'}
                              className={cx(
                                'rounded-lg border p-2 transition-colors',
                                listening
                                  ? 'animate-pulse border-[#2E5E4E] bg-[#2E5E4E] text-[#FAF6EE] dark:border-white dark:bg-white dark:text-black'
                                  : 'border-[#DCE5DF] bg-[#FAF6EE] text-[#2E5E4E] hover:border-[#2E5E4E] hover:bg-[#E7EFEA] dark:border-white/15 dark:bg-transparent dark:text-white/65 dark:hover:border-white/30 dark:hover:text-white',
                              )}
                            >
                              {listening ? (
                                <MicOff className="h-4 w-4" aria-hidden />
                              ) : (
                                <Mic className="h-4 w-4" aria-hidden />
                              )}
                            </button>
                            {listening && (
                              <span className="text-xs font-medium text-[#2E5E4E] dark:text-zinc-300">
                                Listening… auto-sends after 3s pause
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={dreamsText.trim().length < 5 || submitting}
                            onClick={() => void submitDream()}
                            aria-label="Send dream"
                            className="p-2 text-[#2E5E4E] transition-colors hover:text-[#234A3D] disabled:cursor-not-allowed disabled:opacity-35 dark:text-white dark:hover:text-zinc-300"
                          >
                            <svg
                              className="h-6 w-6"
                              strokeLinejoin="round"
                              strokeLinecap="round"
                              strokeWidth="2"
                              stroke="currentColor"
                              fill="none"
                              viewBox="0 0 24 24"
                              height="24"
                              width="24"
                              xmlns="http://www.w3.org/2000/svg"
                              aria-hidden
                            >
                              <circle r="10" cy="12" cx="12" />
                              <path d="m16 12-4-4-4 4" />
                              <path d="M12 16V8" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {voiceError && <Alert tone="info">{voiceError}</Alert>}
                <ErrorAlert error={error} />

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPreSignup) {
                        setQuestionStep(TOTAL_QUESTIONS);
                        setStage('questions');
                      } else {
                        setStage('permissions');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2E5E4E] transition hover:underline dark:text-zinc-400 dark:hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    {isPreSignup ? 'Back to your answers' : 'Back to permissions'}
                  </button>
                  <span className="text-[11px] text-[#4A554E] dark:text-zinc-400">
                    {dreamsText.trim().length < 5
                      ? 'Speak (3s pause sends) or type 5+ characters'
                      : isPreSignup
                        ? 'Continue to save & create your account'
                        : 'Press send for Dove to review your dream'}
                  </span>
                  {/* Dove asks, he never demands. A blank page is a wall; give
                      people a door that isn't a five-word essay at 11pm. */}
                  <button
                    type="button"
                    disabled={submitting || analyzingDream}
                    onClick={() => {
                      setDreamsText(
                        'Set up my first week for me. Start with one morning routine, one focus block and a streak I can keep.',
                      );
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 underline decoration-dotted underline-offset-2 transition hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:text-white"
                  >
                    Not sure what to write? Let Dove draft it
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {/* STAGE 5: Dove Voice Praise, Critical Specificity Analysis & Clarifying Questions */}
        {stage === 'dream-review' && dreamAnalysis && (
          <section className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-7 dark:border-white/12 dark:bg-[#0b0b0f] dark:shadow-2xl">
            {analyzingDream || submitting ? (
              <div className="py-4">
                {!analyzingDream ? (
                  <DogLoader label="Dove is building the thing it just promised you…" />
                ) : null}
                <DoveThinking3D
                  variant="hero"
                  title={analyzingDream ? 'Refining Plan' : 'Creating Schedule'}
                  fallbackStages={
                    analyzingDream
                      ? [
                          { stage: 'thinking', label: 'Weaving your answers into your target…' },
                          { stage: 'checking_schedule', label: 'Validating realistic daily capacity…' },
                          { stage: 'crafting_plan', label: 'Updating dream clarity score…' },
                        ]
                      : [
                          { stage: 'thinking', label: 'Mapping your goals to daily blocks…' },
                          { stage: 'creating_schedule', label: 'Creating personalized schedule…', detail: `Tailored for ${selectedCountry.name}` },
                          { stage: 'adding_feature', label: 'Adding habits, timings & durations…' },
                          { stage: 'crafting_plan', label: 'Polishing your Dove workspace…' },
                        ]
                  }
                />
              </div>
            ) : (
              <>
                <AiDisclaimerBanner compact />
                {/* Dove's Voice Message */}
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-white/12 dark:bg-white/[0.04]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-white/15 dark:bg-white/10 dark:text-white">
                        <Volume2 className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                          Dove Speaks
                        </p>
                        <p className="text-sm leading-relaxed font-medium text-zinc-900 dark:text-zinc-100">
                          “{dreamAnalysis.warmPraise}”
                        </p>
                        <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                          “{dreamAnalysis.scheduleTransitionLine}”
                        </p>
                      </div>
                    </div>
                    {voice.supported && (
                      <button
                        type="button"
                        onClick={() =>
                          voice.speakText(
                            `dream-review-replay-${Date.now()}`,
                            dreamAnalysis.spokenScript,
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-950 dark:border-white/15 dark:bg-[#0c0c0e] dark:text-zinc-300"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden />
                        Listen
                      </button>
                    )}
                  </div>
                </div>

                {/* Critical Specificity Analysis */}
                <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/12 dark:bg-[#121214]/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-zinc-700 dark:text-zinc-300" aria-hidden />
                      <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Dream Specificity Check
                      </h2>
                    </div>
                    <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-900 dark:border-white/15 dark:bg-white/10 dark:text-white">
                      {dreamAnalysis.specificityScore}/100 ·{' '}
                      {dreamAnalysis.clarityVerdict === 'crystal_clear'
                        ? 'Crystal Clear'
                        : dreamAnalysis.clarityVerdict === 'mostly_clear'
                          ? 'Mostly Clear'
                          : 'Needs Clarity'}
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#2E5E4E] transition-all duration-500 dark:bg-white"
                      style={{ width: `${dreamAnalysis.specificityScore}%` }}
                    />
                  </div>

                  <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {dreamAnalysis.critiqueSummary}
                  </p>

                  {dreamAnalysis.missingDimensions.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                        What will make your schedule sharper
                      </p>
                      <ul className="space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                        {dreamAnalysis.missingDimensions.map((item) => (
                          <li key={item} className="flex items-start gap-1.5">
                            <span aria-hidden>•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Clarifying Questions from Dove AI */}
                {dreamAnalysis.followUpQuestions.length > 0 && (
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Quick questions to personalize your schedule
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Pick an option or write your own answer so Dove builds an exact daily routine.
                      </p>
                    </div>

                    <div className="space-y-3">
                      {dreamAnalysis.followUpQuestions.slice(clarifyIndex, clarifyIndex + 1).map((q) => {
                        const answerVal = clarificationAnswers[q.id] ?? '';
                        return (
                          <div
                            key={q.id}
                            className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/12 dark:bg-[#121214]/70"
                          >
                            <div>
                              <p className="text-sm font-medium text-zinc-950 dark:text-white">
                                {q.question}
                              </p>
                              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                {q.whyItMatters}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {q.quickOptions.map((opt) => {
                                const picked = answerVal === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      setClarificationAnswers((prev) => ({
                                        ...prev,
                                        [q.id]: picked ? '' : opt,
                                      }))
                                    }
                                    className={cx(
                                      'rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition',
                                      picked
                                        ? 'border-[#151717] bg-zinc-100 text-zinc-950 dark:border-white dark:bg-white/15 dark:text-white'
                                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300',
                                    )}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            <input
                              type="text"
                              value={answerVal}
                              onChange={(e) =>
                                setClarificationAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value,
                                }))
                              }
                              placeholder={q.placeholder}
                              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#151717] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#0c0c0e] dark:text-white dark:placeholder:text-zinc-500"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={clarifyIndex === 0}
                        onClick={() => setClarifyIndex((i) => Math.max(0, i - 1))}
                        className="text-xs font-semibold text-zinc-500 transition hover:text-zinc-900 disabled:opacity-0 dark:text-zinc-400 dark:hover:text-white"
                      >
                        ← Back
                      </button>
                      <span className="text-[10px] tabular-nums text-zinc-400">
                        {Math.min(clarifyIndex + 1, dreamAnalysis.followUpQuestions.length)} /{' '}
                        {dreamAnalysis.followUpQuestions.length}
                      </span>
                      {clarifyIndex < dreamAnalysis.followUpQuestions.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setClarifyIndex((i) => i + 1)}
                          className="rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
                        >
                          Next question →
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-[#2E5E4E] dark:text-emerald-300">
                          That's all of them
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <ErrorAlert error={error} />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/[0.08]">
                  <Button type="button" variant="secondary" onClick={() => setStage('dream')}>
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Edit Dream
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      if (buildClarificationsPayload().length > 0) {
                        void analyzeDreamInput(buildClarificationsPayload());
                      }
                      void finalizeSchedule();
                    }}
                  >
                    Proceed to My Schedule
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
