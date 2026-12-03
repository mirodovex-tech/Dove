import { cx } from './ui';

const DEFAULT_COLOR = '#78716c';

const SIZES = {
  sm: 'h-9 w-9 rounded-xl text-base',
  md: 'h-11 w-11 rounded-2xl text-xl',
  lg: 'h-14 w-14 rounded-2xl text-2xl',
} as const;

/** A habit's emoji (or its initial) on a tinted square. */
export function HabitIcon({
  icon,
  color,
  name,
  size = 'md',
}: {
  icon: string | null;
  color: string | null;
  name: string;
  size?: keyof typeof SIZES;
}) {
  const tint = color ?? DEFAULT_COLOR;
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center font-semibold', SIZES[size])}
      style={{ backgroundColor: `${tint}1f`, color: tint }}
      aria-hidden
    >
      {icon || name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
