/*
 * From Uiverse.io by louloudev59 - https://uiverse.io/louloudev59/modern-cougar-64
 * MIT License, Copyright (c) miocene - https://codepen.io/miocene/pen/eYbazKN, louloudev59 (Louis)
 *
 * The markup and CSS live in index.css under .uiverse-eating-*, so this file
 * only wires it into React. The artwork is a fixed 800x600 scene, so it is
 * scaled to the container rather than re-flowed.
 */
import { useEffect, useRef, useState } from 'react';
import { cx } from './ui';

export function EatingLoader({
  label = 'Dove is working on your week…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  // The scene is drawn at exactly 800x600. Shrink it to whatever room we have.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const fit = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.min(1, width / 800));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={cx('flex w-full flex-col items-center', className)}>
      <div
        ref={boxRef}
        className="uiverse-eating-fit"
        style={{ ['--uiverse-eat-scale' as string]: scale }}
        role="img"
        aria-label={label}
      >
        <div className="uiverse-eating-frame">
          <div className="uiverse-eating-scene1">
            <div className="uiverse-eating-boy">
              <div className="uiverse-eating-boy__head">
                <div className="uiverse-eating-boy__hair" />
                <div className="uiverse-eating-boy__eyes" />
                <div className="uiverse-eating-boy__mouth" />
                <div className="uiverse-eating-boy__cheeks" />
              </div>
              <div className="uiverse-eating-noodle" />
              <div className="uiverse-eating-boy__leftArm">
                <div className="uiverse-eating-chopsticks" />
              </div>
            </div>
            <div className="uiverse-eating-plate" />
            <div className="uiverse-eating-rightArm" />
          </div>
          <div className="uiverse-eating-scene2">5 minutes later</div>
        </div>
      </div>
      {label ? (
        <p className="mt-2 text-center text-xs font-medium text-[#8A9189] dark:text-zinc-400">
          {label}
        </p>
      ) : null}
    </div>
  );
}
