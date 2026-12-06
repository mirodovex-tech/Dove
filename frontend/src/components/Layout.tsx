import { useState } from 'react';
import {
  Briefcase,
  CalendarCheck,
  CalendarClock,
  Cpu,
  Crown,
  Dumbbell,
  Feather,
  ListChecks,
  Menu,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth, useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';
import { computeLevel, computeTopStreak, computeTotalXp } from '../lib/gamification';
import { useAsync } from '../lib/hooks';
import { PRIMARY_MODE_OPTIONS, getModeOption, getThinkingPowerInfo } from '../lib/modes';
import type { PrimaryModeId } from '../lib/types';
import { FloatingDoveWidget } from './DoveBubble3D';
import { LegalFooter } from './ComplianceChrome';
import { ProfileAvatar } from './ProfileAvatar';
import { StreakXpPill, TierBadge, cx } from './ui';

function getNavForMode(mode: PrimaryModeId, useCases: string[] = []) {
  const wantsFitness = useCases.includes('fitness_workouts');
  if (mode === 'coach') {
    return [
      { to: '/', label: 'Coach', icon: Sparkles, end: true },
      { to: '/today', label: 'Today', icon: CalendarCheck, end: false },
      { to: '/habits', label: 'Habits', icon: ListChecks, end: false },
      { to: '/workouts', label: 'Workouts', icon: Dumbbell, end: false },
      { to: '/chat', label: 'Dove', icon: Feather, end: false },
    ];
  }
  if (mode === 'business') {
    return [
      { to: '/', label: 'Business Dove', icon: Briefcase, end: true },
      { to: '/today', label: 'Today & Tasks', icon: CalendarCheck, end: false },
      ...(wantsFitness ? [{ to: '/workouts', label: 'Workouts', icon: Dumbbell, end: false }] : []),
    ];
  }
  if (mode === 'secretary') {
    return [
      { to: '/', label: 'Schedule', icon: CalendarClock, end: true },
      { to: '/habits', label: 'Tasks & Habits', icon: ListChecks, end: false },
      ...(wantsFitness ? [{ to: '/workouts', label: 'Workouts', icon: Dumbbell, end: false }] : []),
      { to: '/chat', label: 'Dove', icon: Feather, end: false },
    ];
  }
  return [
    { to: '/', label: 'Today', icon: CalendarCheck, end: true },
    { to: '/habits', label: 'Habits', icon: ListChecks, end: false },
    ...(wantsFitness ? [{ to: '/workouts', label: 'Workouts', icon: Dumbbell, end: false }] : []),
    { to: '/chat', label: 'Dove', icon: Feather, end: false },
  ];
}

const ACCOUNT_NAV = [
  { to: '/tokens', label: 'Tokens & Ranks', icon: Trophy, end: false },
  { to: '/plans', label: 'Plans', icon: Crown, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

/**
 * Pure Dove "D + 3-feather" mark (no outer squircle), usable inside icons and the 3D AI bubble.
 */
export function DoveMark({
  className = 'h-6 w-6',
  fill = 'currentColor',
}: {
  className?: string;
  fill?: string;
}) {
  return (
    <svg viewBox="24 21 56 58" className={className} aria-hidden>
      <path
        fill={fill}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M28.5 24.5 H51.2 C66.2 24.5 76.8 35.2 76.8 50.0 C76.8 64.8 66.2 75.5 51.2 75.5 H28.5 Z M39.6 63.8 C38.5 50.5 47.0 39.2 63.8 35.2 C61.8 49.0 53.5 58.6 39.6 63.8 Z M44.2 64.4 C51.6 60.4 58.2 54.6 63.6 48.2 L69.6 46.8 C66.2 56.4 57.6 62.6 44.2 64.4 Z M46.8 66.8 C53.4 64.6 59.0 61.8 62.6 58.6 L66.4 58.6 C62.8 64.4 55.8 67.2 46.8 66.8 Z"
      />
      <path
        d="M40.6 62.6 Q49.5 49.0 62.8 36.2"
        fill="none"
        stroke={fill}
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Official Dove App Icon: black rounded squircle framing the white "D" + 3-feather mark.
 */
export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect
        x="2"
        y="2"
        width="96"
        height="96"
        rx="22"
        fill="#000000"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="2.5"
      />
      <path
        d="M28.5 24.5 H51.2 C66.2 24.5 76.8 35.2 76.8 50.0 C76.8 64.8 66.2 75.5 51.2 75.5 H28.5 Z"
        fill="#ffffff"
      />
      <path
        d="M39.6 63.8 C38.5 50.5 47.0 39.2 63.8 35.2 C61.8 49.0 53.5 58.6 39.6 63.8 Z"
        fill="#000000"
      />
      <path
        d="M40.6 62.6 Q49.5 49.0 62.8 36.2"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M44.2 64.4 C51.6 60.4 58.2 54.6 63.6 48.2 L69.6 46.8 C66.2 56.4 57.6 62.6 44.2 64.4 Z"
        fill="#000000"
      />
      <path
        d="M46.8 66.8 C53.4 64.6 59.0 61.8 62.6 58.6 L66.4 58.6 C62.8 64.4 55.8 67.2 46.8 66.8 Z"
        fill="#000000"
      />
    </svg>
  );
}

export default function Layout() {
  const user = useUser();
  const { updateUser } = useAuth();
  const location = useLocation();
  const isChatRoute = location.pathname === '/chat' || location.pathname.startsWith('/chat/');
  const { version } = useData();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchingMode, setSwitchingMode] = useState<PrimaryModeId | null>(null);

  const primaryMode = user.primaryMode ?? 'coach';
  const modeMeta = getModeOption(primaryMode);
  const thinking = getThinkingPowerInfo(user.subscriptionTier);
  const primaryNav = getNavForMode(primaryMode, user.useCases ?? []);
  const mobileNav = [...primaryNav.slice(0, 3), ACCOUNT_NAV[0], ACCOUNT_NAV[2]];

  const switchModeQuickly = async (nextMode: PrimaryModeId) => {
    if (nextMode === primaryMode || switchingMode) return;
    setSwitchingMode(nextMode);
    try {
      const updated = await api.updateProfile({ primaryMode: nextMode });
      updateUser(updated.user);
      setMenuOpen(false);
    } catch {
      // ignore transient error
    } finally {
      setSwitchingMode(null);
    }
  };

  const habitsQuery = useAsync((signal) => api.habits(false, signal), [version]);
  const walletQuery = useAsync((signal) => api.tokenWallet(signal), [version]);
  const wallet = walletQuery.data;
  const habitList = habitsQuery.data?.habits ?? [];
  const completedTodayCount = habitList.filter((h) => h.stats?.completedToday).length;
  const topStreak = computeTopStreak(habitList, completedTodayCount);
  const levelInfo = computeLevel(computeTotalXp(habitList, completedTodayCount, habitList.length));

  // Mode 1: "To Chat" — clean, distraction-free Dove screen
  if (primaryMode === 'chat') {
    return (
      <div className="min-h-screen bg-[#fafafa] text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="sticky top-0 z-20 border-b-[1.5px] border-zinc-200 bg-white/95 backdrop-blur dark:border-white/[0.12] dark:bg-[#08080b]/95">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
            <Link to="/" className="flex items-center gap-3">
              <Logo className="h-9 w-9" />
              <div className="flex items-center gap-2 leading-tight">
                <span className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  Dove
                </span>
                <span className="rounded-full border-[1.5px] border-zinc-300 bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-800 dark:border-white/20 dark:bg-white/10 dark:text-zinc-200">
                  Chat Friend
                </span>
              </div>
            </Link>

            <div className="flex items-center gap-2.5">
              <span className="hidden items-center gap-1.5 rounded-full border-[1.5px] border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 sm:inline-flex dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300">
                <Cpu className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" aria-hidden />
                {thinking.shortLabel}
              </span>
              <button
                type="button"
                disabled={switchingMode !== null}
                onClick={() => void switchModeQuickly('coach')}
                className="hidden min-h-[42px] items-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 sm:inline-flex dark:border-white/18 dark:bg-white/[0.05] dark:text-zinc-200"
              >
                Switch mode
              </button>
              <TierBadge tier={user.subscriptionTier} />
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-200"
              >
                {theme === 'light' ? (
                  <Moon className="h-5 w-5" aria-hidden />
                ) : (
                  <Sun className="h-5 w-5" aria-hidden />
                )}
              </button>
              <Link
                to="/settings"
                aria-label="Settings and mode switch"
                title="Settings & switch Dove mode"
                className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-200"
              >
                <Settings className="h-5 w-5" aria-hidden />
              </Link>
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-5xl px-4 py-6 pb-28 sm:px-6 md:px-8">
          <Outlet />
          <LegalFooter />
        </main>
        {!isChatRoute && <FloatingDoveWidget />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafafa] text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Play Store-sized Sidebar on wide screens (right-docked Copilot-style drawer) */}
      <aside className="fixed inset-y-0 right-0 z-20 hidden w-72 flex-col border-l-[1.5px] border-zinc-200 bg-white dark:border-white/[0.12] dark:bg-[#08080b] md:flex">
        <div className="flex h-20 items-center justify-between px-5">
          <Link to="/" className="flex items-center gap-3">
            <Logo className="h-10 w-10" />
            <span className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white">Dove</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:text-white"
            >
              {theme === 'light' ? <Moon className="h-4.5 w-4.5" aria-hidden /> : <Sun className="h-4.5 w-4.5" aria-hidden />}
            </button>
            <TierBadge tier={user.subscriptionTier} />
          </div>
        </div>

        <div className="px-4 pb-3 space-y-2.5">
          <div className="flex items-center justify-between rounded-2xl border-[1.5px] border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs dark:border-white/[0.12] dark:bg-white/[0.04]">
            <span className="font-bold text-zinc-900 dark:text-zinc-100">{modeMeta.shortLabel}</span>
            <span className="font-medium text-zinc-600 dark:text-zinc-400">{thinking.shortLabel}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Quick mode switch">
            {PRIMARY_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={switchingMode !== null}
                onClick={() => void switchModeQuickly(opt.id)}
                title={`Switch to ${opt.title}`}
                className={cx(
                  'min-h-[38px] rounded-xl border-[1.5px] px-1.5 py-1.5 text-xs font-semibold transition',
                  primaryMode === opt.id
                    ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-black'
                    : 'border-zinc-200 bg-transparent text-zinc-600 hover:text-zinc-950 dark:border-white/12 dark:text-zinc-400 dark:hover:text-white',
                )}
              >
                {opt.shortLabel.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 px-4">
          <Link to="/habits/new" className="btn btn-primary w-full">
            <Plus className="h-5 w-5" aria-hidden />
            New habit
          </Link>
          <div className="flex justify-center">
            <StreakXpPill streak={topStreak} level={levelInfo.level} xp={levelInfo.totalXp} />
          </div>
          {wallet && (
            <Link
              to="/tokens"
              className="flex min-h-[44px] items-center justify-between rounded-2xl border-[1.5px] border-zinc-300 bg-zinc-50 px-3.5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100 dark:border-white/20 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/[0.1]"
            >
              <span className="capitalize">{wallet.currentMetal.name} ({wallet.currentMetal.multiplier}x)</span>
              <span className="inline-flex items-center gap-1">
                <Zap className="h-4 w-4" aria-hidden />
                {wallet.balances.powerBalance}
              </span>
            </Link>
          )}
        </div>

        <nav className="mt-6 flex-1 space-y-6 overflow-y-auto px-3.5">
          <div>
            <p className="px-3.5 pb-2 text-xs font-bold tracking-wider text-zinc-500 uppercase">
              Workspace
            </p>
            <div className="space-y-1.5">
              {primaryNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-[48px] items-center gap-3.5 rounded-2xl px-4 py-3 text-[15px] font-semibold transition',
                      isActive
                        ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white',
                    )
                  }
                >
                  <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>

          <div>
            <p className="px-3.5 pb-2 text-xs font-bold tracking-wider text-zinc-500 uppercase">
              Account
            </p>
            <div className="space-y-1.5">
              {ACCOUNT_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-[48px] items-center gap-3.5 rounded-2xl px-4 py-3 text-[15px] font-semibold transition',
                      isActive
                        ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white',
                    )
                  }
                >
                  <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {item.to === '/plans' && <TierBadge tier={user.subscriptionTier} />}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t-[1.5px] border-zinc-200 p-4 dark:border-white/[0.12]">
          <Link
            to="/settings#profile"
            className="flex items-center gap-3.5 rounded-2xl p-2 -m-1 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"
          >
            <ProfileAvatar name={user.name} avatarId={user.avatarId} size="md" animated />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-zinc-950 dark:text-zinc-100">{user.name}</p>
              <p className="truncate text-xs text-zinc-500">{user.email}</p>
            </div>
          </Link>
        </div>
      </aside>

      {/* Play Store-sized Top Header on small screens */}
      <header className="sticky top-0 z-20 border-b-[1.5px] border-zinc-200 bg-white/95 backdrop-blur dark:border-white/[0.14] dark:bg-[#060609]/95 md:hidden">
        <div className="flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-3" onClick={() => setMenuOpen(false)}>
            <Logo className="h-8 w-8" />
            <span className="text-xl font-bold tracking-[-0.03em] text-zinc-950 dark:text-white">Dove</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:text-white"
            >
              {theme === 'light' ? <Moon className="h-5 w-5" aria-hidden /> : <Sun className="h-5 w-5" aria-hidden />}
            </button>
            <Link
              to="/habits/new"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-100 dark:hover:border-white/30 dark:hover:bg-white/[0.09]"
            >
              <Plus className="h-4.5 w-4.5" aria-hidden />
              New
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 dark:border-white/[0.16] dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
            >
              {menuOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="dove-pop-in border-t-[1.5px] border-zinc-200 bg-white px-4 py-4 space-y-3.5 dark:border-white/[0.14] dark:bg-[#08080c]">
            <div className="flex items-center justify-between border-b-[1.5px] border-zinc-200 pb-3 dark:border-white/[0.1]">
              <div className="flex items-center gap-3">
                <ProfileAvatar name={user.name} avatarId={user.avatarId} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-zinc-950 dark:text-white">{user.name}</p>
                  <p className="truncate text-xs text-zinc-500">{user.email}</p>
                </div>
              </div>
              <TierBadge tier={user.subscriptionTier} />
            </div>

            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Quick mode switch">
              {PRIMARY_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={switchingMode !== null}
                  onClick={() => void switchModeQuickly(opt.id)}
                  className={cx(
                    'min-h-[42px] rounded-xl border-[1.5px] px-2 py-2 text-xs font-semibold transition',
                    primaryMode === opt.id
                      ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-black'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-white/14 dark:bg-white/[0.04] dark:text-zinc-300',
                  )}
                >
                  {opt.shortLabel.split(' ')[0]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[...primaryNav, ...ACCOUNT_NAV].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-[52px] items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-sm font-semibold transition',
                      isActive
                        ? 'border-zinc-900 bg-[#151717] text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-white/[0.12] dark:bg-white/[0.03] dark:text-zinc-200 dark:hover:bg-white/[0.08]',
                    )
                  }
                >
                  <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </header>

      <div className="md:pr-72">
        <main id="main-content" className="mx-auto w-full max-w-5xl px-4 pt-5 pb-32 sm:px-6 md:px-8 md:py-8 md:pb-24">
          <Outlet />
          <LegalFooter />
        </main>
      </div>

      {/* Movable Floating 3D Dove AI Bubble (available on all screens except dedicated /chat composer) */}
      {!isChatRoute && <FloatingDoveWidget />}

      {/* Google Play Store–style Docked Bottom Navigation Bar on small screens */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t-[1.5px] border-zinc-200 bg-white/95 px-2 pt-2 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-xl dark:border-white/[0.14] dark:bg-[#0b0b0f]/95 md:hidden"
      >
        <div className="mx-auto flex max-w-xl items-stretch justify-around gap-1">
          {mobileNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1 text-center transition-all',
                  isActive
                    ? 'text-zinc-950 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cx(
                      'flex h-8 w-14 items-center justify-center rounded-full transition-all',
                      isActive
                        ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                        : 'bg-transparent',
                    )}
                  >
                    <item.icon className="h-5.5 w-5.5 shrink-0" aria-hidden />
                  </span>
                  <span
                    className={cx(
                      'w-full truncate text-[12px] leading-tight',
                      isActive ? 'font-bold' : 'font-semibold',
                    )}
                  >
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
