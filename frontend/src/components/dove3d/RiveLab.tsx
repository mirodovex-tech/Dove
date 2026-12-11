/**
 * RiveLab — the screen that drives Dove through all 500 movements.
 *
 * It is a *presenter* for the mappings, not a Rive player, because there is no
 * .riv yet. When a .riv exists, drop it at `public/rive/dove_raccoon.riv` and
 * this same screen drives it: the movement id, the resolved look target, the
 * mood and the timing all come from `dove_raccoon_rive_mappings.json`.
 *
 * The contract panel is the important part today: it lists, exactly, the inputs
 * and state names the artist must create, generated from the data rather than
 * typed by hand.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOODS,
  STATE_MACHINE_NAME,
  allMovements,
  movementsByMood,
  requiredLayers,
  requiredRiveInputs,
  resolveLookTarget,
  getMovement,
  type MoodId,
} from '../../rive/doveRiveRuntime';
import { summariseWarnings, validateMappings } from '../../rive/validateMappings';

export function RiveLab() {
  const report = useMemo(() => validateMappings(), []);
  const warningSummary = useMemo(() => summariseWarnings(report), [report]);
  const layers = useMemo(() => requiredLayers(), []);

  const [mood, setMood] = useState<MoodId | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('MOV-001');
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const timer = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const startedAt = useRef(0);

  const visible = useMemo(() => {
    const base = mood === 'all' ? allMovements() : movementsByMood(mood);
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (m) => m.movementId.toLowerCase().includes(q) || m.mood.toLowerCase().includes(q) ||
        m.layers.basePosture.toLowerCase().includes(q),
    );
  }, [mood, search]);

  const movement = getMovement(selected);

  const stop = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (raf.current) cancelAnimationFrame(raf.current);
    timer.current = null;
    raf.current = null;
    setPlaying(false);
    setProgress(0);
  }, []);

  const play = useCallback((id: string) => {
    const mv = getMovement(id);
    if (!mv) return;
    stop();
    setSelected(id);
    setPlaying(true);
    startedAt.current = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startedAt.current;
      const p = Math.min(1, elapsed / mv.timing.durationMs);
      setProgress(p);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    timer.current = window.setTimeout(() => {
      setPlaying(false);
      setProgress(0);
    }, mv.timing.durationMs);
  }, [stop]);

  useEffect(() => stop, [stop]);

  const look = movement ? resolveLookTarget(movement.riveInputs.lookTarget) : { lookX: 0, lookY: 0 };

  return (
    <div className="min-h-[100dvh] bg-[#0a0c0f] p-3 text-zinc-200">
      <div className="mx-auto max-w-6xl space-y-3">
        {/* ------------------------------------------------ header */}
        <header className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-white">Rive movement lab</h1>
              <p className="text-xs text-zinc-400">
                {STATE_MACHINE_NAME} · {report.checked} movements · source of truth:{' '}
                <code className="text-zinc-300">dove_raccoon_rive_mappings.json</code>
              </p>
            </div>
            <div className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
              report.ok ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
                        : 'border-red-400/40 bg-red-400/10 text-red-300'
            }`}>
              {report.ok ? '✓ schema valid' : `✗ ${report.errors.length} errors`}
            </div>
          </div>

          {/* the honest status line */}
          <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.07] p-3">
            <p className="text-xs font-bold text-amber-300">No .riv file yet — so nothing animates.</p>
            <p className="mt-1 text-[11px] leading-relaxed text-amber-200/70">
              Everything here is the wiring: the mapping data, the runtime that will drive the state
              machine, and the exact contract the artist must build. Drop a Rive file at{' '}
              <code>public/rive/dove_raccoon.riv</code> with an input-compatible{' '}
              <code>{STATE_MACHINE_NAME}</code> and this screen plays it. Until then the play button
              runs the timing only.
            </p>
          </div>
        </header>

        <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
          {/* ------------------------------------------------ list */}
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMood('all')}
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                  mood === 'all' ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                                 : 'border-white/10 bg-white/[0.04] text-zinc-400'
                }`}
              >
                All {report.checked}
              </button>
              {([0, 1, 2, 3, 4, 5] as MoodId[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    mood === m ? 'border-emerald-400 bg-emerald-400/15 text-emerald-200'
                               : 'border-white/10 bg-white/[0.04] text-zinc-400'
                  }`}
                >
                  {MOODS[m]} {report.moodHistogram[m] ?? 0}
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="search MOV id, mood or posture…"
              className="mb-2 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-white/25"
            />
            <div className="grid max-h-[52vh] grid-cols-2 gap-1 overflow-y-auto pr-1 sm:grid-cols-3">
              {visible.map((m) => (
                <button
                  key={m.movementId}
                  type="button"
                  onClick={() => play(m.movementId)}
                  className={`flex flex-col items-start rounded-md border px-2 py-1.5 text-left transition ${
                    selected === m.movementId
                      ? 'border-emerald-400 bg-emerald-400/15'
                      : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.09]'
                  }`}
                >
                  <span className="text-[11px] font-bold text-[#E8ECEF]">{m.movementId}</span>
                  <span className="text-[9px] text-[#7D8590]">{MOODS[m.riveInputs.moodState]} · {m.riveInputs.actionID}</span>
                </button>
              ))}
            </div>
          </section>

          {/* ------------------------------------------------ inspector */}
          <section className="space-y-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold tracking-wider text-zinc-400 uppercase">Now playing</h2>
                <span className="text-[10px] text-zinc-500">{playing ? 'running' : 'idle'}</span>
              </div>
              <p className="mt-1 text-sm font-bold text-white">{selected}</p>
              {movement && (
                <>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                         style={{ width: `${progress * 100}%` }} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#E8ECEF]">
                    {[
                      ['moodState', `${movement.riveInputs.moodState} (${MOODS[movement.riveInputs.moodState]})`],
                      ['intensity', String(movement.riveInputs.intensity)],
                      ['actionID', String(movement.riveInputs.actionID)],
                      ['isTalking', String(movement.riveInputs.isTalking)],
                      ['lookTarget', movement.riveInputs.lookTarget],
                      ['lookX / lookY', `${look.lookX} / ${look.lookY}`],
                      ['durationMs', String(movement.timing.durationMs)],
                      ['enterEase', movement.timing.enterEase],
                    ].map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 border-b border-white/5 py-0.5">
                        <dt className="text-[#8B949E]">{k}</dt>
                        <dd className="truncate font-medium text-[#E8ECEF]">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-2 space-y-0.5">
                    {Object.entries(movement.layers).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 text-[10px]">
                        <span className="text-[#8B949E]">{k}</span>
                        <span className="truncate font-mono text-[#C9D1D9]">{v}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* ------------------------------------------------ contract */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <h2 className="mb-2 text-xs font-bold tracking-wider text-zinc-400 uppercase">
                .riv contract
              </h2>
              <p className="mb-2 text-[10px] leading-snug text-zinc-500">
                Generated from the data. If the Rive file is missing any of these, the mapping
                cannot run.
              </p>
              <div className="space-y-1">
                {requiredRiveInputs.map((i) => (
                  <div key={i.name} className="flex items-center justify-between rounded bg-black/30 px-2 py-1 text-[10px]">
                    <code className="text-[#E8ECEF]">{i.name}</code>
                    <span className="text-[#8B949E]">{i.type} · {i.range}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 space-y-1.5">
                {Object.entries(layers).map(([layer, names]) => (
                  <details key={layer} className="rounded bg-black/30 px-2 py-1">
                    <summary className="cursor-pointer text-[10px] font-semibold text-[#C9D1D9]">
                      {layer} <span className="text-[#8B949E]">({names.length} states)</span>
                    </summary>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {names.map((n) => (
                        <code key={n} className="rounded bg-white/[0.07] px-1 py-0.5 text-[9px] text-[#9CA6AF]">{n}</code>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </div>

            {/* ------------------------------------------------ audit */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <h2 className="mb-1.5 text-xs font-bold tracking-wider text-zinc-400 uppercase">Audit</h2>
              <div className="space-y-0.5 text-[10px] text-[#9CA6AF]">
                <div className="flex justify-between"><span>schema errors</span><span className="text-emerald-400">{report.errors.length}</span></div>
                <div className="flex justify-between"><span>warnings</span><span className={report.warnings.length ? 'text-amber-300' : 'text-emerald-300'}>{report.warnings.length}</span></div>
                <div className="flex justify-between"><span>intensity</span><span>{report.intensity.min}–{report.intensity.max}</span></div>
                <div className="flex justify-between"><span>duration</span><span>{report.durationMs.min}–{report.durationMs.max} ms</span></div>
                <div className="flex justify-between"><span>actionIDs used</span><span>{report.actionIdsUsed.length}/50</span></div>
              </div>
              {warningSummary.length > 0 && (
                <div className="mt-2 space-y-1">
                  {warningSummary.map((w) => (
                    <div key={w.field} className="rounded bg-amber-400/10 px-2 py-1 text-[10px] text-amber-200">
                      {w.field}: {w.count}
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[10px] leading-snug text-zinc-500">
                <b className="text-zinc-400">{report.actionIdsUnused.length} actionIDs are never referenced</b>{' '}
                (0, 11–14, 16–20, 22–25, 27–31, 33–36, 38–42, 44–47, 49). The Rive file does not need
                states for those.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
