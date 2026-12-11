/**
 * The rig workbench, at /rig.
 *
 * Not a product screen: this is where every expression is checked against the
 * face that was approved, and where the things the fixed loop could not do are
 * demonstrated. If it does not look right here, it does not ship.
 */
import { useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import {
  EXPRESSIONS,
  FaceSvg,
  useDoveRig,
  type ExpressionName,
} from '@/lib/doveRig';

const NAMES = Object.keys(EXPRESSIONS) as ExpressionName[];

/** Which shipped mood to stand the rig's pose next to, where one exists. */
const COMPARE: Partial<Record<ExpressionName, 'idle' | 'celebratory' | 'focused' | 'encouraging' | 'empathetic' | 'inquisitive'>> = {
  idle: 'idle',
  celebratory: 'celebratory',
  focused: 'focused',
  encouraging: 'encouraging',
  empathetic: 'empathetic',
  inquisitive: 'inquisitive',
};

export default function RigLab() {
  const { face, setMood, blink, look, rig } = useDoveRig('idle');
  const [mood, setCurrentMood] = useState<ExpressionName>('idle');

  const choose = (name: ExpressionName) => {
    setCurrentMood(name);
    setMood(name);
  };

  return (
    <div className="min-h-screen bg-cream px-4 py-8 text-ink">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-extrabold tracking-tight">Dove rig</h1>
        <p className="mt-1 text-sm text-muted">
          The live face, next to the approved one. Left is the rig; right is the Swishy frame we
          shipped.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <div className="aspect-square overflow-hidden rounded-3xl bg-dove">
              <FaceSvg face={face} />
            </div>
            <p className="mt-2 text-center text-sm font-semibold">Rig — {mood}</p>
          </div>
          <div>
            <div className="aspect-square overflow-hidden rounded-3xl">
              <DoveFace size={360} mood={COMPARE[mood] ?? 'idle'} loadFonts={false} />
            </div>
            <p className="mt-2 text-center text-sm font-semibold">
              Shipped — {COMPARE[mood] ?? 'n/a'}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => blink()}
            className="rounded-xl bg-ink px-4 py-2 text-sm font-bold text-dove"
          >
            Blink now
          </button>
          <button
            type="button"
            onClick={() => {
              look(-22, -12);
              setTimeout(() => look(0, 0), 1400);
            }}
            className="rounded-xl border border-line bg-paper px-4 py-2 text-sm font-bold"
          >
            Look left
          </button>
          <button
            type="button"
            onClick={() => {
              look(22, 14);
              setTimeout(() => look(0, 0), 1400);
            }}
            className="rounded-xl border border-line bg-paper px-4 py-2 text-sm font-bold"
          >
            Look right
          </button>
          <span className="self-center text-xs text-muted">
            auto-blink: {rig.expression ? 'on' : 'off'}
          </span>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          {NAMES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => choose(name)}
              className={`rounded-2xl border-2 p-2 text-left transition ${
                mood === name ? 'border-sage bg-white' : 'border-line bg-paper hover:border-sage-soft'
              }`}
            >
              <div className="aspect-square overflow-hidden rounded-xl bg-dove">
                <FaceSvg face={EXPRESSIONS[name]} />
              </div>
              <p className="mt-1.5 truncate text-[12px] font-bold capitalize">{name}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
