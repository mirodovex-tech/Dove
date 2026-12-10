/**
 * Dove — vector rig.
 *
 * One character, rendered from paths instead of a sprite sheet, so it is sharp
 * at 40px in the dock and at 400px on a hero card.
 *
 * The rig is intentionally parameterised the way an animator's face rig is:
 *
 *   eyes   open | happy | closed | wink | half | wide    + pupil look (x, y)
 *   brows  neutral | up | down | angry | sad
 *   mouth  a phoneme set (AA, E, I, O, U, MBP, FV, L, WQ) plus expressions
 *          (rest, smile, grin, sad, yawn)
 *   arms   idle | up | out | chin
 *
 * Everything returns an SVG path string. No maths libraries, no canvas: this
 * has to run on a cheap Android phone without dropping frames.
 *
 * Palette is deliberately warm — cream and clay, not black and white.
 */

export const PAL = {
  fur: '#C98A57',
  furLight: '#E7B686',
  furDark: '#A56A3D',
  furDeeper: '#86512E',
  cream: '#F8E3C8',
  creamHi: '#FFF7EC',
  creamLo: '#E4C5A0',
  red: '#D8462A',
  redHi: '#EE6A44',
  redLo: '#A82F18',
  yellow: '#F5C63C',
  yellowLo: '#C9961A',
  ink: '#2E1F17',
  mouth: '#5A2A22',
  tongue: '#E8737A',
  tooth: '#FFFDF7',
  iris: '#4E8FD8',
  irisLo: '#2E5F9E',
  pupil: '#1E2438',
  blush: '#EE8B84',
  earIn: '#E8958F',
} as const;

const INK = PAL.ink;
const SW = 3.4;

export const VIEW_W = 196;
export const VIEW_H = 202;

export type EyeMode = 'open' | 'happy' | 'closed' | 'wink' | 'half' | 'wide';
export type BrowMode = 'neutral' | 'up' | 'down' | 'angry' | 'sad';
export type MouthShape =
  | 'rest' | 'smile' | 'grin' | 'sad' | 'yawn'
  | 'AA' | 'E' | 'I' | 'O' | 'U' | 'MBP' | 'FV' | 'L' | 'WQ';
export type ArmPose = 'idle' | 'up' | 'out' | 'chin';

/* ------------------------------------------------------------------ eyes */

let uid = 0;

function eyePath(cx: number, cy: number, mode: EyeMode, look: [number, number], ns: string): string {
  const rx = 13.5;
  const ry = 14;

  if (mode === 'happy' || mode === 'wink') {
    return `<path d="M ${cx - rx} ${cy + 3} Q ${cx} ${cy - ry} ${cx + rx} ${cy + 3}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`;
  }
  if (mode === 'closed') {
    return `<path d="M ${cx - rx} ${cy} Q ${cx} ${cy + ry * 0.85} ${cx + rx} ${cy}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`;
  }

  const ir = mode === 'wide' ? rx * 0.66 : rx * 0.6;
  const ix = cx + look[0] * rx * 0.3;
  const iy = cy + look[1] * ry * 0.3;
  const cid = `ec${ns}${Math.round(cx)}`;

  return [
    `<clipPath id="${cid}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#FFFFFF"/>`,
    `<g clip-path="url(#${cid})">`,
    `<circle cx="${ix}" cy="${iy}" r="${ir}" fill="${PAL.iris}"/>`,
    `<path d="M ${ix - ir} ${iy} a ${ir} ${ir} 0 0 0 ${ir * 2} 0 a ${ir} ${ir * 0.9} 0 0 1 ${-ir * 2} 0Z" fill="${PAL.irisLo}" opacity="0.5"/>`,
    `<circle cx="${ix}" cy="${iy}" r="${ir * 0.44}" fill="${PAL.pupil}"/>`,
    `<circle cx="${ix - ir * 0.32}" cy="${iy - ir * 0.38}" r="${ir * 0.28}" fill="#FFFFFF"/>`,
    `<circle cx="${ix + ir * 0.3}" cy="${iy + ir * 0.32}" r="${ir * 0.14}" fill="#FFFFFF" opacity="0.7"/>`,
    `</g>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${INK}" stroke-width="2.8"/>`,
    mode === 'half'
      ? `<path d="M ${cx - rx - 1.5} ${cy - ry * 0.1} A ${rx + 1.5} ${ry} 0 0 1 ${cx + rx + 1.5} ${cy - ry * 0.1} L ${cx + rx + 1.5} ${cy - ry - 4} L ${cx - rx - 1.5} ${cy - ry - 4} Z" fill="${PAL.fur}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
      : '',
  ].join('');
}

/* ----------------------------------------------------------------- brows */

function browPaths(mode: BrowMode, y = 44): string {
  const L = 45, li = 64, ri = 86, R = 105;
  let dl: string, dr: string;

  switch (mode) {
    case 'up':
      dl = `M ${L} ${y - 1} Q 54 ${y - 9} ${li} ${y - 4}`;
      dr = `M ${ri} ${y - 4} Q 96 ${y - 9} ${R} ${y - 1}`;
      break;
    case 'down':
      dl = `M ${L} ${y - 5} Q 54 ${y + 2} ${li} ${y + 3}`;
      dr = `M ${ri} ${y + 3} Q 96 ${y + 2} ${R} ${y - 5}`;
      break;
    case 'angry':
      dl = `M ${L} ${y - 7} Q 54 ${y - 1} ${li} ${y + 4}`;
      dr = `M ${ri} ${y + 4} Q 96 ${y - 1} ${R} ${y - 7}`;
      break;
    case 'sad':
      dl = `M ${L} ${y + 4} Q 54 ${y - 2} ${li} ${y - 7}`;
      dr = `M ${ri} ${y - 7} Q 96 ${y - 2} ${R} ${y + 4}`;
      break;
    default:
      dl = `M ${L} ${y} Q 54 ${y - 4} ${li} ${y - 1}`;
      dr = `M ${ri} ${y - 1} Q 96 ${y - 4} ${R} ${y}`;
  }

  return (
    `<path d="${dl}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>` +
    `<path d="${dr}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`
  );
}

