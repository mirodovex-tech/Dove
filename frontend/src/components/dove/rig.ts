/**
 * Dove — vector rig, v7.
 *
 * v6 read as clip art. The problems were structural, not cosmetic:
 *   - every shape was a flat fill with one offset highlight, so nothing turned
 *   - the eyes were white circles with a full iris, which is a cartoon "bug eye"
 *   - the hood was a plain disc, so it read as a helmet
 *   - NXL was a single-stroke monoline, which reads as a marker scrawl
 *
 * This version is built the way an illustrator builds:
 *   - three-stop gradients on fur, cloth and tail so forms turn
 *   - eye whites CLIPPED, with the upper lid casting a shadow (this single
 *     change is what stops the startled look)
 *   - the hood has a rim, a fold, and radial folds behind the head
 *   - NXL is an inline letterform with a printed border and a fabric shadow
 *
 * Geometry contract:
 *   hood      cx 100, rx 74, ry 71, centre y 84
 *   face      x 56..144, y 34..146
 *   mask      lobes at y 96, cream wedge at centre
 *   hoodie    y 148..220, chest band 168..186 for the logo
 *   legs      210..248,  shoes 246..270
 *   tail      base (130,242) sweeping right to (156,122)
 */

export const PAL = {
  fur: '#A08B76',
  furHi: '#C4B09A',
  furLo: '#7C6A58',
  furDeep: '#5C4E40',

  cream: '#EBCB97',
  creamHi: '#FAE9C6',
  creamLo: '#C9A874',

  mask: '#553115',
  maskHi: '#6E4322',
  nose: '#3A210F',

  red: '#CB2F27',
  redHi: '#EE5744',
  redLo: '#8E1A16',
  redDeep: '#5E0F0C',

  iris: '#2C6BEA',
  irisLo: '#123F9C',
  irisHi: '#7FA8FF',
  pupil: '#0B0E14',
  eyeWhite: '#FBFAF7',

  line: '#2C1A0D',
  tooth: '#FFFCF4',
  mouth: '#46240F',
  tongue: '#C4675E',
} as const;

const L = PAL.line;
const SW = 3;

export const VIEW_W = 216;
export const VIEW_H = 304;

export type EyeMode = 'open' | 'happy' | 'closed' | 'wink' | 'half' | 'wide';
export type BrowMode = 'neutral' | 'up' | 'down' | 'angry' | 'sad';
export type MouthShape =
  | 'rest'
  | 'smile'
  | 'grin'
  | 'sad'
  | 'yawn'
  | 'AA'
  | 'E'
  | 'I'
  | 'O'
  | 'U'
  | 'MBP'
  | 'FV'
  | 'L'
  | 'WQ';
export type ArmPose = 'idle' | 'up' | 'out' | 'chin';

let uid = 0;

/* --------------------------------------------------------------- helpers */

/** A reusable three-stop radial that makes a form turn away from the light. */
function grad(
  id: string,
  inner: string,
  mid: string,
  outer: string,
  cx = '34%',
  cy = '26%',
  r = '78%',
): string {
  return (
    `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">` +
    `<stop offset="0%" stop-color="${inner}"/>` +
    `<stop offset="55%" stop-color="${mid}"/>` +
    `<stop offset="100%" stop-color="${outer}"/>` +
    `</radialGradient>`
  );
}

/* ------------------------------------------------------------------ eyes */

/**
 * The single most important change from v6.
 *
 * v6 drew a white circle, then a big iris on top. That is a doll's eye and it
 * is why the character looked startled. Real cartoon eyes at this size are:
 *   - an almond/lens shape, not a circle
 *   - mostly iris, with the whites only visible at the corners
 *   - shadowed from above by the upper lid
 *   - carrying one soft catchlight plus a smaller secondary
 *
 * Everything is clipped to the eye shape, so nothing can poke out.
 */
