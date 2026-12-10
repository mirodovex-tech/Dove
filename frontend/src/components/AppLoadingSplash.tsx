/*
 * From Uiverse.io by ZacharyCrespin - https://uiverse.io/ZacharyCrespin/soft-bear-48
 * MIT License, Copyright (c) Nawsome, Nawsome, ZacharyCrespin (Zachary Crespin)
 *
 * Shows while the workspace boots. The eating loader is the scene from
 * louloudev59; its credit lives at the top of EatingLoader.tsx.
 */
import { EatingLoader } from './EatingLoader';
import { Button } from './ui';

export function AppLoadingSplash({
  statusLabel = 'Loading your workspace…',
  onContinue,
}: {
  statusLabel?: string;
  onContinue?: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-[#FFFDF9] px-4 py-8 text-zinc-900 dark:bg-[#050507] dark:text-zinc-100">
      <EatingLoader label={statusLabel} className="max-w-[min(92vw,640px)]" />
      {onContinue && (
        <Button size="sm" variant="secondary" onClick={onContinue}>
          Continue
        </Button>
      )}
    </div>
  );
}
