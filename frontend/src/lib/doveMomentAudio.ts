/** The offline edition embeds these assets; the app loads only the selected take. */
declare global {
  interface Window {
    __DOVE_MOMENT_AUDIO__?: Record<string, string>;
  }
}
export function momentAudioSource(path: string): string {
  return typeof window !== 'undefined' ? (window.__DOVE_MOMENT_AUDIO__?.[path] ?? path) : path;
}
export function pauseOtherAudio(active?: HTMLAudioElement) {
  document.querySelectorAll('audio').forEach((audio) => {
    if (audio !== active) audio.pause();
  });
}
