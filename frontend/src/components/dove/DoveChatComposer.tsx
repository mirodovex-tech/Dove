import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { UixAiChatInput } from '@/components/swishy/uix-ai-chat-input';
import '@/styles/dove-chat-composer.css';

interface DoveChatComposerProps {
  value: string;
  busy: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  onVoice: () => void;
}

/** The vendor scene is a visual animation, not an editable form. Keep it intact
 * as the surface, with real, accessible Dove controls above it. No demo prompts,
 * fake model/attachment controls, looping sends, or external font requests. */
export function DoveChatComposer({
  value,
  busy,
  textareaRef,
  onChange,
  onSend,
  onStop,
  onVoice,
}: DoveChatComposerProps) {
  const root = useRef<HTMLFormElement>(null);
  const [focused, setFocused] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const expanded = focused || !!value || busy;

  useLayoutEffect(() => {
    const element = root.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.target.clientWidth,
        height = entry.target.clientHeight;
      setBox((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const field = textareaRef.current;
    if (!field) return;
    field.style.height = `${expanded ? 64 : 44}px`;
    if (expanded) field.style.height = `${Math.min(112, Math.max(64, field.scrollHeight))}px`;
  }, [value, expanded, textareaRef]);

  // Keep the scene's own 340:116 open-box geometry, then fit only its decorative
  // surface to the real form. Actual text and hit targets are never stretched.
  const sceneHeight = (box.width * 116) / 340;
  return (
    <form
      ref={root}
      data-testid="dove-chat-composer"
      data-expanded={expanded}
      className={`dove-chat-composer${expanded ? ' is-expanded' : ''}`}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && value.trim()) onSend();
      }}
    >
      <div className="dove-chat-scene" aria-hidden="true" inert>
        {sceneHeight > 0 && (
          <div
            className="dove-chat-scene-stage"
            style={{
              height: sceneHeight,
              transform: `translateY(-50%) scaleY(${box.height / sceneHeight})`,
            }}
          >
            <UixAiChatInput
              fit="fill"
              style={{ width: '100%', height: '100%' }}
              frame={40}
              autoplay={false}
              loop={false}
              loadFonts={false}
              backgroundColor="transparent"
              cardColor="#fffdf9"
              inkColor="#fffdf9"
              placeholder=""
              prompt=" "
              attach={false}
              pickModel={false}
              pickEffort={false}
              fontFamily="Manrope"
              size={1080 / (116 * 3.1)}
            />
          </div>
        )}
      </div>
      <label className="dove-chat-field">
        <span className="sr-only">Message Dove</span>
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={2000}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="What’s on your mind?"
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault();
              if (!busy && value.trim()) onSend();
            }
          }}
        />
      </label>
      <div className="dove-chat-tools" aria-hidden="true">
        <span className="dove-chat-identity">
          <svg viewBox="0 0 20 20" fill="none">
            <path
              d="m10 2 1.9 5.8L18 10l-6.1 2.2L10 18l-1.9-5.8L2 10l6.1-2.2L10 2Z"
              fill="currentColor"
            />
          </svg>
          Dove
          <span className="dove-chat-tool-divider" />
          Here with you
        </span>
        <span className="dove-chat-key-hint">Shift + Enter for a new line</span>
      </div>
      {busy ? (
        <button
          className="dove-chat-primary is-stop"
          type="button"
          aria-label="Stop reply"
          onClick={onStop}
        >
          <span className="dove-chat-stop" />
        </button>
      ) : value.trim() ? (
        <button className="dove-chat-primary is-send" type="submit" aria-label="Send message">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m5 12 7-7 7 7M12 5v14" />
          </svg>
        </button>
      ) : (
        <button
          className="dove-chat-primary is-mic"
          type="button"
          aria-label="Use microphone"
          onClick={onVoice}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <rect x="9" y="3" width="6" height="12" rx="3" />
            <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
          </svg>
        </button>
      )}
    </form>
  );
}
