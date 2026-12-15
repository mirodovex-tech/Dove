import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { useAuth } from '@/context/AuthContext';
import { DoveCompanionProvider } from '@/context/DoveCompanionContext';
import FloatingDove from '@/components/dove/FloatingDove';
import { DoveConversationProvider, useDoveConversation } from '@/context/DoveConversationContext';
import { WorkspaceIcon, type WorkspaceIconName } from './WorkspaceIcon';
import '@/styles/workspace.css';
const NAV: { to: string; label: string; icon: WorkspaceIconName; description: string }[] = [
  { to: '/today', label: 'Home', icon: 'home', description: 'Your day, at a glance' },
  { to: '/talk', label: 'Talk to Dove', icon: 'talk', description: 'A little clarity, on demand' },
  { to: '/habits', label: 'Habits', icon: 'habits', description: 'Small steps. Real progress.' },
  { to: '/settings', label: 'Settings', icon: 'settings', description: 'Account & connected apps' },
];
/** Visible navigation is the default. Immersive talk retains its own clear
 * Home/Menu controls without changing the voice/scene providers or lifecycle. */
export default function AppLayout() {
  return (
    <DoveCompanionProvider>
      <DoveConversationProvider>
        <WorkspaceFrame />
      </DoveConversationProvider>
    </DoveCompanionProvider>
  );
}
function WorkspaceFrame() {
  const conversation = useDoveConversation();
  const { user, logout } = useAuth(),
    navigate = useNavigate(),
    location = useLocation();
  const fullscreen = location.pathname === '/talk';
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const active = NAV.find((item) => item.to === location.pathname) ?? NAV[0];
  useEffect(() => {
    setMenuOpen(false);
    if (location.hash === '#connected-apps') {
      const id = requestAnimationFrame(() =>
        document.getElementById('connected-apps')?.scrollIntoView({ block: 'start' }),
      );
      return () => cancelAnimationFrame(id);
    }
  }, [location.pathname, location.hash]);
  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawer.current?.querySelector<HTMLElement>('button,a')?.focus();
    const media = window.matchMedia('(min-width: 1024px)');
    const change = () => {
      if (media.matches) setMenuOpen(false);
    };
    media.addEventListener('change', change);
    return () => {
      document.body.style.overflow = previous;
      media.removeEventListener('change', change);
      trigger.current?.focus();
    };
  }, [menuOpen]);
  function signOut() {
    logout();
    navigate('/');
  }
  return (
    <div className={`workspace${fullscreen ? ' workspace-immersive' : ''}`}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {!fullscreen && (
        <>
          {menuOpen && (
            <div
              className="workspace-scrim"
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
            />
          )}
          <aside
            id="workspace-menu"
            ref={drawer}
            className={`workspace-sidebar${menuOpen ? ' is-open' : ''}`}
            role={menuOpen ? 'dialog' : undefined}
            aria-modal={menuOpen ? true : undefined}
            aria-label="Main menu"
            onKeyDown={(event) => {
              if (!menuOpen) return;
              if (event.key === 'Escape') {
                event.preventDefault();
                setMenuOpen(false);
              }
              if (event.key === 'Tab') {
                const nodes = Array.from(
                  drawer.current?.querySelectorAll<HTMLElement>('a,button:not([disabled])') ?? [],
                ).filter((el) => el.getClientRects().length > 0);
                const first = nodes[0],
                  last = nodes[nodes.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="workspace-brand-row">
              <Link to="/today" className="workspace-brand" aria-label="Dove home">
                <span className="workspace-brand-mark">
                  <DoveFace
                    backgroundColor="transparent"
                    inkColor="#214b3b"
                    size={36}
                    mood="happy"
                    loadFonts={false}
                  />
                </span>
                <span>
                  dove<span className="workspace-brand-dot">.</span>
                </span>
              </Link>
              <button
                type="button"
                className="workspace-mobile-close"
                aria-label="Close main menu"
                onClick={() => setMenuOpen(false)}
              >
                <WorkspaceIcon name="close" />
              </button>
            </div>
            <p className="workspace-eyebrow workspace-nav-caption">YOUR EVERYDAY CO-PILOT</p>
            <nav aria-label="Main navigation" className="workspace-nav">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={(event) => {
                    if (
                      item.to === '/talk' &&
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey &&
                      event.button === 0
                    )
                      conversation.openVoice();
                  }}
                  className={({ isActive }) => `workspace-nav-item${isActive ? ' is-active' : ''}`}
                >
                  <WorkspaceIcon name={item.icon} />
                  <span>
                    {item.label}
                    <small>{item.description}</small>
                  </span>
                  {item.to === '/today' && <span className="workspace-active-dot" />}
                </NavLink>
              ))}
            </nav>
            <div className="workspace-sidebar-bottom">
              <div className="workspace-side-note">
                <span className="workspace-note-icon">
                  <WorkspaceIcon name="spark" size={19} />
                </span>
                <p>
                  A little less on your mind.
                  <br />
                  <strong>A little more you.</strong>
                </p>
                <Link
                  to="/talk"
                  onClick={(event) => {
                    if (
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey &&
                      event.button === 0
                    )
                      conversation.openVoice();
                  }}
                >
                  Make room to think <WorkspaceIcon name="arrow" size={16} />
                </Link>
              </div>
              <div className="workspace-profile">
                <span className="workspace-avatar">{firstName.slice(0, 1).toUpperCase()}</span>
                <span className="workspace-profile-name">
                  {user?.name || 'Your account'}
                  <small>Your personal workspace</small>
                </span>
                <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out">
                  <WorkspaceIcon name="logout" size={18} />
                </button>
              </div>
            </div>
          </aside>
          <div className="workspace-main-area" inert={menuOpen ? true : undefined}>
            <header className="workspace-header">
              <div className="workspace-header-left">
                <button
                  ref={trigger}
                  type="button"
                  className="workspace-menu-button"
                  onClick={() => setMenuOpen(true)}
                  aria-expanded={menuOpen}
                  aria-controls="workspace-menu"
                >
                  <WorkspaceIcon name="menu" size={19} />
                  <span>Menu</span>
                </button>
                <span className="workspace-breadcrumb">
                  Your workspace <WorkspaceIcon name="chevron" size={12} />{' '}
                  <strong>{active.label}</strong>
                </span>
                <Link to="/today" className="workspace-mobile-wordmark">
                  dove<span>.</span>
                </Link>
              </div>
              <Link
                to="/settings"
                className="workspace-header-account"
                aria-label="Account settings"
              >
                <span className="workspace-header-greeting">Make yourself at home.</span>
                <span className="workspace-avatar">{firstName.slice(0, 1).toUpperCase()}</span>
              </Link>
            </header>
            <main id="main" className="workspace-content">
              <Outlet context={{ firstName }} />
            </main>
            <footer className="workspace-footer">
              <span>A calmer kind of productive.</span>
              <span>Made for your everyday.</span>
            </footer>
          </div>
          <nav
            className="workspace-bottom-nav"
            aria-label="Mobile navigation"
            inert={menuOpen ? true : undefined}
          >
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(event) => {
                  if (
                    item.to === '/talk' &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey &&
                    event.button === 0
                  )
                    conversation.openVoice();
                }}
                className={({ isActive }) => (isActive ? 'is-active' : '')}
              >
                <WorkspaceIcon name={item.icon} size={21} />
                <span>{item.to === '/talk' ? 'Talk' : item.label}</span>
              </NavLink>
            ))}
          </nav>
        </>
      )}
      {fullscreen && (
        <main id="main">
          <Outlet context={{ firstName }} />
        </main>
      )}
      {location.pathname !== '/today' && (
        <div inert={menuOpen ? true : undefined}>
          <FloatingDove />
        </div>
      )}
    </div>
  );
}
