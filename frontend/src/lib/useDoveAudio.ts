import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  compileSpeechTimeline,
  LISTENING_FRAME,
  type SpeechFrame,
  type SpeechTimeline,
} from './doveSpeech';

export type AudioStatus =
  | 'idle'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'interrupted'
  | 'error';
interface Playback {
  status: AudioStatus;
  positionMs: number;
  frame: SpeechFrame;
  error: string | null;
}
const INITIAL: Playback = { status: 'idle', positionMs: 0, frame: LISTENING_FRAME, error: null };

/** The audio element is the sole clock. No independently advancing speech timer. */
export function useDoveAudio(
  audio: HTMLAudioElement | null,
  timeline: SpeechTimeline | null,
  options: { offsetMs?: number } = {},
) {
  const offset = useRef(0);
  offset.current = Number.isFinite(options.offsetMs)
    ? Math.max(-200, Math.min(200, options.offsetMs!))
    : 0;
  const compiled = useMemo(() => (timeline ? compileSpeechTimeline(timeline) : null), [timeline]);
  const [playback, setPlayback] = useState<Playback>(INITIAL);
  const generation = useRef(0);
  const interrupted = useRef(false);
  const playFailure = useRef<string | null>(null);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    interrupted.current = false;
    playFailure.current = null;
    if (!audio || !compiled) {
      setPlayback(INITIAL);
      return;
    }
    let raf = 0;
    let buffering = false;
    let lastPaint = -Infinity;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = media.matches;

    const update = () => {
      const positionMs = audio.currentTime * 1000;
      const active =
        !audio.paused &&
        !audio.ended &&
        !buffering &&
        !audio.seeking &&
        !audio.error &&
        !playFailure.current &&
        !interrupted.current;
      const status: AudioStatus = interrupted.current
        ? 'interrupted'
        : audio.error || playFailure.current
          ? 'error'
          : audio.ended
            ? 'ended'
            : buffering || audio.seeking
              ? 'buffering'
              : active
                ? 'playing'
                : audio.currentTime > 0
                  ? 'paused'
                  : 'ready';
      setPlayback({
        status,
        positionMs,
        frame: interrupted.current
          ? LISTENING_FRAME
          : compiled.sample(positionMs + offset.current, active, reduced),
        error:
          playFailure.current ??
          (audio.error ? 'Audio could not be played. Try a supported audio file.' : null),
      });
    };
    refresh.current = update;
    const tick = (now: number) => {
      if (now - lastPaint >= 1000 / 60 - 1) {
        update();
        lastPaint = now;
      }
      if (
        !audio.paused &&
        !audio.ended &&
        !buffering &&
        !audio.seeking &&
        !audio.error &&
        !playFailure.current &&
        !interrupted.current
      )
        raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      update();
      if (
        !audio.paused &&
        !audio.ended &&
        !buffering &&
        !audio.seeking &&
        !audio.error &&
        !playFailure.current &&
        !interrupted.current
      )
        raf = requestAnimationFrame(tick);
    };
    const playing = () => {
      buffering = false;
      sync();
    };
    const waiting = () => {
      buffering = true;
      sync();
    };
    const seeked = () => {
      buffering = false;
      sync();
    };
    const changedPreference = () => {
      reduced = media.matches;
      sync();
    };
    const listeners: [string, () => void][] = [
      ['playing', playing],
      ['waiting', waiting],
      ['pause', sync],
      ['ended', sync],
      ['seeking', sync],
      ['seeked', seeked],
      ['loadedmetadata', sync],
      ['timeupdate', update],
      ['ratechange', sync],
      ['error', sync],
      ['emptied', sync],
    ];
    listeners.forEach(([name, fn]) => audio.addEventListener(name, fn));
    media.addEventListener('change', changedPreference);
    document.addEventListener('visibilitychange', sync);
    update();
    return () => {
      generation.current++;
      cancelAnimationFrame(raf);
      listeners.forEach(([name, fn]) => audio.removeEventListener(name, fn));
      media.removeEventListener('change', changedPreference);
      document.removeEventListener('visibilitychange', sync);
      audio.pause();
      refresh.current = () => {};
    };
  }, [audio, compiled]);

  useEffect(() => {
    refresh.current();
  }, [options.offsetMs]);

  const play = useCallback(async () => {
    if (!audio || !compiled) return;
    const request = ++generation.current;
    playFailure.current = null;
    interrupted.current = false;
    if (audio.ended) audio.currentTime = 0;
    try {
      await audio.play();
      // Ignore a late play resolution after an interruption or source change.
      if (generation.current !== request) {
        if (interrupted.current) audio.pause();
        return;
      }
      refresh.current();
    } catch (error) {
      if (generation.current !== request) return;
      playFailure.current = error instanceof Error ? error.message : 'Playback could not start.';
      audio.pause();
      setPlayback((p) => ({
        ...p,
        status: 'error',
        frame: { ...p.frame, mouth: LISTENING_FRAME.mouth, viseme: 'rest', speaking: false },
        error: error instanceof Error ? error.message : 'Playback could not start.',
      }));
    }
  }, [audio, compiled]);

  const pause = useCallback(() => {
    generation.current++;
    audio?.pause();
    refresh.current();
  }, [audio]);

  const interrupt = useCallback(() => {
    generation.current++;
    interrupted.current = true;
    playFailure.current = null;
    audio?.pause();
    setPlayback({
      status: 'interrupted',
      positionMs: (audio?.currentTime ?? 0) * 1000,
      frame: LISTENING_FRAME,
      error: null,
    });
  }, [audio]);

  const stop = useCallback(() => {
    generation.current++;
    interrupted.current = false;
    playFailure.current = null;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    refresh.current();
  }, [audio]);

  const seek = useCallback(
    (timeMs: number) => {
      if (!audio || !compiled || !Number.isFinite(timeMs)) return;
      const maximum = Math.min(
        compiled.timeline.durationMs,
        Number.isFinite(audio.duration) ? audio.duration * 1000 : Infinity,
      );
      audio.currentTime = Math.max(0, Math.min(timeMs, maximum)) / 1000;
      refresh.current();
    },
    [audio, compiled],
  );

  return { ...playback, play, pause, stop, interrupt, seek };
}
