import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { FloatingActionMenuCopy } from '@/components/swishy/floating-action-menu-copy';
import { doveMenuGeometry } from '@/lib/doveActionMenu';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section: number;
  onSectionChange: (section: number) => void;
  status: string;
  listening: boolean;
  speaking: boolean;
  attention: boolean;
  onCloseDove: () => void;
  sections: { label: string; title: string; content: ReactNode }[];
}

/** The unmodified scene provides the animated icons; actual buttons, focus,
 * tabs, hit areas and app actions are owned by this accessible wrapper. */
export function DoveActionMenu({
  open,
  onOpenChange,
  section,
  onSectionChange,
  status,
  listening,
  speaking,
  attention,
  onCloseDove,
  sections,
}: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null),
    main = useRef<HTMLButtonElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [width, setWidth] = useState(() =>
    Math.min(360, (window.visualViewport?.width ?? innerWidth) - 24),
  );
  const [viewHeight, setViewHeight] = useState(() => window.visualViewport?.height ?? innerHeight);
  const [frame, setFrame] = useState(72);
  const geometry = doveMenuGeometry(width);
  useEffect(() => {
    const update = () => {
      setWidth(Math.min(360, (window.visualViewport?.width ?? innerWidth) - 24));
      setViewHeight(window.visualViewport?.height ?? innerHeight);
    };
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  useEffect(() => {
    if (!open) {
      setFrame(72);
      main.current?.focus();
      return;
    }
    tabs.current[section]?.focus();
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setFrame(179);
      return;
    }
    let raf = 0;
    const start = performance.now();
    let previous = -1;
    const tick = (now: number) => {
      const next = Math.min(179, 90 + Math.floor((now - start) / 6));
      if (next !== previous) {
        previous = next;
        setFrame(next);
      }
      if (next < 179 && !document.hidden) raf = requestAnimationFrame(tick);
    };
    setFrame(90);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]);
  const hit = Math.max(44, geometry.diameter);
  return (
    <>
      {open && (
        <div className="dove-menu-scrim" aria-hidden="true" onClick={() => onOpenChange(false)} />
      )}
      <div
        ref={root}
        className={`dove-action-menu${open ? ' is-open' : ''}`}
        style={{ width: open ? width : 64, height: open ? 102 : 64 }}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? 'Dove menu' : undefined}
        onKeyDown={(event) => {
          if (!open) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onOpenChange(false);
          }
          if (event.key === 'Tab') {
            const nodes = Array.from(
              root.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]),a[href],textarea',
              ) ?? [],
            ).filter((node) => node.tabIndex >= 0);
            if (!nodes?.length) return;
            const first = nodes[0],
              last = nodes[nodes.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }
        }}
      >
        {open && (
          <section
            id={`${id}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${section}`}
            className="dove-menu-panel"
            style={{ maxHeight: Math.min(570, Math.max(80, viewHeight - 166)) }}
          >
            <header>
              <h2>{sections[section].title}</h2>
              <p>{status}</p>
            </header>
            <div className="dove-menu-panel-body">{sections[section].content}</div>
            <button type="button" className="dove-menu-close-dove" onClick={onCloseDove}>
              Close Dove <span aria-hidden="true">↙</span>
            </button>
          </section>
        )}
        <div
          className="dove-action-dock"
          style={{
            width,
            height: geometry.height,
            transform: open
              ? 'translate(0,0)'
              : `translate(${32 - geometry.mainX}px,${32 - geometry.cy}px)`,
          }}
        >
          <div className="dove-action-scene" aria-hidden="true" inert>
            <FloatingActionMenuCopy
              fit="fill"
              frame={frame}
              autoplay={false}
              loop={false}
              loadFonts={false}
              backgroundColor="transparent"
              topColor="#fffdf9"
              mainColor="#e7efea"
              iconColor="#245847"
              size={5}
              style={{ width: '100%', height: '100%' }}
            />
          </div>
          <button
            ref={main}
            className="dove-action-hit is-main"
            type="button"
            aria-label={open ? 'Close Dove menu' : 'Open Dove menu'}
            aria-expanded={open}
            aria-controls={open ? `${id}-panel` : undefined}
            aria-describedby="dove-live-status"
            title={`${status} · ${open ? 'Close' : 'Open'} controls`}
            onClick={() => onOpenChange(!open)}
            style={{
              left: geometry.mainX - hit / 2,
              top: geometry.cy - hit / 2,
              width: hit,
              height: hit,
            }}
          >
            {(listening || speaking || attention) && (
              <span
                className={`dove-menu-badge${listening ? ' is-listening' : ''}${attention ? ' needs-attention' : ''}`}
                aria-hidden="true"
              >
                {attention ? (
                  '!'
                ) : listening ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="9" y="3" width="6" height="12" rx="3" />
                    <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3" />
                  </svg>
                ) : (
                  '···'
                )}
              </span>
            )}
            {open && <span className="dove-action-label">Dove</span>}
          </button>
          {open && (
            <div role="tablist" aria-label="Dove controls">
              {sections.map((item, index) => (
                <button
                  key={item.label}
                  ref={(element) => {
                    tabs.current[index] = element;
                  }}
                  role="tab"
                  id={`${id}-tab-${index}`}
                  type="button"
                  aria-label={item.label}
                  aria-selected={section === index}
                  tabIndex={section === index ? 0 : -1}
                  aria-controls={`${id}-panel`}
                  className={`dove-action-hit${section === index ? ' is-selected' : ''}`}
                  style={{
                    left: geometry.mainX + geometry.spacing * (index + 1) - hit / 2,
                    top: geometry.cy - hit / 2,
                    width: hit,
                    height: hit,
                  }}
                  onClick={() => onSectionChange(index)}
                  onKeyDown={(event) => {
                    const next =
                      event.key === 'ArrowRight'
                        ? (index + 1) % sections.length
                        : event.key === 'ArrowLeft'
                          ? (index + sections.length - 1) % sections.length
                          : event.key === 'Home'
                            ? 0
                            : event.key === 'End'
                              ? sections.length - 1
                              : -1;
                    if (next >= 0) {
                      event.preventDefault();
                      onSectionChange(next);
                      tabs.current[next]?.focus();
                    }
                  }}
                >
                  <span className="dove-action-label">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
