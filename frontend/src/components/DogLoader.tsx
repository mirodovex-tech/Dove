/*
 * From Uiverse.io by Emmaline-ozi - https://uiverse.io/Emmaline-ozi/angry-dragon-5
 * MIT License, Copyright (c) elijahgummer (Elijah W Gummer), Emmaline-ozi (Ngozi O-G)
 *
 * Styles live in index.css under .uiverse-dog-*. The artwork uses vmax units,
 * so it already scales with the viewport — this file only owns the markup.
 */
import { cx } from './ui';

export function DogLoader({
  label = 'Fetching your schedule…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={cx('flex w-full flex-col items-center justify-center', className)}>
      <div
        className="uiverse-dog-main"
        role="img"
        aria-label={label}
      >
        <div className="uiverse-dog">
          <div className="uiverse-dog-paws">
            <div className="uiverse-dog-bl-leg uiverse-dog-leg">
              <div className="uiverse-dog-bl-paw uiverse-dog-paw" />
              <div className="uiverse-dog-bl-top uiverse-dog-top" />
            </div>
            <div className="uiverse-dog-fl-leg uiverse-dog-leg">
              <div className="uiverse-dog-fl-paw uiverse-dog-paw" />
              <div className="uiverse-dog-fl-top uiverse-dog-top" />
            </div>
            <div className="uiverse-dog-fr-leg uiverse-dog-leg">
              <div className="uiverse-dog-fr-paw uiverse-dog-paw" />
              <div className="uiverse-dog-fr-top uiverse-dog-top" />
            </div>
          </div>

          <div className="uiverse-dog-body">
            <div className="uiverse-dog-tail" />
          </div>

          <div className="uiverse-dog-head">
            <div className="uiverse-dog-snout">
              <div className="uiverse-dog-eyes">
                <div className="uiverse-dog-eye-l" />
                <div className="uiverse-dog-eye-r" />
              </div>
            </div>
          </div>

          <div className="uiverse-dog-head-c">
            <div className="uiverse-dog-ear-r" />
            <div className="uiverse-dog-ear-l" />
          </div>
        </div>
      </div>
      {label ? (
        <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</p>
      ) : null}
    </div>
  );
}
