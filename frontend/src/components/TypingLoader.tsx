/*
 * From Uiverse.io by aaronross1 - https://uiverse.io/aaronross1/wicked-rat-49
 * MIT License, Copyright (c) mobinkakei, mobinkakei (Mobeen), aaronross1
 */
import { cx } from './ui';

export function TypingLoader({
  label = 'Loading',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cx('inline-flex items-center justify-center', className)}
      role="status"
      aria-label={label}
    >
      <div className="uiverse-typing-indicator" aria-hidden>
        <div className="uiverse-typing-circle" />
        <div className="uiverse-typing-circle" />
        <div className="uiverse-typing-circle" />
        <div className="uiverse-typing-shadow" />
        <div className="uiverse-typing-shadow" />
        <div className="uiverse-typing-shadow" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
