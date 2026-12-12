import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DoveFace } from './DoveFace';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { clampCompanionPosition } from '@/lib/doveLiveAudio';

export default function FloatingDove() {
  const dove = useDoveCompanion();
  const navigate = useNavigate();
  const location = useLocation();
  const [details, setDetails] = useState(false);
  const [small, setSmall] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; left: number; top: number } | null>(null);
  function bounds(x: number, y: number) {
    const rect = card.current?.getBoundingClientRect();
    const viewport = window.visualViewport;
    return clampCompanionPosition(x, y, rect?.width ?? 144, rect?.height ?? 238, viewport?.width ?? innerWidth, viewport?.height ?? innerHeight);
  }
  function move(x: number, y: number) { setPosition(bounds(x, y)); }
  useEffect(() => {
    function resize() {
      const viewport = window.visualViewport;
      if (viewport && viewport.height < innerHeight - 140) {
        setSmall(true);
        setPosition({ x: Math.max(8, viewport.width - 88), y: 104 });
        return;
      }
      setPosition(old => {
        const p = old ?? { x: innerWidth - 156, y: 110 };
        return bounds(p.x, p.y);
      });
    }
    resize();
    window.addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('resize', resize); };
  }, [small]);
  useEffect(() => {
    if (!details) return;
    const previous = document.activeElement as HTMLElement | null;
    const trap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDetails(false); return; }
      if (e.key !== 'Tab') return;
      const buttons = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); previous?.focus(); };
  }, [details]);
  // Always tuck above the composer on entering Talk, including on small phones.
  useEffect(() => { if (location.pathname === '/talk') move(innerWidth - (small ? 90 : 156), 110); }, [location.pathname, small]);
  return <>
    <style>{`@keyframes dove-hover{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}.dove-hover{animation:dove-hover 4s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.dove-hover{animation:none}}`}</style>
    <div ref={card} data-testid="floating-dove" style={{ position: 'fixed', left: position?.x ?? 8, top: position?.y ?? 110, width: small ? 80 : 144, zIndex: 45, maxWidth: 'calc(100vw - 16px)' }} className="rounded-[25px] border border-sage/20 bg-paper/95 p-2 text-ink shadow-xl backdrop-blur">
      <div className="flex items-center justify-between gap-1">
        <button type="button" aria-label="Move Dove. Drag or use arrow keys." title="Drag to move" className="min-h-8 flex-1 cursor-grab touch-none rounded-lg text-xs font-bold text-muted active:cursor-grabbing"
          onPointerDown={e => { const rect = card.current!.getBoundingClientRect(); drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, left: rect.left, top: rect.top }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { const d = drag.current; if (d && d.pointer === e.pointerId) move(d.left + e.clientX - d.x, d.top + e.clientY - d.y); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onKeyDown={e => { const delta: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }; if (delta[e.key]) { e.preventDefault(); const rect = card.current!.getBoundingClientRect(); move(rect.left + delta[e.key][0], rect.top + delta[e.key][1]); } }}>⠿{!small && ' Move me'}</button>
        <button type="button" aria-label={small ? 'Expand Dove' : 'Minimize Dove'} className="h-8 w-8 rounded-full text-muted hover:bg-sage-pale" onClick={() => setSmall(v => !v)}>{small ? '+' : '−'}</button>
      </div>
      <button type="button" aria-label="Open Dove voice controls" onClick={() => { if (small) setSmall(false); setDetails(true); }} className="block aspect-square w-full overflow-hidden rounded-[20px]" data-testid="floating-dove-face" data-speaking={!!dove.frame?.speaking} data-mouth={dove.frame?.mouth.openness ?? 0}>
        <div className="dove-hover h-full w-full"><DoveFace mood={dove.mood} performance={dove.frame} size={small ? 62 : 126} style={{ width: '100%', height: '100%', display: 'grid' }} loadFonts={false} /></div>
      </button>
      {!small && <>
        <p role="status" className="mb-2 text-center text-[11px] font-bold text-sage">{dove.loading ? 'Finding my voice…' : dove.playing ? 'Speaking to you' : dove.mood === 'thinking' ? 'Thinking…' : 'Right here with you'}</p>
        {!dove.enabled ? <button type="button" onClick={dove.enable} className="min-h-11 w-full rounded-xl bg-sage px-1 text-xs font-bold text-white">Enable sound</button> : <div className="flex gap-1">
          <button type="button" onClick={dove.playing || dove.loading ? dove.stop : dove.hasReply ? dove.replay : dove.test} className="min-h-11 flex-1 rounded-xl bg-sage px-1 text-xs font-bold text-white">{dove.playing || dove.loading ? 'Stop voice' : dove.hasReply ? 'Replay reply' : 'Test voice'}</button>
          <button type="button" aria-label="Voice settings" onClick={() => setDetails(true)} className="min-h-11 w-9 rounded-xl border border-line text-sm">☷</button>
        </div>}
        {dove.deviceReady && <button type="button" onClick={dove.phoneVoice} className="mt-1 min-h-11 w-full rounded-xl border border-line text-xs font-bold">Use phone voice</button>}
        {location.pathname !== '/talk' && <button type="button" onClick={() => navigate('/talk')} className="mt-1 min-h-9 w-full text-xs font-bold text-sage underline">Talk to Dove ↗</button>}
        <button type="button" onClick={() => setDetails(true)} className="mt-1 w-full px-1 text-center text-[10px] leading-tight text-muted">{!dove.enabled ? 'Tap once to hear me' : 'Sound help & controls'}</button>
      </>}
    </div>
    {details && <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-3 sm:items-center" onClick={() => setDetails(false)}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="dove-voice-title" className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-paper p-5 shadow-xl" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setDetails(false); }}>
        <div className="flex items-center justify-between gap-3"><h2 id="dove-voice-title" className="text-xl font-extrabold">Dove, with a voice.</h2><button autoFocus type="button" onClick={() => setDetails(false)} className="min-h-11 rounded-xl border border-line px-3 text-sm font-bold">Close</button></div>
        <p aria-live="polite" className="mt-4 text-sm leading-relaxed">{dove.notice}</p>
        <div className="mt-4 flex gap-2" role="group" aria-label="Live voice style">{(['male','female'] as const).map(gender => <button type="button" key={gender} onClick={() => dove.setGender(gender)} aria-pressed={dove.gender === gender} className={`min-h-11 flex-1 rounded-xl border border-line px-3 text-sm font-bold ${dove.gender === gender ? 'bg-sage text-white' : ''}`}>{gender === 'male' ? 'Male voice' : 'Female voice'}</button>)}</div>
        <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={dove.test} className="min-h-11 rounded-xl bg-sage px-4 text-sm font-bold text-white">Enable & test voice</button><button type="button" onClick={dove.stop} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Stop voice</button><button type="button" onClick={dove.mute} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Mute</button>{dove.deviceReady && <button type="button" onClick={dove.phoneVoice} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">Use phone voice</button>}</div>
        <p className="mt-4 text-xs leading-relaxed text-muted">On your phone: turn up media volume, check Bluetooth output, and tap Replay if playback is blocked. Drag the handle to move Dove; use − to make him smaller.</p>
        <p className="mt-3 text-xs leading-relaxed text-muted">Live speech uses the server voice, not the M5/F5 rehearsal recordings. The mouth reacts to measured audio energy, including silent pauses; precise phoneme shapes are not available for live speech yet. Phone-voice fallback has no reliable mouth timing.</p>
      </section>
    </div>}
  </>;
}
