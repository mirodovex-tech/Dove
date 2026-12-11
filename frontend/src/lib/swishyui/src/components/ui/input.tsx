// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/ui/input.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import type { ComponentProps } from "react";
import { variants, type VariantPropsOf } from "../../lib/variants";

/** Shared field styling, reused by Textarea and future field-like controls. */
export const fieldBase = [
  "w-full min-w-0 rounded-md border bg-surface text-foreground outline-none",
  "placeholder:text-muted-foreground",
  "transition-[border-color,box-shadow] duration-micro ease-swish",
  "hover:border-ring/60",
  "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25",
  "disabled:cursor-not-allowed disabled:opacity-50",
  "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/25",
];

export const inputVariants = variants({
  base: [
    fieldBase,
    "flex",
    "file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
  ],
  variants: {
    size: {
      sm: "h-8 px-2.5 text-sm",
      md: "h-9 px-3 text-sm",
      lg: "h-11 px-4 text-base",
    },
  },
  defaults: { size: "md" },
});

export type InputProps = Omit<ComponentProps<"input">, "size"> & VariantPropsOf<typeof inputVariants>;

/** Single-line text field. Set `aria-invalid` to show the error state. */
export function Input({ size, className, type = "text", ...props }: InputProps) {
  return <input type={type} data-slot="input" className={inputVariants({ size, className })} {...props} />;
}
