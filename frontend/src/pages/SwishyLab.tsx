/**
 * SwishyLab — mood sheet plus a live render of the real reply component.
 *
 * The chat route needs auth, so this mounts `DoveCardList` with mock replies to
 * prove the face actually follows `bubble_mood` in situ. Delete when done.
 */
import { DoveFace, MOOD_FRAME, MOOD_LABEL, type DoveMood } from '@/components/dove/DoveFace';
import { DoveCardList } from '@/components/DoveCards';
import type { BubbleMood } from '@/lib/types';

const MOODS: DoveMood[] = ['idle','celebratory','focused','encouraging','empathetic','inquisitive'];
const SIZES = [[96,'companion'],[56,'header'],[36,'inline']] as const;

const card = (title: string, body: string) => ({
  type: 'dove_message' as const, title, body, items: null, video_query: null, action_label: null, video: null,
});

const REPLIES: Array<{ label: string; mood: BubbleMood; body: string }> = [
  { label: 'celebratory → celebratory', mood: 'celebratory', body: 'Five for five. That is a clean sweep.' },
  { label: 'encouraging → encouraging', mood: 'encouraging', body: 'Two done, one to go. You are close.' },
  { label: 'focused → focused', mood: 'focused', body: 'Here is the plan for the next 90 minutes.' },
  { label: 'encouraging + bad news → empathetic', mood: 'encouraging', body: 'You missed three days this week. Tough week.' },
];

export default function SwishyLab() {
  return (
    <div style={{ minHeight:'100vh', background:'#fafafa', padding:28, fontFamily:'ui-sans-serif, system-ui, sans-serif' }}>

      <div style={{ background:'#0b0b0c', color:'#e9e9ea', borderRadius:20, padding:24, marginBottom:28 }}>
        <h1 style={{ fontSize:17, margin:'0 0 4px' }}>Dove&apos;s face — one frame per mood</h1>
        <p style={{ opacity:.55, fontSize:12.5, margin:'0 0 22px' }}>Frozen, not looping.</p>
        <div style={{ display:'flex', gap:26, flexWrap:'wrap' }}>
          {MOODS.map((m) => (
            <figure key={m} style={{ margin:0, textAlign:'center' }}>
              <DoveFace mood={m} size={132} />
              <figcaption style={{ fontSize:12.5, marginTop:10, fontWeight:600 }}>{m}</figcaption>
              <div style={{ fontSize:11, opacity:.5 }}>f{MOOD_FRAME[m]} · {MOOD_LABEL[m]}</div>
            </figure>
          ))}
        </div>
        <div style={{ display:'flex', gap:22, alignItems:'flex-end', marginTop:26 }}>
          {SIZES.map(([sz, label]) => (
            <div key={label} style={{ textAlign:'center' }}>
              <DoveFace mood="encouraging" size={sz} />
              <div style={{ fontSize:11, opacity:.5, marginTop:6 }}>{sz} {label}</div>
            </div>
          ))}
        </div>
      </div>

      <h2 style={{ fontSize:12, textTransform:'uppercase', letterSpacing:'.08em',
                   color:'#6b6b73', margin:'0 0 14px' }}>
        Live: the real reply component, face driven by bubble_mood
      </h2>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:18 }}>
        {REPLIES.map((r) => (
          <div key={r.label} style={{ background:'#fff', border:'1px solid #e6e6e9', borderRadius:16, padding:16 }}>
            <div style={{ fontSize:11, color:'#8a8a93', marginBottom:10, fontFamily:'ui-monospace, monospace' }}>
              {r.label}
            </div>
            <DoveCardList
              reply={{
                bubble_mood: r.mood,
                cards: [card('Dove', r.body)],
                quick_replies: ['Ok'],
              }}
              showQuickReplies={false}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
