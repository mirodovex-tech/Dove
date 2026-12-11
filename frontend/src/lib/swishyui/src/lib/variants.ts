// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/variants.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import { cn, type ClassValue } from "./cn";

type VariantMap = Record<string, Record<string, ClassValue>>;

type VariantProps<V extends VariantMap> = {
  [K in keyof V]?: keyof V[K];
};

type Config<V extends VariantMap> = {
  base?: ClassValue;
  variants: V;
  defaults: { [K in keyof V]: keyof V[K] };
  compound?: Array<VariantProps<V> & { class: ClassValue }>;
};

/**
 * Typed variant resolver. Returns a function mapping variant props to a
 * class string, with defaults and compound variants.
 */
export function variants<V extends VariantMap>(config: Config<V>) {
  const fn = (props: VariantProps<V> & { className?: string } = {}) => {
    const resolved = { ...config.defaults } as { [K in keyof V]: keyof V[K] };
    for (const key in config.variants) {
      const value = props[key];
      if (value !== undefined) resolved[key] = value as keyof V[typeof key];
    }

    const classes: ClassValue[] = [config.base];
    for (const key in config.variants) {
      classes.push(config.variants[key][resolved[key] as string]);
    }
    for (const { class: cls, ...match } of config.compound ?? []) {
      const hit = Object.entries(match).every(
        ([k, v]) => resolved[k as keyof V] === v,
      );
      if (hit) classes.push(cls);
    }
    classes.push(props.className);
    return cn(...classes);
  };
  return fn;
}

export type VariantPropsOf<T> = T extends (props?: infer P) => string
  ? Omit<NonNullable<P>, "className">
  : never;
