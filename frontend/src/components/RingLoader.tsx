/*
 * From Uiverse.io by ZacharyCrespin - https://uiverse.io/ZacharyCrespin/soft-bear-48
 * MIT License, Copyright (c) Nawsome, Nawsome, ZacharyCrespin (Zachary Crespin)
 */
import { cx } from './ui';

export function RingLoader({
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
      <svg className="uiverse-ring-loader" width="240" height="240" viewBox="0 0 240 240" aria-hidden>
        <circle
          className="uiverse-ring uiverse-ring-a"
          cx="120"
          cy="120"
          r="105"
          fill="none"
          stroke="#000"
          strokeWidth="20"
          strokeDasharray="0 660"
          strokeDashoffset="-330"
          strokeLinecap="round"
        />
        <circle
          className="uiverse-ring uiverse-ring-b"
          cx="120"
          cy="120"
          r="35"
          fill="none"
          stroke="#000"
          strokeWidth="20"
          strokeDasharray="0 220"
          strokeDashoffset="-110"
          strokeLinecap="round"
        />
        <circle
          className="uiverse-ring uiverse-ring-c"
          cx="85"
          cy="120"
          r="70"
          fill="none"
          stroke="#000"
          strokeWidth="20"
          strokeDasharray="0 440"
          strokeLinecap="round"
        />
        <circle
          className="uiverse-ring uiverse-ring-d"
          cx="155"
          cy="120"
          r="70"
          fill="none"
          stroke="#000"
          strokeWidth="20"
          strokeDasharray="0 440"
          strokeLinecap="round"
        />
      </svg>
      <span className="sr-only">{label}</span>
    </div>
  );
}
