import { useEffect, useMemo, useState } from 'react';
import { gameUrl } from '../config.ts';
import { pilot } from '../pilot/pilot.ts';
import type { Focus, GameMode } from './types.ts';
import { H, W } from './Stage.tsx';

/** The game always renders at 1600 × 900 inside the frame, then is placed and scaled on the stage. */
export const GAME_W = 1600;
export const GAME_H = 900;

type Box = readonly [number, number, number, number];

interface Geometry {
  /** Game offset and scale on the stage. */
  readonly tx: number;
  readonly ty: number;
  readonly s: number;
  /** Visible window on the stage: x, y, width, height, corner radius. */
  readonly clip: readonly [number, number, number, number, number];
}

type Shape = 'full' | 'stage' | 'window' | 'node';

const GEOMETRY: Record<Shape, Geometry> = {
  full: { tx: 0, ty: 0, s: W / GAME_W, clip: [0, 0, W, H, 0] },
  // Actual size, centred at the top: leaves a caption band below the game.
  stage: { tx: (W - GAME_W) / 2, ty: 0, s: 1, clip: [(W - GAME_W) / 2, 0, GAME_W, GAME_H, 0] },
  // The console on the game's home page sits in its right half: show that part, framed.
  window: { tx: 285, ty: 150, s: 0.92, clip: [880, 190, 940, 700, 28] },
  // The same console, small: the first station of the architecture chain.
  node: { tx: -197, ty: 535, s: 0.49, clip: [120, 590, 470, 290, 18] },
};

/** Where a focused target is laid out on the stage, per shape (x, y, width, height). */
const FOCUS_AREA: Partial<Record<Shape, Box>> = {
  // Left part of the screen: the caption moves to a card on the right while zoomed.
  full: [40, 96, 1010, 948],
  stage: [160, 0, 1600, 900],
};

const inset = ([x, y, w, h, r]: Geometry['clip']) => `inset(${y}px ${W - x - w}px ${H - y - h}px ${x}px round ${r}px)`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The target of a focus in game pixels, measured in the live game; null if nothing is there. */
function measure(f: Focus): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) return;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  if (f.rect) add(...f.rect);
  if (f.sel) for (const el of pilot.doc?.querySelectorAll(f.sel) ?? []) {
    const r = el.getBoundingClientRect();
    add(r.left, r.top, r.width, r.height);
  }
  if (x0 === Infinity) return null;
  const p = f.pad ?? 16;
  return [x0 - p, y0 - p, x1 - x0 + 2 * p, y1 - y0 + 2 * p];
}

/** Push the camera in so that `r` fills the shape's focus area, without uncovering the window's edges. */
function zoom(shape: Shape, r: Box, max: number): Geometry {
  const base = GEOMETRY[shape];
  const area = FOCUS_AREA[shape];
  if (!area) return base;
  const [ax, ay, aw, ah] = area;
  const [cx, cy, cw, ch] = base.clip;
  const s = Math.max(base.s, Math.min(aw / r[2], ah / r[3], max));
  const tx = clamp(ax + (aw - s * r[2]) / 2 - s * r[0], cx + cw - s * GAME_W, cx);
  const ty = clamp(ay + (ah - s * r[3]) / 2 - s * r[1], cy + ch - s * GAME_H, cy);
  return { tx, ty, s, clip: base.clip };
}

export function GameFrame({ mode, takeover, focus }: { mode: GameMode; takeover: boolean; focus: Focus | null }) {
  const src = useMemo(gameUrl, []);
  const [shape, setShape] = useState<Shape>('window');
  if (mode !== 'hidden') {
    const next: Shape = mode === 'full' || mode === 'backdrop' ? 'full' : mode;
    if (next !== shape) setShape(next);
  }
  const [zoomed, setZoomed] = useState<Geometry | null>(null);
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

  // Measure once the beat has settled; the game's own panels may still be easing in, so look twice.
  useEffect(() => {
    if (!focus) {
      setZoomed(null);
      return;
    }
    const look = () => {
      const r = measure(focus);
      setZoomed(r ? zoom(shape, r, focus.max ?? 1.8) : null);
    };
    look();
    const t = window.setTimeout(look, 450);
    return () => window.clearTimeout(t);
  }, [focus, shape]);

  const g = zoomed ?? GEOMETRY[shape];
  const [x, y, w, h, r] = g.clip;
  return (
    <>
      <div className="game" data-mode={mode} data-zoomed={!!zoomed} style={{ clipPath: inset(g.clip) }}>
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
      <div className="game-bezel" data-on={mode === 'window' || mode === 'node'} style={{ left: x, top: y, width: w, height: h, borderRadius: r }}>
        {!alive && <span className="game-loading">游戏机启动中…</span>}
      </div>
      <div className="game-dim" data-on={mode === 'backdrop'} />
    </>
  );
}
