/**
 * SwishyLab — a scratch route for judging the Morphing Line Face as Dove's face.
 *
 * Three sizes side by side: the hero size it would occupy on the chat screen,
 * the small size it would occupy as a companion, and a mood strip. Delete this
 * file and its route when the decision is made.
 */
import { MorphingLineFaceCopy } from '@/components/swishy/morphing-line-face-copy';

export default function SwishyLab() {
  return (
    <div style={{ minHeight: '100vh', background: '#111', padding: 24, color: '#eee' }}>
      <h1 style={{ fontFamily: 'ui-sans-serif, system-ui', fontSize: 18, marginBottom: 4 }}>
        Morphing Line Face — candidate for Dove
      </h1>
      <p style={{ opacity: 0.6, fontSize: 13, marginBottom: 24 }}>
        Props: fit="contain". Ink and background are the scene defaults.
      </p>

      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <figure style={{ margin: 0 }}>
          <div style={{ width: 360, height: 360, borderRadius: 24, overflow: 'hidden' }}>
            <MorphingLineFaceCopy fit="contain" style={{ width: '100%' }} />
          </div>
          <figcaption style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>360 px — hero size</figcaption>
        </figure>

        <figure style={{ margin: 0 }}>
          <div style={{ width: 96, height: 96, borderRadius: 24, overflow: 'hidden' }}>
            <MorphingLineFaceCopy fit="contain" style={{ width: '100%' }} />
          </div>
          <figcaption style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>96 px — companion size</figcaption>
        </figure>

        <figure style={{ margin: 0 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, overflow: 'hidden' }}>
            <MorphingLineFaceCopy fit="contain" style={{ width: '100%' }} />
          </div>
          <figcaption style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>44 px — avatar size</figcaption>
        </figure>
      </div>
    </div>
  );
}
