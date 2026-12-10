/**
 * Dove — vector rig, v5.2.
 *
 * Black & white, one blue t-shirt with NXL on it, slim build.
 *
 * v5.1 rendered as a bobblehead: the body was slimmed but the head stayed
 * wide, so the ratio went the wrong way. This version sets the ratio
 * deliberately — head 80 wide, shoulders 56 wide — and lengthens the legs so
 * the character stands instead of perching on a stick.
 *
 * Geometry contract (do not drift these without re-checking the sheet):
 *   head   cx 86, spans y 16..106
 *   neck   y 104..112
 *   torso  y 110..162, x 58..114
 *   legs   y 158..190
 *   shoes  y 184..197
 *   tail   right side, base (114,182) arcing to (148, 68)
 */

export const PAL = {
  line: '#141414',
  white: '#FFFFFF',
  paper: '#F7F7F5',
  greyHi: '#E6E6E3',
  grey: '#CACAC6',
  greyMid: '#9C9C97',
  greyLo: '#63635F',
  ink: '#161616',

  /* the only colour in the character */
  blue: '#2F6BFF',
  blueHi: '#5C8BFF',
  blueLo: '#1B4BD1',
  blueDeep: '#12359B',

  iris: '#2F6BFF',
  irisLo: '#1B4BD1',
  pupil: '#141414',

  tooth: '#FFFFFF',
  mouth: '#2A2A2A',
  tongue: '#BDBDB8',
} as const;

const L = PAL.line;
const SW = 3.6;

export const VIEW_W = 178;
export const VIEW_H = 208;

export type EyeMode = 'open' | 'happy' | 'closed' | 'wink' | 'half' | 'wide';
export type BrowMode = 'neutral' | 'up' | 'down' | 'angry' | 'sad';
export type MouthShape =
  | 'rest' | 'smile' | 'grin' | 'sad' | 'yawn'
  | 'AA' | 'E' | 'I' | 'O' | 'U' | 'MBP' | 'FV' | 'L' | 'WQ';
export type ArmPose = 'idle' | 'up' | 'out' | 'chin';

let uid = 0;

/* ------------------------------------------------------------------ eyes */

function eyePath(cx: number, cy: number, mode: EyeMode, look: [number, number], ns: string): string {
  const rx = 12;
  const ry = 13;

  if (mode === 'happy' || mode === 'wink') {
    return `<path d="M ${cx - rx} ${cy + 3} Q ${cx} ${cy - ry} ${cx + rx} ${cy + 3}" fill="none" stroke="${L}" stroke-width="3.6" stroke-linecap="round"/>`;
  }
  if (mode === 'closed') {
    return `<path d="M ${cx - rx} ${cy} Q ${cx} ${cy + ry * 0.85} ${cx + rx} ${cy}" fill="none" stroke="${L}" stroke-width="3.6" stroke-linecap="round"/>`;
  }

  const ir = mode === 'wide' ? rx * 0.68 : rx * 0.6;
  const ix = cx + look[0] * rx * 0.3;
  const iy = cy + look[1] * ry * 0.3;
  const cid = `ec${ns}${Math.round(cx)}`;

  return [
    `<clipPath id="${cid}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${PAL.white}"/>`,
    `<g clip-path="url(#${cid})">`,
    `<circle cx="${ix}" cy="${iy}" r="${ir}" fill="${PAL.iris}"/>`,
    `<path d="M ${ix - ir} ${iy} a ${ir} ${ir} 0 0 0 ${ir * 2} 0 a ${ir} ${ir * 0.9} 0 0 1 ${-ir * 2} 0Z" fill="${PAL.irisLo}" opacity="0.45"/>`,
    `<circle cx="${ix}" cy="${iy}" r="${ir * 0.42}" fill="${PAL.pupil}"/>`,
    `<circle cx="${ix - ir * 0.33}" cy="${iy - ir * 0.38}" r="${ir * 0.27}" fill="${PAL.white}"/>`,
    `<circle cx="${ix + ir * 0.3}" cy="${iy + ir * 0.32}" r="${ir * 0.13}" fill="${PAL.white}" opacity="0.7"/>`,
    `</g>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${L}" stroke-width="2.8"/>`,
    mode === 'half'
      ? `<path d="M ${cx - rx - 1.5} ${cy - ry * 0.1} A ${rx + 1.5} ${ry} 0 0 1 ${cx + rx + 1.5} ${cy - ry * 0.1} L ${cx + rx + 1.5} ${cy - ry - 4} L ${cx - rx - 1.5} ${cy - ry - 4} Z" fill="${PAL.white}" stroke="${L}" stroke-width="2.6" stroke-linejoin="round"/>`
      : '',
  ].join('');
}

