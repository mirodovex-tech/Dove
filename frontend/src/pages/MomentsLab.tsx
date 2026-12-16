import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import { useDoveAudio } from '@/lib/useDoveAudio';
import { bindPlanToAlignedAudio, parseResponsePlan } from '@/lib/dovePerformance';
import { EXPRESSION_DETAILS, EXPRESSION_IDS } from '@/lib/doveExpressions';
import { momentAudioSource, pauseOtherAudio } from '@/lib/doveMomentAudio';
import momentData from '@/data/doveMoments.json';
import comparisons from '@/data/doveVoiceComparisons.json';

type Scene = (typeof momentData)[number];
type Voice = 'M5' | 'F5';
type Review = { scene: string; voice: Voice; note: string; offsetMs: number };
const button =
  'rounded-xl border border-line bg-paper px-3 py-2 text-sm font-bold transition hover:bg-sage-pale disabled:cursor-not-allowed disabled:opacity-40';
const categories = ['All moments', ...new Set(momentData.map((s) => s.category))];

/** Only this small subtree updates with the audio clock; not the 60-item library. */
const MomentPlayer = memo(function MomentPlayer({
  scene,
  voice,
  offset,
  onOffset,
  onNext,
  onFlag,
}: {
  scene: Scene;
  voice: Voice;
  offset: number;
  onOffset: (n: number) => void;
  onNext: () => void;
  onFlag: (note: string) => void;
}) {
  const take = scene.variants[voice];
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [duration, setDuration] = useState(0);
  const [startMs, setStartMs] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  const clickedAt = useRef(0);
  const plan = useMemo(() => parseResponsePlan(scene.plan), [scene]);
  const timeline = useMemo(
    () =>
      bindPlanToAlignedAudio(plan, take.timeline, take.phrases, {
        expressionLeadMs: 70,
        transitionMs: 120,
      }),
    [plan, take],
  );
  const player = useDoveAudio(audio, timeline, { offsetMs: offset });
  const fallback = take.alignmentMethods.includes('audio_energy_fallback');
  const active = take.phrases.findIndex(
    (p) => player.positionMs >= p.startMs && player.positionMs < p.endMs,
  );
  const mismatch = duration > 0 && Math.abs(duration - timeline.durationMs) > 85;
  const playable = duration > 0 && !mismatch;
  function play() {
    if (!audio) return;
    pauseOtherAudio(audio);
    audio.playbackRate = rate;
    if (player.status === 'interrupted') player.seek(0);
    clickedAt.current = performance.now();
    void player.play();
  }
  return (
    <section
      className="overflow-hidden rounded-3xl border border-line bg-paper"
      aria-labelledby="moment-title"
      id="moment-stage"
      data-testid="moment-player"
      data-audio-position-ms={player.positionMs}
      data-sample-position-ms={player.positionMs + offset}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-sage">
            {scene.category} / {String(momentData.indexOf(scene) + 1).padStart(2, '0')}
          </p>
          <h2 id="moment-title" className="mt-1 text-xl font-extrabold">
            {scene.title}
          </h2>
        </div>
        <span className="rounded-full bg-sage-pale px-3 py-1.5 text-xs font-bold text-sage">
          {plan.mode} · {voice}
        </span>
      </div>
      <div className="grid items-center gap-5 p-5 sm:grid-cols-[minmax(200px,290px)_1fr] sm:p-6">
        <div
          className="mx-auto aspect-square w-full max-w-[290px] overflow-hidden rounded-[28px]"
          data-testid="moment-face"
        >
          <DoveFace
            size={290}
            style={{ width: '100%', height: '100%' }}
            mood={player.frame.expression}
            performance={player.frame}
            loadFonts={false}
          />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-muted">The moment</p>
          <p className="mt-2 text-base font-semibold leading-relaxed">“{scene.user}”</p>
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-sage">Dove</p>
          <p className="mt-2 text-lg font-semibold leading-relaxed" data-testid="moment-spoken">
            {plan.utterances.map((p, i) => (
              <span
                key={p.id}
                className={`rounded px-0.5 ${active === i && player.status === 'playing' ? 'bg-dove-soft' : ''}`}
              >
                {p.text}{' '}
              </span>
            ))}
          </p>
          <p className="mt-4 text-xs leading-relaxed text-muted">{scene.note}</p>
        </div>
      </div>
      <div className="border-t border-line bg-cream/60 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              className={`${button} !border-sage !bg-sage !text-white`}
              disabled={!playable || player.status === 'playing'}
              onClick={play}
              data-testid="moment-play"
            >
              {player.status === 'paused'
                ? 'Resume'
                : player.status === 'ended' || player.status === 'interrupted'
                  ? 'Play again'
                  : 'Play moment'}
            </button>
            <button
              className={button}
              onClick={player.pause}
              disabled={player.status !== 'playing'}
            >
              Pause
            </button>
            <button className={button} onClick={player.interrupt} data-testid="moment-interrupt">
              Interrupt
            </button>
            <button className={button} onClick={onNext} data-testid="moment-next">
              Next →
            </button>
          </div>
          <span role="status" className="text-xs font-bold text-sage" data-testid="moment-status">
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
            {(player.positionMs / 1000).toFixed(1)} / {(timeline.durationMs / 1000).toFixed(1)}s
          </span>
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span data-testid="moment-alignment">
            {fallback
              ? 'Audio-driven mouth · not phoneme-accurate'
              : 'Automated phoneme alignment + audio strength'}
            {take.partialWordAlignment ? ' · partial word alignment' : ''}
            {plan.voice.laugh === 'amused' ? ' · laugh: audio-driven' : ''}
          </span>
          <span data-testid="media-start">
            {startMs === null ? 'Ready when you are' : `Media start: ${Math.round(startMs)} ms`}
          </span>
        </div>
        <details className="mt-4 rounded-2xl border border-line bg-paper p-3">
          <summary className="cursor-pointer text-xs font-bold text-sage">
            Timing controls & feedback
          </summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center justify-between gap-2 text-xs font-bold">
                Face offset{' '}
                <output data-testid="offset-value">
                  {offset > 0 ? '+' : ''}
                  {offset} ms
                </output>
              </label>
              <input
                aria-label="Face offset"
                type="range"
                min={-150}
                max={150}
                step={10}
                value={offset}
                onChange={(e) => onOffset(Number(e.target.value))}
                className="mt-2 w-full accent-sage"
              />
              <p className="mt-1 text-xs text-muted">
                Positive leads the face; negative delays it. Zero is the measured audio timeline.
              </p>
              <button
                className="mt-2 text-xs font-bold text-sage underline"
                onClick={() => onOffset(0)}
              >
                Reset offset
              </button>
            </div>
            <div>
              <label className="text-xs font-bold">
                Slow-motion review{' '}
                <select
                  aria-label="Playback speed"
                  className="ml-2 rounded border border-line bg-cream p-1"
                  value={rate}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setRate(n);
                    if (audio) audio.playbackRate = n;
                  }}
                >
                  {[0.75, 1, 1.25].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-muted">
                Judge voice texture at 1×. Other speeds can introduce browser processing artifacts.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={button} onClick={() => onFlag('Shimmer')}>
                  Flag shimmer
                </button>
                <button className={button} onClick={() => onFlag('Timing')}>
                  Flag timing
                </button>
                <button className={button} onClick={() => onFlag('Feels right')}>
                  Feels right
                </button>
              </div>
            </div>
          </div>
        </details>
        {(player.error || mismatch) && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {player.error || 'Audio duration does not match its timeline; playback is blocked.'}
          </p>
        )}
        <audio
          ref={setAudio}
          src={momentAudioSource(take.audio)}
          preload="auto"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration * 1000)}
          onPlaying={() => {
            if (clickedAt.current) setStartMs(performance.now() - clickedAt.current);
          }}
          onPlay={(e) => pauseOtherAudio(e.currentTarget)}
        />
      </div>
    </section>
  );
});

