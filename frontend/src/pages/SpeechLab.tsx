import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { EXPRESSION_DETAILS } from '@/lib/doveExpressions';
import { parseSpeechTimeline, type SpeechTimeline } from '@/lib/doveSpeech';
import { createSilentWav, TIMING_FIXTURE } from '@/lib/doveSpeechFixture';
import { useDoveAudio } from '@/lib/useDoveAudio';

const button =
  'rounded-xl border border-line bg-paper px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40';

export default function SpeechLab() {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [source, setSource] = useState('No audio loaded');
  const [kind, setKind] = useState<'none' | 'fixture' | 'recording'>('none');
  const [timeline, setTimeline] = useState<SpeechTimeline | null>(null);
  const [json, setJson] = useState(JSON.stringify(TIMING_FIXTURE, null, 2));
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [rate, setRate] = useState(1);
  const player = useDoveAudio(audio, timeline);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    if (audio) audio.playbackRate = rate;
  }, [audio, rate]);

  function loadFixture() {
    player.stop();
    setError(null);
    setWarnings([]);
    setDurationMs(0);
    setTimeline(parseSpeechTimeline(TIMING_FIXTURE).timeline);
    setJson(JSON.stringify(TIMING_FIXTURE, null, 2));
    setKind('fixture');
    setSource('Silent 7-second timing test');
    setUrl(URL.createObjectURL(createSilentWav()));
  }

  function applyJson(value = json) {
    try {
      const parsed = parseSpeechTimeline(JSON.parse(value));
      player.stop();
      setTimeline(parsed.timeline);
      setWarnings(parsed.warnings);
      setError(null);
    } catch (e) {
      // Invalid replacement must not leave the old mouth/audio running.
      player.stop();
      setTimeline(null);
      setWarnings([]);
      setError(e instanceof Error ? e.message : 'Invalid timeline.');
    }
  }

  const mismatch = Boolean(
    timeline &&
      durationMs &&
      Math.abs(durationMs - timeline.durationMs) > Math.max(250, durationMs * 0.02),
  );
  const canPlay = Boolean(url && timeline && durationMs > 0);
  const maximum = timeline ? Math.min(timeline.durationMs, durationMs || timeline.durationMs) : 0;

  return (
    <main className="min-h-screen bg-cream px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted">
              Dove · speech workshop
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">One voice. One clock.</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Audio drives the mouth and expression timeline. Pause, seek, change speed, or
              interrupt: the face follows playback, not a separate timer.
            </p>
          </div>
          <Link to="/expressions" className={`${button} self-start`}>
            Expression library ↗
          </Link>
        </header>

        <div className="mt-6 rounded-2xl border border-line bg-paper p-4 text-sm">
          <strong>Voice API not connected.</strong> Load the silent test to check the mechanics, or
          use a local recording and its matching aligned timing JSON. No audio is uploaded to a
          server.
        </div>

        <section className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-3xl border border-line bg-paper p-5">
            <div
              className="mx-auto aspect-square w-full max-w-[360px] overflow-hidden rounded-3xl"
              data-testid="speech-face"
            >
              <DoveFace
                size={360}
                style={{ width: '100%', height: '100%' }}
                mood={player.frame.expression}
                performance={player.frame}
              />
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold">
                {EXPRESSION_DETAILS[player.frame.expression].label}
              </h2>
              <span
                role="status"
                className="rounded-full border border-line px-3 py-1 text-xs font-bold"
                data-testid="playback-status"
              >
                {player.status === 'interrupted' ? 'listening · interrupted' : player.status}
              </span>
            </div>
            <p className="mt-3 min-h-12 text-sm">
              {timeline
                ? `“${timeline.text}”`
                : 'Ready to listen. Load a timing test or a recording to begin.'}
            </p>
            <audio
              key={url ?? 'empty'}
              ref={setAudio}
              src={url ?? undefined}
              preload="metadata"
              onError={() =>
                setError(
                  'Could not load this audio. Try a supported WAV, MP3, or other browser-playable file.',
                )
              }
              onLoadedMetadata={(event) => setDurationMs(event.currentTarget.duration * 1000)}
            />
            <label className="mt-5 block text-xs font-bold" htmlFor="speech-position">
              Audio position
            </label>
            <input
              id="speech-position"
              aria-label="Audio position"
              className="mt-2 w-full accent-sage"
              type="range"
              min={0}
              max={maximum || 1}
              step={10}
              disabled={!canPlay}
              value={Math.min(player.positionMs, maximum || 0)}
              onChange={(event) => player.seek(Number(event.target.value))}
            />
            <div className="mt-1 flex justify-between font-mono text-xs text-muted">
              <span data-testid="audio-position">{(player.positionMs / 1000).toFixed(2)} s</span>
              <span>{(maximum / 1000).toFixed(2)} s</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${button} !bg-ink !text-dove`}
                disabled={!canPlay}
                onClick={() => void player.play()}
              >
                Play / resume
              </button>
              <button type="button" className={button} disabled={!canPlay} onClick={player.pause}>
                Pause
              </button>
              <button type="button" className={button} disabled={!canPlay} onClick={player.stop}>
                Stop
              </button>
              <button
                type="button"
                className={button}
                disabled={!canPlay}
                onClick={player.interrupt}
              >
                Interrupt → listen
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <label>
                Playback speed{' '}
                <select
                  aria-label="Playback speed"
                  className="ml-2 rounded-lg border border-line bg-paper p-1"
                  value={rate}
                  onChange={(event) => setRate(Number(event.target.value))}
                >
                  {[0.75, 1, 1.25, 1.5].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
              <span className="font-mono" data-testid="viseme-status">
                {player.frame.viseme} · open {player.frame.mouth.openness.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-line bg-paper p-5">
            <h2 className="text-xl font-extrabold">Bring the voice later</h2>
            <p className="mt-2 text-sm text-muted">
              The test below is silent, with illustrative cues—not real speech alignment. Its comma
              gap is 1.30–1.60 s and full-stop gap is 2.50–3.20 s.
            </p>
            <button type="button" className={`${button} mt-4`} onClick={loadFixture}>
              Load silent timing test
            </button>
            <div className="mt-6 border-t border-line pt-5">
              <label className="block text-sm font-bold" htmlFor="speech-file">
                Or choose a local audio recording
              </label>
              <input
                id="speech-file"
                type="file"
                accept="audio/*"
                className="mt-2 block w-full text-xs"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 50 * 1024 * 1024) {
                    setError('Choose an audio file smaller than 50 MB.');
                    return;
                  }
                  player.stop();
                  setTimeline(null);
                  setDurationMs(0);
                  setWarnings([]);
                  setError(null);
                  setSource(file.name);
                  setKind('recording');
                  setUrl(URL.createObjectURL(file));
                }}
              />
              <p className="mt-3 break-all text-xs text-muted">Source: {source}</p>
              {kind === 'recording' && (
                <p className="mt-2 text-xs font-semibold">
                  Apply timing JSON for this exact recording. The sample timings do not match
                  arbitrary speech.
                </p>
              )}
            </div>
            <label className="mt-6 block text-sm font-bold" htmlFor="speech-json">
              Aligned timing JSON · milliseconds
            </label>
            <textarea
              id="speech-json"
              aria-label="Aligned timing JSON"
              className="mt-2 h-52 w-full resize-y rounded-xl border border-line bg-cream p-3 font-mono text-xs"
              spellCheck={false}
              maxLength={3_000_000}
              value={json}
              onChange={(event) => setJson(event.target.value)}
            />
            <button type="button" className={`${button} mt-3`} onClick={() => applyJson()}>
              Validate & apply timings
            </button>
            <label className="mt-4 block text-xs text-muted">
              Or import a timing JSON file
              <input
                aria-label="Import timing JSON"
                type="file"
                accept=".json,application/json"
                className="mt-2 block w-full"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 3_000_000) {
                    setError('Timing JSON must be smaller than 3 MB.');
                    return;
                  }
                  try {
                    const value = await file.text();
                    setJson(value);
                    applyJson(value);
                  } catch {
                    setError('Could not read that file.');
                  }
                }}
              />
            </label>
          </div>
        </section>

        {(error || player.error) && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-line bg-paper p-4 text-sm font-semibold"
          >
            {error ?? player.error}
          </div>
        )}
        {warnings.map((warning, index) => (
          <p key={index} className="mt-3 text-sm text-muted">
            {warning}
          </p>
        ))}
        {mismatch && (
          <p role="alert" className="mt-4 rounded-xl border border-line bg-paper p-4 text-sm">
            Audio duration ({(durationMs / 1000).toFixed(2)} s) and timeline (
            {((timeline?.durationMs ?? 0) / 1000).toFixed(2)} s) differ. Timing is not automatically
            stretched. Supply alignment for this exact audio.
          </p>
        )}

        <section className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-paper p-4">
            <h3 className="font-bold">Expression stays intact</h3>
            <p className="mt-2 text-muted">
              Eyes, brows, and head follow expression cues. The mouth independently forms closed
              lips, wide vowels, and rounded vowels.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-paper p-4">
            <h3 className="font-bold">Silence is real silence</h3>
            <p className="mt-2 text-muted">
              Gaps in aligned cues close the mouth. Pausing or buffering also closes it immediately;
              resuming uses the audio’s current position.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-paper p-4">
            <h3 className="font-bold">Ready for an adapter</h3>
            <p className="mt-2 text-muted">
              A future backend adapter maps the voice API’s timestamps to this format. Voice
              quality, alignment quality, and streaming still need real-provider testing.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
