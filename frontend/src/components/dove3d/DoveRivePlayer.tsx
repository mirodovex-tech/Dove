/**
 * DoveRivePlayer — the real thing, finally.
 *
 * Loads `public/rive/dove_raccoon.riv` (published 2026-12-11, 47,916 bytes) and
 * drives `DoveRaccoon_SM` through its 9 inputs using the same DoveRiveRuntime
 * the unit tests cover — so the component adds no new logic, only a bridge
 * from `@rive-app/react-canvas` inputs to the runtime's `StateMachineLike`.
 *
 * Input write order is NOT incidental: `actionID` is set BEFORE `actionTrigger`
 * fires, because Rive samples the id at the instant the trigger is consumed.
 * That ordering is asserted in the runtime tests.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRive, useStateMachineInput } from '@rive-app/react-canvas';
import { DoveRiveRuntime, type StateMachineLike } from '../../rive/doveRiveRuntime';

const SRC = '/rive/dove_raccoon.riv';
const SM = 'DoveRaccoon_SM';

interface Props {
  movementId?: string;
  /** live intensity override — drives the Face & Eyes band (0-33/34-67/68-100) */
  intensity?: number;
  onReady?: (ready: boolean) => void;
  onPlay?: (id: string) => void;
}

export default function DoveRivePlayer({ movementId, intensity, onReady, onPlay }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const runtimeRef = useRef<DoveRiveRuntime | null>(null);

  const { rive, RiveComponent } = useRive({
    src: SRC,
    stateMachines: SM,
    autoplay: true,
    onLoadError: (e) => setError(String(e)),
  });

  const moodState = useStateMachineInput(rive, SM, 'moodState', 0);
  const intensityIn = useStateMachineInput(rive, SM, 'intensity', 50);
  const actionTrigger = useStateMachineInput(rive, SM, 'actionTrigger');
  const actionID = useStateMachineInput(rive, SM, 'actionID', 0);
  const isTalking = useStateMachineInput(rive, SM, 'isTalking', false);
  const lookX = useStateMachineInput(rive, SM, 'lookX', 0);
  const lookY = useStateMachineInput(rive, SM, 'lookY', 0);
  const postureVariant = useStateMachineInput(rive, SM, 'postureVariant', 1);
  const tailVariant = useStateMachineInput(rive, SM, 'tailVariant', 1);

  /** name -> the canvas input object, so `inputs(n)` is a lookup not a switch. */
  const table = useMemo(() => ({
    moodState, intensity: intensityIn, actionTrigger, actionID, isTalking,
    lookX, lookY, postureVariant, tailVariant,
  }), [moodState, intensityIn, actionTrigger, actionID, isTalking,
       lookX, lookY, postureVariant, tailVariant]);

  useEffect(() => {
    if (!rive || !moodState || !actionTrigger) return;

    const sm: StateMachineLike = {
      inputs: (name: string) => (table as Record<string, unknown>)[name],
    };

    const rt = new DoveRiveRuntime({
      onPlay: (m) => { setPlaying(m.movementId); onPlay?.(m.movementId); },
      onIdle: () => setPlaying(null),
    });
    rt.attach(sm);
    runtimeRef.current = rt;
    setReady(true);
    onReady?.(true);

    return () => { rt.attach(null); runtimeRef.current = null; setReady(false); };
  }, [rive, table, moodState, actionTrigger, onReady, onPlay]);

  // Play the selected movement.
  useEffect(() => {
    if (!movementId) return;
    const rt = runtimeRef.current;
    if (!rt || !ready) return;
    rt.play(movementId);
  }, [movementId, ready]);

  // Live intensity scrub.
  useEffect(() => {
    if (intensity === undefined || !intensityIn) return;
    intensityIn.value = intensity;
  }, [intensity, intensityIn]);

  if (error) {
    return (
      <div style={{ padding: 16, color: '#F87171', fontFamily: 'ui-monospace, monospace', fontSize: 13, lineHeight: 1.6 }}>
        Could not load <code>{SRC}</code>
        <br />
        <span style={{ color: '#8B949E' }}>{error}</span>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#0C0E11' }}>
      <RiveComponent style={{ width: '100%', height: '100%' }} />
      <div
        style={{
          position: 'absolute', left: 12, bottom: 10, padding: '4px 9px',
          borderRadius: 6, background: 'rgba(10,12,16,.85)',
          border: '1px solid rgba(120,130,145,.18)',
          color: playing ? '#7DD3A0' : '#7D8590',
          fontFamily: 'ui-monospace, monospace', fontSize: 11, letterSpacing: '.02em',
        }}
      >
        {error ? 'error' : playing ? `\u25b6 ${playing}` : ready ? 'idle \u00b7 machine live' : 'loading\u2026'}
      </div>
    </div>
  );
}