const VoiceCheck = memo(function VoiceCheck({ voice }: { voice: Voice }) {
  const refs = comparisons[voice];
  const [kind, setKind] = useState<'native' | 'stretched' | 'lossless'>('native');
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  useEffect(() => () => audio?.pause(), [audio]);
  return (
    <details className="mt-5 rounded-3xl border border-line bg-paper p-5" id="voice-check">
      <summary className="cursor-pointer text-sm font-extrabold">
        Hear the texture change · same-source comparison
      </summary>
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-muted">
        The same synthesized take, with and without the old tempo-processing stage. The new library
        uses native speed, not post-synthesis stretching. This isolates a possible source of
        shimmer; it does not prove that every synthesis artifact is gone. Listen at normal speed
        with the same headphones.
      </p>
      <div
        className="mt-4 flex flex-wrap gap-2"
        role="group"
        aria-label="Voice processing comparison"
      >
        {(['native', 'stretched', 'lossless'] as const).map((k) => (
          <button
            key={k}
            className={`${button} ${kind === k ? '!bg-sage !text-white' : ''}`}
            aria-pressed={kind === k}
            onClick={() => {
              audio?.pause();
              setKind(k);
            }}
          >
            {k === 'native'
              ? 'New · native speed'
              : k === 'stretched'
                ? 'Old processing · 0.95×'
                : 'Native · lossless WAV'}
          </button>
        ))}
      </div>
      <audio
        key={`${voice}-${kind}`}
        ref={setAudio}
        controls
        preload="metadata"
        src={momentAudioSource(refs[kind])}
        className="mt-4 w-full max-w-lg"
        onPlay={(e) => pauseOtherAudio(e.currentTarget)}
      />
      <p className="mt-2 text-xs text-muted">
        Comparison only: the face above belongs to its selected moment, not this sample. Lossless
        WAV helps separate codec texture from the source voice.
      </p>
    </details>
  );
});

