// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/stagger.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
export type StaggerFrom = "start" | "end" | "center" | "edges" | number;

/**
 * Delay in seconds for item `i` of `n`, spaced `each` seconds apart.
 * `from` picks where the wave starts: either end, the middle, both edges,
 * or a specific index.
 */
export function staggerAt(i: number, n: number, each: number, from: StaggerFrom = "start"): number {
  if (n <= 1) return 0;
  const last = n - 1;
  let rank: number;
  switch (from) {
    case "start":
      rank = i;
      break;
    case "end":
      rank = last - i;
      break;
    case "center":
      rank = Math.abs(i - last / 2);
      break;
    case "edges":
      rank = last / 2 - Math.abs(i - last / 2);
      break;
    default:
      rank = Math.abs(i - from);
  }
  return rank * each;
}

/** Seconds between the first item starting and the last item starting. */
export function staggerSpan(n: number, each: number, from: StaggerFrom = "start"): number {
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, staggerAt(i, n, each, from));
  return max;
}
