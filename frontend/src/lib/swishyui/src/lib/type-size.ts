// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/type-size.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Type-scale size variant shared by components that render free text with
 * no size of their own (KineticHeadline, NumberTicker). `inherit` keeps the
 * parent's size, so callers that pass a className keep working.
 */
export const typeSize = {
  inherit: "",
  display: "text-display font-semibold",
  headline: "text-headline font-semibold",
  title: "text-title font-semibold",
  lead: "text-lead",
} as const;

export type TypeSize = keyof typeof typeSize;
export const TYPE_SIZES = Object.keys(typeSize) as TypeSize[];
