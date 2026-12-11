// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/cn.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
export type ClassValue =
  | string
  | number
  | null
  | undefined
  | false
  | Record<string, boolean | null | undefined>
  | ClassValue[];

/**
 * Joins class names, skipping falsy values. Supports arrays and
 * `{ "class": condition }` objects. Does not resolve Tailwind conflicts;
 * components expose variants instead of relying on override-merging.
 */
export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  for (const input of inputs) {
    if (!input) continue;
    if (typeof input === "string" || typeof input === "number") {
      out.push(String(input));
    } else if (Array.isArray(input)) {
      const nested = cn(...input);
      if (nested) out.push(nested);
    } else {
      for (const key in input) if (input[key]) out.push(key);
    }
  }
  return out.join(" ");
}
