/*
 * From Uiverse.io by JohnnyCSilva - https://uiverse.io/JohnnyCSilva/bad-cheetah-74
 * MIT License, Copyright (c) JohnnyCSilva (João Silva)
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Check, Eye, EyeOff, Globe, KeyRound, ShieldAlert, Sparkles, Users } from 'lucide-react';
import { SignInButton } from '@clerk/clerk-react';
import { LegalFooter } from '../components/ComplianceChrome';
import { Logo } from '../components/Layout';
import { DoveIntro, type DoveIntroHandle } from '../components/dove3d/DoveIntro';
import { WordRevealHeadlineCopy } from '../components/swishy/word-reveal-headline-copy';
import { Project202612111445 } from '../components/swishy/project-2026-12-11-1445';
import { DoveIntroSequence, hasSeenIntro } from '../components/dove/DoveIntroSequence';
import { RingLoader } from '../components/RingLoader';
import { Alert, ErrorAlert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ApiError, api } from '../lib/api';
import { CountryFlag } from '../components/CountryFlag';
import { loadPreSignupOnboarding } from '../lib/preSignupOnboarding';
import { sanitizePlainText, validatePasswordStrength } from '../lib/sanitize';

const DEMO = { email: 'demo@example.com', password: 'Demo1234!' };
const REMEMBERED_EMAIL_KEY = 'dove.rememberedEmail';

const GUEST_PREVIEW_HABITS = [
  { id: 'gh1', label: '06:30 · Deep Focus Block (45m)', xp: '+15 XP' },
  { id: 'gh2', label: '12:30 · Mobility + Pushups', xp: '+15 XP' },
  { id: 'gh3', label: '18:00 · Interview 3 Target Buyers', xp: '+25 XP' },
] as const;

export default function AuthPage() {
  const { status, user, clerkEnabled, login, register } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const preSignup = loadPreSignupOnboarding();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(() => {
    if (searchParams.get('resetToken')) return 'reset';
    if (
      searchParams.get('mode') === 'register' ||
      searchParams.get('fromOnboarding') === '1' ||
      preSignup?.completedPreSignup
    ) {
      return 'register';
    }
    return 'login';
  });
  const [resetToken, setResetToken] = useState(() => searchParams.get('resetToken') ?? '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  /* ---- Dove coaching the form ------------------------------------------- */
  // He is allowed to be useful while you sign up, but only once per subject.
  // Repeated hints would be nagging, and the brief says silence is valid.
  // One field per screen. The register form used to be six controls on a single
  // card — name, email, password, birth year, age confirm, terms — which is
  // where people leave. Each step now asks for exactly one thing, and Dove
  // reacts to it as it lands.
  const [regStep, setRegStep] = useState(0);
  const REG_STEPS = 4;
  // One field per screen. Dove walks you in, one step at a time.
  const REG_NEXT_LABEL = ['Next: your email', 'Next: your password', 'Next: keep me safe'];
  const regFieldValid = (i: number): boolean => {
    if (i === 0) return name.trim().length >= 2;
    if (i === 1) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
    if (i === 2) return strength.valid;
    return !isUnder13ByYear;
  };
  const nextRegStep = () => {
    if (!regFieldValid(regStep)) {
      const msg =
        regStep === 0 ? "Pop a name in first — Dove likes to know who he's talking to."
        : regStep === 1 ? 'That email looks a little off. Mind checking it?'
        : regStep === 2 ? 'Password needs 8+ characters with a number and a symbol.'
        : 'Add your birth year so I keep this room 13+.';
      setError(new ApiError(400, 'STEP_INCOMPLETE', msg));
      return;
    }
    setError(null);
    setRegStep((s) => Math.min(s + 1, REG_STEPS - 1));
  }; // name · email · password · age & terms

  const doveRef = useRef<DoveIntroHandle>(null);
  // He takes over the screen on a first visit. Returning visitors never see it
  // again — `hasSeenIntro()` reads a versioned localStorage flag.
  const [introDone, setIntroDone] = useState(() => hasSeenIntro());
  // The headline starts when the intro lifts, not under it, so nobody misses
  // the one thing the page is actually for.
  const [heroGo, setHeroGo] = useState(() => hasSeenIntro());

  // The headline plays once, then holds. Handing the scene `frame={145}` after
  // its one pass parks it on the composed layout instead of the blank outro.
  const [holdFrame, setHoldFrame] = useState<number | null>(null);
  useEffect(() => {
    if (!heroGo) return undefined;
    const t = window.setTimeout(() => setHoldFrame(145), 6200);
    return () => window.clearTimeout(t);
  }, [heroGo]);
  const hinted = useRef<Set<string>>(new Set());
  // priority 2 = a correction about the field you just left; 1 = chatter.
  const hint = (key: string, line: string, clip = 'notice_you', priority = 1) => {
    if (hinted.current.has(key)) return;
    // Only spend the one-shot if he was free to speak. Marking it up front
    // silently retired every hint he happened to be too busy for.
    const spoke = doveRef.current?.nudge(line, clip, 'inquisitive', priority) ?? false;
    if (spoke) hinted.current.add(key);
  };

  // Link 16: Guest-first value preview before sign-up wall
  const [showGuestLab, setShowGuestLab] = useState(false);
  const [guestChecked, setGuestChecked] = useState<Record<string, boolean>>({ gh1: true });
  const [guestSimRun, setGuestSimRun] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(REMEMBERED_EMAIL_KEY);
      if (saved) {
        setEmail(saved);
        setRememberMe(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Each register screen focuses its one field, so you never hunt for it —
  // and Dove introduces that screen like a host, not a form label.
  useEffect(() => {
    if (mode !== 'register') return;
    const id = ['auth-name', 'auth-email', 'auth-password', 'auth-birth-year'][regStep];
    const el = document.getElementById(id);
    if (el) (el as HTMLInputElement).focus({ preventScroll: true });
    const intro = [
      "One thing at a time. What do I call you?",
      "Good. Now the email you actually check.",
      "Next: a password. Eight plus, one number, one symbol. I'll watch the bars.",
      "Last one. Year of birth, and tick that I'm not a kid's app.",
    ][regStep];
    if (intro && regStep > 0) {
      const t = window.setTimeout(() => {
        doveRef.current?.nudge(intro, ['notice_you', 'nod_hello', 'think_hmm', 'listen_tilt'][regStep], 'encouraging', 1);
      }, 260);
      return () => window.clearTimeout(t);
    }
  }, [mode, regStep]);

  if (status === 'authenticated') {
    if (user && !user.onboardingCompleted) {
      return <Navigate to="/onboarding" replace />;
    }
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />;
  }

  const persistRememberedEmail = (nextEmail: string) => {
    try {
      if (rememberMe && nextEmail.trim()) {
        window.localStorage.setItem(REMEMBERED_EMAIL_KEY, nextEmail.trim());
      } else {
        window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(
              500,
              'AUTH_ERROR',
              caught instanceof Error && caught.message
                ? caught.message
                : 'Could not complete authentication.',
            ),
      );
    } finally {
      setBusy(false);
    }
  };

  const currentYear = new Date().getUTCFullYear();
  const parsedBirthYear = birthYear.trim() ? Number.parseInt(birthYear.trim(), 10) : undefined;
  const isUnder13ByYear =
    parsedBirthYear !== undefined && Number.isFinite(parsedBirthYear) && currentYear - parsedBirthYear < 13;
  const strength = validatePasswordStrength(password);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Register is a conversation now, not a form: each Enter/Continue moves one
    // field forward, and only the last step actually calls the API.
    if (mode === 'register' && regStep < REG_STEPS - 1) {
      nextRegStep();
      return;
    }
    persistRememberedEmail(email);

    if (mode === 'forgot') {
      void run(async () => {
        const res = await api.forgotPassword({ email: email.trim() });
        setNotice(
          `If an account exists for ${email.trim()}, a single-use password reset link (expires in ${res.expiresInMinutes} minutes) has been sent.`,
        );
      });
      return;
    }

    if (mode === 'reset') {
      if (!strength.valid) {
        setError(
          new ApiError(
            400,
            'WEAK_PASSWORD',
            'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
          ),
        );
        return;
      }
      void run(async () => {
        await api.resetPassword({ token: resetToken.trim(), newPassword: password });
        setSearchParams({}, { replace: true });
        setMode('login');
        setPassword('');
        setNotice('Password updated! All older sessions were signed out—sign in with your new password.');
      });
      return;
    }

    if (mode === 'register') {
      if (isUnder13ByYear || !ageConfirmed) {
        setError(
          new ApiError(
            403,
            'COPPA_AGE_RESTRICTED',
            isUnder13ByYear
              ? 'Dove is for ages 13 and up. You can’t create an account yet.'
              : 'Please enter your birth year and confirm you are 13 or older.',
          ),
        );
        return;
      }
      if (!agreedToTerms) {
        setError(
          new ApiError(
            400,
            'TERMS_NOT_ACCEPTED',
            'You must check "I Agree" to accept the Terms of Service and Privacy Policy before creating an account.',
          ),
        );
        return;
      }
      if (!strength.valid) {
        setError(
          new ApiError(
            400,
            'WEAK_PASSWORD',
            'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
          ),
        );
        return;
      }
    }

    void run(() =>
      mode === 'login'
        ? login(email.trim(), password)
        : register({
            email: email.trim(),
            password,
            name: sanitizePlainText(name),
            acceptedTerms: true,
            termsVersion: '2026-12',
            isAtLeast13: true,
            ...(parsedBirthYear ? { birthYear: parsedBirthYear } : {}),
          }),
    );
  };

  const switchMode = (next: 'login' | 'register' | 'forgot' | 'reset') => {
    setMode(next);
    setError(null);
    setNotice(null);
    setRegStep(0); // always start the register conversation at the top
  };


  const fillDemoAndSignIn = () => {
    setMode('login');
    setEmail(DEMO.email);
    setPassword(DEMO.password);
    persistRememberedEmail(DEMO.email);
    void run(() => login(DEMO.email, DEMO.password, { primaryMode: 'coach' }));
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF6EE] px-4 py-8 text-[#1F2421] dark:bg-[#050507] dark:text-zinc-100">
      <a href="#auth-form" className="skip-link">
        Skip to sign-in form
      </a>

      {/* First visit: he owns the screen until he has introduced himself. */}
      {!introDone ? (
        <DoveIntroSequence
          onDone={() => {
            setIntroDone(true);
            setHeroGo(true);
          }}
        />
      ) : null}

      {/* The first thing anyone sees: the headline builds itself word by word,
          the marker sweeps the keyword, then his face introduces himself below.
          The scene draws its buttons as plain shapes, so it is rendered without
          them and the real, working controls sit directly underneath. */}
      <div className="mb-2 w-full max-w-[980px]">
        {heroGo ? (
        <WordRevealHeadlineCopy
          showNav={false}
          headline="get ur life straight with Dove"
          keyword="Dove"
          highlightStyle="marker"
          subhead="Plan your day, stay on top of what matters, and give every task a place to land."
          ctaLabel=""
          secondaryLabel=""
          /* The scene draws the CTA pill unconditionally, even with no label.
             Painting it the page colour hides the empty stub; the real, working
             buttons sit just below the canvas. */
          ctaColor="#FAF6EE"
          ctaTextColor="#FAF6EE"
          /* Play once, then hold. The scene exits everything at 85% of its
             loop (frame 153), so a clamped last frame is blank — `frame` lets
             us park on 145, after the copy has landed and before it flies out. */
          loop={false}
          frame={holdFrame ?? undefined}
          headlineSize={1.15}
          backgroundColor="#FAF6EE"
          textColor="#1F2421"
          accentColor="#d9ff45"
          mutedColor="#6b6a66"
          loadFonts
          style={{ width: '100%', aspectRatio: '1920 / 1080' }}
        />
        ) : null}
        <div className="-mt-2 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#auth-form"
            className="rounded-xl bg-[#1F2421] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2E5E4E] dark:bg-white dark:text-[#121212]"
          >
            Get started
          </a>
          <Link
            to="/onboarding"
            className="rounded-xl border border-[#CFE0D6] bg-white/70 px-5 py-2.5 text-sm font-semibold text-[#2E5E4E] transition hover:bg-white dark:border-white/20 dark:bg-white/10 dark:text-white"
          >
            See how it works
          </Link>
        </div>
      </div>

      {/* Subtle brand wordmark */}
      <div className="mb-5 flex items-center gap-2.5">
        <Logo className="h-9 w-9 shadow-sm" />
        <span className="text-lg font-semibold tracking-tight text-[#2E5E4E] dark:text-white">
          Dove
        </span>
      </div>

      {/* He arrives before the form does, and speaks first. */}
      <DoveIntro ref={doveRef} />

      {/* Saved 5-card + Country + Dream preview card (Cream White + Botanical Sage) */}
      {preSignup?.completedPreSignup ? (
        <div className="mb-4 w-full max-w-[450px] rounded-[20px] border border-[#CFE0D6] bg-[#FFFDF9] p-4 shadow-xs dark:border-white/15 dark:bg-[#0c0c10]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7EFEA] px-2.5 py-0.5 text-[11px] font-semibold text-[#2E5E4E] dark:bg-white/10 dark:text-white">
                <Check className="h-3 w-3" aria-hidden />
                <CountryFlag
                  code={preSignup.countryCode}
                  name={preSignup.countryName}
                  className="h-3.5 w-5"
                />
                {preSignup.countryName} · Ready to Unlock
              </span>
              <p className="mt-2 text-xs font-semibold text-[#1F2421] dark:text-white">
                Your answers are saved — one step left
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#4A554E] dark:text-zinc-400">
                “{preSignup.dreamsText}”
              </p>
            </div>
            <Link
              to="/onboarding"
              className="shrink-0 rounded-xl border border-[#CFE0D6] bg-[#FAF6EE] px-2.5 py-1.5 text-[11px] font-semibold text-[#2E5E4E] transition hover:bg-[#E7EFEA] dark:border-white/20 dark:bg-white/10 dark:text-white"
            >
              Edit
            </Link>
          </div>
        </div>
      ) : (
        <div className="mb-4 w-full max-w-[450px] rounded-[20px] border border-[#DCE5DF] bg-[#FFFDF9] p-3.5 shadow-xs dark:border-white/15 dark:bg-[#0c0c10]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#2E5E4E] dark:text-white">
                Try Dove Before Signing Up
              </p>
              <p className="text-[11px] text-[#4A554E] dark:text-zinc-400">
                Answer four quick questions and tell Dove your dream. Country comes last.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGuestLab((v) => !v)}
              className="min-h-[42px] shrink-0 rounded-xl bg-[#2E5E4E] px-3 text-xs font-semibold text-[#FAF6EE] transition hover:bg-[#234A3D] active:scale-[0.98] dark:bg-white dark:text-[#0C0C0C]"
            >
              {showGuestLab ? 'Hide Preview' : 'Preview Free'}
            </button>
          </div>

          {showGuestLab && (
            <div className="mt-3 space-y-3 border-t border-[#DCE5DF] pt-3 dark:border-white/10">
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#2E5E4E] dark:text-zinc-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  1. Interactive Daily Rhythm Preview
                </p>
                <div className="space-y-1.5">
                  {GUEST_PREVIEW_HABITS.map((gh) => {
                    const done = Boolean(guestChecked[gh.id]);
                    return (
                      <button
                        key={gh.id}
                        type="button"
                        onClick={() =>
                          setGuestChecked((prev) => ({ ...prev, [gh.id]: !prev[gh.id] }))
                        }
                        className={`flex min-h-[42px] w-full items-center justify-between rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition ${
                          done
                            ? 'border-[#2E5E4E] bg-[#2E5E4E] text-[#FAF6EE] dark:border-white dark:bg-white dark:text-[#0C0C0C]'
                            : 'border-[#DCE5DF] bg-[#FAF6EE] text-[#1F2421] dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-200'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Check className={`h-3.5 w-3.5 ${done ? 'opacity-100' : 'opacity-25'}`} />
                          {gh.label}
                        </span>
                        <span className="text-[10px] font-bold opacity-85">{gh.xp}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE5DF] bg-[#FAF6EE] p-2.5 dark:border-white/15 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1F2421] dark:text-zinc-200">
                    <Users className="h-3.5 w-3.5 text-[#2E5E4E]" aria-hidden />
                    2. 100-Buyer Sim Sample
                  </span>
                  <button
                    type="button"
                    onClick={() => setGuestSimRun(true)}
                    className="rounded-lg border border-[#CFE0D6] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-semibold text-[#2E5E4E] hover:bg-[#E7EFEA] dark:border-white/25 dark:bg-white/10 dark:text-white"
                  >
                    {guestSimRun ? '38% Buy Intent' : 'Run Sample Sim'}
                  </button>
                </div>
                {guestSimRun && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#4A554E] dark:text-zinc-400">
                    38% Likely to buy · Median $14/mo. Top Mom Test truth: buyers want outcome proof on Day 1 before subscribing.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  to="/onboarding"
                  className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#2E5E4E] px-3 text-xs font-semibold text-[#FAF6EE] transition hover:bg-[#234A3D] dark:bg-white dark:text-[#0C0C0C]"
                >
                  Start 5 Cards + Dream
                </Link>
                <button
                  type="button"
                  onClick={fillDemoAndSignIn}
                  disabled={busy}
                  className="min-h-[44px] flex-1 rounded-xl border border-[#CFE0D6] bg-[#FFFDF9] px-3 text-xs font-semibold text-[#2E5E4E] transition hover:bg-[#E7EFEA] dark:border-white/20 dark:bg-transparent dark:text-white"
                >
                  Open Live Demo
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* The signup scene and the real form stand side by side: the scene shows
          what the form does (fields fill, the button becomes the confirmation),
          and the working controls sit right next to it. Stacks on phones. */}
      <div className="w-full max-w-[900px] lg:flex lg:items-center lg:justify-center lg:gap-10">
        <div className="mx-auto mb-4 w-full max-w-[300px] shrink-0 sm:max-w-[340px] lg:mb-0 lg:mx-0">
          <Project202612111445
            fit="contain"
            style={{ width: '100%', borderRadius: 24, overflow: 'hidden' }}
            /* Palette pulled from the page: cream ground, deep-green accent,
               Dove's yellow on the slime. */
            params={{
              headline: 'Sign up',   /* one line at card width — a longer heading wraps into the slime */
              ctaText: 'Create account',
              confirmationText: 'Account created',
              googleSignInText: 'Continue with Google',
              nameLabel: 'Name',
              emailLabel: 'Email',
              ageLabel: 'Age',
              nameValue: 'Alex Morgan',
              emailValue: 'alex@example.com',
              ageValue: '24',
              groundColor: '#FAF6EE',
              inkColor: '#1F2421',
              accentColor: '#2E5E4E',
              successColor: '#2E5E4E',
              surfaceColor: '#FFFDF9',
              onSurfaceColor: '#1F2421',
              slimeColor: '#d9ff45',
              slimeHighlightColor: '#f0ffb0',
              scale: 0.94,
            }}
          />
        </div>

        <div className="w-full lg:w-[450px] lg:shrink-0">
      <form id="auth-form" className="uiverse-cheetah-form" onSubmit={submit} noValidate={false}>
        {mode === 'register' && regStep === 0 && (
          <>
            <div className="uiverse-cheetah-label-col">
              <label htmlFor="auth-name">Name</label>
            </div>
            <div className="uiverse-cheetah-input-wrap">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#2E5E4E"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M20 21a8 8 0 0 0-16 0" />
              </svg>
              <input
                id="auth-name"
                type="text"
                className="uiverse-cheetah-input"
                placeholder="Enter your Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoComplete="name"
                disabled={busy}
              />
            </div>
          </>
        )}

        {((mode !== 'register' && mode !== 'reset') || (mode === 'register' && regStep === 1)) && (
          <>
            <div className="uiverse-cheetah-label-col">
              <label htmlFor="auth-email">Email</label>
            </div>
            <div className="uiverse-cheetah-input-wrap">
              <svg
                height="20"
                viewBox="0 0 32 32"
                width="20"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden
              >
                <g id="Layer_3" data-name="Layer 3">
                  <path d="m30.853 13.87a15 15 0 0 0 -29.729 4.082 15.1 15.1 0 0 0 12.876 12.918 15.6 15.6 0 0 0 2.016.13 14.85 14.85 0 0 0 7.715-2.145 1 1 0 1 0 -1.031-1.711 13.007 13.007 0 1 1 5.458-6.529 2.149 2.149 0 0 1 -4.158-.759v-10.856a1 1 0 0 0 -2 0v1.726a8 8 0 1 0 .2 10.325 4.135 4.135 0 0 0 7.83.274 15.2 15.2 0 0 0 .823-7.455zm-14.853 8.13a6 6 0 1 1 6-6 6.006 6.006 0 0 1 -6 6z" />
                </g>
              </svg>
              <input
                id="auth-email"
                type="email"
                className="uiverse-cheetah-input"
                placeholder="Enter your Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() =>
                  hint(
                    'email-focus',
                    "Email first. I'll stare at the password box until you get there.",
                    'notice_you',
                  )
                }
                onBlur={() => {
                  const v = email.trim();
                  if (!v) return;
                  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
                    hint('email-good', "That one looks real. Good. Continue.", 'nod_hello', 2);
                  } else {
                    hint(
                      'email-bad',
                      "That isn't an email. I've seen emails. That wasn't one.",
                      'side_eye',
                      2,
                    );
                  }
                }}
                required
                autoComplete="email"
                disabled={busy}
              />
            </div>
          </>
        )}

        {mode === 'reset' && (
          <>
            <div className="uiverse-cheetah-label-col">
              <label htmlFor="auth-reset-token">30-Minute Reset Token</label>
            </div>
            <div className="uiverse-cheetah-input-wrap">
              <KeyRound className="h-5 w-5 text-[#151717]" aria-hidden />
              <input
                id="auth-reset-token"
                type="text"
                className="uiverse-cheetah-input"
                placeholder="Paste your 30-min reset token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
                disabled={busy}
              />
            </div>
          </>
        )}

        {mode !== 'forgot' && (mode !== 'register' || regStep === 2) && (
          <>
            <div className="uiverse-cheetah-label-col">
              <label htmlFor="auth-password">
                {mode === 'reset' ? 'New Password' : 'Password'}
              </label>
            </div>
            <div className="uiverse-cheetah-input-wrap">
              <svg
                height="20"
                viewBox="-64 0 512 512"
                width="20"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden
              >
                <path d="m336 512h-288c-26.453125 0-48-21.523438-48-48v-224c0-26.476562 21.546875-48 48-48h288c26.453125 0 48 21.523438 48 48v224c0 26.476562-21.546875 48-48 48zm-288-288c-8.8125 0-16 7.167969-16 16v224c0 8.832031 7.1875 16 16 16h288c8.8125 0 16-7.167969 16-16v-224c0-8.832031-7.1875-16-16-16zm0 0" />
                <path d="m304 224c-8.832031 0-16-7.167969-16-16v-80c0-52.929688-43.070312-96-96-96s-96 43.070312-96 96v80c0 8.832031-7.167969 16-16 16s-16-7.167969-16-16v-80c0-70.59375 57.40625-128 128-128s128 57.40625 128 128v80c0 8.832031-7.167969 16-16 16zm0 0" />
              </svg>
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                className="uiverse-cheetah-input"
                placeholder={
                  mode === 'register' || mode === 'reset'
                    ? 'Strong Password (8+ chars, A-z, 0-9, !@#)'
                    : 'Enter your Password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() =>
                  hint(
                    'pw-focus',
                    'Nobody is watching you type. I am. But casually.',
                    'side_eye',
                  )
                }
                onBlur={() => {
                  if (!password) return;
                  if (password.length < 8) {
                    hint(
                      'pw-short',
                      'Eight characters minimum. I do not make the rules. I enforce them.',
                      'bored',
                      2,
                    );
                  } else {
                    hint('pw-good', 'That is a password. Finally, competence.', 'nod_hello', 2);
                  }
                }}
                required
                minLength={mode === 'register' || mode === 'reset' ? 8 : undefined}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="ml-2 shrink-0 rounded-md p-1 text-zinc-500 transition hover:text-zinc-800"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          </>
        )}

        {mode === 'register' && regStep >= 2 && (
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
            <div>
              <p className="font-semibold text-zinc-900">Password requirements:</p>
              <ul className="mt-1 grid grid-cols-2 gap-1 text-[11px]">
                {[
                  { ok: strength.checks.length, label: '8+ characters' },
                  { ok: strength.checks.upper, label: 'Uppercase (A-Z)' },
                  { ok: strength.checks.lower, label: 'Lowercase (a-z)' },
                  { ok: strength.checks.number, label: 'Number (0-9)' },
                  { ok: strength.checks.special, label: 'Symbol (!@#$...)' },
                ].map((rule) => (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1 ${rule.ok ? 'font-semibold text-zinc-950' : 'text-zinc-500'}`}
                  >
                    <Check className={`h-3 w-3 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} aria-hidden />
                    {rule.label}
                  </li>
                ))}
              </ul>
            </div>

            {regStep === 3 && (
            <div className="border-t border-zinc-200 pt-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="auth-birth-year" className="font-semibold text-zinc-900">
                  Your year of birth
                </label>
                <input
                  id="auth-birth-year"
                  type="number"
                  min={1900}
                  max={currentYear}
                  placeholder="e.g. 1998"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  className="w-24 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900"
                  required
                />
              </div>
              <p className="text-[11px] leading-snug text-zinc-600">
                Dove is open to ages <strong>13 and up</strong>. Under 18? You get your own plan, and
                we keep it simple.
              </p>
              {isUnder13ByYear && (
                <Alert tone="error" title="You need to be 13">
                  <p className="text-[11px]">
                    Dove can’t register anyone under 13 — that’s a legal rule (COPPA), not a choice.
                    Come back when you’re 13.
                  </p>
                </Alert>
              )}
              <label className="flex items-start gap-2 text-[11px] leading-snug text-zinc-800">
                <input
                  id="auth-age-confirm"
                  type="checkbox"
                  checked={ageConfirmed}
                  onChange={(e) => setAgeConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2E5E4E]"
                  required
                />
                <span>
                  {parsedBirthYear !== undefined && currentYear - parsedBirthYear < 18
                    ? 'I confirm I am at least 13, and my parent or guardian is okay with me using Dove.'
                    : 'I confirm that I am at least 13 years of age.'}
                </span>
              </label>

              <label className="flex items-start gap-2 text-[11px] leading-snug text-zinc-800">
                <input
                  id="auth-terms-agree"
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2E5E4E]"
                  required
                />
                <span>
                  <strong>I Agree</strong> to the{' '}
                  <Link to="/terms" className="font-semibold underline">
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy" className="font-semibold underline">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            </div>
            )}
          </div>
        )}

        <div className="uiverse-cheetah-row mt-1">
          {mode === 'login' && (
            <div className="uiverse-cheetah-remember">
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 accent-[#2E5E4E]"
              />
              <label htmlFor="remember-me">Remember me</label>
            </div>
          )}
          {mode === 'login' ? (
            <button
              type="button"
              className="uiverse-cheetah-span"
              onClick={() => switchMode('forgot')}
            >
              Forgot password?
            </button>
          ) : mode === 'forgot' || mode === 'reset' ? (
            <button
              type="button"
              className="uiverse-cheetah-span"
              onClick={() => switchMode('login')}
            >
              Back to Sign In
            </button>
          ) : (
            <span className="flex items-center gap-1 text-[11px] text-zinc-600">
              <ShieldAlert className="h-3 w-3" aria-hidden /> 13+ required
            </span>
          )}
        </div>

        {error && (
          <div className="mt-1">
            <ErrorAlert error={error} />
          </div>
        )}

        {notice && !error && (
          <div className="mt-1 rounded-[10px] border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
            {notice}
          </div>
        )}

        {busy ? (
          <div className="flex flex-col items-center justify-center py-3">
            <RingLoader
              label={
                mode === 'login'
                  ? 'Signing in'
                  : mode === 'forgot'
                    ? 'Sending 30-min reset link'
                    : mode === 'reset'
                      ? 'Updating password'
                      : 'Creating account'
              }
              className="scale-75"
            />
          </div>
        ) : (
          <>
          {mode === 'register' && (
            <div className="flex items-center justify-between gap-3 pb-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRegStep((s) => Math.max(0, s - 1));
                }}
                disabled={regStep === 0 || busy}
                className="text-xs font-semibold text-zinc-500 transition hover:text-zinc-900 disabled:opacity-0"
              >
                ← Back
              </button>
              <div className="flex items-center gap-1.5" aria-label={`Step ${regStep + 1} of ${REG_STEPS}`}>
                {Array.from({ length: REG_STEPS }).map((_, i) => (
                  <span
                    key={i}
                    className={
                      'h-1.5 rounded-full transition-all ' +
                      (i === regStep ? 'w-5 bg-zinc-900' : i < regStep ? 'w-1.5 bg-zinc-400' : 'w-1.5 bg-zinc-200')
                    }
                  />
                ))}
              </div>
              <span className="text-[10px] tabular-nums text-zinc-400">
                {regStep + 1}/{REG_STEPS}
              </span>
            </div>
          )}
          <button
            type="submit"
            disabled={mode === 'register' && isUnder13ByYear}
            className="uiverse-cheetah-submit disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mode === 'login'
              ? 'Open My Daily Workspace'
              : mode === 'forgot'
                ? 'Send 30-Min Reset Link'
                : mode === 'reset'
                  ? 'Save New Password'
                  : regStep < REG_STEPS - 1
                    ? REG_NEXT_LABEL[regStep] ?? 'Continue'
                    : 'Create & Start My Rhythm'}
          </button>
          </>
        )}

        <p className="uiverse-cheetah-p">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
          <button
            type="button"
            className="uiverse-cheetah-span"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
            disabled={busy}
          >
            {mode === 'login' ? 'Sign Up' : 'Sign In'}
          </button>
        </p>

        <p className="uiverse-cheetah-p">Or Continue With</p>

        {/* Open-source lucide-react icons only — zero copyrighted brand logos */}
        <div className="uiverse-cheetah-row">
          {clerkEnabled ? (
            <SignInButton mode="modal">
              <button type="button" className="uiverse-cheetah-btn" disabled={busy}>
                <Globe className="h-4 w-4" aria-hidden />
                Single Sign-On
              </button>
            </SignInButton>
          ) : (
            <button
              type="button"
              className="uiverse-cheetah-btn"
              disabled={busy}
              onClick={() =>
                setNotice('Single Sign-On uses Clerk SSO when enabled, or sign in with email & password above.')
              }
            >
              <Globe className="h-4 w-4" aria-hidden />
              SSO Account
            </button>
          )}

          {clerkEnabled ? (
            <SignInButton mode="modal">
              <button type="button" className="uiverse-cheetah-btn" disabled={busy}>
                <KeyRound className="h-4 w-4" aria-hidden />
                Passkey / OAuth
              </button>
            </SignInButton>
          ) : (
            <button
              type="button"
              className="uiverse-cheetah-btn"
              disabled={busy}
              onClick={() =>
                setNotice('Passkey / OAuth uses Clerk SSO when enabled, or sign in with email & password above.')
              }
            >
              <KeyRound className="h-4 w-4" aria-hidden />
              Passkey / OAuth
            </button>
          )}
        </div>
      </form>
        </div>
      </div>

      <div className="mt-5 flex flex-col items-center gap-2 text-center">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {!preSignup?.completedPreSignup && (
            <Link
              to="/onboarding"
              className="flex min-h-[46px] items-center rounded-xl bg-[#2E5E4E] px-5 py-2.5 text-xs font-semibold text-[#FAF6EE] shadow-xs transition hover:bg-[#234A3D] active:scale-[0.98]"
            >
              New here? Start 5 Cards + Dream
            </Link>
          )}
          <button
            type="button"
            onClick={fillDemoAndSignIn}
            disabled={busy}
            className="min-h-[46px] rounded-xl border border-[#CFE0D6] bg-[#FFFDF9] px-5 py-2.5 text-xs font-semibold text-[#2E5E4E] shadow-xs transition hover:bg-[#E7EFEA] active:scale-[0.98] disabled:opacity-50 dark:border-white/20 dark:bg-white/[0.06] dark:text-white dark:hover:border-white"
          >
            Enter Live Demo Workspace
          </button>
        </div>
        <p className="text-[11px] text-[#4A554E] dark:text-zinc-400">
          Explore AI coaching, habit streaks, and the 100-persona simulator before creating an account.
        </p>
      </div>

      <div className="mt-4 w-full max-w-2xl">
        <LegalFooter />
      </div>
    </div>
  );
}