function eyePath(
  cx: number,
  cy: number,
  mode: EyeMode,
  look: [number, number],
  ns: string,
  tint = PAL.mask,
): string {
  const rx = 12.5;
  const ry = 13.5;

  if (mode === 'happy' || mode === 'wink') {
    return `<path d="M ${cx - rx + 2} ${cy + 4} Q ${cx} ${cy - ry * 0.85} ${cx + rx - 2} ${cy + 4}" fill="none" stroke="${PAL.creamHi}" stroke-width="4.4" stroke-linecap="round"/>`;
  }
  if (mode === 'closed') {
    return `<path d="M ${cx - rx + 2} ${cy + 1} Q ${cx} ${cy + ry * 0.72} ${cx + rx - 2} ${cy + 1}" fill="none" stroke="${PAL.creamHi}" stroke-width="4.4" stroke-linecap="round"/>`;
  }

  const cid = `ey${ns}${Math.round(cx)}`;
  const gid = `ir${ns}${Math.round(cx)}`;
  const ir = mode === 'wide' ? rx * 0.92 : rx * 0.82;
  const ix = cx + look[0] * 2.6;
  const iy = cy + 1.2 + look[1] * 2.6;

  // lens shape: slightly pointed at the outer corner, fuller beneath
  const shape =
    `M ${cx - rx} ${cy - 1} ` +
    `Q ${cx - rx * 0.9} ${cy - ry} ${cx} ${cy - ry + 1} ` +
    `Q ${cx + rx * 0.9} ${cy - ry} ${cx + rx} ${cy - 1} ` +
    `Q ${cx + rx * 0.92} ${cy + ry} ${cx} ${cy + ry - 1} ` +
    `Q ${cx - rx * 0.92} ${cy + ry} ${cx - rx} ${cy - 1} Z`;

  return [
    grad(gid, PAL.irisHi, PAL.iris, PAL.irisLo, '38%', '30%', '80%'),
    `<clipPath id="${cid}"><path d="${shape}"/></clipPath>`,
    `<path d="${shape}" fill="${PAL.eyeWhite}"/>`,
    `<g clip-path="url(#${cid})">`,
    // iris (mostly filling the eye), pupil, catchlights
    `<circle cx="${ix}" cy="${iy}" r="${ir}" fill="url(#${gid})"/>`,
    `<circle cx="${ix}" cy="${iy + 1}" r="${ir * 0.46}" fill="${PAL.pupil}"/>`,
    `<circle cx="${ix - ir * 0.36}" cy="${iy - ir * 0.42}" r="${ir * 0.3}" fill="#FFFFFF" opacity="0.95"/>`,
    `<circle cx="${ix + ir * 0.34}" cy="${iy + ir * 0.36}" r="${ir * 0.15}" fill="#FFFFFF" opacity="0.75"/>`,
    // the upper lid shadow — this is what removes the startled look
    `<path d="M ${cx - rx - 2} ${cy - ry} L ${cx + rx + 2} ${cy - ry}
               L ${cx + rx + 2} ${cy - ry * 0.42}
               Q ${cx} ${cy - ry * 0.1} ${cx - rx - 2} ${cy - ry * 0.42} Z"
             fill="${PAL.pupil}" opacity="0.20"/>`,
    mode === 'wide'
      ? ''
      : `<path d="M ${cx - rx - 2} ${cy - ry * 0.72} L ${cx + rx + 2} ${cy - ry * 0.72}
                 L ${cx + rx + 2} ${cy - ry - 2} L ${cx - rx - 2} ${cy - ry - 2} Z"
               fill="${tint}" opacity="0.30"/>`,
    `</g>`,
    // rim: hairline, not a heavy outline — heavy outlines read as stickers
    `<path d="${shape}" fill="none" stroke="${L}" stroke-width="2.1" opacity="0.85"/>`,
    // lash on the upper edge, thicker at the outer corner
    `<path d="M ${cx - rx * 0.85} ${cy - ry * 0.56}
               Q ${cx - rx * 0.1} ${cy - ry * 1.02} ${cx + rx * 0.92} ${cy - ry * 0.52}"
             fill="none" stroke="${L}" stroke-width="2.6" stroke-linecap="round" opacity="0.9"/>`,
    mode === 'half'
      ? `<path d="M ${cx - rx - 2} ${cy - 2} A ${rx + 2} ${ry} 0 0 1 ${cx + rx + 2} ${cy - 2}
                 L ${cx + rx + 2} ${cy - ry - 4} L ${cx - rx - 2} ${cy - ry - 4} Z"
              fill="${PAL.mask}" stroke="${L}" stroke-width="1.8" stroke-linejoin="round"/>`
      : '',
  ].join('');
}

/* ----------------------------------------------------------------- brows */

