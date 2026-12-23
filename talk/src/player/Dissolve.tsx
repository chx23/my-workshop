import { useEffect, useRef } from 'react';
import { H, W } from './Stage.tsx';

/** A picture that arrives and leaves cell by cell: each cell first shows one flat colour, then its detail. */
const CELL = 60;
const COLS = W / CELL;
const ROWS = H / CELL;
const order = Array.from({ length: COLS * ROWS }, (_, i) => {
  // from left to right, but ragged
  const n = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return ((i % COLS) / COLS) * 0.55 + (n - Math.floor(n)) * 0.45;
});

export function Dissolve({ src, show, delay = 0, seconds = 1.3 }: { src: string; show: boolean; delay?: number; seconds?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const level = useRef(0);
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!;
    const img = new Image();
    const small = document.createElement('canvas');
    small.width = COLS;
    small.height = ROWS;
    let raf = 0;
    let timer = 0;
    let last = 0;
    const goal = show ? 1 : 0;
    const paint = () => {
      const p = level.current * 1.25;
      g.clearRect(0, 0, W, H);
      const k = Math.max(W / img.width, H / img.height);
      const [w, h] = [W / k, H / k];
      const [x, y] = [(img.width - w) / 2, (img.height - h) / 2];
      if (level.current >= 1) return void g.drawImage(img, x, y, w, h, 0, 0, W, H);
      g.imageSmoothingEnabled = true;
      order.forEach((o, i) => {
        if (o >= p) return;
        const [cx, cy] = [i % COLS, Math.floor(i / COLS)];
        if (p - o < 0.2) {
          g.imageSmoothingEnabled = false;
          g.drawImage(small, cx, cy, 1, 1, cx * CELL, cy * CELL, CELL, CELL);
        } else g.drawImage(img, x + (cx * w) / COLS, y + (cy * h) / ROWS, w / COLS, h / ROWS, cx * CELL, cy * CELL, CELL, CELL);
      });
    };
    const tick = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      const step = dt / seconds;
      level.current = goal ? Math.min(1, level.current + step) : Math.max(0, level.current - step);
      paint();
      if (level.current !== goal) raf = requestAnimationFrame(tick);
    };
    img.onload = () => {
      const s = small.getContext('2d')!;
      s.imageSmoothingQuality = 'high';
      s.drawImage(img, 0, 0, COLS, ROWS);
      timer = window.setTimeout(() => (raf = requestAnimationFrame(tick)), level.current === goal ? 0 : delay * 1000);
    };
    img.src = src;
    return () => {
      img.onload = null;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [src, show, delay, seconds]);
  return <canvas ref={canvas} className="dissolve" width={W} height={H} aria-hidden />;
}