/* ----------------------------------------------------------------- brows */

function browPaths(mode: BrowMode, y = 42): string {
  const Lo = 54, li = 68, ri = 90, R = 104;
  let dl: string, dr: string;

  switch (mode) {
    case 'up':
      dl = `M ${Lo} ${y - 1} Q 60 ${y - 8} ${li} ${y - 4}`;
      dr = `M ${ri} ${y - 4} Q 98 ${y - 8} ${R} ${y - 1}`;
      break;
    case 'down':
      dl = `M ${Lo} ${y - 5} Q 60 ${y + 2} ${li} ${y + 3}`;
      dr = `M ${ri} ${y + 3} Q 98 ${y + 2} ${R} ${y - 5}`;
      break;
    case 'angry':
      dl = `M ${Lo} ${y - 7} Q 60 ${y - 1} ${li} ${y + 4}`;
      dr = `M ${ri} ${y + 4} Q 98 ${y - 1} ${R} ${y - 7}`;
      break;
    case 'sad':
      dl = `M ${Lo} ${y + 4} Q 60 ${y - 2} ${li} ${y - 7}`;
      dr = `M ${ri} ${y - 7} Q 98 ${y - 2} ${R} ${y + 4}`;
      break;
    default:
      dl = `M ${Lo} ${y - 1} Q 61 ${y - 5} ${li} ${y - 2}`;
      dr = `M ${ri} ${y - 2} Q 97 ${y - 5} ${R} ${y - 1}`;
  }

  return (
    `<path d="${dl}" fill="none" stroke="${L}" stroke-width="2.9" stroke-linecap="round"/>` +
    `<path d="${dr}" fill="none" stroke="${L}" stroke-width="2.9" stroke-linecap="round"/>`
  );
}

/* ----------------------------------------------------------------- mouth */

