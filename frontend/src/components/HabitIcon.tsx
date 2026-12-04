import {
  Activity,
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
  Lightbulb,
  Moon,
  Music,
  PenLine,
  Rocket,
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
  lightbulb: Lightbulb,
  rocket: Rocket,
  activity: Activity,
  '🏋️': Dumbbell,
  '🏋': Dumbbell,
  '💪': Dumbbell,
  '🦵': Activity,
  '🧘': Sparkles,
  '🎯': Target,
  '🚀': Rocket,
  '💡': Lightbulb,
  '📝': PenLine,
  '🔥': Flame,
  '⚡': Zap,
  '💻': Code2,
  '💼': Briefcase,
  '📚': BookOpen,
  '🧠': Brain,
  '❤️': Heart,
  '☕': Coffee,
  '💧': Droplets,
  '👟': Footprints,
  '🎵': Music,
  '☀️': Sun,
  '🌙': Moon,
  '⏰': Clock,
};

function inferIconFromName(name: string): LucideIcon | null {
  const lower = name.toLowerCase();
  if (/\b(workout|gym|push|pull|leg|squat|strength|lift|fitness|train)\b/.test(lower)) return Dumbbell;
  if (/\b(run|walk|jog|cardio|step|zone 2)\b/.test(lower)) return Footprints;
  if (/\b(stretch|mobility|recover|yoga|meditat|breath)\b/.test(lower)) return Sparkles;
  if (/\b(code|software|ai|app|build|dev)\b/.test(lower)) return Code2;
  if (/\b(business|sales|client|outreach|revenue|market)\b/.test(lower)) return Briefcase;
  if (/\b(read|study|learn|review|book)\b/.test(lower)) return BookOpen;
  if (/\b(write|journal|note|plan|log)\b/.test(lower)) return PenLine;
  if (/\b(water|hydrat)\b/.test(lower)) return Droplets;
  if (/\b(sleep|night|evening)\b/.test(lower)) return Moon;
  if (/\b(morning|wake)\b/.test(lower)) return Sun;
  return null;
}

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
  const normalized = trimmed.toLowerCase().replace(/[\ufe0f\u200d]/g, '').replace(/[-_\s]/g, '');
  const IconComp =
    (trimmed ? ICON_MAP[trimmed] ?? ICON_MAP[normalized] : undefined) ?? inferIconFromName(name);
  const letter = name.trim().charAt(0).toUpperCase() || '•';

  return (
    <span
      className={`flex shrink-0 items-center justify-center border border-zinc-200 bg-zinc-100 font-semibold text-zinc-900 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-zinc-100 ${sizes}`}
      aria-hidden
    >
      {IconComp ? <IconComp className={iconSize} /> : letter}
    </span>
  );
}
