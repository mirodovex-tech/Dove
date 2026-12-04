/*
 * From Uiverse.io by ZacharyCrespin - https://uiverse.io/ZacharyCrespin/soft-bear-48
 * MIT License, Copyright (c) Nawsome, Nawsome, ZacharyCrespin (Zachary Crespin)
 */
import { RingLoader } from './RingLoader';
import { Button } from './ui';

export function AppLoadingSplash({
  statusLabel = 'Loading your workspace…',
  onContinue,
}: {
  statusLabel?: string;
  onContinue?: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#fafafa] px-4 py-10 text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
      <RingLoader label={statusLabel} />
      <p className="text-xs font-medium tracking-wide text-zinc-500 dark:text-zinc-400">{statusLabel}</p>
      {onContinue && (
        <Button size="sm" variant="secondary" onClick={onContinue}>
          Continue
        </Button>
      )}
    </div>
  );
}