/** Cream, because they sit inside the dark mask. Heavy enough to read, soft enough not to shout. */
function browPaths(mode: BrowMode, y = 86): string {
  const Lo = 64,
    li = 82,
    ri = 118,
    R = 136;
  let dl: string, dr: string;

  switch (mode) {
    case 'up':
      dl = `M ${Lo} ${y - 2} Q 70 ${y - 10} ${li} ${y - 5}`;
      dr = `M ${ri} ${y - 5} Q 130 ${y - 10} ${R} ${y - 2}`;
      break;
    case 'down':
      dl = `M ${Lo} ${y + 1} Q 70 ${y + 1} ${li} ${y + 3}`;
      dr = `M ${ri} ${y + 3} Q 130 ${y + 1} ${R} ${y + 1}`;
      break;
    case 'angry':
      dl = `M ${Lo} ${y - 6} Q 70 ${y} ${li} ${y + 5}`;
      dr = `M ${ri} ${y + 5} Q 130 ${y} ${R} ${y - 6}`;
      break;
    case 'sad':
      dl = `M ${Lo} ${y + 5} Q 70 ${y - 1} ${li} ${y - 7}`;
      dr = `M ${ri} ${y - 7} Q 130 ${y - 1} ${R} ${y + 5}`;
      break;
    default:
      dl = `M ${Lo} ${y + 2} Q 69 ${y - 6} ${li} ${y - 2}`;
      dr = `M ${ri} ${y - 2} Q 131 ${y - 6} ${R} ${y + 2}`;
  }

  // tapered brow: wide at the inner end, thin at the tail
  return (
    `<path d="${dl}" fill="none" stroke="${PAL.creamHi}" stroke-width="3.6" stroke-linecap="round" opacity="0.95"/>` +
    `<path d="${dr}" fill="none" stroke="${PAL.creamHi}" stroke-width="3.6" stroke-linecap="round" opacity="0.95"/>`
  );
}

/* ----------------------------------------------------------------- mouth */

