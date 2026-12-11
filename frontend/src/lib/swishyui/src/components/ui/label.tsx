// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/ui/label.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export type LabelProps = ComponentProps<"label"> & {
  /** Shows a required marker. The field itself still needs `required`. */
  required?: boolean;
};

/** Text label for a form control. Pair with `htmlFor`, or wrap the control. */
export function Label({ required, className, children, ...props }: LabelProps) {
  return (
    <label
      data-slot="label"
      className={cn(
        "inline-flex items-center gap-1 text-sm font-medium leading-none select-none",
        "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="text-danger">
          *
        </span>
      ) : null}
    </label>
  );
}
