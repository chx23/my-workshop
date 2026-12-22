import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CUE, opening } from './opening.ts';
import { pixelOnScreen } from './view.ts';

/** Side of the first pixel, the same whether it is still only a mark on a black page or a cell of the console. */
const CELL = 0.42 * 0.91;

/**
 * Black, and in the middle one lit pixel. While the page loads it is a plain square. Once the hall is
 * behind it the square becomes a window onto the real one, and the window opens as the camera draws back.
 */
export function FirstPixel({ label }: { label?: string }) {
  const hole = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let raf = 0;
    const size = pixelOnScreen(innerHeight, CELL);
    const el = hole.current!;
    el.style.width = el.style.height = `${size}px`;
    if (label) return;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const t = opening.t - CUE.hold;
      // the cell itself grows smaller as the camera leaves; the window has to open far faster than that
      const open = t <= 0 ? 1 : Math.exp(Math.min(1.25, t) ** 2 * 3.4);
      el.style.scale = String(open);
      el.style.translate = `${(opening.x * innerWidth) / 2}px ${(-opening.y * innerHeight) / 2}px`;
      el.style.setProperty('--lid', String(Math.max(0, 1 - Math.max(0, opening.t - 0.35) / 0.7)));
      el.parentElement!.style.visibility = open * size > 2.4 * Math.max(innerWidth, innerHeight) ? 'hidden' : 'visible';
      if (hint.current) hint.current.style.opacity = String(Math.max(0, Math.min(1, opening.t * 2 - 1.6)) * (opening.t < CUE.last ? 1 : 0));
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [label]);
  return createPortal(
    <>
      <div className="first-pixel">
        <div ref={hole} className="first-pixel__hole" />
      </div>
      {label ? <span role="status" className="sr-only">{label}</span> : <p ref={hint} className="first-pixel__hint" data-testid="opening-hint">按任意键跳过</p>}
    </>,
    document.body
  );
}
