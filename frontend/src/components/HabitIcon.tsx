import {
  BookOpen,
  Brain,
  Briefcase,
  Check,
  Clock,
  Code2,
  Coffee,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Moon,
  Music,
  PenLine,
  Shield,
  Sparkles,
  Sun,
  Target,
  Zap,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  zap: Zap,
  flame: Flame,
  bookopen: BookOpen,
  book: BookOpen,
  brain: Brain,
  dumbbell: Dumbbell,
  heart: Heart,
  sparkles: Sparkles,
  sun: Sun,
  moon: Moon,
  target: Target,
  code: Code2,
  code2: Code2,
  briefcase: Briefcase,
  clock: Clock,
  check: Check,
  coffee: Coffee,
  droplets: Droplets,
  footprints: Footprints,
  music: Music,
  penline: PenLine,
  shield: Shield,
};

export function HabitIcon({
  icon,
  name,
  size = 'md',
}: {
  icon: string | null;
  color?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'h-8 w-8 text-sm rounded-xl',
    md: 'h-9 w-9 text-base rounded-xl',
    lg: 'h-11 w-11 text-lg rounded-2xl',
  }[size];

  const iconSize = {
    sm: 'h-4 w-4',
    md: 'h-4 w-4',
    lg: 'h-5 w-5',
  }[size];

  const trimmed = icon?.trim() ?? '';
  const IconComp = trimmed ? ICON_MAP[trimmed.toLowerCase().replace(/[-_\s]/g, '')] : undefined;
  const isAsciiWord = /^[a-z0-9_-]{3,}$/i.test(trimmed);
  const letter = name.trim().charAt(0).toUpperCase() || '•';

  return (
    <span
      className={`flex shrink-0 items-center justify-center border border-white/[0.12] bg-white/[0.04] font-semibold text-zinc-200 ${sizes}`}
      aria-hidden
    >
      {IconComp ? (
        <IconComp className={iconSize} />
      ) : trimmed && !isAsciiWord ? (
        trimmed
      ) : (
        letter
      )}
    </span>
  );
}
