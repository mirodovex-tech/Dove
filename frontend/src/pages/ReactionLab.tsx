import { useEffect, useMemo, useRef, useState } from 'react';
import { DoveReactionFace } from '@/components/dove/DoveReactionFace';
import { momentAudioSource } from '@/lib/doveMomentAudio';
import { useDoveAudio } from '@/lib/useDoveAudio';
import {
  bindPlanToAlignedAudio,
  parseResponsePlan,
  type DoveResponsePlan,
} from '@/lib/dovePerformance';
import { LISTENING_FRAME } from '@/lib/doveSpeech';
import type { DoveReaction } from '@/lib/doveReactions';
import data from '@/data/doveMoments.json';
import '@/styles/dove-reactions.css';
const studies = [
  {
    reaction: 'smart_glasses',
    title: 'Smart glasses',
    scene: 'decision',
    line: 'Frames fit his eye geometry. A tiny nod acknowledges the thought; pupils and brows stay alive.',
    role: 'Careful analysis',
  },
  {
    reaction: 'lightbulb',
    title: 'The connection',
    scene: 'discovery',
    line: 'An anchored insight cue with a warm glow. It appears once, then leaves the face to do the talking.',
    role: 'A useful insight',
  },
  {
    reaction: 'detective',
    title: 'On the case',
    scene: 'thinking',
    line: 'A fitted cap follows his head. No hovering magnifier blocking an eye or covering speech.',
    role: 'Investigating uncertainty',
  },
  {
    reaction: 'confetti',
    title: 'An earned win',
    scene: 'first-sale',
    line: 'One small burst outside the facial features. A celebration, never a fake task-complete signal.',
    role: 'Reported or verified win',
  },
  {
    reaction: 'boss',
    title: 'Boss mode',
    scene: 'focus',
    line: 'Smart frames and a little tie, seated below the mouth’s maximum opening. Calm, not stern.',
    role: 'Crisp work planning',
  },
  {
    reaction: 'knowing_wink',
    title: 'Shared joke',
    scene: 'amused',
    line: 'One eye closes gently without freezing the other eye, brows or speech. A joke shared with you, never at your expense.',
    role: 'Occasional gentle banter',
  },
  {
    reaction: 'raised_brow',
    title: 'Knowing eyebrow',
    scene: 'tabs',
    line: 'A small asymmetrical brow lift punctuates a light aside. No extra props and no mouth override.',
    role: 'Light situational humour',
  },
  {
    reaction: 'playful_challenge',
    title: 'Challenge accepted',
    scene: 'pun',
    line: 'A subtle tilt and brow lift for low-stakes play. Suppressed during sensitive, serious or corrective turns.',
    role: 'Invited playful moments',
  },
] as const;
type Voice = 'M5' | 'F5';
export default function ReactionLab() {
  const [index, setIndex] = useState(0),
    [voice, setVoice] = useState<Voice>('M5'),
    [plan, setPlan] = useState<DoveResponsePlan | null>(null);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null),
    [error, setError] = useState(''),
    [reduced, setReduced] = useState(false),
    [showProps, setShowProps] = useState(true),
    [routing, setRouting] = useState(false),
    [speed, setSpeed] = useState(1),
    [readySource, setReadySource] = useState('');
  const request = useRef(0),
    current = studies[index],
    scene = data.find((s) => s.id === current.scene)!,
    take = scene.variants[voice];
  const timeline = useMemo(
    () =>
      bindPlanToAlignedAudio(parseResponsePlan(scene.plan), take.timeline, take.phrases, {
        transitionMs: 180,
      }),
    [scene, take],
  );
  const player = useDoveAudio(audio, timeline);
  useEffect(() => {
    if (!audio) return;
    const update = () => {
      if (audio.getAttribute('src') !== momentAudioSource(take.audio) || audio.readyState < 1)
        return;
      const d = audio.duration * 1000;
      if (!Number.isFinite(d) || Math.abs(d - timeline.durationMs) > 100) {
        setError('Recording duration mismatch. Playback disabled.');
        setReadySource('');
      } else setReadySource(`${scene.id}-${voice}`);
    };
    audio.addEventListener('loadedmetadata', update);
    update();
    return () => audio.removeEventListener('loadedmetadata', update);
  }, [audio, take.audio, timeline.durationMs, scene.id, voice]);

  useEffect(() => {
    const id = ++request.current,
      controller = new AbortController();
    setRouting(true);
    setPlan(null);
    setError('');
    // Synthetic model envelope goes through the SAME checked parser/turn-judgment/plan code as the AI.
    fetch('/__preview/reaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: scene.user,
        reply: {
          bubble_mood:
            scene.delivery.expression === 'celebrating'
              ? 'celebratory'
              : scene.delivery.mode === 'focused'
                ? 'focused'
                : 'encouraging',
          delivery: { ...scene.delivery, reaction: current.reaction },
          cards: [
            {
              type: 'dove_message',
              title: 'Dove',
              body: scene.body,
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: [],
        },
      }),
      signal: controller.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.error ?? 'Routing unavailable');
        return parseResponsePlan(body.plan);
      })
      .then((p) => {
        if (id === request.current) setPlan(p);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (id === request.current) setRouting(false);
      });
    return () => {
      controller.abort();
      audio?.pause();
    };
  }, [index, voice]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) player.interrupt();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, [player.interrupt]);
  const inactive = player.status === 'interrupted' || player.status === 'error';
  const reaction: DoveReaction =
    showProps && !inactive && plan ? (plan.reaction ?? 'none') : 'none';
  const active = player.status === 'playing';
  const mouth = player.frame.mouth.openness;
  const reactionTime =
    player.status === 'ready' || player.status === 'idle' ? 720 : player.positionMs;
  async function play() {
    if (!audio || !plan) return;
    document.querySelectorAll('audio').forEach((a) => {
      if (a !== audio) a.pause();
    });
    audio.playbackRate = speed;
    if (player.status === 'interrupted') player.seek(0);
    await player.play();
  }
  function choose(i: number) {
    audio?.pause();
    setPlan(null);
    setIndex(i);
  }
  return (
    <main className="reaction-lab">
      <header className="reaction-header">
        <a href="/reactions" className="reaction-logo">
          dove<span> / motion atelier</span>
        </a>
        <span className="reaction-preview-label">Working preview · not deployed</span>
      </header>
      <section className="reaction-intro">
        <p className="reaction-kicker">Eight reactions. One connected character.</p>
        <h1>
          He’s not wearing a sticker.
          <br />
          He’s still Dove.
        </h1>
        <p>
          Props follow the face. Speech drives the mouth. Reactions support the answer—not the other
          way round.
        </p>
      </section>
      <div className="reaction-workspace">
        <nav className="reaction-studies" aria-label="Reaction studies">
          {studies.map((s, i) => (
            <button key={s.reaction} aria-pressed={index === i} onClick={() => choose(i)}>
              <span>0{i + 1}</span>
              <strong>{s.title}</strong>
              <small>{s.role}</small>
            </button>
          ))}
        </nav>
        <section className="reaction-stage-panel" aria-labelledby="reaction-title">
          <div className="reaction-stage-heading">
            <div>
              <span className="reaction-kicker">Study 0{index + 1}</span>
              <h2 id="reaction-title">{current.title}</h2>
            </div>
            <span className="reaction-status" role="status">
              {routing
                ? 'Validating cue…'
                : player.status === 'ready' || player.status === 'idle'
                  ? 'Fitting pose · tap Play'
                  : player.status}
            </span>
          </div>
          <div className="reaction-stage" data-testid="reaction-stage">
            <DoveReactionFace
              reaction={reaction}
              reactionPositionMs={reactionTime}
              reactionDurationMs={timeline.durationMs}
              reducedMotion={reduced}
              performance={inactive ? LISTENING_FRAME : player.frame}
              size={600}
              faceSize={0.94}
              backgroundColor="#faf8f2"
              inkColor="#193b30"
              loadFonts={false}
              style={{ width: '100%', height: '100%', borderRadius: 0 }}
            />
            <span className="reaction-stage-note">
              {active
                ? 'Speaking from the actual recording'
                : inactive
                  ? 'Interrupted · mouth at rest'
                  : 'Face + prop share one coordinate system'}
            </span>
          </div>
          <div className="reaction-player">
            <div className="reaction-controls">
              <button
                className="reaction-primary"
                disabled={!plan || readySource !== `${scene.id}-${voice}` || active}
                onClick={() => void play()}
              >
                {player.status === 'paused'
                  ? 'Resume'
                  : player.status === 'ended' || player.status === 'interrupted'
                    ? 'Replay with speech'
                    : 'Play with speech'}
              </button>
              <button onClick={player.pause} disabled={!active}>
                Pause
              </button>
              <button onClick={player.interrupt}>Interrupt</button>
              <span className="reaction-timestamp" data-testid="reaction-clock">
                {(player.positionMs / 1000).toFixed(2)}s
              </span>
            </div>
            <input
              type="range"
              aria-label="Speech position"
              min={0}
              max={timeline.durationMs}
              value={Math.min(player.positionMs, timeline.durationMs)}
              onChange={(e) => player.seek(Number(e.target.value))}
            />
            <div className="reaction-options">
              <label>
                Voice{' '}
                <select
                  aria-label="Preview voice"
                  value={voice}
                  onChange={(e) => {
                    audio?.pause();
                    setVoice(e.target.value as Voice);
                  }}
                >
                  <option value="M5">Existing male take</option>
                  <option value="F5">Existing female take</option>
                </select>
              </label>
              <label>
                Speed{' '}
                <select
                  aria-label="Playback speed"
                  value={speed}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setSpeed(n);
                    if (audio) audio.playbackRate = n;
                  }}
                >
                  <option value={1}>1×</option>
                  <option value={0.75}>0.75×</option>
                  <option value={0.5}>0.5× review</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={reduced}
                  onChange={(e) => setReduced(e.target.checked)}
                />{' '}
                Reduced motion
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={showProps}
                  onChange={(e) => setShowProps(e.target.checked)}
                />{' '}
                Accessories
              </label>
            </div>
            {(error || player.error) && <p role="alert">{error || player.error}</p>}
            <audio
              key={`${scene.id}-${voice}`}
              ref={setAudio}
              src={momentAudioSource(take.audio)}
              preload="metadata"
            />
          </div>
        </section>
        <aside className="reaction-inspector">
          <div className="reaction-inspector-card">
            <span className="reaction-kicker">Acting direction</span>
            <h3>Attached. Not floating.</h3>
            <p>{current.line}</p>
            <ul>
              <li>Shared head transform</li>
              <li>Original blinking + expression</li>
              <li>Audio-clock mouth + cue</li>
              <li>Pause, seek and interruption safe</li>
            </ul>
          </div>
          <div className="reaction-inspector-card">
            <span className="reaction-kicker">AI → checked cue → face</span>
            <h3>{plan?.reaction ?? 'Checking…'}</h3>
            <pre>
              {JSON.stringify(
                {
                  delivery: { expression: scene.delivery.expression, reaction: current.reaction },
                  validatedReaction: plan?.reaction ?? null,
                  mediaTimeMs: Math.round(player.positionMs),
                  mouthOpen: Number(mouth.toFixed(2)),
                },
                null,
                2,
              )}
            </pre>
            <p>
              Routing uses the real backend envelope validator, turn-safety judgment and
              response-plan builder. Here, model outputs are synthetic; no live AI call is made.
            </p>
          </div>
        </aside>
      </div>
      <section className="reaction-script">
        <div>
          <span className="reaction-kicker">The rehearsal conversation</span>
          <p className="reaction-user">You: “{scene.user}”</p>
          <p className="reaction-spoken">{timeline.text}</p>
        </div>
        <div>
          <span className="reaction-kicker">Honest preview</span>
          <p>
            Previously recorded voice and its measured timeline.{' '}
            {take.alignmentMethods.includes('audio_energy_fallback')
              ? 'This take uses audio-energy mouth motion, not phoneme-accurate alignment.'
              : 'This take uses automated phoneme alignment, not hand-polished studio lip sync.'}{' '}
            The animation is deterministic against media time; it does not prove perceptual
            perfection.
          </p>
          <p>
            Nothing is being sent, scheduled or changed. Opening device speech still has no lip
            timing; this preview is about reply performances.
          </p>
        </div>
      </section>
      <footer className="reaction-footer">
        Preview build only · No production deployment · No provider requests · Pick a study, play
        it, then tell me what still feels off.
      </footer>
    </main>
  );
}
