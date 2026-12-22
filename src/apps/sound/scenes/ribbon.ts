import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * A line with a body: a flat strip that keeps its width on screen-facing planes, bright in the
 * middle and glowing outwards. Redrawn in place every frame without allocating.
 */
export class Ribbon {
  readonly geometry = new THREE.BufferGeometry();
  readonly material: THREE.ShaderMaterial;
  readonly x: Float32Array;
  readonly y: Float32Array;
  private readonly at: THREE.BufferAttribute;
  constructor(readonly max: number, color: string, readonly width: number, power = 1.5, core = 0.16) {
    this.x = new Float32Array(max);
    this.y = new Float32Array(max);
    this.at = new THREE.BufferAttribute(new Float32Array(max * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const side = new Float32Array(max * 2), index = new Uint16Array((max - 1) * 6);
    for (let i = 0; i < max; i += 1) side[i * 2] = 1, (side[i * 2 + 1] = -1);
    for (let i = 0; i < max - 1; i += 1) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6);
    this.geometry.setAttribute('position', this.at);
    this.geometry.setAttribute('side', new THREE.BufferAttribute(side, 1));
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(color) }, power: { value: power }, core: { value: core }, show: { value: 1 } },
      vertexShader: 'attribute float side; varying float s; void main(){ s = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 color; uniform float power; uniform float core; uniform float show; varying float s; void main(){ float d = abs(s); float c = 1.0 - smoothstep(core, core + 0.14, d); float h = pow(max(0.0, 1.0 - d), 3.0) * 0.32; gl_FragColor = vec4((color * (c + h) * power + vec3(c * 0.22 * power)) * show, 1.0);\n#include <colorspace_fragment>\n }',
    });
  }
  /** Uses the first `n` of `x` and `y`. Corners are mitred, so staircases stay crisp. */
  draw(n: number) {
    const { x, y, width } = this, p = this.at.array as Float32Array;
    for (let i = 0; i < n; i += 1) {
      let ax = i ? x[i] - x[i - 1] : 0, ay = i ? y[i] - y[i - 1] : 0, bx = i < n - 1 ? x[i + 1] - x[i] : 0, by = i < n - 1 ? y[i + 1] - y[i] : 0;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la > 1e-6) (ax /= la), (ay /= la);
      if (lb > 1e-6) (bx /= lb), (by /= lb);
      if (la <= 1e-6) (ax = bx), (ay = by);
      if (lb <= 1e-6) (bx = ax), (by = ay);
      // half-way normal, lengthened at a corner but never into a spike
      let nx = -(ay + by), ny = ax + bx;
      const l = Math.hypot(nx, ny);
      if (l < 1e-6) (nx = -ay), (ny = ax);
      else (nx /= l), (ny /= l);
      const k = (width / 2) * Math.min(1.5, 1 / Math.max(0.3, nx * -ay + ny * ax));
      p[i * 6] = x[i] + nx * k;
      p[i * 6 + 1] = y[i] + ny * k;
      p[i * 6 + 3] = x[i] - nx * k;
      p[i * 6 + 4] = y[i] - ny * k;
    }
    this.at.needsUpdate = true;
    this.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export function useRibbon(max: number, color: string, width: number, power?: number, core?: number): Ribbon {
  const r = useMemo(() => new Ribbon(max, color, width, power, core), [max, color, width, power, core]);
  useEffect(() => () => r.dispose(), [r]);
  return r;
}

/** Corner points of a held staircase through `n` heights, from `x0` to `x1`. Returns the count. */
export function stairs(r: Ribbon, n: number, x0: number, x1: number, height: (i: number) => number): number {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i += 1) {
    r.x[i * 2] = x0 + i * w;
    r.x[i * 2 + 1] = x0 + (i + 1) * w;
    r.y[i * 2] = r.y[i * 2 + 1] = height(i);
  }
  return n * 2;
}
