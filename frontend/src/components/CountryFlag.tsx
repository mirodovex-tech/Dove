import * as FlagIcons from 'country-flag-icons/react/3x2';
import type { FlagComponent } from 'country-flag-icons/react/3x2';
import { cx } from './ui';

const FLAG_MAP = FlagIcons as unknown as Record<string, FlagComponent | undefined>;

export function CountryFlag({
  code,
  name,
  className,
}: {
  code: string;
  name?: string;
  className?: string;
}) {
  const upper = code.trim().toUpperCase();
  const Flag = FLAG_MAP[upper];

  if (!Flag) {
    return (
      <span
        aria-label={name ?? upper}
        className={cx(
          'inline-flex h-4 w-6 shrink-0 items-center justify-center rounded-[3px] border border-white/15 bg-zinc-800 text-[9px] font-bold text-zinc-300',
          className,
        )}
      >
        {upper}
      </span>
    );
  }

  return (
    <Flag
      title={name ?? upper}
      aria-label={name ?? upper}
      className={cx(
        'inline-block h-4 w-6 shrink-0 rounded-[3px] ring-1 ring-black/15 shadow-xs',
        className,
      )}
    />
  );
}
