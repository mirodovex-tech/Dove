const FALLBACK_COLOR = '#27272a';

export function HabitIcon({
  icon,
  color,
  name,
  size = 'md',
}: {
  icon: string | null;
  color: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'h-8 w-8 text-sm rounded-xl',
    md: 'h-10 w-10 text-lg rounded-2xl',
    lg: 'h-12 w-12 text-xl rounded-2xl',
  }[size];

  const letter = name.trim().charAt(0).toUpperCase() || '•';
  const accent = color ?? FALLBACK_COLOR;

  return (
    <span
      className={`flex shrink-0 items-center justify-center border border-white/10 font-semibold ${sizes}`}
      style={{ backgroundColor: `${accent}24`, color: color ? accent : '#e4e4e7' }}
      aria-hidden
    >
      {icon || letter}
    </span>
  );
}
