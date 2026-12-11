/**
 * The moment between signing in and the app arriving.
 *
 * Dove's yellow, the bouncing dots, and a line that tells you what is actually
 * happening instead of a spinner with nothing to say.
 */
import { useEffect, useState } from 'react';
import { BounceLoaderCopy } from '@/components/swishy/bounce-loader-copy';

const LINES = ['Opening your day…', 'Checking what you already did…', 'Almost there…'];

export function DoveLoader({ label }: { label?: string }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setIndex((i) => Math.min(i + 1, LINES.length - 1)), 1100);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-dove text-ink">
      <div className="flex flex-col items-center px-6 text-center">
        <div className="w-[min(240px,62vw)] overflow-hidden rounded-2xl">
          <BounceLoaderCopy
            fit="contain"
            backgroundColor="#f7ff6e"
            inkColor="#0a0a0a"
            loadFonts={false}
            style={{ width: '100%', aspectRatio: '16 / 9' }}
          />
        </div>
        <p className="mt-4 text-[17px] font-extrabold tracking-tight" aria-live="polite">
          {label ?? LINES[index]}
        </p>
      </div>
    </div>
  );
}

export default DoveLoader;
