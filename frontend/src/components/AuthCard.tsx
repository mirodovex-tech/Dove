/**
 * The auth card - the signed-off design, and the only login UI.
 *
 * Yellow slime at the top with a drip edge, a sleeping blob on the corner of
 * the white card, pale-yellow fields, one dark-green button. All SVG, so it
 * stays crisp at any width and needs no image assets.
 */
import type { ReactNode } from 'react';

/** The yellow ground: rounded top edge, irregular drip along the bottom. */
function SlimeBackdrop() {
  return (
    <svg
      viewBox="0 0 420 300"
      preserveAspectRatio="none"
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-[280px] w-full"
    >
      <path
        fill="var(--color-dove)"
        d="M24 0H396A24 24 0 0 1 420 24V196
           C404 214 392 232 374 228
           C352 223 348 196 332 194
           C312 191 306 214 288 218
           C268 222 262 199 244 197
           C226 195 220 224 200 226
           C180 228 176 203 158 201
           C138 199 132 226 112 228
           C92 230 86 205 66 203
           C46 201 40 226 22 222
           C10 219 4 208 0 196
           V24A24 24 0 0 1 24 0Z"
      />
      {/* The glint along the top-left curve. */}
      <path
        d="M46 34C80 22 128 24 166 34"
        fill="none"
        stroke="var(--color-dove-soft)"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The yellow tongue rising from the bottom edge of the card. */
function SlimeFooter() {
  return (
    <svg
      viewBox="0 0 260 96"
      preserveAspectRatio="none"
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[74px] w-full"
    >
      <path
        fill="var(--color-dove)"
        d="M0 96V40C30 26 52 54 78 56C108 58 122 16 152 18C184 20 192 62 220 66C238 69 250 50 260 44V96Z"
      />
      <path
        d="M52 54C80 44 108 62 136 64"
        fill="none"
        stroke="var(--color-dove-soft)"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The little blob asleep on the corner of the card, with his z's. */
function SleepyBlob() {
  return (
    <div aria-hidden className="pointer-events-none absolute -top-8 -right-1 h-[80px] w-[104px]">
      <svg viewBox="0 0 112 86" className="h-full w-full">
        {/* z z z, climbing up and away from him */}
        <text x="42" y="26" fontSize="10" fontWeight="800" fill="var(--color-ink)" opacity="0.8">
          z
        </text>
        <text x="54" y="18" fontSize="12" fontWeight="800" fill="var(--color-ink)" opacity="0.9">
          z
        </text>
        <text x="68" y="10" fontSize="14" fontWeight="800" fill="var(--color-ink)">
          z
        </text>

        <path
          fill="var(--color-dove)"
          d="M14 58C8 46 16 36 28 35C34 27 46 25 54 30C64 24 76 29 79 38C89 40 94 49 90 57C94 66 87 74 76 73C70 79 59 78 55 72C47 77 36 76 32 70C22 73 12 67 14 58Z"
        />
        {/* Closed eyes and a small smile: asleep, not blank. */}
        <path
          d="M36 51C39 54 43 54 46 51M62 50C65 53 69 53 72 50M50 60C53 63 57 63 60 60"
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="relative mx-auto w-[min(420px,calc(100vw-2rem))]">
      <div className="relative rounded-[26px] bg-white">
        {/* The yellow band behind the top of the card. The drip is allowed to
            hang past the band; the white card below paints over its middle and
            the drips show at the edges, the way the design has them. */}
        <div className="relative h-[104px] rounded-t-[26px] bg-dove">
          <SlimeBackdrop />
        </div>

        <div className="relative px-3">
          <div className="relative rounded-[20px] bg-white px-6 pb-8 pt-8 shadow-[0_12px_40px_rgba(31,36,33,0.12)] sm:px-7">
            <SleepyBlob />
            <h1 className="text-[24px] font-extrabold leading-tight tracking-tight text-ink sm:text-[26px]">
              {title}
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-ink/60">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
        </div>

        {/* The tongue, and the yellow under the card's feet. */}
        <div className="relative h-[74px] overflow-hidden rounded-b-[26px] bg-white">
          <SlimeFooter />
        </div>
      </div>
    </div>
  );
}
