import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Heart,
  LogOut,
  MessageCircleHeart,
  Mic,
  Moon,
  Plane,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import { ProfileAvatarPicker } from '../components/ProfileAvatar';
import { Badge, Button, ErrorAlert, PageHeader, StreakXpPill, TierBadge, cx } from '../components/ui';
import { useAuth, useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { ApiError, api, errorMessage, getApiBaseUrl, setApiBaseUrl } from '../lib/api';
import { WEEKDAYS, browserTimezone, orderedWeekdays, todayIn } from '../lib/dates';
import { computeLevel, computeTopStreak, computeTotalXp } from '../lib/gamification';
import { useAsync } from '../lib/hooks';
import { PRIMARY_MODE_OPTIONS, PURPOSE_OPTIONS, getThinkingPowerInfo } from '../lib/modes';
import { getTierEntitlements } from '../lib/subscriptions';
import type { PrimaryModeId, WorkWindow } from '../lib/types';

export default function SettingsPage() {
  const user = useUser();
  const { updateUser, logout } = useAuth();
  const { version, invalidate } = useData();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const voice = useVoice();
  const wake = useWakeWord();
  const entitlements = getTierEntitlements(user.subscriptionTier, user.primaryMode);
  const thinking = getThinkingPowerInfo(user.subscriptionTier);

  const [primaryMode, setPrimaryMode] = useState<PrimaryModeId>(user.primaryMode ?? 'coach');
  const [useCases, setUseCases] = useState<string[]>(user.useCases ?? []);
  const [savingMode, setSavingMode] = useState(false);

  const [name, setName] = useState(user.name);
  const [avatarId, setAvatarId] = useState<string | null>(user.avatarId ?? null);
  const [bodyWeightKg, setBodyWeightKg] = useState(
    user.bodyWeightKg != null ? String(user.bodyWeightKg) : '',
  );
  const [heightCm, setHeightCm] = useState(
    user.heightCm != null ? String(user.heightCm) : '',
  );
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [timezone, setTimezone] = useState(user.timezone);
  const [weekStartsOn, setWeekStartsOn] = useState(user.weekStartsOn);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<ApiError | null>(null);

  // Availability & Vacation Mode
  const [wakeTime, setWakeTime] = useState(user.wakeTime ?? '06:30');
  const [sleepTime, setSleepTime] = useState(user.sleepTime ?? '22:30');
  const [workWindows, setWorkWindows] = useState<WorkWindow[]>(user.workHoursJson ?? []);
  const [vacationStart, setVacationStart] = useState(user.vacationStart ?? '');
  const [vacationEnd, setVacationEnd] = useState(user.vacationEnd ?? '');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<ApiError | null>(null);

  // Calendar Sync & Busy Blocks
  const [icsUrl, setIcsUrl] = useState(user.calendarIcsUrl ?? '');
  const [icsPaste, setIcsPaste] = useState('');
  const [syncingIcs, setSyncingIcs] = useState(false);
  const [busyTitle, setBusyTitle] = useState('');
  const [busyDate, setBusyDate] = useState(todayIn(user.timezone));
  const [busyStart, setBusyStart] = useState('14:00');
  const [busyEnd, setBusyEnd] = useState('15:00');
  const [addingBusy, setAddingBusy] = useState(false);

  const busyBlocksQuery = useAsync((signal) => api.listBusyBlocks(undefined, undefined, signal), [
    version,
  ]);
  const habitsQuery = useAsync((signal) => api.habits(false, signal), [version]);
  const habitList = habitsQuery.data?.habits ?? [];
  const completedTodayCount = habitList.filter((h) => h.stats?.completedToday).length;
  const topStreak = computeTopStreak(habitList, completedTodayCount);
  const levelInfo = computeLevel(computeTotalXp(habitList, completedTodayCount, habitList.length));

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<ApiError | null>(null);

  const feedUrl = api.calendarFeedUrl(user.calendarFeedToken);

  const parsedWeight = bodyWeightKg.trim() ? Number(bodyWeightKg) : null;
  const parsedHeight = heightCm.trim() ? Number(heightCm) : null;
  const validBmi =
    parsedWeight != null &&
    parsedHeight != null &&
    Number.isFinite(parsedWeight) &&
    Number.isFinite(parsedHeight) &&
    parsedWeight >= 20 &&
    parsedHeight >= 50
      ? (parsedWeight / Math.pow(parsedHeight / 100, 2)).toFixed(1)
      : null;

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    try {
      const result = await api.updateProfile({
        name: name.trim(),
        avatarId,
        bodyWeightKg:
          parsedWeight != null && Number.isFinite(parsedWeight) ? parsedWeight : null,
        heightCm:
          parsedHeight != null && Number.isFinite(parsedHeight) ? parsedHeight : null,
        timezone: timezone.trim(),
        weekStartsOn,
      });
      updateUser(result.user);
      invalidate();
      toast.show('Profile saved', 'success');
    } catch (caught) {
      setProfileError(caught as ApiError);
    } finally {
      setSavingProfile(false);
    }
  };

  const selectAvatar = async (nextAvatarId: string | null) => {
    const previous = avatarId;
    setAvatarId(nextAvatarId);
    setSavingAvatar(true);
    setProfileError(null);
    try {
      const result = await api.updateProfile({ avatarId: nextAvatarId });
      updateUser(result.user);
      toast.show('Profile picture updated', 'success');
    } catch (caught) {
      setAvatarId(previous);
      setProfileError(caught as ApiError);
    } finally {
      setSavingAvatar(false);
    }
  };

  const saveAvailability = async (event: FormEvent) => {
    event.preventDefault();
    setSavingSchedule(true);
    setScheduleError(null);
    try {
      const result = await api.updateProfile({
        wakeTime,
        sleepTime,
        workHoursJson: workWindows,
        vacationStart: vacationStart || null,
        vacationEnd: vacationEnd || null,
      });
      updateUser(result.user);
      invalidate();
      toast.show('Availability & vacation settings saved', 'success');
    } catch (caught) {
      setScheduleError(caught as ApiError);
    } finally {
      setSavingSchedule(false);
    }
  };

  const addWorkWindow = () => {
    setWorkWindows((prev) => [
      ...prev,
      { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', label: 'Work' },
    ]);
  };

  const toggleWorkDay = (idx: number, day: number) => {
    setWorkWindows((prev) =>
      prev.map((w, i) => {
        if (i !== idx) return w;
        const has = w.days.includes(day);
        const nextDays = has ? w.days.filter((d) => d !== day) : [...w.days, day];
        return { ...w, days: nextDays.length > 0 ? nextDays.sort((a, b) => a - b) : w.days };
      }),
    );
  };

  const copyFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      toast.show('Calendar feed URL copied', 'success');
    } catch {
      toast.show('Copy failed — select the URL manually', 'error');
    }
  };

  const syncExternalIcs = async (event: FormEvent) => {
    event.preventDefault();
    setSyncingIcs(true);
    try {
      const res = await api.syncIcs({
        ...(icsUrl.trim() ? { icsUrl: icsUrl.trim() } : {}),
        ...(icsPaste.trim() ? { icsContent: icsPaste.trim() } : {}),
      });
      invalidate();
      setIcsPaste('');
      toast.show(`Imported ${res.importedCount} calendar event(s)`, 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSyncingIcs(false);
    }
  };

  const addBusyBlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!busyTitle.trim()) return;
    setAddingBusy(true);
    try {
      await api.createBusyBlock({
        title: busyTitle.trim(),
        date: busyDate,
        startTime: busyStart,
        endTime: busyEnd,
      });
      setBusyTitle('');
      invalidate();
      toast.show('Busy block added', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setAddingBusy(false);
    }
  };

  const removeBusyBlock = async (id: string) => {
    try {
      await api.deleteBusyBlock(id);
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError(new ApiError(400, 'VALIDATION_ERROR', 'The new passwords do not match.'));
      return;
    }

    setSavingPassword(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      toast.show('Password changed. Sign in again with your new password.', 'success');
      await logout();
    } catch (caught) {
      setPasswordError(caught as ApiError);
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Profile, daily availability, calendar sync, voice preferences, and account security."
        actions={
          <Link to="/plans" aria-label="Manage subscription plan">
            <TierBadge tier={user.subscriptionTier} />
          </Link>
        }
      />

      <nav
        aria-label="Settings sections"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/[0.14] bg-[#0c0c10] p-1.5"
      >
        {[
          { href: '#mode', label: 'Dove Mode' },
          { href: '#appearance', label: 'Appearance' },
          { href: '#profile', label: 'Profile' },
          { href: '#schedule', label: 'Schedule & Calendar' },
          { href: '#permissions', label: 'Permissions & Wake' },
          { href: '#voice', label: 'Voice' },
          { href: '#account', label: 'Security & Plan' },
          { href: '#about', label: 'About' },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="rounded-xl px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            {item.label}
          </a>
        ))}
      </nav>

      <section id="mode" className="card-tactile space-y-4 p-4 sm:p-5 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Dove Mode &amp; Focus Areas</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Switch how Dove composes your workspace and which modules are active.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="neutral">
              <Cpu className="mr-1 h-3 w-3 text-emerald-400" aria-hidden />
              {thinking.shortLabel}
            </Badge>
            <TierBadge tier={user.subscriptionTier} />
          </div>
        </div>

        {user.tierAllocationReason && (
          <p className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-300">
            <strong className="text-white">Tier allocation:</strong> {user.tierAllocationReason}
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          {PRIMARY_MODE_OPTIONS.map((opt) => {
            const Icon =
              opt.id === 'chat'
                ? MessageCircleHeart
                : opt.id === 'coach'
                  ? Sparkles
                  : opt.id === 'business'
                    ? Briefcase
                    : CalendarClock;
            const active = primaryMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPrimaryMode(opt.id)}
                className={cx(
                  'flex items-start gap-2.5 rounded-xl border p-3 text-left transition',
                  active
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25',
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
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold">{opt.title}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                  </div>
                  <p className={cx('mt-0.5 text-[11px]', active ? 'text-zinc-700' : 'text-zinc-400')}>
                    {opt.tagline}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div>
          <p className="label">Your 10 focus options ({useCases.length} selected)</p>
          <div className="flex flex-wrap gap-1.5">
            {PURPOSE_OPTIONS.map((opt) => {
              const checked = useCases.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setUseCases((prev) =>
                      prev.includes(opt.id)
                        ? prev.filter((id) => id !== opt.id)
                        : [...prev, opt.id],
                    )
                  }
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                    checked
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-zinc-200',
                  )}
                >
                  {checked && <Check className="h-3 w-3" aria-hidden />}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            loading={savingMode}
            onClick={async () => {
              setSavingMode(true);
              try {
                const res = await api.updateProfile({ primaryMode, useCases });
                updateUser(res.user);
                invalidate();
                toast.show('Dove mode & focus areas updated', 'success');
              } catch (err) {
                toast.show(errorMessage(err), 'error');
              } finally {
                setSavingMode(false);
              }
            }}
          >
            Save Mode &amp; Focus Areas
          </Button>
        </div>
      </section>

      <section id="appearance" className="card p-4 sm:p-5 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Appearance</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Dove opens in crisp Light Mode by default. Switch anytime.
            </p>
          </div>
          <div
            role="group"
            aria-label="Color theme"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/[0.14] dark:bg-[#08080b]"
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                theme === 'light'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-white dark:text-zinc-950'
                  : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white',
              )}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                theme === 'dark'
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-zinc-950'
                  : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white',
              )}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden />
              Dark
            </button>
          </div>
        </div>
      </section>

      <section id="profile" className="card-tactile p-4 sm:p-5 scroll-mt-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Profile</h2>
          <StreakXpPill streak={topStreak} level={levelInfo.level} xp={levelInfo.totalXp} />
        </div>
        <div className="mb-5">
          <ProfileAvatarPicker
            name={name || user.name}
            value={avatarId}
            saving={savingAvatar}
            onSelect={selectAvatar}
          />
        </div>
        <form onSubmit={saveProfile} className="space-y-4">
          <div>
            <label className="label" htmlFor="profile-name">
              Name
            </label>
            <input
              id="profile-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="profile-email">
              Email
            </label>
            <input id="profile-email" className="input" value={user.email} disabled />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="profile-weight">
                Body weight (kg, optional)
              </label>
              <input
                id="profile-weight"
                type="number"
                step="0.1"
                min={20}
                max={500}
                className="input"
                value={bodyWeightKg}
                onChange={(event) => setBodyWeightKg(event.target.value)}
                placeholder="e.g. 72"
              />
            </div>
            <div>
              <label className="label" htmlFor="profile-height">
                Height (cm, optional)
              </label>
              <input
                id="profile-height"
                type="number"
                step="0.5"
                min={50}
                max={300}
                className="input"
                value={heightCm}
                onChange={(event) => setHeightCm(event.target.value)}
                placeholder="e.g. 176"
              />
            </div>
          </div>
          {validBmi && (
            <p className="text-xs text-zinc-400">
              Estimated BMI: <span className="font-semibold text-white">{validBmi}</span>
            </p>
          )}

          <div>
            <label className="label" htmlFor="profile-timezone">
              Timezone
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="profile-timezone"
                className="input flex-1"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                placeholder="Africa/Lusaka"
                required
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTimezone(browserTimezone())}
              >
                Use this device's
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              Decides when a new day starts for your check-ins.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="profile-week">
              Weeks start on
            </label>
            <select
              id="profile-week"
              className="input sm:w-56"
              value={weekStartsOn}
              onChange={(event) => setWeekStartsOn(Number(event.target.value))}
            >
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
            </select>
          </div>

          <ErrorAlert error={profileError} />

          <div className="flex justify-end">
            <Button type="submit" loading={savingProfile}>
              Save profile
            </Button>
          </div>
        </form>
      </section>

      {/* Daily Availability, Working Hours & Vacation Mode */}
      <section id="schedule" className="card p-4 sm:p-5 scroll-mt-6">
        <h2 className="mb-1 text-sm font-semibold text-white">
          Daily availability &amp; vacation mode
        </h2>
        <p className="mb-4 text-xs text-zinc-400">
          Used for overbooking checks, overlap warnings, and smart missed-task rescheduling.
        </p>

        <form onSubmit={saveAvailability} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="wake-time">
                Wake time
              </label>
              <input
                id="wake-time"
                type="time"
                className="input"
                value={wakeTime}
                onChange={(e) => setWakeTime(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="sleep-time">
                Sleep / wind-down time
              </label>
              <input
                id="sleep-time"
                type="time"
                className="input"
                value={sleepTime}
                onChange={(e) => setSleepTime(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="label mb-0">Working / class hours</span>
              <Button type="button" size="sm" variant="secondary" onClick={addWorkWindow}>
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add block
              </Button>
            </div>

            {workWindows.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No work hours set. Add a block if you want Dove to warn when habits overlap work.
              </p>
            ) : (
              <div className="space-y-3">
                {workWindows.map((win, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="input flex-1 min-w-36"
                        placeholder="Work hours"
                        value={win.label ?? ''}
                        onChange={(e) =>
                          setWorkWindows((prev) =>
                            prev.map((w, i) => (i === idx ? { ...w, label: e.target.value } : w)),
                          )
                        }
                      />
                      <input
                        type="time"
                        className="input w-28"
                        value={win.start}
                        onChange={(e) =>
                          setWorkWindows((prev) =>
                            prev.map((w, i) => (i === idx ? { ...w, start: e.target.value } : w)),
                          )
                        }
                      />
                      <span className="text-xs text-zinc-500">to</span>
                      <input
                        type="time"
                        className="input w-28"
                        value={win.end}
                        onChange={(e) =>
                          setWorkWindows((prev) =>
                            prev.map((w, i) => (i === idx ? { ...w, end: e.target.value } : w)),
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setWorkWindows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.08] hover:text-red-400"
                        aria-label="Remove work block"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {orderedWeekdays(weekStartsOn).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleWorkDay(idx, d)}
                          className={cx(
                            'rounded-lg border px-2 py-1 text-xs font-medium transition',
                            win.days.includes(d)
                              ? 'border-white bg-white text-zinc-950'
                              : 'border-white/10 bg-white/[0.04] text-zinc-400',
                          )}
                        >
                          {WEEKDAYS[d]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-white">
                <Plane className="h-4 w-4 text-sky-400" aria-hidden />
                Vacation / away mode
                {!entitlements.capabilities.vacationMode && <Badge tone="sky">Plus</Badge>}
              </span>
              {(vacationStart || vacationEnd) && (
                <button
                  type="button"
                  onClick={() => {
                    setVacationStart('');
                    setVacationEnd('');
                  }}
                  className="text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Clear dates
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              Scheduled days inside this window are paused without breaking your habit streaks.
            </p>
            {!entitlements.capabilities.vacationMode ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#08080b] px-3 py-2 text-xs text-zinc-300">
                <span>Vacation &amp; Away Mode streak protection is included on Plus ($9/mo).</span>
                <Link to="/plans" className="font-semibold text-sky-300 hover:underline">
                  Upgrade to Plus
                </Link>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="vacation-start">
                    Start date
                  </label>
                  <input
                    id="vacation-start"
                    type="date"
                    className="input"
                    value={vacationStart}
                    onChange={(e) => setVacationStart(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="vacation-end">
                    End date
                  </label>
                  <input
                    id="vacation-end"
                    type="date"
                    className="input"
                    value={vacationEnd}
                    onChange={(e) => setVacationEnd(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <ErrorAlert error={scheduleError} />

          <div className="flex justify-end">
            <Button type="submit" loading={savingSchedule}>
              Save availability &amp; vacation
            </Button>
          </div>
        </form>
      </section>

      {/* Calendar Sync (.ics export & busy import) */}
      <section className="card p-4 sm:p-5 space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200">
            <Calendar className="h-5 w-5" aria-hidden />
          </span>
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Calendar sync (.ics)</h2>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                {entitlements.limits.calendarSyncDailyLimit === null
                  ? 'Unlimited live sync & busy blocks'
                  : `Free: ${entitlements.limits.calendarSyncDailyLimit} sync/day · ${entitlements.limits.maxManualBusyBlocks} busy blocks`}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Subscribe to your Dove habits in Google/Apple/Outlook Calendar, or import external
              calendar events so Dove flags conflicts.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-zinc-300">Your Dove .ics subscription feed</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className="input flex-1 text-xs font-mono" value={feedUrl} readOnly />
            <Button type="button" size="sm" variant="secondary" onClick={() => void copyFeedUrl()}>
              <Copy className="h-3.5 w-3.5" aria-hidden />
              Copy URL
            </Button>
            <a
              href={feedUrl}
              download="dove-schedule.ics"
              className="btn btn-secondary btn-sm"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              Download .ics
            </a>
          </div>
        </div>

        <form onSubmit={syncExternalIcs} className="space-y-3">
          <div>
            <label className="label" htmlFor="ics-url">
              External calendar .ics URL (Google secret iCal address, iCloud, Outlook)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="ics-url"
                type="url"
                className="input flex-1"
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                value={icsUrl}
                onChange={(e) => setIcsUrl(e.target.value)}
              />
              <Button type="submit" size="sm" loading={syncingIcs}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                Sync calendar
              </Button>
            </div>
          </div>

          <details className="text-xs text-zinc-400">
            <summary className="cursor-pointer font-medium text-zinc-300 hover:text-white">
              Or paste raw .ics file content
            </summary>
            <textarea
              className="input mt-2 min-h-24 font-mono text-xs"
              placeholder="BEGIN:VCALENDAR..."
              value={icsPaste}
              onChange={(e) => setIcsPaste(e.target.value)}
            />
          </details>
        </form>

        <div className="border-t border-white/[0.08] pt-4 space-y-3">
          <p className="text-xs font-semibold text-zinc-300">
            Busy blocks (next 14 days: {busyBlocksQuery.data?.busyBlocks.length ?? 0})
          </p>
          <form onSubmit={addBusyBlock} className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className="input"
                placeholder="Meeting or appointment"
                value={busyTitle}
                onChange={(e) => setBusyTitle(e.target.value)}
              />
              <input
                type="date"
                className="input"
                value={busyDate}
                onChange={(e) => setBusyDate(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                className="input w-36"
                value={busyStart}
                onChange={(e) => setBusyStart(e.target.value)}
              />
              <span className="text-xs text-zinc-500">to</span>
              <input
                type="time"
                className="input w-36"
                value={busyEnd}
                onChange={(e) => setBusyEnd(e.target.value)}
              />
              <Button type="submit" size="sm" loading={addingBusy} disabled={!busyTitle.trim()}>
                Add busy block
              </Button>
            </div>
          </form>

          {busyBlocksQuery.data && busyBlocksQuery.data.busyBlocks.length > 0 && (
            <ul className="space-y-1.5 max-h-48 overflow-y-auto">
              {busyBlocksQuery.data.busyBlocks.map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-zinc-200">
                    {b.date} · {b.startTime}–{b.endTime} · {b.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeBusyBlock(b.id)}
                    className="ml-2 text-zinc-400 hover:text-red-400"
                    aria-label={`Remove ${b.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-4 text-sm font-semibold text-white">Password</h2>
        <form onSubmit={changePassword} className="space-y-4">
          <div>
            <label className="label" htmlFor="current-password">
              Current password
            </label>
            <input
              id="current-password"
              type="password"
              className="input"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                className="input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                placeholder="At least 8 characters"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="confirm-password">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
          </div>

          <p className="text-xs text-zinc-400">
            Changing your password signs you out on every device.
          </p>

          <ErrorAlert error={passwordError} />

          <div className="flex justify-end">
            <Button type="submit" loading={savingPassword}>
              Change password
            </Button>
          </div>
        </form>
      </section>

      <section id="account" className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 scroll-mt-6">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-white">Subscription plan</h2>
            <TierBadge tier={user.subscriptionTier} />
          </div>
          <p className="mt-0.5 text-sm text-zinc-400">
            {user.subscriptionTier === 'free'
              ? '$0/month · 5 habits · 10 AI chats · 20 voice clips/day'
              : user.subscriptionTier === 'plus'
                ? '$9/month · unlimited habits & voice accents · 100 AI chats · 150 voice clips/day'
                : '$29/month · 250 AI chats · 500 voice clips/day · 100-Customer Test'}
          </p>
        </div>
        <Link to="/plans" className="btn btn-secondary">
          Manage plans
        </Link>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Onboarding profile &amp; goals</h2>
          <p className="text-sm text-zinc-400">
            Update your background, skills, or spoken goal to refresh your Dove schedule.
          </p>
        </div>
        <Link to="/onboarding" className="btn btn-secondary">
          Update profile &amp; goals
        </Link>
      </section>

      <section id="permissions" className="card-tactile p-4 sm:p-5 space-y-4 scroll-mt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-white">
                  Storage, Microphone &amp; Background Wake-Word (&ldquo;Dove&rdquo;)
                </h2>
                <Badge tone={wake.wakeWordEnabled ? 'emerald' : 'neutral'}>
                  {wake.permissions.serviceRunning
                    ? 'Background Service Active'
                    : wake.listening
                      ? 'Listening for "Dove"'
                      : wake.wakeWordEnabled
                        ? 'Wake Enabled'
                        : 'Wake Off'}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Allow storage &amp; microphone permissions and keep Dove listening in the background
                so saying &ldquo;Dove&rdquo; opens the assistant bubble automatically.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-4 w-4 text-sky-400" aria-hidden />
              <div>
                <p className="text-xs font-semibold text-white">Storage Access</p>
                <p className="text-[11px] text-zinc-400">
                  {wake.permissions.storage === 'granted'
                    ? 'Granted (persistent storage)'
                    : 'Allow photos, files & offline data'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={wake.permissions.storage === 'granted' ? 'secondary' : 'primary'}
              onClick={async () => {
                const status = await wake.requestStoragePermission();
                toast.show(
                  status === 'granted'
                    ? 'Storage permission granted'
                    : 'Storage prompt completed',
                  status === 'granted' ? 'success' : 'info',
                );
              }}
            >
              {wake.permissions.storage === 'granted' ? 'Granted' : 'Allow Storage'}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
            <div className="flex items-center gap-2.5">
              <Mic className="h-4 w-4 text-emerald-400" aria-hidden />
              <div>
                <p className="text-xs font-semibold text-white">Microphone Access</p>
                <p className="text-[11px] text-zinc-400">
                  {wake.permissions.microphone === 'granted'
                    ? 'Granted (voice & wake-word ready)'
                    : wake.permissions.microphone === 'denied'
                      ? 'Blocked in browser/OS settings'
                      : 'Required for voice & saying "Dove"'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={wake.permissions.microphone === 'granted' ? 'secondary' : 'primary'}
              onClick={async () => {
                const status = await wake.requestMicrophonePermission();
                toast.show(
                  status === 'granted'
                    ? 'Microphone permission granted'
                    : 'Please allow microphone access in your browser/device settings',
                  status === 'granted' ? 'success' : 'error',
                );
              }}
            >
              {wake.permissions.microphone === 'granted' ? 'Granted' : 'Allow Mic'}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
          <div className="flex items-start gap-2.5">
            <Radio
              className={cx(
                'mt-0.5 h-4 w-4 shrink-0',
                wake.wakeWordEnabled ? 'animate-pulse text-emerald-400' : 'text-zinc-400',
              )}
              aria-hidden
            />
            <div>
              <p className="text-xs font-semibold text-white">
                Background Work &amp; &ldquo;Say Dove&rdquo; Bubble Trigger
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                When enabled, Dove stays active in the background and opens the floating Dove bubble
                the moment you say &ldquo;Dove&rdquo;.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                wake.openBubble('Dove');
                toast.show('Dove bubble opened!', 'success');
              }}
            >
              Test Bubble
            </Button>
            <Button
              type="button"
              size="sm"
              variant={wake.wakeWordEnabled ? 'primary' : 'secondary'}
              onClick={async () => {
                const next = !wake.wakeWordEnabled;
                await wake.setWakeWordEnabled(next);
                toast.show(
                  next
                    ? 'Background wake-word active — say "Dove" anytime!'
                    : 'Background wake-word paused',
                  'info',
                );
              }}
            >
              {wake.wakeWordEnabled ? 'Enabled (On)' : 'Enable Background Wake'}
            </Button>
          </div>
        </div>

        {wake.permissions.nativeAndroid && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
            <span className="text-[11px] font-medium text-zinc-400">Android System Access:</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void wake.openOverlaySettings()}
            >
              {wake.permissions.overlay === 'granted'
                ? 'Overlay Bubble Allowed'
                : 'Allow Bubble Over Apps'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void wake.openBatterySettings()}
            >
              {wake.permissions.batteryUnrestricted
                ? 'Background Battery Unrestricted'
                : 'Allow Background Battery'}
            </Button>
          </div>
        )}
      </section>

      <section id="voice" className="card p-4 sm:p-5 space-y-4 scroll-mt-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200">
              <Volume2 className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Dove Voice</h2>
                <Badge
                  tone={
                    (voice.localVoiceboxEnabled && entitlements.capabilities.voiceboxStudio) ||
                    voice.cloudStatus.configured
                      ? 'emerald'
                      : 'neutral'
                  }
                >
                  {voice.localVoiceboxEnabled && entitlements.capabilities.voiceboxStudio
                    ? voice.localVoiceboxReachable === false
                      ? 'Voicebox offline · Browser fallback'
                      : 'Voicebox (Open Source)'
                    : voice.cloudStatus.configured
                      ? 'Neural Voice Active'
                      : 'Browser voice ready'}
                </Badge>
                <Badge tone="neutral">{entitlements.limits.voiceDailyLimit} neural clips/day</Badge>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Let Dove read replies aloud automatically in chat, check-ins, and briefings.
              </p>
            </div>
          </div>

          {voice.supported && (
            <button
              type="button"
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              aria-pressed={voice.autoSpeak}
              className={cx(
                'rounded-full border px-3 py-1 text-xs font-semibold transition',
                voice.autoSpeak
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
              )}
            >
              {voice.autoSpeak ? 'Auto-speak On' : 'Auto-speak Off'}
            </button>
          )}
        </div>

        {!voice.supported ? (
          <p className="text-xs text-zinc-400">
            Browser speech synthesis is not available on this device.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
              <div>
                <p className="text-xs font-semibold text-white">App voice</p>
                <p className="text-[11px] text-zinc-400">
                  Switch Dove between Female (Ava) and Male (Andrew).
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-white/10 bg-[#050507] p-0.5">
                <button
                  type="button"
                  onClick={() => voice.setVoiceGender('female')}
                  aria-pressed={voice.voiceGender === 'female'}
                  className={cx(
                    'rounded-lg px-3 py-1 text-xs font-medium transition',
                    voice.voiceGender === 'female'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  Female (Ava)
                </button>
                <button
                  type="button"
                  onClick={() => voice.setVoiceGender('male')}
                  aria-pressed={voice.voiceGender === 'male'}
                  className={cx(
                    'rounded-lg px-3 py-1 text-xs font-medium transition',
                    voice.voiceGender === 'male'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  Male (Andrew)
                </button>
              </div>
            </div>

            {(voice.cloudStatus.configured ||
              (voice.localVoiceboxEnabled && entitlements.capabilities.voiceboxStudio)) &&
              voice.browserSupported && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-white">Playback speed mode</p>
                  <p className="text-[11px] text-zinc-400">
                    Neural sounds studio-warm; Instant speaks immediately with zero wait.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-white/10 bg-[#050507] p-0.5">
                  <button
                    type="button"
                    onClick={() => voice.setVoiceMode('neural')}
                    className={cx(
                      'rounded-lg px-2.5 py-1 text-xs font-medium transition',
                      voice.voiceMode === 'neural'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    Neural (Expressive)
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.setVoiceMode('instant')}
                    className={cx(
                      'rounded-lg px-2.5 py-1 text-xs font-medium transition',
                      voice.voiceMode === 'instant'
                        ? 'bg-white text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    Instant (0ms)
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {voice.voiceMode === 'instant' && voice.browserSupported ? (
                <div>
                  <label className="label" htmlFor="dove-voice-select">
                    Browser Voice (Instant)
                  </label>
                  <select
                    id="dove-voice-select"
                    className="input"
                    value={voice.selectedVoiceUri}
                    onChange={(e) => voice.setSelectedVoiceUri(e.target.value)}
                  >
                    <option value="">Automatic (best English voice)</option>
                    {voice.voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              ) : voice.localVoiceboxEnabled && entitlements.capabilities.voiceboxStudio ? (
                <div>
                  <label className="label" htmlFor="dove-voicebox-voice-select">
                    Voicebox Voice / Profile
                  </label>
                  <select
                    id="dove-voicebox-voice-select"
                    className="input"
                    value={voice.localVoiceboxVoice}
                    onChange={(e) => voice.setLocalVoiceboxVoice(e.target.value)}
                  >
                    {voice.localVoiceboxVoices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : voice.cloudStatus.configured ? (
                <div>
                  <label className="label" htmlFor="dove-cloud-voice-select">
                    Neural Voice
                  </label>
                  <select
                    id="dove-cloud-voice-select"
                    className="input"
                    value={entitlements.capabilities.allNeuralVoices ? voice.selectedCloudVoice : ''}
                    onChange={(e) => voice.setSelectedCloudVoice(e.target.value)}
                    disabled={!entitlements.capabilities.allNeuralVoices}
                  >
                    <option value="">
                      {voice.voiceGender === 'male'
                        ? 'Default Male (Andrew)'
                        : `Default Female (${voice.cloudStatus.defaultVoice === 'en-US-AvaMultilingualNeural' ? 'Ava' : voice.cloudStatus.defaultVoice ?? 'Recommended'})`}
                    </option>
                    {voice.cloudStatus.voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  {!entitlements.capabilities.allNeuralVoices && (
                    <p className="mt-1 text-[11px] text-zinc-400">
                      Ava &amp; Andrew included on Free.{' '}
                      <Link to="/plans" className="font-medium text-sky-300 hover:underline">
                        Upgrade to Plus
                      </Link>{' '}
                      for all {voice.cloudStatus.voices.length} regional voices.
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label className="label" htmlFor="dove-voice-select">
                    Voice
                  </label>
                  <select
                    id="dove-voice-select"
                    className="input"
                    value={voice.selectedVoiceUri}
                    onChange={(e) => voice.setSelectedVoiceUri(e.target.value)}
                  >
                    <option value="">Automatic (best English voice)</option>
                    {voice.voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="label" htmlFor="dove-voice-rate">
                  Speaking speed ({voice.rate.toFixed(2)}x)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[0.9, 1.0, 1.15, 1.3].map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => voice.setRate(speed)}
                      className={cx(
                        'rounded-xl border px-3 py-2 text-xs font-medium transition',
                        Math.abs(voice.rate - speed) < 0.02
                          ? 'border-white bg-white text-zinc-950'
                          : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                      )}
                    >
                      {speed}x
                    </button>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="ml-auto shrink-0 whitespace-nowrap"
                    onClick={() =>
                      voice.speakingId === 'settings-test'
                        ? voice.stop()
                        : voice.speakText(
                            'settings-test',
                            `Hi ${user.name.trim().split(/\s+/)[0] || 'there'}, I am Dove. Small consistent steps build big momentum.`,
                          )
                    }
                  >
                    {voice.speakingId === 'settings-test' ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" aria-hidden />
                        Test voice
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 text-xs font-semibold text-white">
                    Voicebox Local Studio (Open Source)
                    {!entitlements.capabilities.voiceboxStudio && <Badge tone="sky">Plus</Badge>}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Connect directly to Voicebox running on your computer (free, no API key).
                  </p>
                </div>
                {entitlements.capabilities.voiceboxStudio ? (
                  <button
                    type="button"
                    onClick={() => voice.setLocalVoiceboxEnabled(!voice.localVoiceboxEnabled)}
                    aria-pressed={voice.localVoiceboxEnabled}
                    className={cx(
                      'rounded-full border px-3 py-1 text-xs font-semibold transition',
                      voice.localVoiceboxEnabled
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                    )}
                  >
                    {voice.localVoiceboxEnabled ? 'Voicebox On' : 'Use Voicebox'}
                  </button>
                ) : (
                  <Link to="/plans" className="btn btn-secondary btn-sm">
                    Unlock on Plus
                  </Link>
                )}
              </div>

              {entitlements.capabilities.voiceboxStudio && voice.localVoiceboxEnabled && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    aria-label="Voicebox server URL"
                    className="input flex-1 min-w-52 text-xs"
                    placeholder="http://127.0.0.1:17493"
                    value={voice.localVoiceboxUrl}
                    onChange={(e) => voice.setLocalVoiceboxUrl(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const ok = await voice.probeLocalVoicebox();
                      toast.show(
                        ok
                          ? 'Connected to Voicebox and loaded voices!'
                          : 'Could not reach Voicebox at that URL — using browser fallback.',
                      );
                    }}
                  >
                    Connect &amp; refresh
                  </Button>
                  {voice.localVoiceboxReachable !== null && (
                    <span
                      className={cx(
                        'text-[11px] font-medium',
                        voice.localVoiceboxReachable ? 'text-emerald-400' : 'text-amber-300',
                      )}
                    >
                      {voice.localVoiceboxReachable
                        ? `Connected (${voice.localVoiceboxVoices.length} voices)`
                        : 'Not reachable from browser (fallback active)'}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section id="about" className="card p-5 space-y-3 scroll-mt-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-rose-300">
            <Heart className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">About Dove</h2>
              <Badge tone="neutral">Made by Mirodove</Badge>
            </div>
            <p className="text-sm leading-relaxed text-zinc-300">
              Dove was crafted by two young friends who believe in one simple, slightly cheesy truth:
              <span className="text-white font-medium">
                {' '}
                discipline is just self-respect in action.
              </span>{' '}
              Fueled by late-night talks, big dreams, and stubborn optimism, we built Dove so the
              tiny promises you make to yourself every morning turn into a life you are proud of.
            </p>
            <p className="text-xs leading-relaxed text-zinc-400">
              No matter how impossible your goal looks today, show up one small tick at a time —
              because great futures are built on ordinary days done right.
            </p>
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Mobile / Server Connection</h2>
          <p className="text-xs text-zinc-400">
            Leave blank in web browsers. When running the Android APK, enter your deployed Dove API URL (e.g. https://api.yourdomain.com).
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://api.yourdomain.com (blank = local proxy)"
            className="input flex-1"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setApiBaseUrl(serverUrl);
              toast.show(
                serverUrl.trim()
                  ? `Saved API server URL: ${serverUrl.trim()}`
                  : 'Cleared custom API server URL (using default origin).',
                'success',
              );
            }}
          >
            Save URL
          </Button>
        </div>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-white">API documentation</h2>
          <p className="text-sm text-zinc-400">Browse and try every endpoint.</p>
        </div>
        <a href="/docs" target="_blank" rel="noreferrer" className="btn btn-secondary">
          Open docs
          <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      </section>

      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => void logout()}>
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </Button>
      </div>
    </div>
  );
}
