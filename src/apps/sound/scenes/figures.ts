import * as THREE from 'three';
import { codeFont } from '../../../platform/three/kit/Painting.tsx';
import { drawWithFonts } from '../../../platform/three/canvasText.ts';

/**
 * Every number a byte can hold, printed once on one sheet: −128 … 127, sixteen to a row. Instanced
 * cards then show any of them, so a hundred numbers cost one draw call.
 */
const COLS = 16, W = 128, H = 64;
let sheet: THREE.CanvasTexture | null = null;
function sheetOf(): THREE.CanvasTexture {
  if (sheet) return sheet;
  const el = document.createElement('canvas');
  el.width = COLS * W;
  el.height = COLS * H;
  const c = el.getContext('2d')!;
  const t = (sheet = new THREE.CanvasTexture(el));
  t.anisotropy = 8;
  const font = codeFont(46, 700);
  drawWithFonts([font], '−0123456789', () => {
    c.clearRect(0, 0, el.width, el.height);
    c.font = font;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 256; i += 1) c.fillText(String(i - 128).replace('-', '−'), ((i % COLS) + 0.5) * W, (Math.floor(i / COLS) + 0.54) * H);
  }, t);
  return t;
}
export const FIGURE_ASPECT = W / H;

/** Cards `max` at most. Set `figure` per instance to the number it shows. */
export function figureCards(max: number, color: string) {
  const geometry = new THREE.PlaneGeometry(FIGURE_ASPECT, 1);
  const figure = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('figure', figure);
  geometry.setAttribute('glow', glow);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: sheetOf() }, color: { value: new THREE.Color(color) } },
    vertexShader: `attribute float figure; attribute float glow; varying vec2 vUv; varying float g; void main(){ float i = figure + 128.0; vec2 cell = vec2(mod(i, ${COLS}.0), ${COLS - 1}.0 - floor(i / ${COLS}.0)); vUv = (uv + cell) / ${COLS}.0; g = glow; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: 'uniform sampler2D map; uniform vec3 color; varying vec2 vUv; varying float g; void main(){ float a = texture2D(map, vUv).a; gl_FragColor = vec4(color * g, a * min(1.0, g));\n#include <colorspace_fragment>\n }',
  });
  return { geometry, material, figure, glow, dispose: () => (geometry.dispose(), material.dispose()) };
}
