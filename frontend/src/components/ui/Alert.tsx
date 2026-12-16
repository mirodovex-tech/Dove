import type { ReactNode } from 'react';

const TONES = {
  error: 'border-red-200 bg-red-50 text-red-700',
  success: 'border-sage-soft bg-sage-pale text-sage',
  info: 'border-line bg-paper text-ink/70',
} as const;

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-sm font-medium ${TONES[tone]}`}
    >
      {children}
    </p>
  );
}
