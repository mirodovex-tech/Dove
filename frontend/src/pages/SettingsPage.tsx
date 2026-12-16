import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { useDoveConversation } from '@/context/DoveConversationContext';
import { GoogleAccountPanel } from '@/components/GoogleAccountPanel';
import { ConnectedAppsPanel } from '@/components/ConnectedAppsPanel';
import { WhatsAppSetupPanel } from '@/components/WhatsAppSetupPanel';
import { DoveMemoryPanel } from '@/components/dove/DoveMemoryPanel';
import { WorkspaceIcon, type WorkspaceIconName } from '@/components/WorkspaceIcon';
const SECTIONS: { id: string; label: string; description: string; icon: WorkspaceIconName }[] = [
  { id: 'account', label: 'Your account', description: 'The essentials', icon: 'home' },
  {
    id: 'preferences',
    label: 'Dove preferences',
    description: 'Voice & little moments',
    icon: 'mic',
  },
  {
    id: 'connected-apps',
    label: 'Connected apps',
    description: 'Your tools, together',
    icon: 'apps',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Business',
    description: 'Business setup & status',
    icon: 'talk',
  },
  { id: 'memory', label: 'Memory & privacy', description: 'You decide what stays', icon: 'shield' },
];
export default function SettingsPage() {
  const { user } = useAuth(),
    dove = useDoveCompanion(),
    conversation = useDoveConversation(),
    location = useLocation(),
    navigate = useNavigate();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const params = new URLSearchParams(location.search),
    callback =
      params.has('google_link') || params.has('google_link_error')
        ? 'account'
        : params.has('connector') || params.has('connector_error')
          ? 'connected-apps'
          : null;
  const hash = location.hash.slice(1),
    active = SECTIONS.some((s) => s.id === hash) ? hash : (callback ?? 'account');
  const lastCallback = useRef<string | null>(null);
  function select(id: string) {
    navigate({ pathname: '/settings', search: location.search, hash: '#' + id }, { replace: true });
  }
  // Keep callback context on its correct panel even when the existing connector
  // component cleans up query parameters after an explicit confirmation.
  useEffect(() => {
    if (callback && lastCallback.current !== location.search) {
      lastCallback.current = location.search;
      navigate(
        { pathname: '/settings', search: location.search, hash: '#' + callback },
        { replace: true },
      );
    }
  }, [callback, location.search, navigate]);
  const section = SECTIONS.find((s) => s.id === active)!;
  return (
    <div className="ws-page settings-page">
      <header className="ws-page-heading">
        <div>
          <p className="workspace-eyebrow">A SPACE THAT FEELS LIKE YOU</p>
          <h1>Settings, made simple.</h1>
          <p>The details, the preferences, and what you choose to connect.</p>
        </div>
        <span className="ws-pill">
          <WorkspaceIcon name="shield" size={13} /> You’re in control
        </span>
      </header>
      <div className="settings-layout">
        <aside className="settings-sections">
          <div className="settings-tabs" role="tablist" aria-label="Settings sections">
            {SECTIONS.map((item, index) => (
              <button
                type="button"
                role="tab"
                id={'settings-tab-' + item.id}
                aria-controls={'settings-panel-' + item.id}
                aria-selected={active === item.id}
                tabIndex={active === item.id ? 0 : -1}
                ref={(el) => {
                  tabs.current[index] = el;
                }}
                key={item.id}
                onClick={() => select(item.id)}
                onKeyDown={(e) => {
                  const target =
                    e.key === 'ArrowDown' || e.key === 'ArrowRight'
                      ? (index + 1) % SECTIONS.length
                      : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
                        ? (index + SECTIONS.length - 1) % SECTIONS.length
                        : e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? SECTIONS.length - 1
                            : -1;
                  if (target >= 0) {
                    e.preventDefault();
                    select(SECTIONS[target].id);
                    tabs.current[target]?.focus();
                  }
                }}
              >
                <WorkspaceIcon name={item.icon} size={18} />
                <span>
                  {item.label}
                  <small>{item.description}</small>
                </span>
                <WorkspaceIcon name="chevron" size={12} />
              </button>
            ))}
          </div>
          <div className="settings-privacy-note">
            <WorkspaceIcon name="spark" size={19} />
            <p>
              A useful co-pilot.
              <br />
              Not a nosy one.
            </p>
            <small>Connections need approval. Memory stays off until you enable it.</small>
          </div>
        </aside>
        <div className="settings-content">
          <div className="settings-section-caption">
            <span>{section.description}</span>
            <strong>{section.label}</strong>
          </div>
          <section
            role="tabpanel"
            id="settings-panel-account"
            aria-labelledby="settings-tab-account"
            hidden={active !== 'account'}
            className="settings-panel"
          >
            <div className="ws-card account-card">
              <div className="account-card-heading">
                <span className="settings-avatar">
                  {(user?.name?.trim() || 'D').slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h2>{user?.name || 'Your Dove account'}</h2>
                  <p>Your own little corner of Dove.</p>
                </div>
                <span className="ws-pill capitalize">
                  {user?.subscriptionTier ?? 'Loading plan'}
                </span>
              </div>
              <dl className="account-details">
                {[
                  ['Name', user?.name ?? 'Not set'],
                  ['Email', user?.email ?? 'Not available'],
                  ['Timezone', user?.timezone ?? 'Not set'],
                  ['Plan', user?.subscriptionTier ?? 'Not available'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="settings-help">
                These details reflect your current account. Viewing this page won’t change your
                plan, billing or sign-in method.
              </p>
            </div>
            <GoogleAccountPanel />
          </section>
          <section
            role="tabpanel"
            id="settings-panel-preferences"
            aria-labelledby="settings-tab-preferences"
            hidden={active !== 'preferences'}
            className="settings-panel"
          >
            <div className="ws-card preference-card">
              <div className="ws-card-heading">
                <span className="ws-empty-icon">
                  <WorkspaceIcon name="mic" size={24} />
                </span>
                <div>
                  <h2>A voice that feels right.</h2>
                  <p>Choose how Dove sounds on this browser.</p>
                </div>
              </div>
              <div className="settings-preference-row">
                <div>
                  <h3>Dove’s voice</h3>
                  <p>Saved on this browser. Changing it stops current playback.</p>
                </div>
                <div className="ws-segmented" role="group" aria-label="Voice preference">
                  {(['male', 'female'] as const).map((gender) => (
                    <button
                      type="button"
                      key={gender}
                      aria-pressed={dove.gender === gender}
                      onClick={() => {
                        conversation.stopMic();
                        dove.setGender(gender);
                      }}
                    >
                      {gender === 'male' ? 'Male voice' : 'Female voice'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-preference-row">
                <div>
                  <h3>Spoken replies</h3>
                  <p>For this session. Playback still depends on browser permission.</p>
                </div>
                <button
                  type="button"
                  className="ws-toggle"
                  role="switch"
                  aria-checked={dove.enabled}
                  aria-label="Spoken replies"
                  onClick={() => {
                    conversation.stopMic();
                    if (dove.enabled) dove.mute();
                    else dove.enable();
                  }}
                >
                  <span />
                  <small>{dove.enabled ? 'On' : 'Off'}</small>
                </button>
              </div>
              <div className="settings-preference-row">
                <div>
                  <h3>Passing thoughts</h3>
                  <p>Occasional little observations from Dove. Saved on this browser.</p>
                </div>
                <button
                  type="button"
                  className="ws-toggle"
                  role="switch"
                  aria-checked={dove.idleThoughts}
                  aria-label="Passing thoughts"
                  onClick={() => dove.setIdleThoughts(!dove.idleThoughts)}
                >
                  <span />
                  <small>{dove.idleThoughts ? 'On' : 'Off'}</small>
                </button>
              </div>
            </div>
            <div className="settings-callout">
              <WorkspaceIcon name="shield" size={22} />
              <div>
                <strong>A preference isn’t a permission.</strong>
                <p>
                  Changing Dove’s voice doesn’t grant access to your microphone, connected apps or
                  messages.
                </p>
              </div>
            </div>
          </section>
          <section
            role="tabpanel"
            id="settings-panel-connected-apps"
            aria-labelledby="settings-tab-connected-apps"
            hidden={active !== 'connected-apps'}
            className="settings-panel"
          >
            <div id="connected-apps">
              <ConnectedAppsPanel />
            </div>
            <div className="settings-callout">
              <WorkspaceIcon name="shield" size={22} />
              <div>
                <strong>Your approval comes first.</strong>
                <p>
                  Signing in with Google is separate from connecting Gmail, Drive or Calendar.
                  Prepared actions still need your review.
                </p>
              </div>
            </div>
          </section>
          <section
            role="tabpanel"
            id="settings-panel-whatsapp"
            aria-labelledby="settings-tab-whatsapp"
            hidden={active !== 'whatsapp'}
            className="settings-panel"
          >
            <WhatsAppSetupPanel />
          </section>
          <section
            role="tabpanel"
            id="settings-panel-memory"
            aria-labelledby="settings-tab-memory"
            hidden={active !== 'memory'}
            className="settings-panel"
          >
            <DoveMemoryPanel />
          </section>
        </div>
      </div>
    </div>
  );
}
