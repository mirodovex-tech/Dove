import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { SignInButton } from '@clerk/clerk-react';
import {
  Briefcase,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Flame,
  KeyRound,
  MessageCircleHeart,
  Ruler,
  Scale,
  Sparkles,
  X,
} from 'lucide-react';
import { DoveOrb3D } from '../components/DoveBubble3D';
import { Logo } from '../components/Layout';
import { ProfileAvatar, compressImageFileToDataUrl } from '../components/ProfileAvatar';
import { TypingLoader } from '../components/TypingLoader';
import { Button, cx, ErrorAlert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { PRIMARY_MODE_OPTIONS } from '../lib/modes';
import type { PrimaryModeId } from '../lib/types';

const MODE_ICONS: Record<PrimaryModeId, typeof MessageCircleHeart> = {
  chat: MessageCircleHeart,
  coach: Sparkles,
  business: Briefcase,
  secretary: CalendarClock,
};

const DEMO = { email: 'demo@example.com', password: 'Demo1234!' };

const HIGHLIGHTS = [
  { icon: Flame, text: 'Streaks calibrated to your weekly schedule' },
  { icon: Compass, text: 'Guided onboarding and daily routines built from your goals' },
  { icon: CheckCircle2, text: 'One tap to check in, on any device' },
];

export default function AuthPage() {
  const { status, user, clerkEnabled, login, register } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [primaryMode, setPrimaryMode] = useState<PrimaryModeId>('coach');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showOptionalMetrics, setShowOptionalMetrics] = useState(false);
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [bodyWeightKg, setBodyWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') {
    if (user && !user.onboardingCompleted) {
      return <Navigate to="/onboarding" replace />;
    }
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />;
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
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

  const parseOptionalNumber = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setAvatarId(dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsedWeight = parseOptionalNumber(bodyWeightKg);
    const parsedHeight = parseOptionalNumber(heightCm);
    const extras = {
      primaryMode,
      ...(avatarId ? { avatarId } : {}),
      ...(parsedWeight !== undefined ? { bodyWeightKg: parsedWeight } : {}),
      ...(parsedHeight !== undefined ? { heightCm: parsedHeight } : {}),
    };
    void run(() =>
      mode === 'login'
        ? login(email, password, extras)
        : register({ email, password, name, ...extras }),
    );
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  return (
    <div className="flex min-h-screen bg-[#050507] text-zinc-100">
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden border-r border-white/[0.08] bg-gradient-to-br from-[#0b0c12] via-[#070709] to-[#040406] p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-sky-500/[0.08] blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-indigo-500/[0.07] blur-3xl"
          aria-hidden
        />

        <div className="relative flex items-center gap-3">
          <Logo className="h-8 w-8" />
          <span className="text-lg font-semibold tracking-tight text-white">Dove</span>
        </div>

        <div className="relative max-w-md space-y-6">
          <DoveOrb3D size="md" mood="encouraging" />
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-white">
              Small steps, every day.
            </h1>
            <p className="mt-4 text-zinc-400">
              Check in, keep your streaks, learn new skills, and test business ideas with Dove —
              your personal goal companion and business assistant.
            </p>
          </div>
          <ul className="space-y-3 text-sm text-zinc-300">
            {HIGHLIGHTS.map((item) => (
              <li key={item.text} className="flex items-center gap-3">
                <item.icon className="h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                {item.text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-zinc-500">
          Free, Plus, and Business plans available inside.
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="text-base font-semibold text-white">Dove</span>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-white">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {mode === 'login'
              ? 'Choose how you want to use Dove today and sign in.'
              : 'Pick your Dove mode — then customize your 10 focus options and dream.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] p-1">
            {(['login', 'register'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                className={cx(
                  'rounded-lg py-2 text-sm font-medium transition',
                  mode === value
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100',
                )}
              >
                {value === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          {clerkEnabled && (
            <div className="mt-4">
              <SignInButton mode="modal">
                <Button type="button" variant="secondary" className="w-full" disabled={busy}>
                  <KeyRound className="h-4 w-4" aria-hidden />
                  Continue with Clerk (Google / Email)
                </Button>
              </SignInButton>
              <div className="mt-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-white/[0.08]" />
                <span className="text-[11px] uppercase tracking-wider text-zinc-500">or email</span>
                <div className="h-px flex-1 bg-white/[0.08]" />
              </div>
            </div>
          )}

          <form onSubmit={submit} className="mt-5 space-y-4">
            {/* 4 Primary Dove Modes */}
            <div>
              <p className="label">What will you use Dove for?</p>
              <div className="grid grid-cols-2 gap-2">
                {PRIMARY_MODE_OPTIONS.map((option) => {
                  const Icon = MODE_ICONS[option.id];
                  const selected = primaryMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setPrimaryMode(option.id)}
                      aria-pressed={selected}
                      className={cx(
                        'relative flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition',
                        selected
                          ? 'border-white bg-white text-zinc-950 shadow-sm'
                          : 'border-white/[0.1] bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06]',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <Icon
                          className={cx(
                            'h-4 w-4 shrink-0',
                            selected ? 'text-zinc-950' : 'text-[#99a3ff]',
                          )}
                          aria-hidden
                        />
                        {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                      </div>
                      <span className="text-xs font-semibold leading-tight">{option.title}</span>
                      <span
                        className={cx(
                          'text-[10px] leading-snug',
                          selected ? 'text-zinc-700' : 'text-zinc-400',
                        )}
                      >
                        {option.id === 'business'
                          ? '100 AI Persons always on'
                          : option.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {mode === 'register' && (
              <div>
                <label className="label" htmlFor="auth-name">
                  Name
                </label>
                <input
                  id="auth-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  placeholder="Alex"
                  required
                />
              </div>
            )}

            <div>
              <label className="label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'At least 8 characters' : ''}
                minLength={mode === 'register' ? 8 : 1}
                required
              />
            </div>

            {/* Optional Profile Photo, Body Weight & Height */}
            <div className="rounded-xl border border-white/[0.1] bg-white/[0.02]">
              <button
                type="button"
                onClick={() => setShowOptionalMetrics((v) => !v)}
                aria-expanded={showOptionalMetrics}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-300 transition hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Camera className="h-3.5 w-3.5 text-[#99a3ff]" aria-hidden />
                  <span>Optional: photo, body weight &amp; height</span>
                  {(avatarId || bodyWeightKg.trim() || heightCm.trim()) && (
                    <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      Added
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={cx(
                    'h-4 w-4 text-zinc-400 transition-transform',
                    showOptionalMetrics && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>

              {showOptionalMetrics && (
                <div className="space-y-3 border-t border-white/[0.08] px-3.5 py-3">
                  <div className="flex items-center gap-3">
                    <ProfileAvatar
                      name={name.trim() || email.trim() || 'Dove'}
                      avatarId={avatarId}
                      size="md"
                    />
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={busy || processingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className="btn btn-secondary btn-sm"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden />
                        {processingPhoto
                          ? 'Processing…'
                          : avatarId
                            ? 'Change photo'
                            : 'Add photo (optional)'}
                      </button>
                      {avatarId && (
                        <button
                          type="button"
                          onClick={() => setAvatarId(null)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:text-white"
                          aria-label="Remove photo"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  {photoError && (
                    <p className="text-xs text-rose-400" role="alert">
                      {photoError}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label flex items-center gap-1" htmlFor="auth-weight">
                        <Scale className="h-3 w-3 text-zinc-400" aria-hidden />
                        Weight (kg)
                      </label>
                      <input
                        id="auth-weight"
                        type="number"
                        step="0.1"
                        min={20}
                        max={500}
                        className="input"
                        value={bodyWeightKg}
                        onChange={(event) => setBodyWeightKg(event.target.value)}
                        placeholder="Optional, e.g. 72"
                      />
                    </div>
                    <div>
                      <label className="label flex items-center gap-1" htmlFor="auth-height">
                        <Ruler className="h-3 w-3 text-zinc-400" aria-hidden />
                        Height (cm)
                      </label>
                      <input
                        id="auth-height"
                        type="number"
                        step="0.5"
                        min={50}
                        max={300}
                        className="input"
                        value={heightCm}
                        onChange={(event) => setHeightCm(event.target.value)}
                        placeholder="Optional, e.g. 176"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Completely optional — leave blank to skip or update anytime in Settings.
                  </p>
                </div>
              )}
            </div>

            <ErrorAlert error={error} />

            <Button type="submit" className="w-full" disabled={busy}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>

            {busy && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0c0c10] py-4 text-center">
                <TypingLoader label={mode === 'login' ? 'Signing in' : 'Creating your account'} />
                <p className="text-xs font-medium text-zinc-400">
                  {mode === 'login' ? 'Signing you in…' : 'Creating your Dove account…'}
                </p>
              </div>
            )}
          </form>

          <div className="mt-6 border-t border-white/[0.08] pt-5">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={busy}
              onClick={() => void run(() => login(DEMO.email, DEMO.password, { primaryMode }))}
            >
              Try the demo account
            </Button>
            <p className="mt-2 text-center text-xs text-zinc-500">
              90 days of sample habits and check-ins.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