function mouthPath(shape: MouthShape): string {
  const ox = 100,
    oy = 131;
  const M = PAL.mouth,
    T = PAL.tooth,
    TG = PAL.tongue;

  const filled = (d: string) =>
    `<path d="${d}" fill="${M}" stroke="${L}" stroke-width="1.9" stroke-linejoin="round"/>`;
  const line = (d: string, w = 2.6) =>
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="${w}" stroke-linecap="round"/>`;
  const teeth = (x: number, y: number, w: number, h: number, rx = 1.5) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${T}" stroke="${L}" stroke-width="1.2"/>`;
  const split = (x: number, y1: number, y2: number) =>
    `<path d="M ${x} ${y1} L ${x} ${y2}" stroke="${L}" stroke-width="1.1"/>`;

  switch (shape) {
    case 'rest':
      return (
        line(`M ${ox - 8} ${oy - 3} Q ${ox} ${oy + 3} ${ox + 8} ${oy - 3}`) +
        teeth(ox - 3.6, oy - 1.6, 7.2, 4.6) +
        split(ox, oy - 1.4, oy + 3)
      );

    case 'smile':
      return (
        line(`M ${ox - 11.5} ${oy - 4} Q ${ox} ${oy + 6.5} ${ox + 11.5} ${oy - 4}`, 2.8) +
        teeth(ox - 4.2, oy - 1.4, 8.4, 5.4) +
        split(ox, oy - 1.2, oy + 3.8)
      );

    case 'grin':
      return (
        filled(
          `M ${ox - 13.5} ${oy - 5} Q ${ox} ${oy + 12} ${ox + 13.5} ${oy - 5} Q ${ox} ${oy - 1} ${ox - 13.5} ${oy - 5} Z`,
        ) +
        `<rect x="${ox - 10}" y="${oy - 3.6}" width="20" height="4.6" rx="1.7" fill="${T}"/>` +
        `<path d="M ${ox} ${oy - 3.4} L ${ox} ${oy + 1.2}" stroke="${L}" stroke-width="1.1"/>` +
        `<ellipse cx="${ox}" cy="${oy + 5.4}" rx="5.6" ry="2.8" fill="${TG}"/>`
      );

    case 'AA':
      return (
        filled(
          `M ${ox - 10} ${oy - 3.4} Q ${ox - 12.5} ${oy + 14} ${ox} ${oy + 14} Q ${ox + 12.5} ${oy + 14} ${ox + 10} ${oy - 3.4} Q ${ox} ${oy + 1.6} ${ox - 10} ${oy - 3.4} Z`,
        ) +
        `<rect x="${ox - 7.6}" y="${oy - 2}" width="15.2" height="4.4" rx="1.5" fill="${T}"/>` +
        `<ellipse cx="${ox}" cy="${oy + 7.4}" rx="6.4" ry="3.6" fill="${TG}"/>`
      );

    case 'E':
      return (
        filled(
          `M ${ox - 13} ${oy - 1.8} Q ${ox} ${oy + 8.6} ${ox + 13} ${oy - 1.8} Q ${ox} ${oy + 2} ${ox - 13} ${oy - 1.8} Z`,
        ) +
        `<rect x="${ox - 8.6}" y="${oy - 0.4}" width="17.2" height="4.6" rx="1.6" fill="${T}"/>` +
        `<path d="M ${ox - 4.3} ${oy} L ${ox - 4.3} ${oy + 4} M ${ox + 4.3} ${oy} L ${ox + 4.3} ${oy + 4}" stroke="${L}" stroke-width="1"/>`
      );

    case 'I':
      return (
        filled(
          `M ${ox - 10} ${oy - 0.8} Q ${ox} ${oy + 7.4} ${ox + 10} ${oy - 0.8} Q ${ox} ${oy + 2} ${ox - 10} ${oy - 0.8} Z`,
        ) +
        `<rect x="${ox - 7.2}" y="${oy + 0.4}" width="14.4" height="4.2" rx="1.5" fill="${T}"/>` +
        `<path d="M ${ox - 3.6} ${oy + 0.6} L ${ox - 3.6} ${oy + 4.4} M ${ox} ${oy + 0.6} L ${ox} ${oy + 4.4} M ${ox + 3.6} ${oy + 0.6} L ${ox + 3.6} ${oy + 4.4}" stroke="${L}" stroke-width="0.9"/>`
      );

    case 'O':
      return (
        filled(
          `M ${ox} ${oy - 2.6} Q ${ox - 8.4} ${oy - 2.6} ${ox - 8.4} ${oy + 5.6} Q ${ox - 8.4} ${oy + 13.6} ${ox} ${oy + 13.6} Q ${ox + 8.4} ${oy + 13.6} ${ox + 8.4} ${oy + 5.6} Q ${ox + 8.4} ${oy - 2.6} ${ox} ${oy - 2.6} Z`,
        ) + `<ellipse cx="${ox}" cy="${oy + 8.8}" rx="4.4" ry="2.7" fill="${TG}"/>`
      );

    case 'U':
      return (
        filled(
          `M ${ox} ${oy + 0.6} Q ${ox - 5.8} ${oy + 0.6} ${ox - 5.8} ${oy + 6.4} Q ${ox - 5.8} ${oy + 11.8} ${ox} ${oy + 11.8} Q ${ox + 5.8} ${oy + 11.8} ${ox + 5.8} ${oy + 6.4} Q ${ox + 5.8} ${oy + 0.6} ${ox} ${oy + 0.6} Z`,
        ) + `<ellipse cx="${ox}" cy="${oy + 7.8}" rx="3" ry="2" fill="${TG}"/>`
      );

    case 'WQ':
      return (
        filled(
          `M ${ox} ${oy + 0.2} Q ${ox - 6.4} ${oy + 1.2} ${ox - 6.4} ${oy + 6.6} Q ${ox - 6.4} ${oy + 11.6} ${ox} ${oy + 11.6} Q ${ox + 6.4} ${oy + 11.6} ${ox + 6.4} ${oy + 6.6} Q ${ox + 6.4} ${oy + 1.2} ${ox} ${oy + 0.2} Z`,
        ) + `<ellipse cx="${ox}" cy="${oy + 8.2}" rx="3.4" ry="2.2" fill="${TG}"/>`
      );

    case 'MBP':
      return (
        `<path d="M ${ox - 10} ${oy + 2.6} Q ${ox} ${oy - 3} ${ox + 10} ${oy + 2.6} Q ${ox} ${oy + 7.6} ${ox - 10} ${oy + 2.6} Z" fill="${M}" stroke="${L}" stroke-width="1.9" stroke-linejoin="round"/>` +
        `<path d="M ${ox - 7.8} ${oy + 2.8} Q ${ox} ${oy + 0.4} ${ox + 7.8} ${oy + 2.8}" fill="none" stroke="${PAL.creamLo}" stroke-width="1.1" opacity="0.8"/>`
      );

    case 'FV':
      return (
        filled(
          `M ${ox - 9} ${oy + 0.8} Q ${ox} ${oy + 6} ${ox + 9} ${oy + 0.8} Q ${ox} ${oy + 3.4} ${ox - 9} ${oy + 0.8} Z`,
        ) +
        `<rect x="${ox - 6.8}" y="${oy - 3}" width="13.6" height="4.4" rx="1.2" fill="${T}" stroke="${L}" stroke-width="1.1"/>` +
        `<path d="M ${ox} ${oy - 2.8} L ${ox} ${oy + 1.2}" stroke="${L}" stroke-width="1"/>`
      );

    case 'L':
      return (
        filled(
          `M ${ox - 10} ${oy - 1.6} Q ${ox} ${oy + 8.4} ${ox + 10} ${oy - 1.6} Q ${ox} ${oy + 2} ${ox - 10} ${oy - 1.6} Z`,
        ) + `<ellipse cx="${ox + 1}" cy="${oy + 2.6}" rx="4" ry="4.4" fill="${TG}"/>`
      );

    case 'sad':
      return line(`M ${ox - 9} ${oy + 4.4} Q ${ox} ${oy - 1.4} ${ox + 9} ${oy + 4.4}`);

    case 'yawn':
      return (
        filled(
          `M ${ox - 12.5} ${oy - 3.4} Q ${ox - 15.5} ${oy + 16} ${ox} ${oy + 18} Q ${ox + 15.5} ${oy + 16} ${ox + 12.5} ${oy - 3.4} Q ${ox} ${oy + 2.2} ${ox - 12.5} ${oy - 3.4} Z`,
        ) + `<ellipse cx="${ox}" cy="${oy + 10}" rx="7.2" ry="4.6" fill="${TG}"/>`
      );
  }
  return '';
}

