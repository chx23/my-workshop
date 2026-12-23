import { useEffect, useMemo, useState } from 'react';
import { gameUrl } from '../config.ts';
import { pilot } from '../pilot/pilot.ts';
import type { GameMode } from './types.ts';
import { H, W } from './Stage.tsx';

/** The game always renders at 1600 × 900 inside the frame, then is placed and scaled on the stage. */
export const GAME_W = 1600;
export const GAME_H = 900;

/** Where the picture ends up when it shrinks back into a pixel: matches the pixel of the last scene. */
export const DOT = { x: 960, y: 330, size: 40 } as const;

const SHAPES = {
  full: { tx: 0, ty: 0, s: W / GAME_W, clip: 'inset(0px 0px 0px 0px)' },
  raised: { tx: 0, ty: -84, s: W / GAME_W, clip: 'inset(0px 0px 84px 0px)' },
  dot: {
    tx: DOT.x - (GAME_W * 0.045) / 2,
    ty: DOT.y - (GAME_H * 0.045) / 2,
    s: 0.045,
    clip: `inset(${DOT.y - DOT.size / 2}px ${W - DOT.x - DOT.size / 2}px ${H - DOT.y - DOT.size / 2}px ${DOT.x - DOT.size / 2}px)`,
  },
} as const;

/*
 * The game's own panels are made for one person at a desk. On a projector they are too small to read,
 * so while the script plays they step back and the talk says the same things in its own large type.
 * They return the moment the speaker takes over. They are only faded: the script still presses them.
 */
const PANELS = `:is(.topbar, .readout, .layer-nav, .key-hints, .stopboard, .map-controls, .metro, .atlas-card, .opening, .placard, .strip, .hall-tools, .turn,
  .first-pixel__hint, .page--level > :not(.level-stage), .page--app > :not(.level-stage))`;
const CLEAN = `${PANELS} { transition: opacity .35s; } html[data-talk='clean'] ${PANELS} { opacity: 0 !important; }`;

export function GameFrame({ mode, takeover }: { mode: GameMode; takeover: boolean }) {
  const src = useMemo(gameUrl, []);
  const [shape, setShape] = useState<keyof typeof SHAPES>('full');
  if (mode !== 'hidden' && mode !== shape) setShape(mode);

  useEffect(() => {
    const dress = () => {
      const doc = pilot.doc;
      if (!doc?.head) return;
      if (!doc.getElementById('talk-clean')) {
        const style = doc.createElement('style');
        style.id = 'talk-clean';
        style.textContent = CLEAN;
        doc.head.append(style);
      }
      doc.documentElement.dataset.talk = takeover ? 'hands' : 'clean';
    };
    dress();
    const t = window.setInterval(dress, 300);
    return () => window.clearInterval(t);
  }, [takeover]);

  const g = SHAPES[shape];
  return (
    <div className="game" data-mode={mode} style={{ clipPath: g.clip }}>
      <iframe
        ref={(el) => pilot.attach(el)}
        src={src}
        title="像素之下，正在运行的游戏"
        width={GAME_W}
        height={GAME_H}
        tabIndex={takeover ? 0 : -1}
        style={{ transform: `translate(${g.tx}px, ${g.ty}px) scale(${g.s})`, pointerEvents: takeover ? 'auto' : 'none' }}
      />
    </div>
  );
}
