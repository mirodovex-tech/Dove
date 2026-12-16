/** Mechanical test fixture ONLY. These are illustrative cues, not aligned speech. */
import type { SpeechTimeline, SpeechViseme, VisemeCue } from './doveSpeech';

const visemes: VisemeCue[] = [];
function word(startMs: number, endMs: number, shapes: SpeechViseme[]) {
  shapes.forEach((shape, i) =>
    visemes.push({
      startMs: startMs + ((endMs - startMs) * i) / shapes.length,
      endMs: startMs + ((endMs - startMs) * (i + 1)) / shapes.length,
      shape,
    }),
  );
}
word(200, 600, ['WQ', 'AA', 'L']);
word(650, 1300, ['I', 'E', 'MBP']);
// 300 ms comma gap.
word(1600, 2500, ['U', 'E', 'L', 'E']);
// 700 ms full-stop gap.
word(3200, 3550, ['WQ', 'I']);
word(3600, 4000, ['AA', 'L']);
word(4100, 4700, ['L', 'AA', 'I']);
word(4800, 5700, ['AA', 'E', 'L']);

export const TIMING_FIXTURE: SpeechTimeline = {
  version: 1,
  text: 'One step, together. We can try again.',
  durationMs: 7000,
  visemes,
  expressions: [
    { atMs: 0, expression: 'concerned', transitionMs: 0 },
    { atMs: 3000, expression: 'encouraging', transitionMs: 450 },
    { atMs: 6000, expression: 'happy', transitionMs: 400 },
  ],
};

/** A real media clock with NO sound, voice, or network request. */
export function createSilentWav(durationMs = 7000): Blob {
  const rate = 8000;
  const count = Math.ceil((rate * durationMs) / 1000);
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, count * 2, true);
  return new Blob([buffer], { type: 'audio/wav' });
}
