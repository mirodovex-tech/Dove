/**
 * The shell around every signed-in screen.
 *
 * Dove rides in the corner of all of them - he is part of the product, not a
 * decoration bolted on. Navigation is deliberately short: four places, and
 * the day is where you land.
 */
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { useAuth } from '@/context/AuthContext';

const NAV = [
  { to: '/today', label: 'Today' },
  { to: '/habits', label: 'Habits' },
  { to: '/coach', label: 'Coach' },
  { to: '/settings', label: 'Settings' },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <div className="min-h-screen bg-cream text-ink">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-cream/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <DoveFace size={32} mood="idle" loadFonts={false} />
            <span className="text-base font-extrabold tracking-tight text-sage">Dove</span>
          </div>

          <nav className="flex items-center gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                    isActive ? 'bg-sage-pale text-sage' : 'text-muted hover:bg-sage-pale/60 hover:text-sage'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="rounded-lg px-3 py-1.5 text-sm font-semibold text-muted transition hover:bg-sage-pale hover:text-sage"
          >
            Sign out
          </button>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-5xl px-5 py-8">
        <Outlet context={{ firstName }} />
      </main>
    </div>
  );
}
