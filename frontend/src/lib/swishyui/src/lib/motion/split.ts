// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/split.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Text splitting for kinetic typography. Pure and server-safe, so split
 * markup renders on the server with no layout flash. Characters are
 * grapheme clusters (emoji and accents stay whole).
 */
export type SplitWord = { text: string; chars: string[] };

const graphemes =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

export function splitGraphemes(text: string): string[] {
  if (!graphemes) return Array.from(text);
  return Array.from(graphemes.segment(text), (s) => s.segment);
}

/** Splits on whitespace; punctuation stays attached to its word. */
export function splitWords(text: string): SplitWord[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({ text: w, chars: splitGraphemes(w) }));
}

/** Number of animated units for a split mode. */
export function unitCount(words: readonly SplitWord[], mode: "chars" | "words"): number {
  return mode === "words" ? words.length : words.reduce((n, w) => n + w.chars.length, 0);
}
