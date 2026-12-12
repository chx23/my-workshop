// Batch projected captions once per frame. Geometry stays in CSS pixels. Sizes
// are observed independently to avoid alternating style writes and layout reads.
export type Caption = {
  el: HTMLElement;
  w: number;
  h: number;
  x: number;
  y: number;
  z: number;
  rank: number;
  last: string;
  active: boolean;
};
const captions = new Set<Caption>();
export function registerCaption(el: HTMLElement) {
  const item: Caption = { el, w: 0, h: 0, x: 0, y: 0, z: 2, rank: 0, last: '', active: false };
  const observer = new ResizeObserver(([entry]) => {
    item.w = entry.contentRect.width;
    item.h = entry.contentRect.height;
  });
  observer.observe(el);
  captions.add(item);
  return {
    item,
    release() {
      captions.delete(item);
      observer.disconnect();
      el.hidden = true;
    },
  };
}

export function placeCaptions(width: number, height: number) {
  const occupied: { x: number; y: number; w: number; h: number }[] = [];
  for (const item of [...captions].sort((a, b) => b.rank - a.rank || a.z - b.z)) {
    const { el, w, h, y, z } = item;
    const x = Math.round(Math.min(width - w / 2 - 2, Math.max(w / 2 + 2, item.x)));
    const inView = z > -1 && z < 1 && item.x >= 0 && item.x <= width && y >= 0 && y <= height;
    const dy = inView
      ? [0, -1, 1, -2, 2].find((i) => {
          const yy = y + i * (h + 3);
          return (
            yy > h / 2 &&
            yy < height - h / 2 &&
            !occupied.some((b) => 2 * Math.abs(b.x - x) < w + b.w + 4 && 2 * Math.abs(b.y - yy) < h + b.h + 3)
          );
        })
      : undefined;
    const active = inView && (dy !== undefined || item.rank >= 3);
    if (active !== item.active) {
      el.style.visibility = active ? 'visible' : 'hidden';
      item.active = active;
    }
    if (!active) continue;
    const yy = Math.round(y + (dy ?? 0) * (h + 3));
    occupied.push({ x, y: yy, w, h });
    const key = x + ':' + yy;
    if (key === item.last) continue;
    item.last = key;
    el.style.transform = 'translate3d(' + x + 'px,' + yy + 'px,0) translate(-50%,-50%)';
    el.style.zIndex = String(1 + item.rank);
  }
}
