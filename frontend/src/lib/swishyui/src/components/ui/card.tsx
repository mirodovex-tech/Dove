// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/ui/card.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { variants, type VariantPropsOf } from "../../lib/variants";

export const cardVariants = variants({
  base: "flex flex-col rounded-xl text-foreground",
  variants: {
    variant: {
      surface: "border bg-surface",
      elevated: "bg-surface shadow-lift",
      muted: "bg-muted",
      outline: "border",
      ghost: "",
    },
    padding: {
      none: "",
      sm: "gap-3 p-4",
      md: "gap-4 p-6",
      lg: "gap-6 p-8",
    },
  },
  defaults: { variant: "surface", padding: "md" },
});

export type CardProps = ComponentProps<"div"> & VariantPropsOf<typeof cardVariants>;

/** Surface that groups related content. Compose with the Card* parts below. */
export function Card({ variant, padding, className, ...props }: CardProps) {
  return <div data-slot="card" className={cardVariants({ variant, padding, className })} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("text-title font-semibold", className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("flex flex-col gap-3", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center gap-3", className)} {...props} />;
}