export default function MomentsLab() {
  const [id, setId] = useState('win');
  const [voice, setVoice] = useState<Voice>('M5');
  const [category, setCategory] = useState('All moments');
  const [query, setQuery] = useState('');
  const [reaction, setReaction] = useState('all');
  const [offset, setOffset] = useState(0);
  const [notes, setNotes] = useState<Review[]>([]);
  const scene = momentData.find((s) => s.id === id)!;
  const filtered = useMemo(
    () =>
      momentData.filter(
        (s) =>
          (category === 'All moments' || s.category === category) &&
          (reaction === 'all' || s.delivery.phrase_expressions.includes(reaction)) &&
          `${s.title} ${s.user} ${s.body} ${s.note}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [category, query, reaction],
  );
  function choose(next: string) {
    if (next !== id) {
      pauseOtherAudio();
      setId(next);
      if (window.matchMedia('(max-width: 1023px)').matches)
        document
          .getElementById('moment-stage')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  function next() {
    const list = filtered.length ? filtered : momentData;
    const index = list.findIndex((s) => s.id === id);
    choose(list[(index + 1) % list.length].id);
  }
  function exportNotes() {
    const blob = new Blob([JSON.stringify({ library: 'dove-moments-v2', notes }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dove-moment-notes.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <main className="min-h-screen bg-cream px-4 py-6 text-ink sm:px-8 sm:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-end justify-between gap-5 border-b border-line pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">
              Dove / character study 02
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
              60 moments.
              <br />
              <span className="text-sage">Still unmistakably Dove.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              More life in the reactions. Less processing in the voice. A calmer, tighter connection
              between what you hear and what you see.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-paper px-4 py-3 text-xs leading-relaxed">
            <strong className="block text-sage">60 written moments · 120 takes</strong>10
            territories · all 16 expressions
            <br />
            Speaking rehearsal, not live AI.
          </div>
        </header>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2" role="group" aria-label="Moment voice">
            {(['M5', 'F5'] as const).map((v) => (
              <button
                key={v}
                className={`${button} ${voice === v ? '!border-sage !bg-sage !text-white' : ''}`}
                aria-pressed={voice === v}
                onClick={() => {
                  if (v !== voice) {
                    pauseOtherAudio();
                    setVoice(v);
                  }
                }}
                data-testid={`moment-voice-${v}`}
              >
                {v === 'M5' ? 'M5 · male' : 'F5 · female'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-sage">
            <span className="rounded-full bg-sage-pale px-3 py-1.5">
              Native speed · no pitch warp
            </span>
            <span className="rounded-full bg-sage-pale px-3 py-1.5">
              Audio-clock face · up to 60 fps
            </span>
          </div>
        </div>
        <a
          href="#moment-library"
          className="mt-4 inline-block text-sm font-bold text-sage underline lg:hidden"
        >
          Browse all 60 moments ↓
        </a>
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside
            id="moment-library"
            className="order-2 rounded-3xl border border-line bg-paper p-4 lg:order-1"
          >
            <label
              htmlFor="moment-search"
              className="text-xs font-bold uppercase tracking-widest text-muted"
            >
              Find a moment
            </label>
            <input
              id="moment-search"
              type="search"
              placeholder="Try grief, a joke, a setback…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="mt-2 w-full rounded-xl border border-line bg-cream p-3 text-sm"
            />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="min-w-0 text-xs font-semibold text-muted">
                Territory
                <select
                  aria-label="Territory"
                  className="mt-1 block w-full rounded-lg border border-line bg-paper p-2 text-xs"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-xs font-semibold text-muted">
                Reaction
                <select
                  aria-label="Reaction"
                  className="mt-1 block w-full rounded-lg border border-line bg-paper p-2 text-xs"
                  value={reaction}
                  onChange={(e) => setReaction(e.target.value)}
                >
                  <option value="all">All reactions</option>
                  {EXPRESSION_IDS.map((e) => (
                    <option key={e} value={e}>
                      {EXPRESSION_DETAILS[e].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="mb-2 mt-3 text-xs text-muted" data-testid="moment-count">
              {filtered.length} of 60 moments
            </p>
            <div
              className="grid max-h-[380px] gap-1 overflow-y-auto pr-1 lg:max-h-[650px]"
              aria-label="Moment library"
            >
              {filtered.map((s) => (
                <button
                  key={s.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${s.id === id ? 'border-sage bg-sage-pale' : 'border-transparent hover:bg-cream'}`}
                  aria-pressed={s.id === id}
                  onClick={() => choose(s.id)}
                  data-testid={`moment-${s.id}`}
                >
                  <span className="pt-0.5 text-xs font-bold text-muted">
                    {String(momentData.indexOf(s) + 1).padStart(2, '0')}
                  </span>
                  <span>
                    <strong className="block text-sm">{s.title}</strong>
                    <span className="mt-0.5 block text-xs text-muted">
                      {s.category} · {s.plan.expression}
                    </span>
                  </span>
                </button>
              ))}
              {!filtered.length && (
                <p className="p-4 text-sm text-muted">
                  No matches. Try another word or clear the filters.
                </p>
              )}
            </div>
            <button
              className="mt-3 text-xs font-bold text-sage underline"
              onClick={() => {
                setCategory('All moments');
                setQuery('');
                setReaction('all');
              }}
            >
              Clear filters
            </button>
          </aside>
          <div className="order-1 min-w-0 lg:order-2">
            <MomentPlayer
              key={`${id}-${voice}`}
              scene={scene}
              voice={voice}
              offset={offset}
              onOffset={setOffset}
              onNext={next}
              onFlag={(note) =>
                setNotes((n) => [...n, { scene: id, voice, note, offsetMs: offset }])
              }
            />
            <VoiceCheck key={voice} voice={voice} />
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                [
                  'No post-stretch',
                  'One continuous take per moment. Native rhythm, with only gentle gain and outer fades.',
                ],
                [
                  'Less visual drag',
                  'A small player subtree updates with the audio; the library is not redrawn every frame.',
                ],
                [
                  'Honest timing',
                  '22 takes use an audio-energy fallback. Their labels say so; they are not phoneme-accurate.',
                ],
              ].map(([title, text]) => (
                <article key={title} className="rounded-2xl border border-line bg-paper p-4">
                  <h3 className="text-xs font-extrabold">{title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
        <details className="mt-5 rounded-2xl border border-line bg-paper p-4">
          <summary className="cursor-pointer text-sm font-bold">
            Your listening notes · {notes.length}
          </summary>
          <p className="mt-3 text-xs text-muted">
            Notes stay in this page, not Dove's long-term memory. Export before closing. No notes
            are sent anywhere.
          </p>
          {notes.length > 0 && (
            <>
              <textarea
                aria-label="Listening notes"
                className="mt-3 w-full rounded-xl border border-line bg-cream p-3 font-mono text-xs"
                rows={5}
                readOnly
                value={notes
                  .map((n) => `${n.scene} / ${n.voice} / ${n.note} / offset ${n.offsetMs}ms`)
                  .join('\n')}
              />
              <div className="mt-2 flex gap-2">
                <button className={button} onClick={exportNotes}>
                  Export notes
                </button>
                <button className={button} onClick={() => setNotes([])}>
                  Clear notes
                </button>
              </div>
            </>
          )}
        </details>
        <footer className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-muted">
          <strong className="text-ink">A rehearsal, not a claim of perfection.</strong> Automated
          alignment and successful playback do not prove natural acting or perfect lip-sync. The
          library uses high-bitrate Opus with verified sample-origin round trips; a lossless
          reference is in the voice comparison. Media-start timing is a browser event measurement,
          not speaker-to-ear latency. Live conversational voice remains a separate integration.
        </footer>
      </div>
    </main>
  );
}
