// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/ui/button.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import type { ComponentProps } from "react";
import { variants, type VariantPropsOf } from "../../lib/variants";

export const buttonVariants = variants({
  base: [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap select-none",
    "font-medium rounded-md outline-none",
    "transition-[background-color,color,box-shadow,transform] duration-micro ease-swish",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  ],
  variants: {
    variant: {
      primary: "bg-primary text-primary-foreground hover:bg-primary/90",
      accent: "bg-accent text-accent-foreground hover:bg-accent/90",
      outline: "border bg-surface hover:bg-muted",
      ghost: "hover:bg-muted",
      danger: "bg-danger text-danger-foreground hover:bg-danger/90",
    },
    size: {
      sm: "h-8 px-3 text-sm",
      md: "h-9 px-4 text-sm",
      lg: "h-11 px-6 text-base",
      icon: "size-9",
    },
  },
  defaults: { variant: "primary", size: "md" },
});

export type ButtonProps = ComponentProps<"button"> &
  VariantPropsOf<typeof buttonVariants>;

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
