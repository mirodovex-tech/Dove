/**
 * Today.
 *
 * The one screen that matters: what you said you would do, today, with a
 * checkbox that actually writes to the backend. Dove reacts to how much is
 * left rather than pretending the number is not there.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { DoveFace, type DoveMood } from '@/components/dove/DoveFace';
import { api } from '@/lib/api';
import { createTodayProgress, localDate, type TodayHabit } from '@/lib/todayProgress';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { useDoveIdleThoughts } from '@/lib/useDoveIdleThoughts';
import { useDoveConversation } from '@/context/DoveConversationContext';
import { DailyPlanPanel } from '@/components/DailyPlanPanel';
import { WorkspaceIcon } from '@/components/WorkspaceIcon';

const SECTION_ORDER = ['morning', 'afternoon', 'evening', 'anytime'] as const;

function sectionLabel(section: string): string {
  switch (section) {
    case 'morning':
      return 'Morning';
    case 'afternoon':
      return 'Afternoon';
    case 'evening':
      return 'Evening';
    default:
      return 'Any time';
  }
}

export default function TodayPage() {
  const conversation = useDoveConversation(),
    dove = useDoveCompanion();
  const idle = useDoveIdleThoughts(
    dove.idleThoughts && !dove.playing && !dove.loading && !conversation.busy,
  );
  const { firstName } = useOutletContext<{ firstName: string }>();
  const [dayFilter, setDayFilter] = useState<'all' | 'remaining' | 'complete'>('all');
  const progressStore = useMemo(() => createTodayProgress(api), []);
  const { data, loading, pendingId, verified, error, notice } = useSyncExternalStore(
    progressStore.subscribe, progressStore.getSnapshot,
  );

  useEffect(() => {
    void progressStore.refresh();
    const refresh = () => {
      if (!document.hidden) void progressStore.refresh();
    };
    const rollover = window.setInterval(() => {
      const current = progressStore.getSnapshot();
      if (!document.hidden && current.data &&
          localDate(current.data.timezone) !== current.data.date && !current.loading)
        void progressStore.refresh();
    }, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(rollover);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [progressStore]);

  const grouped = useMemo(() => {
    if (!data) return [] as { section: string; habits: TodayHabit[] }[];
    const bySection = new Map<string, TodayHabit[]>();
    for (const habit of data.habits) {
      if (
        (dayFilter === 'remaining' && habit.status !== 'pending' && habit.status !== 'partial') ||
        (dayFilter === 'complete' && !habit.completed)
      )
        continue;
      const section = habit.effectiveSection ?? 'anytime';
      const list = bySection.get(section) ?? [];
      list.push(habit);
      bySection.set(section, list);
    }
    for (const list of bySection.values()) {
      list.sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'));
    }
    return SECTION_ORDER.filter((section) => bySection.has(section)).map((section) => ({
      section,
      habits: bySection.get(section)!,
    }));
  }, [data, dayFilter]);

  const mood: DoveMood = !verified
    ? 'focused'
    : !data
    ? 'idle'
    : data.summary.total === 0
      ? 'happy'
      : data.summary.completed === data.summary.total
        ? 'celebratory'
        : data.summary.completed > 0
          ? 'encouraging'
          : 'focused';
  const progress =
    data && data.summary.total > 0
      ? Math.round((data.summary.completed / data.summary.total) * 100)
      : 0;
  const dateLabel = data
    ? new Date(data.date + 'T12:00:00Z').toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : 'Your day, at your pace';
  return (
    <div className="home-dashboard">
      <div className="home-page-heading">
        <div>
          <p className="workspace-eyebrow">A FRESH LITTLE START</p>
          <h1>Good to see you, {firstName}.</h1>
        </div>
        <p>{dateLabel}</p>
      </div>
      <section className="home-hero" aria-labelledby="home-hero-heading">
        <div className="home-hero-copy">
          <span className="home-hero-tag">
            <span /> YOUR SPACE TO THINK, PLAN & JUST BE
          </span>
          <h2 id="home-hero-heading">
            A little clarity.
            <br />
            <em>A lot more you.</em>
          </h2>
          <p>
            A busy mind deserves a little breathing room.
            <br />
            What would the boss like done?
          </p>
          <div className="home-hero-actions">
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
              className="home-primary"
            >
              Let's talk <WorkspaceIcon name="arrow" size={16} />
            </Link>
            <Link to="/habits" className="home-secondary">
              Find your rhythm <WorkspaceIcon name="chevron" size={12} />
            </Link>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <div className="home-art-orbit" />
          <span className="home-art-spark">
            <WorkspaceIcon name="spark" size={25} />
          </span>
          <span className="home-art-dot" />
          <div className="home-face-stage">
            <DoveFace
              backgroundColor="transparent"
              inkColor="#31563e"
              size={245}
              mood={idle.thought?.expression ?? mood}
              loadFonts={false}
            />
          </div>
          <span className="home-art-caption">
            <span /> A little company. A fresh perspective.
          </span>
        </div>
      </section>
      {data && <DailyPlanPanel date={data.date} remainingHabits={data.summary.remaining}
        onSaved={() => void progressStore.refresh()} />}
      <section className="home-at-a-glance" aria-label="Today at a glance">
        <button
          type="button"
          onClick={() => {
            setDayFilter('all');
            document
              .getElementById('home-today-heading')
              ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }}
        >
          <span className="home-glance-icon">
            <WorkspaceIcon name="sun" size={18} />
          </span>
          <span>
            <small>On your horizon</small>
            <strong>
              {data ? data.summary.total : '—'} <span>habits planned</span>
            </strong>
          </span>
          <WorkspaceIcon name="chevron" size={13} />
        </button>
        <button
          type="button"
          onClick={() => {
            setDayFilter('remaining');
            document
              .getElementById('home-today-heading')
              ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }}
        >
          <span className="home-glance-icon">
            <WorkspaceIcon name="habits" size={18} />
          </span>
          <span>
            <small>Room for a small win</small>
            <strong>
              {data ? data.summary.remaining : '—'} <span>habits still to do</span>
            </strong>
          </span>
          <WorkspaceIcon name="chevron" size={13} />
        </button>
        <button
          type="button"
          onClick={() => {
            setDayFilter('complete');
            document
              .getElementById('home-today-heading')
              ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }}
        >
          <span className="home-glance-icon">
            <WorkspaceIcon name="check" size={18} />
          </span>
          <span>
            <small>Give yourself credit</small>
            <strong>
              {data ? data.summary.completed : '—'} <span>habits complete</span>
            </strong>
          </span>
          <WorkspaceIcon name="chevron" size={13} />
        </button>
      </section>
      <section aria-labelledby="home-shortcuts-heading">
        <div className="home-section-title">
          <h2 id="home-shortcuts-heading">A good place to start</h2>
          <p>Less searching. More doing.</p>
        </div>
        <div className="home-shortcuts">
          <Link to="/habits" className="home-shortcut">
            <span className="home-shortcut-icon">
              <WorkspaceIcon name="habits" />
            </span>
            <span className="home-shortcut-copy">
              <strong>Build a routine</strong>
              <small>Small steps that stick.</small>
            </span>
            <WorkspaceIcon name="arrow" size={15} />
          </Link>
          <Link to="/settings#connected-apps" className="home-shortcut">
            <span className="home-shortcut-icon">
              <WorkspaceIcon name="apps" />
            </span>
            <span className="home-shortcut-copy">
              <strong>Connected apps</strong>
              <small>Your tools, in one place.</small>
            </span>
            <WorkspaceIcon name="arrow" size={15} />
          </Link>
          <Link to="/settings" className="home-shortcut">
            <span className="home-shortcut-icon">
              <WorkspaceIcon name="settings" />
            </span>
            <span className="home-shortcut-copy">
              <strong>Make it yours</strong>
              <small>A space that feels like you.</small>
            </span>
            <WorkspaceIcon name="arrow" size={15} />
          </Link>
        </div>
      </section>
      {error && (
        <p role="alert" className="home-error">
          {error}{' '}
          <button type="button" className="underline" disabled={loading || !!pendingId} onClick={() => void progressStore.refresh()}>
            Refresh status
          </button>
        </p>
      )}
      {notice && <p className="home-day-note" role="status" aria-live="polite">{notice}</p>}
      <div className="home-day-grid">
        <section className="home-day-card" aria-labelledby="home-today-heading">
          <div className="home-section-title">
            <h2 id="home-today-heading">Your habits, gently organised.</h2>
            <Link className="home-small-link" to="/habits">
              Your habits <WorkspaceIcon name="arrow" size={12} />
            </Link>
          </div>
          {loading && (
            <p className="home-loading" role="status">
              Getting your day together…
            </p>
          )}
          {data && (
            <>
              <div className="home-progress">
                <p>
                  <strong>
                    {data.summary.completed} of {data.summary.total}
                  </strong>{' '}
                  habits complete{!verified ? ' · last loaded view' : ''}
                </p>
                <div
                  className="home-progress-track"
                  role="progressbar"
                  aria-label="Habits completed today"
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, data.summary.total)}
                  aria-valuenow={data.summary.completed}
                >
                  <div style={{ width: `${progress}%` }} />
                </div>
              </div>
              {data.habits.length === 0 && (
                <div className="home-empty">
                  <p>
                    Nothing scheduled for today. Adjust your routine, or enjoy a little breathing
                    room.
                  </p>
                  <Link to="/habits" className="home-primary">
                    <WorkspaceIcon name="plus" size={15} /> Manage your habits
                  </Link>
                </div>
              )}
              {data.habits.length > 0 && (
                <div
                  className="ws-segmented home-day-filter"
                  role="group"
                  aria-label="Filter today’s habits"
                >
                  {(['all', 'remaining', 'complete'] as const).map((filter) => (
                    <button
                      type="button"
                      key={filter}
                      aria-pressed={dayFilter === filter}
                      onClick={() => setDayFilter(filter)}
                    >
                      {filter === 'all'
                        ? 'All'
                        : filter === 'remaining'
                          ? 'Still to do'
                          : 'Completed'}
                    </button>
                  ))}
                </div>
              )}
              {data.habits.length > 0 && grouped.length === 0 && (
                <div className="home-empty">
                  <p>
                    {dayFilter === 'remaining'
                      ? data.summary.completed === data.summary.total
                        ? 'All done for today. That deserves a little pause.'
                        : 'Nothing left in Still to do. Protected habits are not counted as completed.'
                      : 'Nothing in this view yet. Small wins count when you’re ready.'}
                  </p>
                  <button
                    type="button"
                    className="ws-text-button"
                    onClick={() => setDayFilter('all')}
                  >
                    Show all today’s habits
                  </button>
                </div>
              )}
              {grouped.map(({ section, habits }) => (
                <div className="home-habit-group" key={section}>
                  <h3>{sectionLabel(section)}</h3>
                  <ul>
                    {habits.map((habit) => (
                      <li key={habit.id}>
                        <button
                          type="button"
                          onClick={() => void progressStore.toggle(habit.id)}
                          disabled={!verified || loading || !!pendingId}
                          aria-busy={pendingId === habit.id}
                          aria-pressed={habit.completed}
                          className={`home-habit-row${habit.completed ? ' is-complete' : ''}`}
                        >
                          <span className="home-habit-check" aria-hidden="true">
                            <WorkspaceIcon name="check" size={12} />
                          </span>
                          <span className="home-habit-name">
                            <strong>
                              {habit.icon ? `${habit.icon} ` : ''}
                              {habit.name}
                            </strong>
                            {pendingId === habit.id
                              ? <small>Saving and checking…</small>
                              : <>
                                  {habit.status === 'frozen' && <small>Streak protected · not completed</small>}
                                  {habit.status === 'partial' && <small>Partly done · keep going at your pace</small>}
                                  {habit.description && <small>{habit.description}</small>}
                                </>}
                          </span>
                          {habit.startTime && (
                            <span className="home-habit-time">
                              {habit.startTime}
                              {habit.durationMinutes ? ` · ${habit.durationMinutes}m` : ''}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {data.habits.length > 0 && (
                <p className="home-day-note">
                  {!verified
                    ? 'Checking the current state. Completion controls are paused until Today is verified.'
                    : data.summary.remaining === 0
                    ? data.summary.completed === data.summary.total
                      ? 'Everything you planned is done. Leave a little room for yourself.'
                      : 'Nothing else is pending. Protected habits keep your streak, but are not counted as completed.'
                    : 'Progress doesn’t have to be loud. One small thing at a time.'}
                </p>
              )}
            </>
          )}
        </section>
        <aside className="home-note-card" aria-label="A note from Dove">
          <p className="workspace-eyebrow">
            <WorkspaceIcon name="spark" size={13} /> A NOTE FROM DOVE
          </p>
          <blockquote>
            {idle.thought ? (
              `“${idle.thought.text}”`
            ) : (
              <>
                “You don’t have to do it all.
                <br />
                Just the next right thing.”
              </>
            )}
          </blockquote>
          {idle.thought && (
            <button
              type="button"
              className="home-note-dismiss"
              onClick={idle.dismiss}
              aria-label="Dismiss Dove’s thought"
            >
              A little less wisdom, Dove <span aria-hidden="true">×</span>
            </button>
          )}
          <div className="home-note-attribution">
            <span aria-hidden="true">—</span> Your everyday co-pilot
          </div>
          <div className="home-note-divider" />
          <p>Big plans, tiny wins, or a thought you need to untangle. I’m here for all of it.</p>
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
            Make a little headspace <WorkspaceIcon name="arrow" size={14} />
          </Link>
        </aside>
      </div>
    </div>
  );
}
