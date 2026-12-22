import * as THREE from 'three';
import { H, PIXELS, W, type Picture } from '../engine/movie.ts';

/**
 * All pictures of a strip side by side on one texture, five to a row, so that a whole film costs
 * one material. Grey values go in exactly as the engine made them. `haze` is the same film with
 * 8 × 8 pixels melted into one: light on its way through the air.
 */
const COLS = 5, ROWS = 5, MELT = 8, w = W / MELT, h = H / MELT;
export interface Sheet {
  readonly map: THREE.DataTexture;
  readonly haze: THREE.DataTexture;
  dispose(): void;
}
function grid(width: number, height: number) {
  const t = new THREE.DataTexture(new Uint8Array(COLS * width * ROWS * height), COLS * width, ROWS * height, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  return t;
}
export function makeSheet(): Sheet {
  const map = grid(W, H), haze = grid(w, h);
  return { map, haze, dispose: () => (map.dispose(), haze.dispose()) };
}
export function fillSheet({ map, haze }: Sheet, pictures: number, value: (picture: number, pixel: number) => number) {
  const data = map.image.data as Uint8Array, soft = haze.image.data as Uint8Array, sum = new Float64Array(w * h);
  for (let i = 0; i < pictures; i += 1) {
    const cx = i % COLS, cy = Math.floor(i / COLS);
    sum.fill(0);
    for (let p = 0; p < PIXELS; p += 1) {
      const x = p % W, y = (p / W) | 0, v = value(i, p);
      data[(cy * H + y) * COLS * W + cx * W + x] = v;
      sum[((y / MELT) | 0) * w + ((x / MELT) | 0)] += v;
    }
    for (let k = 0; k < sum.length; k += 1) soft[(cy * h + ((k / w) | 0)) * COLS * w + cx * w + (k % w)] = sum[k] / MELT ** 2;
  }
  map.needsUpdate = haze.needsUpdate = true;
}
export const fillPictures = (t: Sheet, pictures: readonly Picture[]) => fillSheet(t, pictures.length, (i, p) => pictures[i][p]);

/** `grey(map, cell, uv)`: one picture of the sheet, uv from its lower left corner, still as stored. */
export const SHEET_GLSL = `
vec2 cellOf(float cell){ return vec2(mod(cell, ${COLS}.0), floor(cell / ${COLS}.0 + 0.001)); }
vec2 inSheet(float cell, vec2 p){ return (cellOf(cell) * vec2(${W}.0, ${H}.0) + clamp(p, vec2(0.5), vec2(${W - 0.5}, ${H - 0.5}))) / vec2(${COLS * W}.0, ${ROWS * H}.0); }
vec2 pixelOf(vec2 uv){ return vec2(uv.x, 1.0 - uv.y) * vec2(${W}.0, ${H}.0); }
/* small on the screen: the mean of four looks */
float grey(sampler2D map, float cell, vec2 uv){ vec2 p = pixelOf(uv), d = fwidth(p) * 0.25; float g = texture2D(map, inSheet(cell, p + d)).r + texture2D(map, inSheet(cell, p - d)).r + texture2D(map, inSheet(cell, p + vec2(d.x, -d.y))).r + texture2D(map, inSheet(cell, p + vec2(-d.x, d.y))).r; return g * 0.25; }
/* large on the screen: square pixels with soft seams */
float square(sampler2D map, float cell, vec2 uv){ vec2 p = pixelOf(uv), s = max(fwidth(p), vec2(0.0001)); return texture2D(map, inSheet(cell, floor(p) + 0.5 + clamp((fract(p) - 0.5) / s, -0.5, 0.5))).r; }
float misty(sampler2D haze, float cell, vec2 uv){ vec2 p = clamp(vec2(uv.x, 1.0 - uv.y) * vec2(${w}.0, ${h}.0), vec2(0.5), vec2(${w - 0.5}, ${h - 0.5})); return texture2D(haze, (cellOf(cell) * vec2(${w}.0, ${h}.0) + p) / vec2(${COLS * w}.0, ${ROWS * h}.0)).r; }
float linear(float g){ return pow(max(g, 0.0), 2.2); }`;
