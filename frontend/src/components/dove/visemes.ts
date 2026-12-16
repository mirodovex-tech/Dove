import type { MouthShape } from './rig';

/**
 * Text → mouth shapes.
 *
 * This is deliberately not a full phonemiser. English spelling is a swamp and
 * a 40px mouth cannot show the difference between /æ/ and /ɛ/ anyway. What
 * matters is that the jaw is OPEN on vowels and SHUT on m/b/p, because those
 * are the two extremes the eye actually catches — get those right and the
 * character looks like it is saying the words.
 *
 * The mapping is grapheme-based and ordered: multi-letter clusters first.
 */

type Viseme = { shape: MouthShape; ms: number };

const VOWEL: Record<string, MouthShape> = {
  a: 'AA',
  e: 'E',
  i: 'I',
  o: 'O',
  u: 'U',
  y: 'I',
};

/** Clusters that must be read before their individual letters. */
const CLUSTERS: Array<[RegExp, MouthShape]> = [
  [/^(sh|ch|th|ph)/, 'E'],
  [/^(oo|ou|oa|oe)/, 'U'],
  [/^(ee|ea|ie)/, 'I'],
  [/^(ai|ay|ei|ey)/, 'E'],
  [/^(au|aw|ough)/, 'O'],
  [/^(ar|er|ir|or|ur)/, 'E'],
  [/^(qu)/, 'WQ'],
];

const CONSONANT: Record<string, MouthShape> = {
  m: 'MBP',
  b: 'MBP',
  p: 'MBP',
  f: 'FV',
  v: 'FV',
  l: 'L',
  w: 'WQ',
  q: 'WQ',
  // everything else is a near-closed shape while the tongue does the work
  t: 'E',
  d: 'E',
  n: 'E',
  s: 'E',
  z: 'E',
  c: 'E',
  k: 'E',
  g: 'E',
  r: 'E',
  h: 'E',
  j: 'E',
  x: 'E',
};

/** How long each shape holds, in ms, before rhythm scaling. */
const BASE_MS: Partial<Record<MouthShape, number>> = {
  AA: 130,
  E: 105,
  I: 100,
  O: 125,
  U: 115,
  MBP: 80,
  FV: 85,
  L: 75,
  WQ: 85,
};

function push(out: Viseme[], shape: MouthShape, ms: number) {
  const last = out[out.length - 1];
  if (last && last.shape === shape) {
    last.ms += ms * 0.6; // merge, but stretch a little
    return;
  }
  out.push({ shape, ms });
}

/**
 * Convert a sentence into timed mouth shapes.
 * `rate` mirrors the speech rate so the mouth does not run ahead of the audio.
 */
export function textToVisemes(text: string, rate = 1): Viseme[] {
  const out: Viseme[] = [];
  const src = text.toLowerCase();
  const speed = Math.max(0.6, Math.min(1.6, rate));

  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);

    // Word boundaries and punctuation: close the mouth, take a breath.
    const ch = src[i];
    if (/\s/.test(ch)) {
      push(out, 'MBP', 45);
      i += 1;
      continue;
    }
    if (/[.,!?;:]/.test(ch)) {
      push(out, 'MBP', /[.!?]/.test(ch) ? 190 : 110);
      i += 1;
      continue;
    }
    if (!/[a-z]/.test(ch)) {
      i += 1;
      continue;
    }

    let matched = false;
    for (const [re, shape] of CLUSTERS) {
      const m = re.exec(rest);
      if (m) {
        const ms = (BASE_MS[shape] ?? 100) / speed;
        push(out, shape, ms);
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const vowel = VOWEL[ch];
    if (vowel) {
      push(out, vowel, (BASE_MS[vowel] ?? 110) / speed);
      i += 1;
      continue;
    }

    const cons = CONSONANT[ch];
    if (cons) {
      push(out, cons, (BASE_MS[cons] ?? 80) / speed);
      i += 1;
      continue;
    }

    i += 1;
  }

  // never end on an open mouth
  if (out.length && out[out.length - 1].shape !== 'MBP') {
    out.push({ shape: 'MBP', ms: 140 });
  }
  return out;
}

/**
 * Sample a viseme timeline at time `t` (ms since speech began).
 * Returns MBP once the timeline is exhausted.
 */
export function visemeAt(timeline: Viseme[], t: number): MouthShape {
  let acc = 0;
  for (const v of timeline) {
    acc += v.ms;
    if (t < acc) return v.shape;
  }
  return 'MBP';
}

export function timelineDuration(timeline: Viseme[]): number {
  return timeline.reduce((n, v) => n + v.ms, 0);
}