/* ------------------------------------------------------------------ hood */

function hoodSvg(ns: string): string {
  /**
   * A CIRCLE. 124 across, centre (100, 88).
   *
   * Every version before this was a tall oval and every one read as a long
   * snouted animal. Roundness is what makes it a mascot. The rim is thin —
   * a thick ring of fur is a helmet.
   */
  const gid = `hod${ns}`;
  return (
    `<g>` +
    grad(gid, PAL.furHi, PAL.fur, PAL.furLo, '33%', '24%', '82%') +
    `<circle cx="100" cy="88" r="62" fill="url(#${gid})" stroke="${L}" stroke-width="${SW}"/>` +
    // fold shadows inside, left and right
    `<g fill="${PAL.furLo}" opacity="0.4">` +
    `<path d="M 100 30 C 76 30 54 48 44 74 C 38 92 39 110 46 126 C 42 104 46 78 60 60 C 70 47 84 36 100 36 Z"/>` +
    `<path d="M 100 30 C 124 30 146 48 156 74 C 162 92 161 110 154 126 C 158 104 154 78 140 60 C 130 47 116 36 100 36 Z"/>` +
    `</g>` +
    // rim highlight, upper left
    `<path d="M 51 60 C 63 43 80 34 100 34" fill="none" stroke="${PAL.furHi}"
          stroke-width="7" stroke-linecap="round" opacity="0.75"/>` +
    `<path d="M 149 58 C 140 44 126 36 112 34" fill="none" stroke="${PAL.furHi}"
          stroke-width="4" stroke-linecap="round" opacity="0.35"/>` +
    // crown tuft: two soft locks, not a claw
    `<path d="M 93 30 C 86 18 92 4 106 5 C 120 6 126 18 118 29
              C 112 24 106 22 103 31 Z" fill="${PAL.fur}" stroke="${L}" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="M 105 21 C 108 10 118 7 125 15 C 117 18 111 24 108 31 Z"
          fill="${PAL.furLo}" stroke="${L}" stroke-width="1.9" stroke-linejoin="round"/>` +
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
  const fid = `fac${ns}`;

  p.push(grad(fid, PAL.creamHi, PAL.cream, PAL.creamLo, '36%', '26%', '86%'));
  // the face opening fills most of the circle — a thin ring of fur is enough
  p.push(
    `<path d="M 100 48
              C 126 48 141 64 141 92
              C 141 116 125 136 100 142
              C 75 136 59 116 59 92
              C 59 64 74 48 100 48 Z"
          fill="url(#${fid})"/>`,
  );

  // hood shadow across the brow
  p.push(
    `<path d="M 60 84 C 65 66 81 52 100 52 C 119 52 135 66 140 84
              C 131 68 117 60 100 60 C 83 60 69 68 60 84 Z"
          fill="${PAL.creamLo}" opacity="0.7"/>`,
  );

  /* THE MASK — big, but stopping short of the face edge so cream rims it */
  p.push(
    `<g fill="${PAL.mask}">` +
      `<ellipse cx="80" cy="101" rx="23" ry="19"/>` +
      `<ellipse cx="120" cy="101" rx="23" ry="19"/>` +
      `<rect x="91" y="94" width="18" height="16" rx="5"/>` +
      `</g>`,
  );
  // cream wedge
  p.push(
    `<path d="M 100 80 C 103.4 87 104.8 97 103.4 105 C 102 110 98 110 96.6 105
              C 95.2 97 96.6 87 100 80 Z" fill="${PAL.cream}"/>`,
  );
  p.push(
    `<g fill="${PAL.maskHi}" opacity="0.4">` +
      `<ellipse cx="72" cy="91" rx="10" ry="5" transform="rotate(-20 72 91)"/>` +
      `<ellipse cx="128" cy="91" rx="10" ry="5" transform="rotate(20 128 91)"/>` +
      `</g>`,
  );
  p.push(
    `<g fill="${PAL.maskHi}" opacity="0.15">` +
      `<circle cx="72" cy="108" r="1.4"/><circle cx="82" cy="112" r="1.1"/>` +
      `<circle cx="118" cy="112" r="1.1"/><circle cx="128" cy="108" r="1.4"/>` +
      `</g>`,
  );

  p.push(browPaths(brows, 84));

  if (happy) {
    p.push(eyePath(81, 101, 'happy', look, ns));
    p.push(eyePath(119, 101, 'happy', look, ns));
  } else {
    p.push(eyePath(81, 101, eyes, look, ns));
    p.push(eyePath(119, 101, eyes, look, ns));
  }

  p.push(
    `<path d="M 100 115 C 105 115 107.4 118.2 106.6 121.4 C 105.7 124.9 102.6 126.6 100 126.6
              C 97.4 126.6 94.3 124.9 93.4 121.4 C 92.6 118.2 95 115 100 115 Z" fill="${PAL.nose}"/>`,
  );
  p.push(`<ellipse cx="97" cy="118.4" rx="1.9" ry="1.2" fill="#8A5A33" opacity="0.55"/>`);

  if (blush) {
    p.push(
      `<ellipse cx="100" cy="128" rx="14" ry="7" fill="${PAL.creamHi}" opacity="0.4"/>` +
        `<ellipse cx="68" cy="114" rx="6" ry="2.8" fill="${PAL.creamLo}" opacity="0.35"/>` +
        `<ellipse cx="132" cy="114" rx="6" ry="2.8" fill="${PAL.creamLo}" opacity="0.35"/>`,
    );
  }

  p.push(mouthPath(mouth));
  return p.join('');
}

/* ------------------------------------------------------------------ body */

function tailSvg(ns: string): string {
  /**
   * Banded raccoon tail. Overlapping discs give crisp bands; the silhouette is
   * stroked once, thick, underneath. An earlier version re-stroked every disc
   * afterwards and the outline turned the tail into a chain of links — do not
   * do that. One silhouette stroke, then fills. Nothing else.
   */
  const pts: Array<[number, number, number]> = [
    [126, 272, 10],
    [139, 266, 12],
    [151, 258, 13.5],
    [161, 247, 14],
    [169, 234, 14],
    [174, 220, 13.5],
    [176, 206, 12.5],
    [175, 192, 11],
    [171, 180, 9.5],
    [165, 170, 8],
    [157, 162, 6],
    [149, 157, 4.2],
  ];
  const bands = [
    PAL.furLo,
    PAL.cream,
    PAL.fur,
    PAL.cream,
    PAL.furLo,
    PAL.cream,
    PAL.fur,
    PAL.cream,
    PAL.furLo,
    PAL.cream,
    PAL.furLo,
    PAL.mask,
  ];

  const silhouette = pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
  const fills = [...pts]
    .reverse()
    .map(([x, y, r], i) => {
      const col = bands[bands.length - 1 - i];
      return `<circle cx="${x}" cy="${y}" r="${r - 1.3}" fill="${col}"/>`;
    })
    .join('');

  const lid = `tl${ns}`;
  return (
    `<g>` +
    `<clipPath id="${lid}">${silhouette}</clipPath>` +
    `<g fill="${L}" stroke="${L}" stroke-width="4.4" stroke-linejoin="round">${silhouette}</g>` +
    fills +
    `<g clip-path="url(#${lid})">` +
    `<path d="M 116 280 C 150 266 178 228 172 176 L 200 176 L 200 300 L 116 300 Z"
             fill="${PAL.furDeep}" opacity="0.20"/>` +
    `<path d="M 148 158 C 166 178 180 214 178 254 L 200 254 L 200 148 Z"
             fill="#FFFFFF" opacity="0.14"/>` +
    `</g>` +
    `</g>`
  );
}

function legsSvg(): string {
  const leg = (x: number, tx: number) =>
    `<path d="M ${x} 246 L ${tx} 274" stroke="${L}" stroke-width="18" stroke-linecap="round" fill="none"/>` +
    `<path d="M ${x} 246 L ${tx} 274" stroke="${PAL.fur}" stroke-width="13.5" stroke-linecap="round" fill="none"/>` +
    `<path d="M ${x - 2} 242 L ${tx - 3} 272" stroke="${PAL.furHi}" stroke-width="3.4" stroke-linecap="round" fill="none" opacity="0.45"/>`;

  const shoe = (x: number, flip: number) => {
    const d =
      `M ${x} 274 C ${x + flip * 4} 274 ${x + flip * 19} 276 ${x + flip * 20} 284 ` +
      `C ${x + flip * 21} 293 ${x + flip * 10} 295 ${x + flip * 2} 295 ` +
      `L ${x - flip * 12} 295 C ${x - flip * 18} 295 ${x - flip * 18} 284 ${x - flip * 11} 279 Z`;
    return (
      `<path d="${d}" fill="${PAL.mask}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
      `<path d="M ${x - flip * 6} 281 C ${x + flip * 2} 278 ${x + flip * 12} 280 ${x + flip * 15} 284"
             fill="none" stroke="${PAL.maskHi}" stroke-width="2.6" stroke-linecap="round" opacity="0.6"/>` +
      `<path d="M ${x - flip * 8} 291 L ${x + flip * 12} 291" stroke="${PAL.furDeep}" stroke-width="3" opacity="0.45" stroke-linecap="round"/>`
    );
  };

  return `<g>` + leg(87, 84) + leg(113, 116) + `</g>` + shoe(84, -1) + shoe(116, 1);
}

function hoodieSvg(): string {
  const gid = 'hd_hoodie';
  return (
    `<g>` +
    grad(gid, PAL.redHi, PAL.red, PAL.redLo, '34%', '20%', '88%') +
    // body: longer and leaner than v7.0
    `<path d="M 100 152 C 128 152 141 166 142 190 C 143 222 135 242 100 242
              C 65 242 57 222 58 190 C 59 166 72 152 100 152 Z"
          fill="url(#${gid})" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    // sleeves
    `<path d="M 77 160 C 64 167 56 183 55 206 L 68 210 C 69 190 74 176 84 167 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 123 160 C 136 167 144 183 145 206 L 132 210 C 131 190 126 176 116 167 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    // sleeve folds
    `<g stroke="${PAL.redDeep}" stroke-width="2.2" stroke-linecap="round" opacity="0.45" fill="none">` +
    `<path d="M 63 198 C 67 203 69 208 69 213"/><path d="M 137 198 C 133 203 131 208 131 213"/>` +
    `</g>` +
    // hood bunched behind the neck
    `<path d="M 76 155 C 84 146 92 142 100 142 C 108 142 116 146 124 155
              C 115 162 107 165 100 165 C 93 165 85 162 76 155 Z"
          fill="${PAL.redLo}" stroke="${L}" stroke-width="${SW}" stroke-linejoin="round"/>` +
    `<path d="M 84 150 C 90 147 95 146 100 146 C 105 146 110 147 116 150"
          fill="none" stroke="${PAL.redDeep}" stroke-width="2" opacity="0.55" stroke-linecap="round"/>` +
    // collar
    `<path d="M 76 155 C 85 164 93 167 100 167 C 107 167 115 164 124 155"
          fill="none" stroke="${L}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M 78 155 C 86 163 94 165 100 165" fill="none" stroke="${PAL.redHi}"
          stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>` +
    // drawstrings
    `<path d="M 94 168 C 93 176 93 184 94 192" fill="none" stroke="${PAL.creamHi}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M 106 168 C 107 176 107 184 106 192" fill="none" stroke="${PAL.creamHi}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<rect x="92.6" y="192" width="3" height="4.6" rx="1.2" fill="${PAL.creamHi}" stroke="${L}" stroke-width="0.7"/>` +
    `<rect x="104.6" y="192" width="3" height="4.6" rx="1.2" fill="${PAL.creamHi}" stroke="${L}" stroke-width="0.7"/>` +
    // pocket
    `<path d="M 73 224 C 73 220 81 218 100 218 C 119 218 127 220 127 224
              C 127 236 117 241 100 241 C 83 241 73 236 73 224 Z"
          fill="${PAL.redLo}" opacity="0.5"/>` +
    `<path d="M 73 224 C 82 228 91 230 100 230 C 109 230 118 228 127 224"
          fill="none" stroke="${L}" stroke-width="2" opacity="0.38"/>` +
    // hem
    `<path d="M 66 234 C 76 242 87 245 100 245 C 113 245 124 242 134 234"
          fill="none" stroke="${PAL.redDeep}" stroke-width="2.8" opacity="0.4" stroke-linecap="round"/>` +
    `</g>`
  );
}

function nxlSvg(): string {
  /**
   * NXL on the chest.
   *
   * A monoline N is dangerous: its right stem ends exactly where X begins, so
   * at 3 units of stroke the two letters weld into one shape. Fixes:
   *   1. letters get generous envelopes — N 76..88, X 93..107, L 111..123
   *   2. N is drawn as a true diagonal between two straight stems, which keeps
   *      its right stem clear of the X
   *   3. each letter is emitted as its own <g> so nothing shares a path
   */
  const ink = PAL.creamHi;
  const key = PAL.redDeep;
  const S = 3.2;

  const glyph = (d: string) =>
    `<g>` +
    `<path d="${d}" fill="none" stroke="${key}" stroke-width="${S + 1.4}" stroke-linejoin="miter" stroke-linecap="butt"/>` +
    `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${S}" stroke-linejoin="miter" stroke-linecap="butt"/>` +
    `</g>`;

  return (
    // printed shadow, as if the ink sits in the weave
    `<g transform="translate(0,1.4)" opacity="0.26">` +
    `<g fill="none" stroke="${key}" stroke-width="${S}" stroke-linejoin="miter" stroke-linecap="butt">` +
    `<path d="M 76 190 L 76 208 M 76 190 L 88 208 M 88 190 L 88 208"/>` +
    `<path d="M 93 190 L 107 208 M 107 190 L 93 208"/>` +
    `<path d="M 111 190 L 111 208 L 123 208"/>` +
    `</g></g>` +
    glyph(`M 76 190 L 76 208 M 76 190 L 88 208 M 88 190 L 88 208`) +
    glyph(`M 93 190 L 107 208 M 107 190 L 93 208`) +
    glyph(`M 111 190 L 111 208 L 123 208`)
  );
}

function armSvg(side: 'left' | 'right', pose: ArmPose): string {
  const paths: Record<'left' | 'right', Record<ArmPose, string>> = {
    left: {
      idle: 'M 77 176 C 64 190 58 208 59 226',
      up: 'M 77 176 C 60 162 50 140 52 118',
      out: 'M 77 180 C 59 182 47 196 43 212',
      chin: 'M 77 176 C 61 167 57 152 64 139',
    },
    right: {
      idle: 'M 123 176 C 136 190 142 208 141 226',
      up: 'M 123 176 C 140 162 150 140 148 118',
      out: 'M 123 180 C 141 182 153 196 157 212',
      chin: 'M 123 176 C 139 167 143 152 136 139',
    },
  };

  const d = paths[side][pose];
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  const ex = nums[nums.length - 2];
  const ey = nums[nums.length - 1];

  return (
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="15" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${PAL.red}" stroke-width="10.6" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${PAL.redHi}" stroke-width="3" stroke-linecap="round" opacity="0.5" transform="translate(-2,-2)"/>` +
    // cuff
    `<circle cx="${ex}" cy="${ey}" r="7.6" fill="${PAL.fur}" stroke="${L}" stroke-width="${SW}"/>` +
    `<circle cx="${ex - 2}" cy="${ey - 2.2}" r="2" fill="${PAL.furHi}" opacity="0.9"/>`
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
    tailSvg(ns) +
    legsSvg() +
    hoodieSvg() +
    nxlSvg() +
    armSvg('left', arms[0]) +
    armSvg('right', arms[1]) +
    `<ellipse cx="100" cy="150" rx="26" ry="10" fill="${PAL.furDeep}" opacity="0.35"/>` +
    hoodSvg(ns) +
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
  thinking: {
    eyes: 'half',
    brows: 'down',
    mouth: 'rest',
    arms: ['chin', 'idle'],
    look: [-0.8, -0.5],
  },
  concerned: { eyes: 'open', brows: 'sad', mouth: 'sad' },
  surprised: { eyes: 'wide', brows: 'up', mouth: 'AA', arms: ['out', 'out'] },
  sleepy: { eyes: 'closed', brows: 'neutral', mouth: 'rest' },
  wink: { eyes: 'wink', brows: 'up', mouth: 'smile', arms: ['idle', 'up'] },
  sad: { eyes: 'open', brows: 'sad', mouth: 'sad', look: [0, 0.7] },
  excited: { eyes: 'wide', brows: 'up', mouth: 'grin', arms: ['up', 'up'] },
};