function mouthPath(shape: MouthShape): string {
  const ox = 86, oy = 92;
  const M = PAL.mouth, T = PAL.tooth, TG = PAL.tongue;

  const filled = (d: string) =>
    `<path d="${d}" fill="${M}" stroke="${L}" stroke-width="2.3" stroke-linejoin="round"/>`;
  const line = (d: string, w = 2.9) =>
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="${w}" stroke-linecap="round"/>`;
  const teeth = (x: number, y: number, w: number, h: number, rx = 1.6) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${T}" stroke="${L}" stroke-width="1.5"/>`;
  const split = (x: number, y1: number, y2: number) =>
    `<path d="M ${x} ${y1} L ${x} ${y2}" stroke="${L}" stroke-width="1.3"/>`;

  switch (shape) {
    case 'rest':
      return line(`M ${ox - 9} ${oy - 2} Q ${ox} ${oy + 4.4} ${ox + 9} ${oy - 2}`) +
        teeth(ox - 5.2, oy + 0.2, 10.4, 6.4, 1.4) + split(ox, oy + 0.4, oy + 6.6);

    case 'smile':
      return line(`M ${ox - 12.5} ${oy - 3.4} Q ${ox} ${oy + 8} ${ox + 12.5} ${oy - 3.4}`, 3.1) +
        teeth(ox - 5.6, oy + 0.6, 11.2, 6.8, 1.4) + split(ox, oy + 0.8, oy + 7.4);

    case 'grin':
      return filled(`M ${ox - 13.5} ${oy - 5} Q ${ox} ${oy + 14} ${ox + 13.5} ${oy - 5} Q ${ox} ${oy - 0.6} ${ox - 13.5} ${oy - 5} Z`) +
        `<rect x="${ox - 10}" y="${oy - 3.6}" width="20" height="5" rx="1.8" fill="${T}"/>` +
        `<path d="M ${ox} ${oy - 3.4} L ${ox} ${oy + 1.6}" stroke="${L}" stroke-width="1.2"/>` +
        `<ellipse cx="${ox}" cy="${oy + 6.6}" rx="5.8" ry="3" fill="${TG}"/>`;

    case 'AA':
      return filled(`M ${ox - 10} ${oy - 3.4} Q ${ox - 12.5} ${oy + 15} ${ox} ${oy + 15} Q ${ox + 12.5} ${oy + 15} ${ox + 10} ${oy - 3.4} Q ${ox} ${oy + 1.8} ${ox - 10} ${oy - 3.4} Z`) +
        `<rect x="${ox - 7.8}" y="${oy - 2}" width="15.6" height="4.8" rx="1.6" fill="${T}"/>` +
        `<ellipse cx="${ox}" cy="${oy + 8.2}" rx="6.6" ry="3.8" fill="${TG}"/>`;

    case 'E':
      return filled(`M ${ox - 13.5} ${oy - 1.8} Q ${ox} ${oy + 9.6} ${ox + 13.5} ${oy - 1.8} Q ${ox} ${oy + 2.2} ${ox - 13.5} ${oy - 1.8} Z`) +
        `<rect x="${ox - 9}" y="${oy - 0.4}" width="18" height="5" rx="1.7" fill="${T}"/>` +
        `<path d="M ${ox - 4.5} ${oy} L ${ox - 4.5} ${oy + 4.4} M ${ox + 4.5} ${oy} L ${ox + 4.5} ${oy + 4.4}" stroke="${L}" stroke-width="1.1"/>`;

    case 'I':
      return filled(`M ${ox - 10} ${oy - 0.8} Q ${ox} ${oy + 8} ${ox + 10} ${oy - 0.8} Q ${ox} ${oy + 2} ${ox - 10} ${oy - 0.8} Z`) +
        `<rect x="${ox - 7.4}" y="${oy + 0.4}" width="14.8" height="4.4" rx="1.6" fill="${T}"/>` +
        `<path d="M ${ox - 3.7} ${oy + 0.6} L ${ox - 3.7} ${oy + 4.6} M ${ox} ${oy + 0.6} L ${ox} ${oy + 4.6} M ${ox + 3.7} ${oy + 0.6} L ${ox + 3.7} ${oy + 4.6}" stroke="${L}" stroke-width="1"/>`;

    case 'O':
      return filled(`M ${ox} ${oy - 2.6} Q ${ox - 8.6} ${oy - 2.6} ${ox - 8.6} ${oy + 5.8} Q ${ox - 8.6} ${oy + 14.4} ${ox} ${oy + 14.4} Q ${ox + 8.6} ${oy + 14.4} ${ox + 8.6} ${oy + 5.8} Q ${ox + 8.6} ${oy - 2.6} ${ox} ${oy - 2.6} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 9.4}" rx="4.6" ry="2.8" fill="${TG}"/>`;

    case 'U':
      return filled(`M ${ox} ${oy + 0.8} Q ${ox - 5.8} ${oy + 0.8} ${ox - 5.8} ${oy + 6.8} Q ${ox - 5.8} ${oy + 12.4} ${ox} ${oy + 12.4} Q ${ox + 5.8} ${oy + 12.4} ${ox + 5.8} ${oy + 6.8} Q ${ox + 5.8} ${oy + 0.8} ${ox} ${oy + 0.8} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 8.4}" rx="3" ry="2.1" fill="${TG}"/>`;

    case 'WQ':
      return filled(`M ${ox} ${oy + 0.4} Q ${ox - 6.4} ${oy + 1.4} ${ox - 6.4} ${oy + 7.2} Q ${ox - 6.4} ${oy + 12.4} ${ox} ${oy + 12.4} Q ${ox + 6.4} ${oy + 12.4} ${ox + 6.4} ${oy + 7.2} Q ${ox + 6.4} ${oy + 1.4} ${ox} ${oy + 0.4} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 8.8}" rx="3.4" ry="2.3" fill="${TG}"/>`;

    case 'MBP':
      return `<path d="M ${ox - 10} ${oy + 3.4} Q ${ox} ${oy - 2.8} ${ox + 10} ${oy + 3.4} Q ${ox} ${oy + 8.6} ${ox - 10} ${oy + 3.4} Z" fill="${M}" stroke="${L}" stroke-width="2.1" stroke-linejoin="round"/>` +
        `<path d="M ${ox - 7.8} ${oy + 3.6} Q ${ox} ${oy + 1} ${ox + 7.8} ${oy + 3.6}" fill="none" stroke="${PAL.greyMid}" stroke-width="1.2" opacity="0.7"/>`;

    case 'FV':
      return filled(`M ${ox - 9} ${oy + 1.2} Q ${ox} ${oy + 6.8} ${ox + 9} ${oy + 1.2} Q ${ox} ${oy + 4} ${ox - 9} ${oy + 1.2} Z`) +
        `<rect x="${ox - 6.8}" y="${oy - 3}" width="13.6" height="4.8" rx="1.3" fill="${T}" stroke="${L}" stroke-width="1.3"/>` +
        `<path d="M ${ox} ${oy - 2.8} L ${ox} ${oy + 1.4}" stroke="${L}" stroke-width="1.1"/>`;

    case 'L':
      return filled(`M ${ox - 10} ${oy - 1.8} Q ${ox} ${oy + 9} ${ox + 10} ${oy - 1.8} Q ${ox} ${oy + 2.2} ${ox - 10} ${oy - 1.8} Z`) +
        `<ellipse cx="${ox + 1}" cy="${oy + 2.8}" rx="4.2" ry="4.6" fill="${TG}"/>`;

    case 'sad':
      return line(`M ${ox - 9} ${oy + 5.4} Q ${ox} ${oy - 1} ${ox + 9} ${oy + 5.4}`);

    case 'yawn':
      return filled(`M ${ox - 13} ${oy - 3.6} Q ${ox - 16} ${oy + 17} ${ox} ${oy + 19} Q ${ox + 16} ${oy + 17} ${ox + 13} ${oy - 3.6} Q ${ox} ${oy + 2.6} ${ox - 13} ${oy - 3.6} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 10.6}" rx="7.6" ry="4.8" fill="${TG}"/>`;
  }
  return '';
}

/* ------------------------------------------------------------------ body */

function tailSvg(): string {
  /**
   * Starts at the hip, sweeps out to the right and down before rising — so it
   * never climbs up beside the skull. Alternating greys carry the banding.
   */
  const pts: Array<[number, number, number]> = [
    [114, 182, 12], [121, 177, 14], [128, 171, 15], [135, 164, 15.5],
    [141, 155, 15.5], [146, 146, 15], [150, 136, 14], [153, 126, 13],
    [154, 115, 11.5], [152, 104, 10], [148, 94, 8.5], [143, 86, 7],
    [137, 80, 5.5],
  ];
  const bands = [
    PAL.greyMid, PAL.grey, PAL.paper, PAL.grey,
    PAL.greyMid, PAL.grey, PAL.paper, PAL.grey,
    PAL.greyMid, PAL.grey, PAL.paper, PAL.grey, PAL.greyMid,
  ];

  const silhouette = pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
  const fills = [...pts]
    .reverse()
    .map(([x, y, r], i) => {
      const col = bands[bands.length - 1 - i];
      return `<circle cx="${x}" cy="${y}" r="${r - 1.4}" fill="${col}"/>`;
    })
    .join('');

  return (
    `<g>` +
    `<g fill="${L}" stroke="${L}" stroke-width="5.4" stroke-linejoin="round">${silhouette}</g>` +
    fills +
    `</g>`
  );
}

function legsSvg(): string {
  /** Two tapered legs and proper shoes — v5.1 had peg legs with no feet. */
  const leg = (x: number, tx: number) =>
    `<path d="M ${x} 156 L ${tx} 184" stroke="${L}" stroke-width="13" stroke-linecap="round" fill="none"/>` +
    `<path d="M ${x} 156 L ${tx} 184" stroke="${PAL.paper}" stroke-width="9.6" stroke-linecap="round" fill="none"/>`;

  const shoe = (x: number, flip: number) => {
    const d =
      `M ${x} 184 C ${x + flip * 2} 182 ${x + flip * 14} 184 ${x + flip * 15} 190 ` +
      `C ${x + flip * 16} 196 ${x + flip * 8} 198 ${x + flip * 2} 198 ` +
      `L ${x - flip * 9} 198 C ${x - flip * 14} 198 ${x - flip * 14} 190 ${x - flip * 8} 186 Z`;
    return `<path d="${d}" fill="${PAL.grey}" stroke="${L}" stroke-width="3.4" stroke-linejoin="round"/>`;
  };

  return (
    `<g>` + leg(72, 69) + leg(100, 103) + `</g>` +
    shoe(69, -1) +
    shoe(103, 1) +
    `<g stroke="${L}" stroke-width="2.4" stroke-linecap="round" opacity="0.55">` +
    `<path d="M 63 194 L 74 194"/><path d="M 98 194 L 109 194"/>` +
    `</g>`
  );
}

function shirtSvg(): string {
  /**
   * Set-in sleeves and a defined collar. Shoulders 56 wide — half the head,
   * which is the ratio that stops it reading as a bobblehead.
   */
  return (
    `<g>` +
    `<path d="M 86 106 C 107 106 116 120 116 136 C 116 154 109 166 86 166 C 63 166 56 154 56 136 C 56 120 65 106 86 106 Z"`
    + ` fill="${PAL.blue}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 66 110 C 57 114 52 125 51 138 L 62 141 C 63 128 67 118 73 112 Z" fill="${PAL.blueLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 106 110 C 115 114 120 125 121 138 L 110 141 C 109 128 105 118 99 112 Z" fill="${PAL.blueLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 77 105 C 80 110 84 113 86 113 C 88 113 92 110 95 105" fill="none" stroke="${L}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M 76 105 C 79 111 84 114 86 114 C 88 114 93 111 96 105" fill="none" stroke="${PAL.blueHi}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M 60 146 C 67 158 75 163 86 163 C 97 163 105 158 112 148 C 105 160 97 166 86 166 C 73 166 64 158 60 146 Z" fill="${PAL.blueDeep}" opacity="0.4"/>` +
    `<path d="M 86 110 C 99 110 108 119 110 130 C 103 121 96 115 86 112 Z" fill="${PAL.blueHi}" opacity="0.5"/>` +
    `</g>`
  );
}

function nxlSvg(): string {
  /** NXL as strokes, not text: identical everywhere, no font loading. */
  const s = 3.4;
  return (
    `<g stroke="${PAL.white}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
    `<path d="M 70 126 L 70 141 M 70 126 L 79 141 M 79 126 L 79 141"/>` +
    `<path d="M 83 126 L 92 141 M 92 126 L 83 141"/>` +
    `<path d="M 96 126 L 96 141 L 105 141"/>` +
    `</g>`
  );
}

function armSvg(side: 'left' | 'right', pose: ArmPose): string {
  const paths: Record<'left' | 'right', Record<ArmPose, string>> = {
    left: {
      idle: 'M 64 116 C 55 124 50 136 51 148',
      up: 'M 64 116 C 51 105 42 88 44 70',
      out: 'M 64 118 C 50 120 40 129 36 140',
      chin: 'M 64 116 C 53 109 49 98 54 87',
    },
    right: {
      idle: 'M 108 116 C 117 124 122 136 121 148',
      up: 'M 108 116 C 121 105 130 88 128 70',
      out: 'M 108 118 C 122 120 132 129 136 140',
      chin: 'M 108 116 C 119 109 123 98 118 87',
    },
  };

  const d = paths[side][pose];
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  const ex = nums[nums.length - 2];
  const ey = nums[nums.length - 1];

  return (
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="14.5" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${PAL.paper}" stroke-width="10" stroke-linecap="round"/>` +
    `<circle cx="${ex}" cy="${ey}" r="7.6" fill="${PAL.paper}" stroke="${L}" stroke-width="3.2"/>` +
    `<circle cx="${ex - 2}" cy="${ey - 2.2}" r="2" fill="${PAL.white}"/>`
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

  /* ears — smaller, higher, tucked into the skull outline */
  p.push(
    `<g>` +
    `<ellipse cx="52" cy="24" rx="12.5" ry="13.5" fill="${PAL.greyHi}" stroke="${L}" stroke-width="${SW}"/>` +
    `<ellipse cx="52" cy="25" rx="5.4" ry="6.6" fill="${PAL.paper}" stroke="${PAL.greyMid}" stroke-width="1.8"/>` +
    `<ellipse cx="120" cy="24" rx="12.5" ry="13.5" fill="${PAL.greyHi}" stroke="${L}" stroke-width="${SW}"/>` +
    `<ellipse cx="120" cy="25" rx="5.4" ry="6.6" fill="${PAL.paper}" stroke="${PAL.greyMid}" stroke-width="1.8"/>` +
    `</g>`,
  );

  /* skull — 80 wide, 90 tall: narrower than the body is deep, never wider */
  p.push(
    `<path d="M 86 16 C 110 16 126 32 126 60 C 126 90 110 106 86 106 C 62 106 46 90 46 60 C 46 32 62 16 86 16 Z"`
    + ` fill="${PAL.white}" stroke="${L}" stroke-width="3.8" stroke-linejoin="round"/>`,
  );

  /* volume: shadow plane on the left, light plane top-right */
  p.push(
    `<path d="M 86 20 C 106 20 121 34 122 58 C 122 68 119 78 113 86 C 115 72 111 50 96 41 C 90 36 82 32 72 30 Z" fill="${PAL.paper}"/>`,
  );
  p.push(
    `<path d="M 50 50 C 50 74 62 94 78 102 C 62 98 48 82 47 61 Z" fill="${PAL.greyHi}" opacity="0.9"/>`,
  );

  /* muzzle: one shape with a soft top edge — no seam, no moustache */
  p.push(
    `<path d="M 86 68 C 100 68 112 74 112 84 C 112 94 100 100 86 100 C 72 100 60 94 60 84 C 60 74 72 68 86 68 Z" fill="${PAL.paper}"/>`,
  );

  /* fringe — black forelock, signature of the character */
  p.push(
    `<g fill="${L}" stroke="${L}" stroke-width="2.2" stroke-linejoin="round">` +
    `<path d="M 60 30 C 63 14 80 7 94 13 C 82 18 74 25 72 33 Z"/>` +
    `<path d="M 78 22 C 86 9 103 6 112 14 C 100 18 93 25 91 33 Z"/>` +
    `<path d="M 97 20 C 107 11 118 15 121 24 C 112 23 104 27 100 34 Z"/>` +
    `</g>`,
  );

  p.push(browPaths(brows));

  if (happy) {
    p.push(eyePath(70, 56, 'happy', look, ns));
    p.push(eyePath(102, 56, 'happy', look, ns));
  } else {
    p.push(eyePath(70, 56, eyes, look, ns));
    p.push(eyePath(102, 56, eyes, look, ns));
  }

  /* nose — small, black */
  p.push(
    `<path d="M 86 68 C 90.4 68 92.6 70.6 92.2 73.4 C 91.7 76.4 88.4 78 86 78 C 83.6 78 80.3 76.4 79.8 73.4 C 79.4 70.6 81.6 68 86 68 Z" fill="${L}"/>` +
    `<ellipse cx="84" cy="70.8" rx="1.9" ry="1.2" fill="${PAL.greyMid}" opacity="0.8"/>`,
  );

  /* blush: grey, reads as shading and keeps the palette pure */
  if (blush) {
    p.push(
      `<ellipse cx="60" cy="81" rx="6" ry="3.4" fill="${PAL.greyHi}" opacity="0.95"/>` +
      `<ellipse cx="112" cy="81" rx="6" ry="3.4" fill="${PAL.greyHi}" opacity="0.95"/>`,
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

  uid = (uid + 1) % 100000;
  const ns = `d${uid}_`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" width="100%" height="100%">` +
    tailSvg() +
    legsSvg() +
    shirtSvg() +
    nxlSvg() +
    armSvg('left', arms[0]) +
    armSvg('right', arms[1]) +
    headSvg(eyes, brows, mouth, look, blush, happy, ns) +
    `</svg>`
  );
}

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
