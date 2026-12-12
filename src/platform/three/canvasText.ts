/**
 * Text drawn into canvas textures (chip tops, wafers, tape glyphs, console ink) uses the same
 * bundled faces as the DOM. Canvas never waits for a web font, and the CSS faces load per
 * unicode slice on demand, so a texture is drawn at once and redrawn when its glyphs arrive.
 */
export const CANVAS_UI = '"Space Grotesk Variable", "Noto Sans SC Variable", "PingFang SC", "Microsoft YaHei", sans-serif';
export const CANVAS_CODE = '"JetBrains Mono Variable", "Noto Sans SC Variable", ui-monospace, Menlo, monospace';

/**
 * Run `draw` now; if any of `fonts` (CSS font shorthands) is not ready for `text`, load it and
 * run `draw` again, then flag the texture for upload. `draw` must repaint the whole canvas.
 */
export function drawWithFonts(fonts: readonly string[], text: string, draw: () => void, texture: { needsUpdate: boolean }): void {
  draw();
  if (typeof document === 'undefined' || !document.fonts) return;
  const pending = fonts.filter((f) => !document.fonts.check(f, text));
  if (!pending.length) return;
  Promise.all(pending.map((f) => document.fonts.load(f, text))).then(
    () => {
      draw();
      texture.needsUpdate = true;
    },
    () => undefined // the fallback face stays; the texture is still readable
  );
}
