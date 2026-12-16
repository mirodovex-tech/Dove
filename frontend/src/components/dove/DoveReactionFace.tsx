import { useEffect, useRef, useState } from 'react';
import { DoveFace, type DoveFaceProps } from './DoveFace';
import { NEUTRAL } from '@/lib/doveFaceState';
import { EXPRESSION_DRAWINGS } from '@/lib/doveExpressions';
import {
  reactionGeometry,
  sampleReaction,
  fullScreenReactionSize,
  reactionActing,
  type DoveReaction,
} from '@/lib/doveReactions';

interface Props extends DoveFaceProps {
  reaction?: DoveReaction;
  reactionPositionMs?: number;
  reactionDurationMs?: number;
  reducedMotion?: boolean;
}
/** Overlay is drawn in exactly the scene's face coordinates, not viewport percentages.
 * A common parent carries acting motion; accessories inherit expression tilt/scale.
 * No vendor writes, duplicate blink loop, synthetic visemes, DOM scraping or CSS animation. */
export function DoveReactionFace({
  reaction = 'none',
  reactionPositionMs = 0,
  reactionDurationMs = 6200,
  reducedMotion = false,
  ...props
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const update = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(q.matches);
    update();
    q.addEventListener('change', update);
    return () => q.removeEventListener('change', update);
  }, []);
  const reduced = reducedMotion || systemReduced;
  const a = sampleReaction(reaction, reactionPositionMs, reactionDurationMs, reduced);
  const basePose = {
    ...NEUTRAL,
    ...(props.performance?.face ??
      (props.mood && Object.hasOwn(EXPRESSION_DRAWINGS, props.mood)
        ? EXPRESSION_DRAWINGS[props.mood as keyof typeof EXPRESSION_DRAWINGS]
        : {})),
  };
  const acting = reactionActing(reaction, reactionPositionMs, reactionDurationMs, reduced);
  const pose = {
    ...basePose,
    left:
      (basePose.left +
        (reaction === 'knowing_wink'
          ? (Math.max(0.9, basePose.left) - basePose.left) * a.opacity
          : 0)) *
      (1 - acting.wink * 0.98),
    asym: basePose.asym + acting.brow,
    tilt: basePose.tilt + acting.tilt,
  };
  const faceSize =
    props.faceSize ?? (props.fullScreen ? fullScreenReactionSize(box.width, box.height) : 1.25);
  const actedPerformance = props.performance ? { ...props.performance, face: pose } : undefined;
  const geom = reactionGeometry(box.width, box.height, faceSize, pose.face, pose.tilt);
  const eye = Math.min(54, Math.max(40, pose.eye)),
    rim = eye + 7;
  const hatY = -eye - 53 - Math.max(0, pose.brow) * 0.4;
  const glasses = (
    <g data-prop="glasses" strokeWidth={4.2}>
      {[-62, 62].map((x) => (
        <rect
          key={x}
          x={x - rim}
          y={-rim * 0.91}
          width={rim * 2}
          height={rim * 1.82}
          rx={16}
          fill="none"
        />
      ))}
      <path
        d={`M${-62 + rim} -5 Q0 -15 ${62 - rim} -5 M${-62 - rim} -8 l-8 -4 M${62 + rim} -8 l8 -4`}
      />
      <path
        d={`M${-62 - rim + 10} ${-rim * 0.65} l14 -3`}
        stroke="#a8c8b8"
        opacity={a.glint * 0.85}
        strokeWidth={3}
      />
      <rect
        x={62 + rim - 15}
        y={-rim * 0.7}
        width={8}
        height={3}
        rx={1.5}
        fill="#a68242"
        stroke="none"
      />
    </g>
  );
  return (
    <div
      ref={root}
      data-testid="reaction-face"
      data-reaction={reaction}
      data-reaction-opacity={a.opacity.toFixed(3)}
      data-reaction-nod={a.nod.toFixed(3)}
      data-reaction-media-ms={reactionPositionMs.toFixed(1)}
      data-acting-wink={acting.wink.toFixed(3)}
      data-acting-brow={acting.brow.toFixed(3)}
      data-face-size={faceSize.toFixed(3)}
      style={{
        width: props.size ?? 96,
        height: props.size ?? 96,
        position: 'relative',
        overflow: 'hidden',
        background: props.backgroundColor ?? '#faf8f2',
        ...props.style,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `rotate(${a.nod}deg)`,
          transformOrigin: `${geom.x}px ${geom.y}px`,
        }}
        data-testid="shared-head-motion"
      >
        <DoveFace
          {...props}
          performance={actedPerformance}
          faceSize={faceSize}
          style={{
            ...props.style,
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            borderRadius: 0,
          }}
        />
        <svg
          aria-hidden="true"
          data-testid="reaction-overlay"
          viewBox={`0 0 ${box.width || 1} ${box.height || 1}`}
          width={box.width || 1}
          height={box.height || 1}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            overflow: 'visible',
            color: props.inkColor ?? '#193b30',
          }}
        >
          <g
            data-testid="accessory-anchor"
            transform={`translate(${geom.x} ${geom.y}) scale(${geom.scale}) rotate(${geom.tilt})`}
            opacity={a.opacity}
            fill="none"
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {(reaction === 'smart_glasses' || reaction === 'boss') && glasses}
            {reaction === 'boss' && (
              <g
                data-prop="tie"
                transform={`translate(${pose.mx} ${96 + pose.my + Math.max(63, pose.open * 1.5 + 35)})`}
              >
                <path d="M-52 22Q-40 4-15-4L0 12 15-4Q40 4 52 22" strokeWidth={3} fill="none" />
                <path d="m-8 0 8-4 8 4-5 8 5 18-8 7-8-7 5-18Z" fill="#b9c9b1" strokeWidth={3} />
                <path d="m-3 10 6 0" strokeWidth={2} />
              </g>
            )}
            {reaction === 'lightbulb' && (
              <g data-prop="lightbulb" transform={`translate(0 ${hatY - 27})`}>
                <circle r={26} fill="#ead49b" opacity={0.18 + a.glint * 0.12} stroke="none" />
                <path d="M-13-4a13 13 0 1 1 26 0c0 9-8 11-8 19H-5c0-8-8-10-8-19Z" fill="#ecd390" />
                <path d="M-6 21H6 M-4 26h8 M-3 3l3 5 3-5 M0 8v7" strokeWidth={2.8} />
                {[-60, 0, 60].map((angle) => (
                  <path
                    key={angle}
                    d="M0-30v-6"
                    transform={`rotate(${angle})`}
                    opacity={reduced ? 1 : Math.sin(Math.PI * a.progress)}
                    stroke="#ac8137"
                    strokeWidth={3}
                  />
                ))}
              </g>
            )}
            {reaction === 'detective' && (
              <g data-prop="detective-cap" transform={`translate(0 ${hatY})`}>
                <path d="M-64-2Q-58-45 0-37 58-45 64-2Z" fill="#cbd5c1" />
                <path d="M-72 0Q-38-14 0-4 38-14 72 0L61 10Q0 0-61 10Z" fill="#b9c8af" />
                <path
                  d="M0-37v30 M-28-34q-10 15-9 28 M28-34q10 15 9 28"
                  opacity={0.5}
                  strokeWidth={2.5}
                />
                <path
                  d="m-47-23 24 18 m-8-29 27 24 m14-25 24 25 m-78-5 91-10"
                  opacity={0.16}
                  strokeWidth={2}
                />
              </g>
            )}
            {reaction === 'confetti' && (
              <g data-prop="confetti">
                {Array.from({ length: 18 }, (_, i) => {
                  const angle = (i * Math.PI * 2) / 18;
                  const ideal =
                    110 +
                    (reduced ? 0 : Math.sin((Math.min(1, a.progress * 1.5) * Math.PI) / 2) * 45);
                  const r = Math.min(
                    ideal,
                    Math.max(45, (box.width / 2 - 20) / Math.max(0.01, geom.scale) - 20),
                  );
                  const x = Math.cos(angle) * r,
                    y =
                      -15 +
                      Math.sin(angle) * r * 0.85 +
                      (reduced ? 0 : a.progress * a.progress * 65);
                  return (
                    <rect
                      key={i}
                      x={x}
                      y={y}
                      width={i % 3 ? 4 : 6}
                      height={i % 3 ? 10 : 4}
                      rx={1}
                      transform={`rotate(${i * 47 + (reduced ? 0 : a.progress * 110)} ${x} ${y})`}
                      fill={i % 3 === 0 ? '#b68b43' : i % 3 === 1 ? '#769e84' : '#c6d7be'}
                      stroke="none"
                    />
                  );
                })}
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}
