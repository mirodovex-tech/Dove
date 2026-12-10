/**
 * Dove — vector rig, v6.
 *
 * The character is now the hooded raccoon from the reference: a grey-brown
 * hood, a cream face, and the dark eye mask that carries the whole identity.
 * It wears a red hoodie with NXL across the chest.
 *
 * Two deliberate departures from the reference:
 *   1. Smooth curves, not squares — the reference is pixel art, the brief was
 *      "less pixel".
 *   2. An actual figure. The reference is a head and shoulders with no body;
 *      this is a proportioned standing character with hips, legs and shoes,
 *      because the rig is going to walk around a phone screen.
 *
 * Geometry contract (keep in sync if you move things):
 *   hood peak  y 18
 *   face       x 50..122, y 40..136
 *   mask       y 74..108
 *   hoodie     y 134..196, collar 136, hem 194
 *   legs       y 188..224
 *   shoes      y 220..238
 */

export const PAL = {
  /* fur */
  fur: '#A18B75',
  furHi: '#BBA894',
  furLo: '#836F5C',
  furDeep: '#6A5847',

  /* face */
  cream: '#E9C994',
  creamHi: '#F6E2BC',
  creamLo: '#D3AF7C',

  /* mask + features */
  mask: '#5E3718',
  maskHi: '#744524',
  nose: '#41250F',

  /* the hoodie — the only saturated colour in the character */
  red: '#D8352C',
  redHi: '#F05A45',
  redLo: '#A51F1C',
  redDeep: '#7E1614',

  /* eyes */
  iris: '#2F6BFF',
  irisLo: '#1B4BD1',
  pupil: '#101418',
  eyeWhite: '#FFFFFF',

  line: '#3A2413',
  tooth: '#FFFDF8',
  mouth: '#4A2814',
  tongue: '#C96A62',
  blush: '#C79B72',
} as const;

const L = PAL.line;
const SW = 3.2;

export const VIEW_W = 210;
export const VIEW_H = 272;

export type EyeMode = 'open' | 'happy' | 'closed' | 'wink' | 'half' | 'wide';
export type BrowMode = 'neutral' | 'up' | 'down' | 'angry' | 'sad';
export type MouthShape =
  | 'rest' | 'smile' | 'grin' | 'sad' | 'yawn'
  | 'AA' | 'E' | 'I' | 'O' | 'U' | 'MBP' | 'FV' | 'L' | 'WQ';
export type ArmPose = 'idle' | 'up' | 'out' | 'chin';

let uid = 0;

/* ------------------------------------------------------------------ eyes */

/**
 * The mask does the character work; the eyes sit inside it. Because the mask
 * is dark, the whites read very strongly at small sizes — which is exactly
 * what makes a mascot legible in a 44px dock.
 */
