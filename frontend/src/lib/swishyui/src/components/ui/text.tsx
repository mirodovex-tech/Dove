// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/ui/text.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import type { ComponentProps, ElementType } from "react";
import { variants, type VariantPropsOf } from "../../lib/variants";

export const textVariants = variants({
  base: "text-pretty",
  variants: {
    variant: {
      display: "text-display font-semibold text-balance",
      headline: "text-headline font-semibold text-balance",
      title: "text-title font-semibold",
      lead: "text-lead",
      body: "text-base leading-relaxed",
      caption: "text-caption",
      eyebrow: "text-caption font-medium uppercase tracking-[0.14em]",
    },
    tone: {
      default: "",
      muted: "text-muted-foreground",
      accent: "text-accent",
    },
    align: {
      inherit: "",
      start: "text-left",
      center: "text-center",
      end: "text-right",
    },
  },
  defaults: { variant: "body", tone: "default", align: "inherit" },
});

const defaultElement = { display: "h1", headline: "h2", title: "h3" } as const;

export type TextProps = Omit<ComponentProps<"p">, "ref"> &
  VariantPropsOf<typeof textVariants> & {
    /** Element to render. Defaults to h1/h2/h3 for display/headline/title, p otherwise. */
    as?: ElementType;
  };

/** Typography on the semantic type scale: display down to caption, with tone and alignment. */
export function Text({ variant = "body", tone, align, as, className, ...props }: TextProps) {
  const Tag: ElementType = as ?? (variant in defaultElement ? defaultElement[variant as keyof typeof defaultElement] : "p");
  return <Tag data-slot="text" data-variant={variant} className={textVariants({ variant, tone, align, className })} {...props} />;
}
