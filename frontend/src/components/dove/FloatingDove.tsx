import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DoveFace } from './DoveFace';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { useDoveConversation } from '@/context/DoveConversationContext';
import { useDoveIdleThoughts } from '@/lib/useDoveIdleThoughts';
import { clampCompanionPosition } from '@/lib/doveLiveAudio';

function workspacePosition(x: number, y: number, w: number, h: number) {
  const bottomInset = w < 1024 ? 84 : 12,
    topInset = w < 1024 ? 84 : 96;
  const clamped = clampCompanionPosition(x, y, 92, 116, w, Math.max(1, h - bottomInset));
  const maximum = Math.max(8, h - bottomInset - 124);
  return {
    ...clamped,
    x: Math.max(w >= 1024 ? (w < 1200 ? 235 : 264) : 8, clamped.x),
    y: Math.max(Math.min(topInset, maximum), clamped.y),
  };
}

/** The idle app presence is just Dove. A tap opens the actual conversation. */
export default function FloatingDove() {
  const dove = useDoveCompanion(),
    conversation = useDoveConversation();
  const navigate = useNavigate(),
    location = useLocation();
  const idle = useDoveIdleThoughts(
    dove.idleThoughts &&
      ['/today', '/habits'].includes(location.pathname) &&
      !dove.playing &&
      !dove.loading &&
      !conversation.busy,
  );
  const [position, setPosition] = useState<{ x: number; y: number }>(() =>
    workspacePosition(innerWidth - 108, innerHeight - 210, innerWidth, innerHeight),
  );
  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; left: number; top: number } | null>(
    null,
  );
  function move(x: number, y: number) {
    const viewport = window.visualViewport;
    setPosition(
      workspacePosition(x, y, viewport?.width ?? innerWidth, viewport?.height ?? innerHeight),
    );
  }
  useEffect(() => {
    const resize = () =>
      setPosition((old) => {
        const v = window.visualViewport,
          w = v?.width ?? innerWidth,
          h = v?.height ?? innerHeight;
        return workspacePosition(old?.x ?? w - 108, old?.y ?? h - 210, w, h);
      });
    resize();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, []);
  if (location.pathname === '/talk') return null;
  return (
    <>
      <style>{`@keyframes dove-hover{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}.dove-hover{animation:dove-hover 4s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.dove-hover{animation:none}}`}</style>
      <div
        ref={card}
        data-testid="floating-dove"
        className="fixed z-40 w-[92px] bg-transparent"
        style={{ position: 'fixed', zIndex: 40, width: 92, left: position.x, top: position.y }}
      >
        {idle.thought && (
          <aside
            role="note"
            aria-label="A passing thought from Dove"
            data-testid="dove-idle-thought"
            className="absolute bottom-full mb-3 rounded-2xl border border-line bg-paper px-4 py-3 pr-8 text-xs leading-relaxed text-ink shadow-sm"
            style={{
              width: Math.min(224, (window.visualViewport?.width ?? innerWidth) - 24),
              left: Math.max(
                12 - (position?.x ?? 8),
                Math.min(
                  -132,
                  (window.visualViewport?.width ?? innerWidth) - 236 - (position?.x ?? 8),
                ),
              ),
            }}
          >
            <p>{idle.thought.text}</p>
            <button
              type="button"
              aria-label="Dismiss Dove’s thought"
              onClick={idle.dismiss}
              className="absolute right-0 top-0 h-8 w-8 text-muted"
            >
              ×
            </button>
          </aside>
        )}
        <button
          type="button"
          aria-label="Open Dove"
          className="block aspect-square w-full border-0 bg-transparent focus-visible:rounded-full focus-visible:outline-2 focus-visible:outline-sage"
          onClick={() => {
            conversation.openVoice();
            navigate('/talk', { state: { doveFrom: location.pathname } });
          }}
        >
          <div className="dove-hover h-full w-full">
            <DoveFace
              backgroundColor="transparent"
              mood={idle.thought?.expression ?? dove.mood}
              size={82}
              loadFonts={false}
              style={{ width: '100%', height: '100%' }}
            />
          </div>
        </button>
        <button
          type="button"
          aria-label="Move Dove. Drag or use arrow keys."
          title="Move Dove"
          className="block h-6 w-full cursor-grab touch-none text-center text-sm leading-none text-sage/50 active:cursor-grabbing"
          onPointerDown={(e) => {
            const rect = card.current!.getBoundingClientRect();
            drag.current = {
              pointer: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              left: rect.left,
              top: rect.top,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d && d.pointer === e.pointerId)
              move(d.left + e.clientX - d.x, d.top + e.clientY - d.y);
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onKeyDown={(e) => {
            const delta: Record<string, [number, number]> = {
              ArrowLeft: [-20, 0],
              ArrowRight: [20, 0],
              ArrowUp: [0, -20],
              ArrowDown: [0, 20],
            };
            if (delta[e.key]) {
              e.preventDefault();
              const r = card.current!.getBoundingClientRect();
              move(r.left + delta[e.key][0], r.top + delta[e.key][1]);
            }
          }}
        >
          •••
        </button>
      </div>
    </>
  );
}
