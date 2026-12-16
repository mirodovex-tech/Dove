import { ConversationDayPlan } from '@/components/ConversationDayPlan';
import { WorkspaceIcon } from '@/components/WorkspaceIcon';
import { ConnectorActionReview } from '@/components/ConnectedAppsPanel';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { useDoveConversation } from '@/context/DoveConversationContext';
import { DoveChatComposer } from '@/components/dove/DoveChatComposer';
import { DoveActionMenu } from '@/components/dove/DoveActionMenu';
import { DoveReactionFace } from '@/components/dove/DoveReactionFace';
import { DOVE_OPENING_GREETING } from '@/lib/doveOpeningGreeting';
import '@/styles/dove-conversation.css';
import '@/styles/dove-immersive.css';

export default function TalkPage() {
  const dove = useDoveCompanion(),
    c = useDoveConversation();
  const navigate = useNavigate(),
    location = useLocation();
  const [menu, setMenu] = useState(false),
    [section, setSection] = useState(0),
    [transcript, setTranscript] = useState(false);
  const bottom = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null);
  const lifecycle = useRef(0);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const update = () => setViewport({ height: v.height, top: v.offsetTop });
    update();
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    return () => {
      v.removeEventListener('resize', update);
      v.removeEventListener('scroll', update);
    };
  }, []);
  const listening = c.input === 'listening',
    requesting = c.input === 'requesting',
    transcribing = c.input === 'transcribing';
  const opening = c.opening !== 'off';
  const title = opening
    ? DOVE_OPENING_GREETING
    : listening
      ? "I'm listening."
      : requesting
        ? 'Opening microphone.'
        : transcribing
          ? 'Turning speech into words.'
          : c.busy
            ? 'Let me think…'
            : dove.playing
              ? "Here's what I think."
              : 'Here with you.';
  const status = opening
    ? 'Dove is greeting you. Microphone is off.'
    : listening
      ? 'Listening. Use Done speaking or Stop in the menu to finish.'
      : requesting
        ? 'Opening microphone'
        : transcribing
          ? 'Turning speech into words'
          : c.busy
            ? 'Thinking'
            : dove.playing
              ? 'Speaking. Microphone is off.'
              : 'Microphone is off.';
  const overlay = c.mode === 'text' || transcript;
  function changeMenu(value: boolean) {
    if (value) c.pauseOpening();
    setMenu(value);
  }
  function close(path?: string) {
    c.exit();
    const from = (location.state as { doveFrom?: string } | null)?.doveFrom;
    navigate(
      path ??
        (from && from.startsWith('/') && !from.startsWith('//') && from !== '/talk'
          ? from
          : '/today'),
      { replace: true },
    );
  }
  function text() {
    c.switchText();
    setTranscript(false);
    setMenu(false);
  }
  function microphone() {
    if (listening || requesting || transcribing) {
      setMenu(false);
      return;
    }
    c.switchVoice();
    setTranscript(false);
    setMenu(false);
  }
  function showTranscript() {
    setTranscript(true);
    setMenu(false);
  }
  useEffect(() => {
    const generation = ++lifecycle.current;
    c.enter();
    // React's development effect replay must not cancel/restart the greeting.
    // A genuine departure still tears down in the same microtask turn; explicit
    // Home/Close and visibility handlers stop capture synchronously as before.
    return () => {
      queueMicrotask(() => {
        if (lifecycle.current === generation) c.exit();
      });
    };
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [c.messages.length, c.busy, overlay]);
  useEffect(() => {
    if (c.mode === 'text' && !menu) textarea.current?.focus();
  }, [c.mode, menu]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  useEffect(() => {
    if (
      c.mode === 'voice' &&
      (c.micIssue || c.error || dove.deviceReady || dove.needsPlaybackTap)
    ) {
      setSection(0);
      setMenu(true);
    }
  }, [c.micIssue, c.error, c.mode, dove.deviceReady, dove.needsPlaybackTap]);
  useEffect(() => {
    if (c.reply?.actions.length) {
      setSection(2);
      setMenu(true);
    }
  }, [c.reply]);
  const notices = (
    <>
      {c.interruption && (
        <p className="dove-conversation-notice" role="status">
          {c.interruption}
        </p>
      )}
      {(c.micIssue || c.error) && (
        <p className="dove-conversation-notice" role="alert">
          {c.micIssue || c.error}
        </p>
      )}
      {c.mode === 'voice' && (dove.deviceReady || dove.needsPlaybackTap) && (
        <div className="dove-conversation-notice">
          <p>
            {dove.deviceReady
              ? 'Voice could not play. You can use your device voice instead.'
              : 'Tap Listen to hear my reply.'}
          </p>
          <button
            type="button"
            className="dove-quiet-button"
            onClick={() => {
              c.stopMic();
              if (dove.deviceReady) dove.phoneVoice();
              else dove.replay();
            }}
          >
            Listen
          </button>
        </div>
      )}
    </>
  );
  const sections = [
    {
      label: 'Talk',
      title: 'Your space to talk.',
      content: (
        <>
          <p className="dove-menu-welcome">{DOVE_OPENING_GREETING}</p>
          {notices}
          {c.partial && (
            <p className="dove-menu-heard" aria-live="polite">
              “{c.partial}”
            </p>
          )}
          <div className="dove-menu-actions">
            <button
              type="button"
              aria-label="Speak to Dove"
              aria-pressed={listening}
              disabled={requesting || transcribing || c.busy}
              onClick={microphone}
            >
              {listening ? 'Listening…' : 'Speak to Dove'} <span aria-hidden="true">◉</span>
            </button>
            {(listening || requesting || transcribing) && (
              <button type="button" onClick={c.finish} disabled={requesting || transcribing}>
                Done speaking
              </button>
            )}
            <button type="button" onClick={text}>
              Type instead <span aria-hidden="true">↗</span>
            </button>
            <button type="button" onClick={c.stop}>
              {c.busy ? 'Stop reply' : 'Stop listening and playback'}
            </button>
            <button type="button" onClick={showTranscript}>
              Show conversation
            </button>
          </div>
          <p className="dove-menu-privacy">
            The microphone is active only when the menu indicator says Listening. Your browser or
            transcription service may process speech. Opening greetings use your device/browser
            voice.
          </p>
        </>
      ),
    },
    {
      label: 'Today',
      title: 'Back to your day.',
      content: (
        <div className="dove-menu-actions">
          <button type="button" onClick={() => close('/today')}>
            Today <span aria-hidden="true">↗</span>
          </button>
          <button type="button" onClick={() => close('/habits')}>
            Your habits <span aria-hidden="true">↗</span>
          </button>
          <button type="button" onClick={() => close('/settings')}>
            Connected apps and account <span aria-hidden="true">↗</span>
          </button>
        </div>
      ),
    },
    {
      label: 'Activity',
      title: 'Conversation and actions.',
      content: (
        <>
          <div className="dove-menu-actions">
            <button type="button" onClick={showTranscript}>
              Show conversation
            </button>
            <button
              type="button"
              disabled={!dove.hasReply || dove.loading}
              onClick={() => {
                c.stopMic();
                dove.replay();
              }}
            >
              Replay last reply
            </button>
          </div>
          {c.reply?.actions.length ? (
            <p className="dove-actions">
              {c.reply.actions.map((action) => action.summary).join(' · ')}
            </p>
          ) : null}
          <ConnectorActionReview refreshKey={c.messages.length + (c.busy ? 0 : 1)} />
          <p className="dove-menu-privacy">
            Prepared connected-app actions still require your explicit review and confirmation. A
            stopped or lost reply does not prove an action failed.
          </p>
        </>
      ),
    },
    {
      label: 'Settings',
      title: 'Make yourself comfortable.',
      content: (
        <>
          <p>How would you like Dove to sound?</p>
          <div className="dove-voice-choice">
            {(['male', 'female'] as const).map((gender) => (
              <button
                type="button"
                key={gender}
                aria-pressed={dove.gender === gender}
                onClick={() => {
                  c.stopMic();
                  dove.setGender(gender);
                }}
              >
                {gender === 'male' ? 'Male voice' : 'Female voice'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="dove-settings-row"
            onClick={() => {
              c.stopMic();
              if (dove.enabled) dove.mute();
              else dove.enable();
            }}
          >
            {dove.enabled ? 'Mute spoken replies' : 'Turn on spoken replies'}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={dove.idleThoughts}
            className="dove-settings-row"
            onClick={() => dove.setIdleThoughts(!dove.idleThoughts)}
          >
            Passing thoughts <span aria-hidden="true">{dove.idleThoughts ? 'On' : 'Off'}</span>
          </button>
          <button type="button" className="dove-settings-row" onClick={text}>
            Use text only
          </button>
          <button
            type="button"
            className="dove-settings-row"
            onClick={() => {
              c.clear();
              setTranscript(false);
            }}
          >
            Clear this conversation
          </button>
          <p className="dove-menu-privacy">
            Closing Dove, switching to text or hiding this tab stops capture and playback. The
            opening greeting respects a muted session.
          </p>
        </>
      ),
    },
  ];
  return (
    <section
      className="dove-conversation dove-immersive"
      style={viewport ? { height: viewport.height, top: viewport.top } : undefined}
      aria-label="Full-screen Dove conversation"
      data-testid="dove-fullscreen"
    >
      <div
        className="talk-visible-toolbar"
        inert={menu ? true : undefined}
        aria-label="Conversation navigation"
      >
        <button type="button" onClick={() => close('/today')}>
          <WorkspaceIcon name="home" size={17} /> Home
        </button>
        <span>YOUR SPACE WITH DOVE</span>
        <button
          type="button"
          onClick={() => {
            c.stopMic();
            setSection(1);
            changeMenu(true);
          }}
          aria-label="Open main menu"
          aria-expanded={menu}
        >
          <WorkspaceIcon name="menu" size={17} /> Menu
        </button>
      </div>
      <h1 className="sr-only">{title}</h1>
      <p id="dove-live-status" className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      <div
        className={`dove-immersive-face${overlay ? ' with-overlay' : ''}`}
        data-testid="fullscreen-dove-face"
        data-speaking={!!dove.frame?.speaking || c.opening === 'speaking'}
        data-mouth={dove.frame?.mouth.openness ?? 0}
      >
        <DoveReactionFace
          reaction={dove.reaction}
          reactionPositionMs={dove.reactionPositionMs}
          fullScreen
          backgroundColor="transparent"
          inkColor="#193b30"
          mood={opening ? 'happy' : listening ? 'curious' : dove.mood}
          performance={dove.frame}
          size={600}
          loadFonts={false}
          style={{ width: '100%', height: '100%', borderRadius: 0 }}
        />
      </div>
      {overlay && (
        <div
          className="dove-chat-overlay"
          inert={menu ? true : undefined}
          aria-hidden={menu ? true : undefined}
        >
          <header className="dove-chat-overlay-header">
            <strong>{c.mode === 'text' ? 'Just us. No rush.' : 'Our conversation.'}</strong>
            <button
              type="button"
              onClick={() => {
                setTranscript(false);
                if (c.mode === 'text') c.switchVoice();
              }}
            >
              Back to Dove <span aria-hidden="true">↘</span>
            </button>
          </header>
          <section
            className="dove-message-list"
            aria-label="Conversation messages"
            aria-live="polite"
          >
            {!c.messages.length && (
              <div className="dove-chat-welcome">
                <span className="ws-empty-icon">
                  <WorkspaceIcon name="spark" size={25} />
                </span>
                <h2>A little room for your thoughts.</h2>
                <p>An idea, a problem, or a gloriously unproductive thought. Start anywhere.</p>
                {c.mode === 'text' && (
                  <>
                    <div className="dove-starter-prompts">
                      {[
                        'Help me untangle an idea.',
                        'Dove, help me plan my day.',
                        'I just need to talk.',
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => {
                            c.setDraft(prompt);
                            textarea.current?.focus();
                          }}
                        >
                          {prompt}
                          <WorkspaceIcon name="arrow" size={14} />
                        </button>
                      ))}
                    </div>
                    <small>These fill your draft. Nothing sends until you press Send.</small>
                  </>
                )}
              </div>
            )}
            {c.messages.map((message, i) => (
              <article key={i} className={`dove-message ${message.role}`}>
                <span>{message.role === 'user' ? 'You' : 'Dove'}</span>
                <p>{message.content}</p>
              </article>
            ))}
            {c.busy && (
              <p className="dove-thinking" role="status">
                Dove is thinking…
              </p>
            )}
            {c.planning && <ConversationDayPlan key={c.planning.today.date} session={c.planning}
              onCancel={c.cancelPlanning} onSaved={() => close('/today')} />}
            <div ref={bottom} />
          </section>
          {notices}
          {c.mode === 'text' && (
            <>
              {!!c.reply?.quick_replies.length && (
                <div className="dove-suggestions">
                  {c.reply.quick_replies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      disabled={c.busy}
                      onClick={() => void c.send(reply)}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}
              <DoveChatComposer
                value={c.draft}
                busy={c.busy}
                textareaRef={textarea}
                onChange={c.setDraft}
                onSend={() => void c.send()}
                onStop={c.stop}
                onVoice={microphone}
              />
            </>
          )}
        </div>
      )}
      {!overlay && (
        <div
          className="dove-session-controls"
          inert={menu ? true : undefined}
          aria-label="Conversation controls"
        >
          <p className={listening ? 'is-listening' : ''}>
            <span />
            {opening
              ? 'Greeting you · microphone off'
              : listening
                ? 'Listening. Tap Done when you’re finished.'
                : requesting
                  ? 'Opening microphone…'
                  : transcribing
                    ? 'Turning speech into words…'
                    : c.busy
                      ? 'Thinking · microphone off'
                      : dove.playing
                        ? 'Dove is speaking · microphone off'
                        : 'Here with you · microphone off'}
          </p>
          <div className="dove-session-buttons">
            <button
              type="button"
              className="is-primary"
              disabled={opening || requesting || transcribing || c.busy}
              onClick={() => {
                if (listening) c.finish();
                else microphone();
              }}
            >
              <WorkspaceIcon name="mic" size={17} />
              {opening ? 'Greeting…' : listening ? 'Done speaking' : 'Speak'}
            </button>
            <button type="button" onClick={text}>
              <WorkspaceIcon name="keyboard" size={17} /> Type
            </button>
            <button type="button" onClick={showTranscript}>
              <WorkspaceIcon name="talk" size={17} /> History
            </button>
          </div>
          {!!c.reply?.actions.length && (
            <button
              type="button"
              className="dove-review-shortcut"
              onClick={() => {
                c.stopMic();
                setSection(2);
                changeMenu(true);
              }}
            >
              Review prepared actions <WorkspaceIcon name="arrow" size={13} />
            </button>
          )}
        </div>
      )}
      <DoveActionMenu
        open={menu}
        onOpenChange={changeMenu}
        section={section}
        onSectionChange={(index) => {
          if (index !== 0) c.stopMic();
          setSection(index);
        }}
        status={status}
        listening={listening}
        speaking={opening || dove.playing || dove.loading}
        attention={!!(c.error || c.micIssue || dove.deviceReady || dove.needsPlaybackTap)}
        onCloseDove={() => close()}
        sections={sections}
      />
    </section>
  );
}
