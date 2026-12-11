/**
 * SwishyLab — the face review bench. Not a product screen.
 *
 * Shows each mood, then plays a real sentence through the lip-sync and prints
 * the frame the mouth is on, so a human can check the sync without waiting for
 * a chat.
 */
import { useMemo, useState } from 'react';
import { DoveFace, MOOD_FRAME, MOOD_LABEL, MOOD_POSE, type DoveMood } from '@/components/dove/DoveFace';
import { makeLipSync } from '@/components/dove3d/lipsync';
import { makeFaceTalk, _faceTalkInternals } from '@/components/dove/face-talk';

const MOODS: DoveMood[] = ['idle', 'celebratory', 'focused', 'encouraging', 'empathetic', 'inquisitive'];
const LINE = 'Mabel, my best mate, bumped into me.';

export default function SwishyLab() {
  const [mood, setMood] = useState<DoveMood>('idle');
  const [playing, setPlaying] = useState(false);

  const sync = useMemo(() => makeLipSync(LINE, 3000), []);
  const talk = useMemo(() => makeFaceTalk(sync, { pose: MOOD_POSE[mood] }), [sync, mood]);

  // What the mouth does across one sentence, sampled every 1/10s.
  const trace = useMemo(() => {
    const rows: Array<{ t: number; shape: string; ratio: number }> = [];
    for (let t = 0; t < 3000; t += 100) {
      const f = talk.frameFor(t);
      rows.push({ t, shape: sync.shapeAt(t), ratio: talk.ratioAt(f) });
    }
    return rows;
  }, [talk, sync]);

  return (
    <div style={{ minHeight: '100vh', background: '#fafafa', padding: 26, fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>
      <div style={{ background: '#0b0b0c', color: '#e9e9ea', borderRadius: 20, padding: 22, marginBottom: 20 }}>
        <h1 style={{ fontSize: 16, margin: '0 0 3px' }}>Dove&apos;s face</h1>
        <p style={{ opacity: 0.5, fontSize: 12, margin: '0 0 18px' }}>
          Frozen per mood. Talks when given a sentence.
        </p>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {MOODS.map((m) => (
            <figure key={m} style={{ margin: 0, textAlign: 'center' }}>
              <button
                onClick={() => setMood(m)}
                style={{ border: m === mood ? '2px solid #f7ff6e' : '2px solid transparent',
                         borderRadius: 18, padding: 0, background: 'none', cursor: 'pointer', lineHeight: 0 }}
              >
                <DoveFace mood={m} size={92} />
              </button>
              <figcaption style={{ fontSize: 11.5, marginTop: 8, fontWeight: 600 }}>{m}</figcaption>
              <div style={{ fontSize: 10, opacity: 0.45 }}>
                f{MOOD_FRAME[m]} · pose {MOOD_POSE[m]} · {MOOD_LABEL[m]}
              </div>
            </figure>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 22, alignItems: 'start' }}>
        <div style={{ background: '#fff', border: '1px solid #e6e6e9', borderRadius: 18, padding: 18, textAlign: 'center' }}>
          <DoveFace
            mood={mood}
            size={210}
            speech={playing ? LINE : null}
            speechDurationMs={3000}
          />
          <div style={{ marginTop: 12 }}>
            <button
              onClick={() => setPlaying((p) => !p)}
              style={{ background: '#121212', color: '#fff', border: 0, borderRadius: 10,
                       padding: '9px 18px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
            >
              {playing ? 'Stop' : 'Speak the line'}
            </button>
          </div>
          <div style={{ fontSize: 11, color: '#8a8a93', marginTop: 9, maxWidth: 210 }}>&ldquo;{LINE}&rdquo;</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e6e6e9', borderRadius: 18, padding: 18 }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em', color: '#6b6b73', marginBottom: 12 }}>
            Mouth across &ldquo;{LINE}&rdquo; — {mood}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 96 }}>
            {trace.map((r) => (
              <div key={r.t} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                <div style={{ width: '100%', height: Math.max(2, r.ratio * 88),
                              background: r.shape === 'MBP' ? '#c9ccd2' : '#121212', borderRadius: 2 }} />
                <div style={{ fontSize: 8, color: '#a5a5ad', marginTop: 4 }}>{Math.round(r.t / 100) / 10}s</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10.5, color: '#8a8a93', marginTop: 10 }}>
            Grey bars are m/b/p closures — the mouth has to be shut there.
          </div>
        </div>
      </div>

      <div style={{ marginTop: 20, fontSize: 11, color: '#8a8a93' }}>
        pose windows: {[0, 1, 2, 3, 4, 6].map((p) => {
          const l = _faceTalkInternals.ladderFor(p);
          return `p${p}: ${l.first}–${l.last}`;
        }).join('   ')}
      </div>
    </div>
  );
}
