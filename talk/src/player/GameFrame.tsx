import { useEffect, useMemo, useRef, useState } from 'react';
import { gameUrl } from '../config.ts';
import { pilot } from '../pilot/pilot.ts';
import type { GameMode } from './types.ts';
import { H, W } from './Stage.tsx';

/** The game always renders at 1600 × 900 inside the frame, then is placed and scaled on the stage. */
export const GAME_W = 1600;
export const GAME_H = 900;

interface Geometry {
  /** Game offset and scale on the stage. */
  readonly tx: number;
  readonly ty: number;
  readonly s: number;
  /** Visible window on the stage: x, y, width, height, corner radius. */
  readonly clip: readonly [number, number, number, number, number];
}

type Shape = 'full' | 'stage' | 'window';

const GEOMETRY: Record<Shape, Geometry> = {
  full: { tx: 0, ty: 0, s: W / GAME_W, clip: [0, 0, W, H, 0] },
  // Actual size, centred at the top: leaves a caption band below the game.
  stage: { tx: (W - GAME_W) / 2, ty: 0, s: 1, clip: [(W - GAME_W) / 2, 0, GAME_W, GAME_H, 0] },
  // The console on the game's home page sits in its right half: show that part, framed.
  window: { tx: 285, ty: 150, s: 0.92, clip: [880, 190, 940, 700, 28] },
};

const inset = ([x, y, w, h, r]: Geometry['clip']) => `inset(${y}px ${W - x - w}px ${H - y - h}px ${x}px round ${r}px)`;

export function GameFrame({ mode, takeover }: { mode: GameMode; takeover: boolean }) {
  const src = useMemo(gameUrl, []);
  const shape = useRef<Shape>('window');
  if (mode === 'full' || mode === 'backdrop') shape.current = 'full';
  else if (mode === 'window' || mode === 'stage') shape.current = mode;
  const g = GEOMETRY[shape.current];
  const [alive, setAlive] = useState(false);

  useEffect(() => {
    let timer = 0;
    const poll = () => {
      if (pilot.alive) setAlive(true);
      else timer = window.setTimeout(poll, 200);
    };
    poll();
    return () => window.clearTimeout(timer);
  }, []);

  const [x, y, w, h, r] = g.clip;
  return (
    <>
      <div className="game" data-mode={mode} style={{ clipPath: inset(g.clip) }}>
        <iframe
          ref={(el) => pilot.attach(el)}
          src={src}
          title="像素之下 · 实时运行的游戏"
          width={GAME_W}
          height={GAME_H}
          tabIndex={takeover ? 0 : -1}
          style={{ transform: `translate(${g.tx}px, ${g.ty}px) scale(${g.s})`, pointerEvents: takeover ? 'auto' : 'none' }}
        />
      </div>
      <div className="game-bezel" data-on={mode === 'window'} style={{ left: x, top: y, width: w, height: h, borderRadius: r }}>
        {!alive && <span className="game-loading">游戏机启动中…</span>}
      </div>
      <div className="game-dim" data-on={mode === 'backdrop'} />
    </>
  );
}
