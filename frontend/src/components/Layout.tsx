import { CalendarCheck, Feather, FlaskConical, ListChecks, Plus, Settings } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useUser } from '../context/AuthContext';
import { cx } from './ui';

const NAV = [
  { to: '/', label: 'Today', icon: CalendarCheck, end: true },
  { to: '/habits', label: 'Habits', icon: ListChecks, end: false },
  { to: '/chat', label: 'Dove', icon: Feather, end: false },
  { to: '/customer-test', label: 'Market Test', icon: FlaskConical, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#1c1917" />
      <path
        d="M9 16.5l4.5 4.5L23 11"
        fill="none"
        stroke="#fff"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  );
}

export default function Layout() {
  const user = useUser();

  return (
    <div className="min-h-screen">
      {/* Sidebar, on wide screens */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-stone-200 bg-white md:flex">
        <Link to="/" className="flex h-16 items-center gap-2.5 px-6">
          <Logo />
          <span className="text-base font-semibold text-stone-900">Habit Tracker</span>
        </Link>

        <div className="px-4">
          <Link to="/habits/new" className="btn btn-primary w-full">
            <Plus className="h-4 w-4" aria-hidden />
            New habit
          </Link>
        </div>

        <nav className="mt-6 flex-1 space-y-1 px-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-stone-100 text-stone-900'
                    : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900',
                )
              }
            >
              <item.icon className="h-5 w-5" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-stone-200 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-semibold text-white">
              {initials(user.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-stone-900">{user.name}</p>
              <p className="truncate text-xs text-stone-500">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Top bar, on small screens */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-stone-200 bg-white/90 px-4 backdrop-blur md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <Logo className="h-6 w-6" />
          <span className="text-sm font-semibold text-stone-900">Habit Tracker</span>
        </Link>
        <Link to="/habits/new" className="btn btn-primary btn-sm">
          <Plus className="h-4 w-4" aria-hidden />
          New
        </Link>
      </header>

      <div className="md:pl-64">
        <main className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 sm:px-6 md:py-8">
          <Outlet />
        </main>
      </div>

      {/* Bottom navigation, on small screens */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cx(
                'flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium transition',
                isActive ? 'text-stone-900' : 'text-stone-400 hover:text-stone-600',
              )
            }
          >
            <item.icon className="h-5 w-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
