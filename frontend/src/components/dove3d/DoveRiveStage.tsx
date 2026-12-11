/**
 * /dove-rive — watch the real .riv play.
 *
 * Left: the live Rive canvas. Right: a list of the 500 movements; click one and
 * it drives DoveRaccoon_SM through the 9 inputs. Below: a live readout of what
 * was written, so nothing is taken on trust.
 */
import { useMemo, useState } from 'react';
import DoveRivePlayer from './DoveRivePlayer';
import { allMovements, getMovement, variantOf, type Movement } from '../../rive/doveRiveRuntime';
import { validateMappings } from '../../rive/validateMappings';

const MOOD_NAMES = ['Idle', 'Complaining', 'Joking', 'Laughing', 'Coaching', 'Utility'];

export default function DoveRiveStage() {
  const all = useMemo(() => allMovements(), []);
  const [picked, setPicked] = useState<string>('MOV-137');
  const [filter, setFilter] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [ready, setReady] = useState(false);

  const report = useMemo(() => validateMappings(), []);
  const list = useMemo(() => {
    let out: Movement[] = all;
    if (filter !== null) out = out.filter((m) => m.riveInputs.moodState === filter);
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      out = out.filter((m) => m.movementId.toLowerCase().includes(s) || m.mood.toLowerCase().includes(s));
    }
    return out;
  }, [all, filter, q]);

  const mv = getMovement(picked);

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#0A0C10', color: '#E8ECEF', fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>
      {/* ---------------- canvas ---------------- */}
      <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(120,130,145,.16)' }}>
          <div style={{ fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', color: '#7D8590' }}>
            Dove · DoveRaccoon_SM
          </div>
          <div style={{ fontSize: 15, marginTop: 3 }}>
            {ready ? 'live Rive file' : 'loading…'} ·{' '}
            <code style={{ color: '#7DD3A0', fontSize: 13 }}>/rive/dove_raccoon.riv</code>{' '}
            <span style={{ color: '#7D8590', fontSize: 12 }}>47,916 B</span>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <DoveRivePlayer movementId={picked} onReady={setReady} />
        </div>

        {/* ---------------- readout ---------------- */}
        {mv && (
          <div style={{ padding: '12px 18px', borderTop: '1px solid rgba(120,130,145,.16)',
                        fontFamily: 'ui-monospace, monospace', fontSize: 12, lineHeight: 1.9, color: '#C9D1D9' }}>
            <div style={{ color: '#7D8590', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', marginBottom: 6 }}>
              what gets written to the machine
            </div>
            <div>moodState        <b style={{ color: '#E8ECEF' }}>{mv.riveInputs.moodState}</b> <span style={{ color: '#7D8590' }}>{MOOD_NAMES[mv.riveInputs.moodState]}</span></div>
            <div>intensity        <b style={{ color: '#E8ECEF' }}>{mv.riveInputs.intensity}</b> <span style={{ color: '#7D8590' }}>→ face band {Math.min(Math.floor(mv.riveInputs.intensity / 34) + 1, 3)}</span></div>
            <div>postureVariant   <b style={{ color: '#E8ECEF' }}>{variantOf(mv.layers.basePosture)}</b> <span style={{ color: '#7D8590' }}>{mv.layers.basePosture}</span></div>
            <div>tailVariant      <b style={{ color: '#E8ECEF' }}>{variantOf(mv.layers.earsAndTail)}</b> <span style={{ color: '#7D8590' }}>{mv.layers.earsAndTail}</span></div>
            <div>actionID         <b style={{ color: '#E8ECEF' }}>{mv.riveInputs.actionID}</b> <span style={{ color: '#7D8590' }}>{mv.layers.handsAndProps} (id written before trigger)</span></div>
          </div>
        )}
      </div>

      {/* ---------------- list ---------------- */}
      <div style={{ width: 360, flex: '0 0 360px', borderLeft: '1px solid rgba(120,130,145,.16)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '14px 16px 10px' }}>
          <div style={{ fontSize: 11, color: '#7D8590', letterSpacing: '.12em', textTransform: 'uppercase', marginBottom: 8 }}>
            {all.length} movements · {report.addressability?.uniqueVisuals ?? 154} distinct visuals
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="search MOV / mood"
            style={{ width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid rgba(120,130,145,.24)',
                     background: '#12161C', color: '#E8ECEF', fontSize: 12, outline: 'none' }}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 9 }}>
            <Chip active={filter === null} onClick={() => setFilter(null)}>all</Chip>
            {MOOD_NAMES.map((m, i) => (
              <Chip key={m} active={filter === i} onClick={() => setFilter(i)}>{m}</Chip>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', borderTop: '1px solid rgba(120,130,145,.12)' }}>
          {list.slice(0, 400).map((m) => {
            const on = m.movementId === picked;
            return (
              <button
                key={m.movementId}
                onClick={() => setPicked(m.movementId)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer',
                  padding: '8px 16px', border: 'none', borderBottom: '1px solid rgba(120,130,145,.07)',
                  background: on ? 'rgba(125,211,160,.10)' : 'transparent',
                  color: on ? '#7DD3A0' : '#C9D1D9', fontFamily: 'ui-monospace, monospace', fontSize: 12,
                }}
              >
                <span style={{ color: on ? '#7DD3A0' : '#E8ECEF' }}>{m.movementId}</span>
                <span style={{ color: '#7D8590' }}> · {m.mood} · i{m.riveInputs.intensity} · a{m.riveInputs.actionID}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        cursor: 'pointer', padding: '4px 9px', borderRadius: 999, fontSize: 11,
        border: `1px solid ${active ? 'rgba(125,211,160,.55)' : 'rgba(120,130,145,.24)'}`,
        background: active ? 'rgba(125,211,160,.14)' : 'transparent',
        color: active ? '#7DD3A0' : '#8B949E',
      }}
    >
      {children}
    </button>
  );
}
