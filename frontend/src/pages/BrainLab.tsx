import { useMemo, useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import { momentAudioSource } from '@/lib/doveMomentAudio';
import { useDoveAudio } from '@/lib/useDoveAudio';
import { bindPlanToAlignedAudio, parseResponsePlan } from '@/lib/dovePerformance';
import { EXPRESSION_DETAILS } from '@/lib/doveExpressions';
import rehearsalData from '@/data/doveBrainRehearsal.json';

const button =
  'rounded-xl border border-line bg-paper px-4 py-2.5 text-sm font-bold transition hover:bg-sage-pale disabled:cursor-not-allowed disabled:opacity-40';
const PRINCIPLES = [
  ['Warm backbone', 'On your side. Not automatically in agreement.'],
  ['Earned delight', 'Curiosity, honest effort, a small promise kept.'],
  ['A gentle challenge', 'Push back on the plan. Never attack your worth.'],
  ['No emotional debt', 'No guilt for resting, leaving, or saying no.'],
];
export default function BrainLab() {
  const [selected, setSelected] = useState(0);
  const [voice, setVoice] = useState<'M5' | 'F5'>('M5');
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [measured, setMeasured] = useState(0);
  const [rate, setRate] = useState(1);
  const scene = rehearsalData[selected];
  const take = scene.variants[voice];
  const plan = useMemo(() => parseResponsePlan(scene.plan), [scene]);
  const timeline = useMemo(
    () => bindPlanToAlignedAudio(plan, take.timeline, take.phrases),
    [plan, take],
  );
  const player = useDoveAudio(audio, timeline);
  const activePhrase = take.phrases.findIndex(
    (p) => player.positionMs >= p.startMs && player.positionMs < p.endMs,
  );
  const fallback = take.alignmentMethods.includes('audio_energy_fallback');
  const mismatch = measured > 0 && Math.abs(measured - timeline.durationMs) > 80;
  const changeScene = (index: number) => {
    if (index === selected) {
      player.stop();
      return;
    }
    player.interrupt();
    setMeasured(0);
    setSelected(index);
  };
  const changeVoice = (value: 'M5' | 'F5') => {
    if (value === voice) return;
    player.interrupt();
    setMeasured(0);
    setVoice(value);
  };
  function play() {
    if (audio) audio.playbackRate = rate;
    void player.play();
  }

  return (
    <main className="min-h-screen bg-cream px-4 py-7 text-ink sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">
              Dove / character study 01
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
              A little swagger.
              <br />
              <span className="text-sage">A steady heart.</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
              One character, whether we are joking around or getting things done. Hear the voice,
              watch the reaction, and see what stays consistent.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed">
            <strong className="block text-sage">Speaking rehearsal · not live AI</strong>6 written
            scenes · M5 & F5
            <br />
            Audio and expressions share one plan.
          </div>
        </header>
        <div className="mt-6 grid gap-5 lg:grid-cols-[260px_1fr]">
          <aside className="rounded-3xl border border-line bg-paper p-4">
            <p className="px-2 pb-3 pt-1 text-xs font-bold uppercase tracking-widest text-muted">
              Put him in a moment
            </p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {rehearsalData.map((s, i) => (
                <button
                  key={s.id}
                  onClick={() => changeScene(i)}
                  aria-pressed={selected === i}
                  data-testid={`scene-${s.id}`}
                  className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${selected === i ? 'border-sage bg-sage-pale' : 'border-transparent hover:bg-cream'}`}
                >
                  <span className="pt-0.5 text-xs font-bold text-muted">0{i + 1}</span>
                  <span>
                    <strong className="block text-sm">{s.title}</strong>
                    <span className="mt-1 block text-xs text-muted">
                      {s.delivery.mode === 'focused' ? 'Focused' : 'Conversational'} ·{' '}
                      {s.plan.expression}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-5 border-t border-line px-2 pt-4 text-xs leading-relaxed text-muted">
              A preference is not a human need. Dove has a recognizable point of view without
              pretending to be conscious, lonely, or dependent on you.
            </p>
          </aside>
          <section className="overflow-hidden rounded-3xl border border-line bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-muted">
                  Voice direction
                </span>
                <p className="mt-1 text-xs text-muted">
                  Uses the current native-speed recordings. Neither voice is locked in.
                </p>
              </div>
              <div className="flex gap-2" role="group" aria-label="Rehearsal voice">
                {(['M5', 'F5'] as const).map((v) => (
                  <button
                    key={v}
                    aria-pressed={voice === v}
                    className={`${button} ${voice === v ? '!bg-sage !text-white' : ''}`}
                    onClick={() => changeVoice(v)}
                    data-testid={`voice-${v}`}
                  >
                    {v === 'M5' ? 'M5 · male' : 'F5 · female'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid items-center gap-3 p-5 sm:grid-cols-[minmax(220px,300px)_1fr] sm:p-6">
              <div
                className="mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-[28px]"
                data-testid="brain-face"
              >
                <DoveFace
                  size={300}
                  style={{ width: '100%', height: '100%' }}
                  mood={player.frame.expression}
                  performance={player.frame}
                  loadFonts={false}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-widest text-muted">You say</p>
                <p className="mt-2 text-base font-semibold leading-relaxed">“{scene.user}”</p>
                <p className="mt-6 text-xs font-bold uppercase tracking-widest text-sage">
                  Dove responds
                </p>
                <p
                  className="mt-2 text-lg font-semibold leading-relaxed"
                  data-testid="spoken-response"
                >
                  {plan.utterances.map((p, i) => (
                    <span
                      key={p.id}
                      className={`rounded px-0.5 ${activePhrase === i && player.status === 'playing' ? 'bg-dove-soft' : ''}`}
                    >
                      {p.text}{' '}
                    </span>
                  ))}
                </p>
                <p className="mt-4 text-xs leading-relaxed text-muted">{scene.note}</p>
              </div>
            </div>
            <div className="border-t border-line bg-cream/50 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    className={`${button} !border-sage !bg-sage !text-white`}
                    disabled={!measured || mismatch || player.status === 'playing'}
                    onClick={play}
                    data-testid="rehearsal-play"
                  >
                    {player.status === 'paused'
                      ? 'Resume'
                      : player.status === 'ended'
                        ? 'Play again'
                        : 'Play scene'}
                  </button>
                  <button
                    className={button}
                    disabled={player.status !== 'playing'}
                    onClick={player.pause}
                  >
                    Pause
                  </button>
                  <button
                    className={button}
                    onClick={player.interrupt}
                    data-testid="rehearsal-interrupt"
                  >
                    Interrupt
                  </button>
                </div>
                <span
                  role="status"
                  data-testid="rehearsal-status"
                  className="text-xs font-bold text-sage"
                >
                  {player.status === 'interrupted' ? 'Listening · interrupted' : player.status} ·{' '}
                  {EXPRESSION_DETAILS[player.frame.expression].label}
                </span>
              </div>
              <label className="mt-4 flex items-center gap-3">
                <span className="sr-only">Audio position</span>
                <input
                  aria-label="Audio position"
                  type="range"
                  min={0}
                  max={timeline.durationMs}
                  value={Math.min(player.positionMs, timeline.durationMs)}
                  onChange={(e) => player.seek(Number(e.target.value))}
                  className="min-w-0 flex-1 accent-sage"
                />
                <span className="w-20 text-right text-xs tabular-nums text-muted">
                  {(player.positionMs / 1000).toFixed(1)} /{' '}
                  {(timeline.durationMs / 1000).toFixed(1)}s
                </span>
              </label>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs text-muted">
                  Playback{' '}
                  <select
                    aria-label="Playback speed"
                    className="ml-1 rounded border border-line bg-paper p-1"
                    value={rate}
                    onChange={(e) => {
                      const r = Number(e.target.value);
                      setRate(r);
                      if (audio) audio.playbackRate = r;
                    }}
                  >
                    {[0.75, 1, 1.25].map((r) => (
                      <option key={r} value={r}>
                        {r}×
                      </option>
                    ))}
                  </select>
                </label>
                <span className="text-xs text-muted" data-testid="alignment-method">
                  {fallback
                    ? 'Mixed: phoneme alignment + audio-energy fallback'
                    : 'Offline phoneme alignment'}
                  {plan.voice.laugh === 'amused' ? ' · laugh uses audio energy' : ''}
                </span>
              </div>
              {(player.error || mismatch) && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                  {player.error ||
                    'Audio duration does not match the alignment. Playback is blocked.'}
                </p>
              )}
              <audio
                key={`${scene.id}-${voice}`}
                ref={setAudio}
                src={momentAudioSource(take.audio)}
                preload="auto"
                onLoadedMetadata={(e) => setMeasured(e.currentTarget.duration * 1000)}
              />
            </div>
          </section>
        </div>
        <section
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Dove character principles"
        >
          {PRINCIPLES.map(([title, text]) => (
            <article key={title} className="rounded-2xl border border-line bg-paper p-5">
              <h2 className="text-sm font-extrabold">{title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-muted">{text}</p>
            </article>
          ))}
        </section>
        <footer className="mt-6 grid gap-4 border-t border-line pt-5 text-xs leading-relaxed text-muted sm:grid-cols-2">
          <p>
            <strong className="text-ink">What carries forward.</strong> Warmth, clear opinions, dry
            wit, honest limits. What does not: cruelty, fake certainty, manipulative guilt, or a
            laugh at someone's pain. Optional memory starts off; in the app you can review, edit,
            and forget each saved preference.
          </p>
          <p>
            <strong className="text-ink">What this proves.</strong> Real audio drives the face
            clock, phrase changes, pauses, and interruption. Automated phoneme alignment is not a
            guarantee of perceptually accurate lip-sync; marked fallback phrases use audio energy,
            not phonemes. Voice acting and timing still need your ears and eyes. Live chat voice is
            a separate integration.
          </p>
        </footer>
      </div>
    </main>
  );
}
