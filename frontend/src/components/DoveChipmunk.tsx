import { useEffect, useMemo, useState } from 'react';
import { DOVE_SPRITES, type DovePose } from './doveSprites';

/**
 * Dove — the chipmunk.
 *
 * Two things live in this file:
 *   1. `DoveMotion`  — a controller that decides which pose Dove shows, based on
 *                      what the app is doing (speech, mood, drag, idle).
 *   2. `DoveChipmunk` — the sprite renderer used in place of the old orb.
 *
 * Rule the character never breaks: it OFFERS. It glides, points, asks, and
 * waits. It never navigates on the user's behalf.
 */

const TALK_FRAME_MS = 110;
const IDLE_SLEEP_MS = 90_000;

export type DoveMood =
  | 'encouraging'
  | 'focused'
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic';

/**
 * Pose for a given situation. Pure, so it can be unit-tested and shared with
 * the phone overlay later.
 */
export function poseFor(input: {
  mood?: DoveMood;
  speaking?: boolean;
  dragging?: boolean;
  idleMs?: number;
  /** toggled every TALK_FRAME_MS by the caller to animate the mouth */
  mouthOpen?: boolean;
  /** transient override that wins for its duration (wave, point, cheer…) */
  gesture?: DovePose | null;
}): DovePose {
  const {
    mood = 'encouraging',
    speaking = false,
    dragging = false,
    idleMs = 0,
    mouthOpen = false,
    gesture = null,
  } = input;

  if (gesture) return gesture;
  if (dragging) return 'shrug';
  if (speaking) return mouthOpen ? 'talk' : 'talk2';
  if (idleMs > IDLE_SLEEP_MS) return 'sleep';

  switch (mood) {
    case 'celebratory':
      return 'cheer';
    case 'inquisitive':
      return 'yes';
    case 'empathetic':
      return 'no';
    case 'focused':
      return 'think';
    case 'encouraging':
    default:
      return 'idle';
  }
}

/** Which gesture a line should get. Keeps copy and body language in sync. */
export function gestureForLine(line: {
  isQuestion?: boolean;
  opensTab?: boolean;
  celebrates?: boolean;
  apologises?: boolean;
}): DovePose {
  if (line.celebrates) return 'cheer';
  if (line.opensTab) return 'point';
  if (line.isQuestion) return 'yes';
  if (line.apologises) return 'shrug';
  return 'idle';
}

type Size = 'sm' | 'md' | 'lg';

const PIXEL_SIZE: Record<Size, number> = {
  sm: 48,
  md: 76,
  lg: 112,
};

/**
 * Sprite renderer. Replaces the old rotating-letter orb; the surrounding
 * `DoveBubble3D` wrapper keeps its drag / chat / dock behaviour untouched.
 */
export function DoveChipmunk({
  size = 'md',
  mood = 'encouraging',
  speaking = false,
  dragging = false,
  gesture = null,
  idleMs = 0,
  onClick,
  label,
  className,
}: {
  size?: Size;
  mood?: DoveMood;
  speaking?: boolean;
  dragging?: boolean;
  gesture?: DovePose | null;
  idleMs?: number;
  onClick?: () => void;
  label?: string;
  className?: string;
}) {
  const [mouthOpen, setMouthOpen] = useState(false);

  // Mouth animation only runs while audio is actually playing.
  useEffect(() => {
    if (!speaking) {
      setMouthOpen(false);
      return;
    }
    const id = window.setInterval(
      () => setMouthOpen((v) => !v),
      TALK_FRAME_MS,
    );
    return () => window.clearInterval(id);
  }, [speaking]);

  const pose = useMemo(
    () => poseFor({ mood, speaking, dragging, idleMs, mouthOpen, gesture }),
    [mood, speaking, dragging, idleMs, mouthOpen, gesture],
  );

  const px = PIXEL_SIZE[size];

  const sprite = (
    <span
      className={[
        'dove-chipmunk relative inline-flex select-none items-end justify-center',
        dragging ? 'scale-105' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        width: px,
        height: Math.round(px * (48 / 40)),
        imageRendering: 'pixelated',
      }}
    >
      <img
        src={`data:image/png;base64,${DOVE_SPRITES[pose]}`}
        alt=""
        aria-hidden
        draggable={false}
        className="dove-chipmunk__img pointer-events-none"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          objectPosition: 'bottom center',
          imageRendering: 'pixelated',
          transformOrigin: 'bottom center',
        }}
      />
    </span>
  );

  if (!onClick) {
    return (
      <span aria-hidden={!label} aria-label={label} role={label ? 'img' : undefined}>
        {sprite}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? 'Talk to Dove'}
      className="group relative inline-flex items-center justify-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507]"
    >
      {sprite}
    </button>
  );
}

/**
 * Small blinking accessory used next to the sprite: the `sleep` Zs and the
 * `cheer` sparkles. Kept separate so the sprite itself stays a plain <img>.
 */
export function DoveAccent({ pose }: { pose: DovePose }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (pose !== 'sleep' && pose !== 'cheer' && pose !== 'love') {
      setVisible(true);
      return;
    }
    const id = window.setInterval(() => setVisible((v) => !v), 1400);
    return () => window.clearInterval(id);
  }, [pose]);

  if (pose === 'sleep') {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute -right-1 -top-1 text-[11px] font-semibold text-white/70 transition-opacity"
        style={{ opacity: visible ? 1 : 0.15 }}
      >
        z z
      </span>
    );
  }

  if (pose === 'love') {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute -right-1 -top-1 text-[11px] transition-opacity"
        style={{ opacity: visible ? 1 : 0.2 }}
      >
        ♥
      </span>
    );
  }

  if (pose === 'cheer') {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute -right-2 -top-1 text-[12px] transition-opacity"
        style={{ opacity: visible ? 1 : 0.2 }}
      >
        ✦
      </span>
    );
  }

  return null;
}