/* ----------------------------------------------------------------- mouth */

function mouthPath(shape: MouthShape): string {
  const ox = 86, oy = 100;
  const M = PAL.mouth, T = PAL.tooth, TG = PAL.tongue;

  const filled = (d: string) =>
    `<path d="${d}" fill="${M}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`;
  const line = (d: string, w = 3) =>
    `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`;
  const teeth = (x: number, y: number, w: number, h: number, rx = 1.9) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${T}" stroke="${INK}" stroke-width="1.8"/>`;
  const split = (x: number, y1: number, y2: number) =>
    `<path d="M ${x} ${y1} L ${x} ${y2}" stroke="${INK}" stroke-width="1.4"/>`;

  switch (shape) {
    case 'rest':
      return line(`M ${ox - 11} ${oy - 2} Q ${ox} ${oy + 6} ${ox + 11} ${oy - 2}`) +
        teeth(ox - 5, oy + 0.4, 10, 7, 1.8) + split(ox, oy + 0.6, oy + 7.2);

    case 'smile':
      return line(`M ${ox - 15} ${oy - 4} Q ${ox} ${oy + 10} ${ox + 15} ${oy - 4}`, 3.2) +
        teeth(ox - 5.4, oy + 1, 10.8, 7.4) + split(ox, oy + 1.2, oy + 8.2);

    case 'grin':
      return filled(`M ${ox - 17} ${oy - 6} Q ${ox} ${oy + 17} ${ox + 17} ${oy - 6} Q ${ox} ${oy - 1} ${ox - 17} ${oy - 6} Z`) +
        `<rect x="${ox - 12.5}" y="${oy - 4.4}" width="25" height="6.2" rx="2" fill="${T}"/>` +
        `<path d="M ${ox} ${oy - 4.2} L ${ox} ${oy + 2}" stroke="${INK}" stroke-width="1.3"/>` +
        `<ellipse cx="${ox}" cy="${oy + 8.5}" rx="7.2" ry="3.8" fill="${TG}"/>`;

    case 'AA':
      return filled(`M ${ox - 12} ${oy - 4} Q ${ox - 15} ${oy + 18} ${ox} ${oy + 18} Q ${ox + 15} ${oy + 18} ${ox + 12} ${oy - 4} Q ${ox} ${oy + 2} ${ox - 12} ${oy - 4} Z`) +
        `<rect x="${ox - 9.5}" y="${oy - 2.4}" width="19" height="5.8" rx="1.8" fill="${T}"/>` +
        `<ellipse cx="${ox}" cy="${oy + 10}" rx="8.2" ry="4.8" fill="${TG}"/>`;

    case 'E':
      return filled(`M ${ox - 16} ${oy - 2} Q ${ox} ${oy + 12} ${ox + 16} ${oy - 2} Q ${ox} ${oy + 3} ${ox - 16} ${oy - 2} Z`) +
        `<rect x="${ox - 11}" y="${oy - 0.4}" width="22" height="6" rx="1.9" fill="${T}"/>` +
        `<path d="M ${ox - 5.5} ${oy} L ${ox - 5.5} ${oy + 5.4} M ${ox + 5.5} ${oy} L ${ox + 5.5} ${oy + 5.4}" stroke="${INK}" stroke-width="1.2"/>`;

    case 'I':
      return filled(`M ${ox - 12} ${oy - 1} Q ${ox} ${oy + 10} ${ox + 12} ${oy - 1} Q ${ox} ${oy + 2.6} ${ox - 12} ${oy - 1} Z`) +
        `<rect x="${ox - 9}" y="${oy + 0.4}" width="18" height="5.4" rx="1.8" fill="${T}"/>` +
        `<path d="M ${ox - 4.5} ${oy + 0.6} L ${ox - 4.5} ${oy + 5.6} M ${ox} ${oy + 0.6} L ${ox} ${oy + 5.6} M ${ox + 4.5} ${oy + 0.6} L ${ox + 4.5} ${oy + 5.6}" stroke="${INK}" stroke-width="1.1"/>`;

    case 'O':
      return filled(`M ${ox} ${oy - 3} Q ${ox - 10.5} ${oy - 3} ${ox - 10.5} ${oy + 7} Q ${ox - 10.5} ${oy + 17} ${ox} ${oy + 17} Q ${ox + 10.5} ${oy + 17} ${ox + 10.5} ${oy + 7} Q ${ox + 10.5} ${oy - 3} ${ox} ${oy - 3} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 11}" rx="5.8" ry="3.6" fill="${TG}"/>`;

    case 'U':
      return filled(`M ${ox} ${oy + 1} Q ${ox - 7} ${oy + 1} ${ox - 7} ${oy + 8} Q ${ox - 7} ${oy + 14.5} ${ox} ${oy + 14.5} Q ${ox + 7} ${oy + 14.5} ${ox + 7} ${oy + 8} Q ${ox + 7} ${oy + 1} ${ox} ${oy + 1} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 10}" rx="3.8" ry="2.6" fill="${TG}"/>`;

    case 'WQ':
      return filled(`M ${ox} ${oy + 0.6} Q ${ox - 8} ${oy + 1.6} ${ox - 8} ${oy + 8.5} Q ${ox - 8} ${oy + 14.5} ${ox} ${oy + 14.5} Q ${ox + 8} ${oy + 14.5} ${ox + 8} ${oy + 8.5} Q ${ox + 8} ${oy + 1.6} ${ox} ${oy + 0.6} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 10.4}" rx="4.4" ry="2.8" fill="${TG}"/>`;

    case 'MBP':
      return `<path d="M ${ox - 12} ${oy + 4} Q ${ox} ${oy - 3} ${ox + 12} ${oy + 4} Q ${ox} ${oy + 10} ${ox - 12} ${oy + 4} Z" fill="${M}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M ${ox - 9.5} ${oy + 4.2} Q ${ox} ${oy + 1.2} ${ox + 9.5} ${oy + 4.2}" fill="none" stroke="#7A3A30" stroke-width="1.3" opacity="0.65"/>`;

    case 'FV':
      return filled(`M ${ox - 11} ${oy + 1.5} Q ${ox} ${oy + 8} ${ox + 11} ${oy + 1.5} Q ${ox} ${oy + 5} ${ox - 11} ${oy + 1.5} Z`) +
        `<rect x="${ox - 8.2}" y="${oy - 3.4}" width="16.4" height="5.8" rx="1.5" fill="${T}" stroke="${INK}" stroke-width="1.5"/>` +
        `<path d="M ${ox} ${oy - 3.2} L ${ox} ${oy + 2}" stroke="${INK}" stroke-width="1.2"/>`;

    case 'L':
      return filled(`M ${ox - 12} ${oy - 2} Q ${ox} ${oy + 11} ${ox + 12} ${oy - 2} Q ${ox} ${oy + 2.6} ${ox - 12} ${oy - 2} Z`) +
        `<ellipse cx="${ox + 1}" cy="${oy + 3.4}" rx="5.2" ry="5.8" fill="${TG}"/>`;

    case 'sad':
      return line(`M ${ox - 11} ${oy + 7} Q ${ox} ${oy - 1} ${ox + 11} ${oy + 7}`);

    case 'yawn':
      return filled(`M ${ox - 15} ${oy - 4} Q ${ox - 19} ${oy + 20} ${ox} ${oy + 22} Q ${ox + 19} ${oy + 20} ${ox + 15} ${oy - 4} Q ${ox} ${oy + 3} ${ox - 15} ${oy - 4} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 13}" rx="9.2" ry="5.8" fill="${TG}"/>`;
  }
  return '';
}

/* ------------------------------------------------------------------ body */

function tailSvg(): string {
  const pts: Array<[number, number, number]> = [
    [116, 170, 21], [132, 160, 22], [146, 144, 22], [155, 124, 21],
    [160, 104, 19], [161, 84, 17], [158, 65, 15], [151, 49, 12],
    [139, 43, 9], [129, 38, 6],
  ];
  const bands = [
    PAL.furDeeper, PAL.fur, PAL.creamLo, PAL.fur,
    PAL.furDeeper, PAL.fur, PAL.creamLo, PAL.fur,
    PAL.furDeeper, PAL.furDeeper,
  ];

  const silhouette = pts
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
    .join('');

  const fills = [...pts]
    .reverse()
    .map(([x, y, r], i) => {
      const col = bands[bands.length - 1 - i];
      return `<circle cx="${x}" cy="${y}" r="${r - 1.8}" fill="${col}"/>`;
    })
    .join('');

  return (
    `<g>` +
    `<g fill="${INK}" stroke="${INK}" stroke-width="7" stroke-linejoin="round">${silhouette}</g>` +
    fills +
    `<path d="M 150 148 C 168 132 172 104 166 78 C 162 62 154 50 143 43" fill="none" stroke="${PAL.furLight}" stroke-width="5" opacity="0.45" stroke-linecap="round"/>` +
    `</g>`
  );
}

function feetSvg(): string {
  return (
    `<g stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round">` +
    `<path d="M 63 168 q -19 3 -19 13 q 0 9 13 9 h 15 q 9 0 9 -9 q 0 -10 -14 -13 Z" fill="${PAL.furDark}"/>` +
    `<path d="M 109 168 q -14 3 -14 13 q 0 9 9 9 h 15 q 13 0 13 -9 q 0 -10 -19 -13 Z" fill="${PAL.furDark}"/>` +
    `</g>` +
    `<g fill="${PAL.cream}" opacity="0.85">` +
    `<ellipse cx="64" cy="182" rx="9" ry="4.6"/><ellipse cx="108" cy="182" rx="9" ry="4.6"/>` +
    `</g>` +
    `<g fill="${INK}" opacity="0.35">` +
    `<circle cx="58" cy="181" r="1.5"/><circle cx="64" cy="180" r="1.5"/><circle cx="70" cy="181" r="1.5"/>` +
    `<circle cx="102" cy="181" r="1.5"/><circle cx="108" cy="180" r="1.5"/><circle cx="114" cy="181" r="1.5"/>` +
    `</g>`
  );
}

function torsoSvg(): string {
  return (
    `<g>` +
    `<path d="M 86 106 C 114 106 127 125 127 147 C 127 164 114 172 86 172 C 58 172 45 164 45 147 C 45 125 58 106 86 106 Z" fill="${PAL.red}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 86 110 C 106 110 118 125 119 143 C 119 152 113 158 102 161 C 109 147 107 126 86 110 Z" fill="${PAL.redHi}" opacity="0.5"/>` +
    `<path d="M 47 150 C 54 163 68 169 86 169 C 104 169 118 163 125 150 C 118 165 104 172 86 172 C 68 172 54 165 47 150 Z" fill="${PAL.redLo}" opacity="0.55"/>` +
    `<path d="M 62 107 C 67 114 75 118 86 118 C 97 118 105 114 110 107" fill="none" stroke="${PAL.yellow}" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M 62 107 C 67 114 75 118 86 118 C 97 118 105 114 110 107" fill="none" stroke="${PAL.yellowLo}" stroke-width="2.2" opacity="0.45"/>` +
    `</g>`
  );
}

function letterASvg(): string {
  return (
    `<g>` +
    `<path d="M 86 124 L 71 158 L 79 158 L 82.5 149 L 89.5 149 L 93 158 L 101 158 Z" fill="${PAL.yellow}"/>` +
    `<path d="M 80.6 142.5 L 91.4 142.5" stroke="${PAL.yellow}" stroke-width="4.4" stroke-linecap="round"/>` +
    `<path d="M 86 130.5 L 83.4 138 L 88.6 138 Z" fill="${PAL.red}"/>` +
    `<path d="M 86 124 L 71 158 L 79 158 L 82.5 149 L 89.5 149 L 93 158 L 101 158 Z" fill="none" stroke="${PAL.yellowLo}" stroke-width="1.3" stroke-linejoin="round"/>` +
    `</g>`
  );
}

function armSvg(side: 'left' | 'right', pose: ArmPose): string {
  const paths: Record<'left' | 'right', Record<ArmPose, string>> = {
    left: {
      idle: 'M 56 118 C 44 126 39 140 41 151',
      up: 'M 56 118 C 40 106 30 88 33 70',
      out: 'M 56 120 C 40 122 29 132 25 143',
      chin: 'M 56 118 C 44 111 40 100 45 89',
    },
    right: {
      idle: 'M 116 118 C 128 126 133 140 131 151',
      up: 'M 116 118 C 132 106 142 88 139 70',
      out: 'M 116 120 C 132 122 143 132 147 143',
      chin: 'M 116 118 C 128 111 132 100 127 89',
    },
  };

  const d = paths[side][pose];
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  const ex = nums[nums.length - 2];
  const ey = nums[nums.length - 1];

  return (
    `<path d="${d}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${PAL.cream}" stroke-width="13" stroke-linecap="round"/>` +
    `<circle cx="${ex}" cy="${ey}" r="9.4" fill="${PAL.cream}" stroke="${INK}" stroke-width="${SW}"/>` +
    `<circle cx="${ex - 2.6}" cy="${ey - 2.8}" r="2.6" fill="${PAL.creamHi}" opacity="0.9"/>`
  );
}

function headSvg(
  eyes: EyeMode,
  brows: BrowMode,
  mouth: MouthShape,
  look: [number, number],
  blush: boolean,
  happy: boolean,
  ns: string,
): string {
  const p: string[] = [];

  p.push(
    `<g>` +
    `<ellipse cx="38" cy="23" rx="19" ry="17.5" fill="${PAL.fur}" stroke="${INK}" stroke-width="${SW}"/>` +
    `<ellipse cx="38" cy="24" rx="10.4" ry="9.4" fill="${PAL.earIn}"/>` +
    `<ellipse cx="134" cy="23" rx="19" ry="17.5" fill="${PAL.fur}" stroke="${INK}" stroke-width="${SW}"/>` +
    `<ellipse cx="134" cy="24" rx="10.4" ry="9.4" fill="${PAL.earIn}"/>` +
    `</g>`,
  );

  p.push(
    `<path d="M 86 16 C 118 16 136 38 136 66 C 136 96 118 114 86 114 C 54 114 36 96 36 66 C 36 38 54 16 86 16 Z" fill="${PAL.fur}" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
  );

  p.push(
    `<path d="M 86 21 C 114 21 130 40 130 64 C 130 74 126 84 118 92 C 122 78 118 56 100 44 C 92 38 84 34 72 32 Z" fill="${PAL.furLight}" opacity="0.5"/>`,
  );

  p.push(
    `<ellipse cx="66" cy="92" rx="22" ry="18" fill="${PAL.cream}"/>` +
    `<ellipse cx="106" cy="92" rx="22" ry="18" fill="${PAL.cream}"/>` +
    `<ellipse cx="64" cy="88" rx="16" ry="12" fill="${PAL.creamHi}" opacity="0.85"/>`,
  );

  p.push(
    `<g fill="none" stroke="${PAL.furDark}" stroke-width="4.2" stroke-linecap="round" opacity="0.55">` +
    `<path d="M 41 76 q 11 -1 15 2"/><path d="M 131 76 q -11 -1 -15 2"/>` +
    `</g>`,
  );

  p.push(
    `<g fill="${PAL.furDark}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round">` +
    `<path d="M 50 28 C 52 10 70 3 84 10 C 74 15 66 22 64 31 Z"/>` +
    `<path d="M 68 21 C 75 6 93 1 104 8 C 92 13 86 20 84 30 Z"/>` +
    `<path d="M 88 19 C 97 8 110 11 114 20 C 105 20 98 25 94 32 Z"/>` +
    `</g>`,
  );

  p.push(browPaths(brows));

  if (happy) {
    p.push(eyePath(66, 62, 'happy', look, ns));
    p.push(eyePath(106, 62, 'happy', look, ns));
  } else {
    p.push(eyePath(66, 62, eyes, look, ns));
    p.push(eyePath(106, 62, eyes, look, ns));
  }

  p.push(
    `<path d="M 86 74 C 93 74 96 78 95 82 C 94 86 89 88 86 88 C 83 88 78 86 77 82 C 76 78 79 74 86 74 Z" fill="${INK}"/>` +
    `<ellipse cx="83" cy="78" rx="2.6" ry="1.6" fill="#6E4C3C" opacity="0.75"/>`,
  );

  if (blush) {
    p.push(
      `<ellipse cx="52" cy="90" rx="8.6" ry="5" fill="${PAL.blush}" opacity="0.34"/>` +
      `<ellipse cx="120" cy="90" rx="8.6" ry="5" fill="${PAL.blush}" opacity="0.34"/>`,
    );
  }

  p.push(mouthPath(mouth));
  return p.join('');
}

export type DoveRig = {
  eyes?: EyeMode;
  brows?: BrowMode;
  mouth?: MouthShape;
  look?: [number, number];
  arms?: [ArmPose, ArmPose];
  happy?: boolean;
  blush?: boolean;
};

/** The whole character as one SVG string. */
export function renderDove(rig: DoveRig = {}): string {
  const {
    eyes = 'open',
    brows = 'neutral',
    mouth = 'rest',
    look = [0, 0],
    arms = ['idle', 'idle'],
    happy = false,
    blush = true,
  } = rig;

  // Namespace every generated id: several Doves can share a page.
  uid = (uid + 1) % 100000;
  const ns = `d${uid}_`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" width="100%" height="100%">` +
    tailSvg() +
    torsoSvg() +
    feetSvg() +
    letterASvg() +
    armSvg('left', arms[0]) +
    armSvg('right', arms[1]) +
    headSvg(eyes, brows, mouth, look, blush, happy, ns) +
    `</svg>`
  );
}

/** Named expressions the app can ask for by mood. */
export const EXPRESSIONS: Record<string, DoveRig> = {
  neutral: { eyes: 'open', brows: 'neutral', mouth: 'rest' },
  happy: { eyes: 'happy', brows: 'up', mouth: 'smile', happy: true },
  grin: { eyes: 'open', brows: 'up', mouth: 'grin' },
  laugh: { eyes: 'happy', brows: 'up', mouth: 'grin', arms: ['up', 'up'], happy: true },
  curious: { eyes: 'wide', brows: 'up', mouth: 'O', look: [0.7, -0.3] },
  thinking: { eyes: 'half', brows: 'down', mouth: 'rest', arms: ['chin', 'idle'], look: [-0.8, -0.5] },
  concerned: { eyes: 'open', brows: 'sad', mouth: 'sad' },
  surprised: { eyes: 'wide', brows: 'up', mouth: 'AA', arms: ['out', 'out'] },
  sleepy: { eyes: 'closed', brows: 'neutral', mouth: 'rest' },
  wink: { eyes: 'wink', brows: 'up', mouth: 'smile', arms: ['idle', 'up'] },
  sad: { eyes: 'open', brows: 'sad', mouth: 'sad', look: [0, 0.7] },
  excited: { eyes: 'wide', brows: 'up', mouth: 'grin', arms: ['up', 'up'] },
};