function eyePath(cx: number, cy: number, mode: EyeMode, look: [number, number], ns: string): string {
  const rx = 15;
  const ry = 16;

  if (mode === 'happy' || mode === 'wink') {
    return `<path d="M ${cx - rx} ${cy + 3} Q ${cx} ${cy - ry} ${cx + rx} ${cy + 3}" fill="none" stroke="${PAL.eyeWhite}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (mode === 'closed') {
    return `<path d="M ${cx - rx} ${cy} Q ${cx} ${cy + ry * 0.85} ${cx + rx} ${cy}" fill="none" stroke="${PAL.eyeWhite}" stroke-width="4" stroke-linecap="round"/>`;
  }

  const ir = mode === 'wide' ? rx * 0.72 : rx * 0.62;
  const ix = cx + look[0] * rx * 0.28;
  const iy = cy + look[1] * ry * 0.28;
  const cid = `ec${ns}${Math.round(cx)}`;

  return [
    `<clipPath id="${cid}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${PAL.eyeWhite}"/>`,
    `<g clip-path="url(#${cid})">`,
    `<circle cx="${ix}" cy="${iy}" r="${ir}" fill="${PAL.iris}"/>`,
    `<path d="M ${ix - ir} ${iy} a ${ir} ${ir} 0 0 0 ${ir * 2} 0 a ${ir} ${ir * 0.9} 0 0 1 ${-ir * 2} 0Z" fill="${PAL.irisLo}" opacity="0.45"/>`,
    `<circle cx="${ix}" cy="${iy}" r="${ir * 0.42}" fill="${PAL.pupil}"/>`,
    `<circle cx="${ix - ir * 0.34}" cy="${iy - ir * 0.4}" r="${ir * 0.29}" fill="${PAL.eyeWhite}"/>`,
    `<circle cx="${ix + ir * 0.3}" cy="${iy + ir * 0.34}" r="${ir * 0.14}" fill="${PAL.eyeWhite}" opacity="0.7"/>`,
    `</g>`,
    mode === 'half'
      ? `<path d="M ${cx - rx - 2} ${cy - ry * 0.12} A ${rx + 2} ${ry} 0 0 1 ${cx + rx + 2} ${cy - ry * 0.12} L ${cx + rx + 2} ${cy - ry - 5} L ${cx - rx - 2} ${cy - ry - 5} Z" fill="${PAL.mask}" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`
      : '',
  ].join('');
}

/* ----------------------------------------------------------------- brows */

/**
 * Raccoon brows live ON the mask, so they are drawn light, not dark. Dark
 * strokes on a dark mask are invisible — that is the trap in this design.
 */
function browPaths(mode: BrowMode, y = 84): string {
  /**
   * Brows sit inside the mask, so they are cream. They are heavier than a
   * hairline and they curve UP by default — a flat or falling brow on a round
   * face reads as worried, which v6.2 proved.
   */
  const Lo = 62, li = 82, ri = 118, R = 138;
  let dl: string, dr: string;

  switch (mode) {
    case 'up':
      dl = `M ${Lo} ${y - 2} Q 72 ${y - 11} ${li} ${y - 6}`;
      dr = `M ${ri} ${y - 6} Q 128 ${y - 11} ${R} ${y - 2}`;
      break;
    case 'down':
      dl = `M ${Lo} ${y + 1} Q 72 ${y} ${li} ${y + 3}`;
      dr = `M ${ri} ${y + 3} Q 128 ${y} ${R} ${y + 1}`;
      break;
    case 'angry':
      dl = `M ${Lo} ${y - 6} Q 72 ${y} ${li} ${y + 5}`;
      dr = `M ${ri} ${y + 5} Q 128 ${y} ${R} ${y - 6}`;
      break;
    case 'sad':
      dl = `M ${Lo} ${y + 5} Q 72 ${y - 1} ${li} ${y - 7}`;
      dr = `M ${ri} ${y - 7} Q 128 ${y - 1} ${R} ${y + 5}`;
      break;
    default:
      dl = `M ${Lo} ${y + 2} Q 70 ${y - 7} ${li} ${y - 3}`;
      dr = `M ${ri} ${y - 3} Q 130 ${y - 7} ${R} ${y + 2}`;
  }

  return (
    `<path d="${dl}" fill="none" stroke="${PAL.creamHi}" stroke-width="3.6" stroke-linecap="round"/>` +
    `<path d="${dr}" fill="none" stroke="${PAL.creamHi}" stroke-width="3.6" stroke-linecap="round"/>`
  );
}

/* ----------------------------------------------------------------- mouth */

function mouthPath(shape: MouthShape): string {
  const ox = 100, oy = 138;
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
      return line(`M ${ox - 8.5} ${oy - 3} Q ${ox} ${oy + 3.6} ${ox + 8.5} ${oy - 3}`) +
        teeth(ox - 4, oy - 1.2, 8, 5.2) + split(ox, oy - 1, oy + 4.2);

    case 'smile':
      return line(`M ${ox - 12} ${oy - 4} Q ${ox} ${oy + 7} ${ox + 12} ${oy - 4}`, 3) +
        teeth(ox - 4.4, oy - 0.8, 8.8, 5.8) + split(ox, oy - 0.6, oy + 5.6);

    case 'grin':
      return filled(`M ${ox - 15} ${oy - 6} Q ${ox} ${oy + 14} ${ox + 15} ${oy - 6} Q ${ox} ${oy - 1.6} ${ox - 15} ${oy - 6} Z`) +
        `<rect x="${ox - 11}" y="${oy - 4.4}" width="22" height="5.4" rx="1.8" fill="${T}"/>` +
        `<path d="M ${ox} ${oy - 4.2} L ${ox} ${oy + 1.6}" stroke="${L}" stroke-width="1.3"/>` +
        `<ellipse cx="${ox}" cy="${oy + 6.6}" rx="6.2" ry="3.2" fill="${TG}"/>`;

    case 'AA':
      return filled(`M ${ox - 11} ${oy - 4} Q ${ox - 14} ${oy + 16} ${ox} ${oy + 16} Q ${ox + 14} ${oy + 16} ${ox + 11} ${oy - 4} Q ${ox} ${oy + 1.8} ${ox - 11} ${oy - 4} Z`) +
        `<rect x="${ox - 8.4}" y="${oy - 2.4}" width="16.8" height="5" rx="1.6" fill="${T}"/>` +
        `<ellipse cx="${ox}" cy="${oy + 8.6}" rx="7" ry="4" fill="${TG}"/>`;

    case 'E':
      return filled(`M ${ox - 14.5} ${oy - 2} Q ${ox} ${oy + 10} ${ox + 14.5} ${oy - 2} Q ${ox} ${oy + 2.4} ${ox - 14.5} ${oy - 2} Z`) +
        `<rect x="${ox - 9.5}" y="${oy - 0.4}" width="19" height="5.2" rx="1.7" fill="${T}"/>` +
        `<path d="M ${ox - 4.7} ${oy} L ${ox - 4.7} ${oy + 4.6} M ${ox + 4.7} ${oy} L ${ox + 4.7} ${oy + 4.6}" stroke="${L}" stroke-width="1.1"/>`;

    case 'I':
      return filled(`M ${ox - 11} ${oy - 1} Q ${ox} ${oy + 8.4} ${ox + 11} ${oy - 1} Q ${ox} ${oy + 2.2} ${ox - 11} ${oy - 1} Z`) +
        `<rect x="${ox - 8}" y="${oy + 0.4}" width="16" height="4.6" rx="1.6" fill="${T}"/>` +
        `<path d="M ${ox - 4} ${oy + 0.6} L ${ox - 4} ${oy + 4.8} M ${ox} ${oy + 0.6} L ${ox} ${oy + 4.8} M ${ox + 4} ${oy + 0.6} L ${ox + 4} ${oy + 4.8}" stroke="${L}" stroke-width="1"/>`;

    case 'O':
      return filled(`M ${ox} ${oy - 3} Q ${ox - 9.4} ${oy - 3} ${ox - 9.4} ${oy + 6.4} Q ${ox - 9.4} ${oy + 15.6} ${ox} ${oy + 15.6} Q ${ox + 9.4} ${oy + 15.6} ${ox + 9.4} ${oy + 6.4} Q ${ox + 9.4} ${oy - 3} ${ox} ${oy - 3} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 10}" rx="5" ry="3.1" fill="${TG}"/>`;

    case 'U':
      return filled(`M ${ox} ${oy + 0.6} Q ${ox - 6.4} ${oy + 0.6} ${ox - 6.4} ${oy + 7} Q ${ox - 6.4} ${oy + 13.2} ${ox} ${oy + 13.2} Q ${ox + 6.4} ${oy + 13.2} ${ox + 6.4} ${oy + 7} Q ${ox + 6.4} ${oy + 0.6} ${ox} ${oy + 0.6} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 8.8}" rx="3.4" ry="2.3" fill="${TG}"/>`;

    case 'WQ':
      return filled(`M ${ox} ${oy + 0.2} Q ${ox - 7} ${oy + 1.2} ${ox - 7} ${oy + 7.4} Q ${ox - 7} ${oy + 13} ${ox} ${oy + 13} Q ${ox + 7} ${oy + 13} ${ox + 7} ${oy + 7.4} Q ${ox + 7} ${oy + 1.2} ${ox} ${oy + 0.2} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 9.2}" rx="3.8" ry="2.5" fill="${TG}"/>`;

    case 'MBP':
      return `<path d="M ${ox - 11} ${oy + 3} Q ${ox} ${oy - 3.4} ${ox + 11} ${oy + 3} Q ${ox} ${oy + 8.6} ${ox - 11} ${oy + 3} Z" fill="${M}" stroke="${L}" stroke-width="2.1" stroke-linejoin="round"/>` +
        `<path d="M ${ox - 8.6} ${oy + 3.2} Q ${ox} ${oy + 0.6} ${ox + 8.6} ${oy + 3.2}" fill="none" stroke="${PAL.creamLo}" stroke-width="1.2" opacity="0.8"/>`;

    case 'FV':
      return filled(`M ${ox - 10} ${oy + 1} Q ${ox} ${oy + 7} ${ox + 10} ${oy + 1} Q ${ox} ${oy + 4} ${ox - 10} ${oy + 1} Z`) +
        `<rect x="${ox - 7.4}" y="${oy - 3.4}" width="14.8" height="5" rx="1.3" fill="${T}" stroke="${L}" stroke-width="1.3"/>` +
        `<path d="M ${ox} ${oy - 3.2} L ${ox} ${oy + 1.6}" stroke="${L}" stroke-width="1.1"/>`;

    case 'L':
      return filled(`M ${ox - 11} ${oy - 2} Q ${ox} ${oy + 9.4} ${ox + 11} ${oy - 2} Q ${ox} ${oy + 2.4} ${ox - 11} ${oy - 2} Z`) +
        `<ellipse cx="${ox + 1}" cy="${oy + 3}" rx="4.6" ry="5" fill="${TG}"/>`;

    case 'sad':
      return line(`M ${ox - 10} ${oy + 5.4} Q ${ox} ${oy - 1.4} ${ox + 10} ${oy + 5.4}`);

    case 'yawn':
      return filled(`M ${ox - 14} ${oy - 4} Q ${ox - 17} ${oy + 18} ${ox} ${oy + 20} Q ${ox + 17} ${oy + 18} ${ox + 14} ${oy - 4} Q ${ox} ${oy + 2.6} ${ox - 14} ${oy - 4} Z`) +
        `<ellipse cx="${ox}" cy="${oy + 11.4}" rx="8" ry="5" fill="${TG}"/>`;
  }
  return '';
}

/* ------------------------------------------------------------------ hood */

function hoodSvg(): string {
  /**
   * The hood is nearly CIRCULAR — 148 wide by 144 tall. v6.3 was a tall egg
   * (108 x 156) and it read as a long face. Widen before you lengthen; the
   * reference is wider than it is tall and that is why it reads as a mascot.
   * Ends at y=154, just below the collar at 148, and clears the NXL at y=172.
   */
  return (
    `<g>` +
    `<ellipse cx="100" cy="82" rx="74" ry="72" fill="${PAL.fur}" stroke="${L}" stroke-width="${SW}"/>` +
    // crown tuft: one crisp swept lock + a small second
    `<path d="M 93 16 C 88 4 96 -7 108 -3 C 120 1 124 12 116 19
              C 110 15 106 13 104 19 Z" fill="${PAL.fur}" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<path d="M 104 12 C 108 2 118 -1 124 6 C 117 8 111 13 108 19 Z"
          fill="${PAL.furLo}" stroke="${L}" stroke-width="2.2" stroke-linejoin="round"/>` +
    // left shadow / top-right light
    `<path d="M 100 14 C 68 14 34 40 28 78 C 24 106 34 132 50 150
              C 40 126 38 96 44 72 C 52 40 72 22 100 20 Z" fill="${PAL.furLo}" opacity="0.7"/>` +
    `<path d="M 100 14 C 128 14 156 34 164 64 C 154 40 132 24 101 22 Z" fill="${PAL.furHi}" opacity="0.85"/>` +
    `</g>`
  );
}

function faceSvg(
  eyes: EyeMode,
  brows: BrowMode,
  mouth: MouthShape,
  look: [number, number],
  blush: boolean,
  happy: boolean,
  ns: string,
): string {
  const p: string[] = [];

  /* face opening — wide, sits inside the round hood */
  p.push(
    `<path d="M 100 30
              C 126 30 146 46 146 84
              C 146 114 128 138 100 146
              C 72 138 54 114 54 84
              C 54 46 74 30 100 30 Z"
          fill="${PAL.cream}"/>`,
  );

  // light inside the face, top-left
  p.push(
    `<path d="M 100 30 C 128 30 150 48 150 84 C 150 96 146 108 139 118
              C 143 100 139 70 118 54 C 112 49 104 44 92 42 Z" fill="${PAL.creamHi}" opacity="0.65"/>`,
  );
  // hood overhang shadow across the top of the face
  p.push(
    `<path d="M 50 62 C 58 38 78 29 100 29 C 122 29 142 38 150 62
              C 138 46 120 38 100 38 C 80 38 62 46 50 62 Z" fill="${PAL.creamLo}" opacity="0.7"/>`,
  );

  /* THE MASK — two big lobes filling most of the face, joined across the
     bridge, with a narrow cream V at the top. The V is what keeps it from
     reading as sunglasses; the SIZE is what makes it a raccoon. */
  p.push(
    `<g fill="${PAL.mask}">` +
    `<ellipse cx="76" cy="94" rx="25" ry="23"/>` +
    `<ellipse cx="124" cy="94" rx="25" ry="23"/>` +
    `<rect x="90" y="86" width="20" height="19" rx="6"/>` +
    `</g>`,
  );
  /* the cream V, cut back out of the mask centre */
  p.push(
    `<path d="M 100 70 C 105 78 107 90 105 100 C 103 106 97 106 95 100
              C 93 90 95 78 100 70 Z" fill="${PAL.cream}"/>`,
  );
  // sheen on the lobes
  p.push(
    `<g fill="${PAL.maskHi}" opacity="0.4">` +
    `<ellipse cx="67" cy="84" rx="11" ry="6.5" transform="rotate(-18 67 84)"/>` +
    `<ellipse cx="133" cy="84" rx="11" ry="6.5" transform="rotate(18 133 84)"/>` +
    `</g>`,
  );

  p.push(browPaths(brows, 80));

  if (happy) {
    p.push(eyePath(77, 95, 'happy', look, ns));
    p.push(eyePath(123, 95, 'happy', look, ns));
  } else {
    p.push(eyePath(77, 95, eyes, look, ns));
    p.push(eyePath(123, 95, eyes, look, ns));
  }

  /* nose on the cream, below the mask */
  p.push(
    `<path d="M 100 118 C 107 118 110 122 109 126 C 107 130 103 132 100 132
              C 97 132 93 130 91 126 C 90 122 93 118 100 118 Z" fill="${PAL.nose}"/>`,
  );
  p.push(`<ellipse cx="97" cy="122" rx="2.2" ry="1.4" fill="#8A5A33" opacity="0.7"/>`);

  if (blush) {
    p.push(
      `<ellipse cx="60" cy="116" rx="7" ry="3.2" fill="${PAL.blush}" opacity="0.35"/>` +
      `<ellipse cx="140" cy="116" rx="7" ry="3.2" fill="${PAL.blush}" opacity="0.35"/>`,
    );
  }

  p.push(mouthPath(mouth));
  return p.join('');
}

/* ------------------------------------------------------------------ body */

function tailSvg(): string {
  /**
   * Long banded raccoon tail, sweeping right and down so it never collides
   * with the hood. Alternating fur / cream rings — that pattern is as
   * identifiable as the mask, and it is drawn as overlapping discs so the
   * bands stay crisp at any size.
   */
  const pts: Array<[number, number, number]> = [
    [132, 240, 11], [145, 234, 13], [157, 226, 14.5], [167, 215, 15],
    [175, 202, 15], [180, 188, 14.5], [182, 173, 13.5], [181, 159, 12],
    [177, 147, 10.5], [171, 137, 8.5], [163, 129, 6.5], [155, 124, 4.5],
  ];
  const bands = [
    PAL.furLo, PAL.cream, PAL.fur, PAL.cream,
    PAL.furLo, PAL.cream, PAL.fur, PAL.cream,
    PAL.furLo, PAL.cream, PAL.fur, PAL.mask,
  ];

  const silhouette = pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
  const fills = [...pts]
    .reverse()
    .map(([x, y, r], i) => {
      const col = bands[bands.length - 1 - i];
      return `<circle cx="${x}" cy="${y}" r="${r - 1.5}" fill="${col}"/>`;
    })
    .join('');

  return (
    `<g>` +
    `<g fill="${L}" stroke="${L}" stroke-width="5.2" stroke-linejoin="round">${silhouette}</g>` +
    fills +
    `</g>`
  );
}

function legsSvg(): string {
  const leg = (x: number, tx: number) =>
    `<path d="M ${x} 208 L ${tx} 246" stroke="${L}" stroke-width="17" stroke-linecap="round" fill="none"/>` +
    `<path d="M ${x} 208 L ${tx} 246" stroke="${PAL.fur}" stroke-width="13" stroke-linecap="round" fill="none"/>`;

  const shoe = (x: number, flip: number) => {
    const d =
      `M ${x} 246 C ${x + flip * 3} 246 ${x + flip * 18} 248 ${x + flip * 19} 256 ` +
      `C ${x + flip * 20} 264 ${x + flip * 10} 266 ${x + flip * 2} 266 ` +
      `L ${x - flip * 11} 266 C ${x - flip * 17} 266 ${x - flip * 17} 256 ${x - flip * 10} 251 Z`;
    return `<path d="${d}" fill="${PAL.mask}" stroke="${L}" stroke-width="3.4" stroke-linejoin="round"/>` +
      `<path d="M ${x - flip * 5} 261 L ${x + flip * 11} 261" stroke="${PAL.creamLo}" stroke-width="2.2" opacity="0.45" stroke-linecap="round"/>`;
  };

  return `<g>` + leg(87, 84) + leg(113, 116) + `</g>` + shoe(84, -1) + shoe(116, 1);
}

function hoodieSvg(): string {
  /**
   * Red hoodie. Body spans y=146..216 so there is a clean chest band for the
   * NXL, a hood bunched behind the neck, drawstrings, and a kangaroo pocket
   * low down. Sleeves are set in, which is what makes it read as a garment.
   */
  return (
    `<g>` +
    // body
    `<path d="M 100 148 C 124 148 134 162 134 180 C 134 202 126 216 100 216
              C 74 216 66 202 66 180 C 66 162 76 148 100 148 Z"
          fill="${PAL.red}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    // sleeves
    `<path d="M 79 152 C 69 157 63 169 62 183 L 74 187 C 75 173 79 162 86 156 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 121 152 C 131 157 137 169 138 183 L 126 187 C 125 173 121 162 114 156 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    // hood bunched behind the neck — the giveaway that it is a hoodie
    `<path d="M 78 150 C 84 142 92 138 100 138 C 108 138 116 142 122 150
              C 114 155 106 157 100 157 C 94 157 86 155 78 150 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    // collar rim over the hood
    `<path d="M 78 151 C 86 160 93 163 100 163 C 107 163 114 160 122 151"
          fill="none" stroke="${L}" stroke-width="3.6" stroke-linecap="round"/>` +
    // drawstrings
    `<path d="M 93 164 C 92 172 92 179 93 185" fill="none" stroke="${PAL.creamHi}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M 107 164 C 108 172 108 179 107 185" fill="none" stroke="${PAL.creamHi}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<circle cx="93" cy="187" r="2.4" fill="${PAL.creamHi}"/>` +
    `<circle cx="107" cy="187" r="2.4" fill="${PAL.creamHi}"/>` +
    // pocket (low, so it never fights the logo)
    `<path d="M 76 194 C 76 190 82 188 100 188 C 118 188 124 190 124 194
              C 124 206 116 212 100 212 C 84 212 76 206 76 194 Z"
          fill="${PAL.redLo}" opacity="0.5"/>` +
    `<path d="M 76 194 C 83 198 91 200 100 200 C 109 200 117 198 124 194"
          fill="none" stroke="${L}" stroke-width="2.4" opacity="0.45"/>` +
    // volume
    `<path d="M 100 153 C 115 153 125 164 126 178 C 121 166 113 159 100 157 Z" fill="${PAL.redHi}" opacity="0.55"/>` +
    `<path d="M 69 190 C 75 206 85 213 100 213 C 115 213 125 206 131 190
              C 123 210 113 216 100 216 C 87 216 77 210 69 190 Z" fill="${PAL.redDeep}" opacity="0.38"/>` +
    `</g>`
  );
}

function nxlSvg(): string {
  /**
   * NXL across the chest, drawn as strokes so it renders identically
   * everywhere with no font loading. Sits at y=166..182, between the collar
   * and the pocket — the only clean band on the torso.
   */
  const s = 3.8;
  return (
    `<g stroke="${PAL.creamHi}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
    `<path d="M 80 172 L 80 188 M 80 172 L 90 188 M 90 172 L 90 188"/>` +
    `<path d="M 94 172 L 104 188 M 104 172 L 94 188"/>` +
    `<path d="M 108 172 L 108 188 L 118 188"/>` +
    `</g>`
  );
}

function armSvg(side: 'left' | 'right', pose: ArmPose): string {
  const paths: Record<'left' | 'right', Record<ArmPose, string>> = {
    left: {
      idle: 'M 79 162 C 68 174 62 190 63 204',
      up: 'M 79 162 C 64 150 54 130 56 110',
      out: 'M 79 166 C 63 168 52 180 48 194',
      chin: 'M 79 162 C 66 154 62 142 68 130',
    },
    right: {
      idle: 'M 121 162 C 132 174 138 190 137 204',
      up: 'M 121 162 C 136 150 146 130 144 110',
      out: 'M 121 166 C 137 168 148 180 152 194',
      chin: 'M 121 162 C 134 154 138 142 132 130',
    },
  };

  const d = paths[side][pose];
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  const ex = nums[nums.length - 2];
  const ey = nums[nums.length - 1];

  return (
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="16" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${PAL.red}" stroke-width="11.5" stroke-linecap="round"/>` +
    // cuff
    `<circle cx="${ex}" cy="${ey}" r="8" fill="${PAL.fur}" stroke="${L}" stroke-width="3.2"/>` +
    `<circle cx="${ex - 2.2}" cy="${ey - 2.4}" r="2.2" fill="${PAL.furHi}"/>`
  );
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
    hoodieSvg() +
    nxlSvg() +
    armSvg('left', arms[0]) +
    armSvg('right', arms[1]) +
    hoodSvg() +
    faceSvg(eyes, brows, mouth, look, blush, happy, ns) +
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
