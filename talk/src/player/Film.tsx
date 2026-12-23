import { useEffect, useRef, useState } from 'react';

/** One recording per segment, made by `npm run talk:record`: when each beat begins, in seconds, and the whole length. */
export interface Reel {
  readonly file: string;
  readonly at: readonly number[];
  readonly end: number;
}
export type Reels = Readonly<Record<string, Reel>>;

export function useReels(): Reels {
  const [reels, set] = useState<Reels>({});
  useEffect(() => {
    fetch('/rec/index.json')
      .then((r) => (r.ok ? (r.json() as Promise<Reels>) : {}))
      .then(set, () => undefined);
  }, []);
  return reels;
}

/** Plays the beat from the recording and holds on its last picture, so the talk goes on with the same key. */
export function Film({ reel, beat }: { reel: Reel; beat: number }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current!;
    const start = reel.at[beat];
    const stop = (reel.at[beat + 1] ?? reel.end) - 0.05;
    let raf = 0;
    const seat = () => {
      if (Math.abs(v.currentTime - start) > 0.25) v.currentTime = start;
      void v.play().catch(() => undefined);
      const watch = () => {
        if (v.currentTime >= stop || v.ended) v.pause();
        else raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
    };
    if (v.readyState >= 1) seat();
    else v.addEventListener('loadedmetadata', seat, { once: true });
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('loadedmetadata', seat);
    };
  }, [reel, beat]);
  return <video ref={video} className="film" src={'/rec/' + reel.file} muted playsInline preload="auto" data-testid="film" />;
}
