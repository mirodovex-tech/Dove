import { Cloud, CloudRain, CloudSun, Moon, Sun, Sunrise, Wind } from 'lucide-react';
import { cx } from './ui';
import type { TimeOfDay } from '../lib/types';

export function MinimalWeatherIcon({
  seed,
  timeOfDay,
  active,
}: {
  seed: number;
  timeOfDay?: TimeOfDay | null;
  active?: boolean;
}) {
  const cls = cx(
    'h-[18px] w-[18px] shrink-0 transition-colors',
    active ? 'text-zinc-700' : 'text-zinc-400',
  );
  const props = { className: cls, strokeWidth: 1.5, 'aria-hidden': true as const };

  if (timeOfDay === 'evening') return <Moon {...props} />;
  if (timeOfDay === 'morning') return seed % 2 === 0 ? <Sunrise {...props} /> : <CloudSun {...props} />;
  if (timeOfDay === 'afternoon') return <Sun {...props} />;

  const mod = Math.abs(seed) % 6;
  if (mod === 0) return <Moon {...props} />;
  if (mod === 1) return <Cloud {...props} />;
  if (mod === 2) return <CloudRain {...props} />;
  if (mod === 3) return <Sun {...props} />;
  if (mod === 4) return <Wind {...props} />;
  return <CloudSun {...props} />;
}

export function formatMinimalDayLabel(dateStr: string, todayStr: string): string {
  const toUtcDate = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const target = toUtcDate(dateStr);
  const today = toUtcDate(todayStr);
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);

  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays >= 2 && diffDays <= 6) {
    return target
      .toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
      .toLowerCase();
  }
  return target
    .toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
    .toLowerCase();
}
