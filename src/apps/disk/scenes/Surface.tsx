import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { BLOCKS, SECTORS, TRACKS } from '../engine/drive.ts';
import type { Cell } from '../engine/files.ts';
import { ARM, INNER_TRACK, PITCH, PIVOT, RIM_TRACK } from './layout.ts';

/** What a block is, as a colour. The same colours are used on every display of the room. */
export const INK = { data: '#ffb84d', index: '#b69bff', bucket: '#46dcec', overflow: '#ff6a5c', log: '#9fb2c0', other: '#54687a', wanted: '#fff0c4' } as const;
const color = new THREE.Color();

const vertexShader = 'varying vec2 at; void main(){ at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const fragmentShader = `
  varying vec2 at;
  uniform sampler2D ink; uniform sampler2D glow; uniform float blur; uniform float strength;
  uniform vec2 pivot; uniform float arm; uniform float rim; uniform float pitch;
  const float TAU = 6.2831853;
  float line(float d, float half_, float w){ return 1.0 - smoothstep(half_ - w, half_ + w, d); }
  void main(){
    float r = length(at), d = length(pivot);
    float track = (rim - r) / pitch + 0.5, row = floor(track);
    if (row < 0.0 || row > ${TRACKS - 1}.0) discard;
    float across = fract(track) - 0.5;
    // boundaries follow the path of the head
    float head = atan(pivot.y, pivot.x) + acos((d * d + r * r - arm * arm) / (2.0 * d * r));
    float part = fract((head - atan(at.y, at.x)) / TAU) * ${SECTORS}.0, col = floor(part), along = fract(part);
    vec4 c = texture2D(ink, vec2((col + 0.5) / ${SECTORS + 1}.0, (row + 0.5) / ${TRACKS}.0));
    c.rgb = pow(c.rgb, vec3(2.2));
    vec4 g = texture2D(glow, vec2((col + 0.5) / ${SECTORS + 1}.0, (row + 0.5) / ${TRACKS}.0));
    vec4 mean = texture2D(ink, vec2(${SECTORS}.5 / ${SECTORS + 1}.0, (row + 0.5) / ${TRACKS}.0));
    mean.rgb = pow(mean.rgb, vec3(2.2));
    vec4 meanGlow = texture2D(glow, vec2(${SECTORS}.5 / ${SECTORS + 1}.0, (row + 0.5) / ${TRACKS}.0));
    float length_ = TAU * r / ${SECTORS}.0;
    float wa = fwidth(track) * 0.75, wl = fwidth(r * TAU) / ${SECTORS}.0 / length_ + 0.004;
    float band = line(abs(across), 0.4, wa);
    float gap = 0.03 / length_;
    float cell = band * smoothstep(gap - wl, gap + wl, along) * (1.0 - smoothstep(1.0 - gap - wl, 1.0 - gap + wl, along));
    // four records behind one another, each a short stroke; an empty place is only an outline
    float slot = along * 4.0, k = floor(slot), in_ = abs(fract(slot) - 0.5);
    float filled = step(k + 0.5, c.a * 4.0);
    float stroke = line(in_, 0.44, wl * 4.0) * line(abs(across), 0.27, wa);
    vec3 col3 = c.rgb;
    float inside = line(abs(across), 0.33, wa) * smoothstep(gap * 2.2 - wl, gap * 2.2 + wl, along) * (1.0 - smoothstep(1.0 - gap * 2.2 - wl, 1.0 - gap * 2.2 + wl, along));
    float rimmed = cell - inside * cell;
    float base = cell * (0.08 + 0.34 * rimmed + 0.8 * stroke * filled);
    // the coat is darker than the bare metal around it
    float a = 0.5 + 0.5 * base;
    vec3 rgb = col3 * base * 1.1;
    // g.r: read just now, g.g: read before, g.b: looked for
    rgb += col3 * cell * g.g * (0.35 + 0.5 * stroke * filled);
    a = max(a, cell * g.g * 0.75);
    vec3 hot = vec3(1.0, 0.86, 0.55);
    rgb = mix(rgb, hot * (1.1 + stroke), cell * g.r);
    a = max(a, cell * g.r);
    rgb = mix(rgb, vec3(1.0, 0.92, 0.7) * 1.15, cell * g.b * 0.85);
    a = max(a, cell * g.b);
    // turning too fast to follow: every track shows its average
    vec3 smear = band * (mean.rgb * (0.2 + 0.4 * mean.a) + mean.rgb * meanGlow.g * 0.4 + hot * (meanGlow.r + meanGlow.b) * 0.3);
    rgb = mix(rgb, smear, blur);
    a = mix(a, 0.5 + 0.2 * band * mean.a, blur);
    gl_FragColor = vec4(rgb * strength, min(a, 0.94));
    #include <colorspace_fragment>
  }`;

export interface Glow {
  /** 0…1 for a block: being read, read before, looked for. */
  hot(block: number): number;
  seen(block: number): number;
  wanted(block: number): number;
}

/**
 * The magnetic layer: one ring and one small table of colours. Every sector of every track is
 * drawn where the engine put it, sharp at any distance.
 */
export function MagneticLayer({ cells, glow, blur }: { cells: readonly (Cell | null)[]; glow: Glow; blur: () => number }) {
  const parts = useParts(() => {
    const table = () => {
      const t = new THREE.DataTexture(new Uint8Array((SECTORS + 1) * TRACKS * 4), SECTORS + 1, TRACKS, THREE.RGBAFormat);
      t.needsUpdate = true;
      return t;
    };
    const ink = table(), light = table();
    const layer = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ink: { value: ink }, glow: { value: light }, blur: { value: 0 }, strength: { value: 1 }, pivot: { value: new THREE.Vector2(...PIVOT) }, arm: { value: ARM }, rim: { value: RIM_TRACK }, pitch: { value: PITCH } },
      vertexShader,
      fragmentShader,
    });
    const ring = new THREE.RingGeometry(INNER_TRACK - PITCH * 0.6, RIM_TRACK + PITCH * 0.6, 160, 1);
    return { ink, light, layer, ring };
  });
  /** Colours glide to a new arrangement instead of jumping. */
  const now = useRef<Float32Array | null>(null);
  const goal = useMemo(() => {
    const g = new Float32Array(BLOCKS * 4);
    cells.forEach((c, b) => {
      color.set(c ? INK[c.kind] : INK.other).convertLinearToSRGB();
      const dim = c ? 1 : 0.42;
      const fill = !c ? 0 : 'people' in c ? c.people.length / 4 : c.kind === 'index' ? Math.ceil(c.entries.length / 4) / 4 : 1;
      g.set([color.r * dim, color.g * dim, color.b * dim, fill], b * 4);
    });
    return g;
  }, [cells]);
  useEffect(() => {
    if (!now.current || stageBridge.motionReduced()) now.current = goal.slice();
  }, [goal]);
  useFrame((_, dt) => {
    const held = (now.current ??= goal.slice()), ink = parts.ink.image.data as Uint8Array, light = parts.light.image.data as Uint8Array;
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05));
    for (let t = 0; t < TRACKS; t += 1) {
      const mean = (t * (SECTORS + 1) + SECTORS) * 4;
      let r = 0, g = 0, b = 0, a = 0, hot = 0, seen = 0, wanted = 0;
      for (let s = 0; s < SECTORS; s += 1) {
        const block = t * SECTORS + s, i = (t * (SECTORS + 1) + s) * 4;
        for (let j = 0; j < 4; j += 1) {
          held[block * 4 + j] += (goal[block * 4 + j] - held[block * 4 + j]) * k;
          ink[i + j] = held[block * 4 + j] * 255;
        }
        light[i] = glow.hot(block) * 255;
        light[i + 1] = glow.seen(block) * 255;
        light[i + 2] = glow.wanted(block) * 255;
        r += ink[i], g += ink[i + 1], b += ink[i + 2], a += ink[i + 3], hot += light[i], seen += light[i + 1], wanted += light[i + 2];
      }
      ink.set([r / SECTORS, g / SECTORS, b / SECTORS, a / SECTORS], mean);
      light.set([hot / SECTORS, seen / SECTORS, wanted / SECTORS, 0], mean);
    }
    parts.ink.needsUpdate = true;
    parts.light.needsUpdate = true;
    parts.layer.uniforms.blur.value = blur();
  });
  return <mesh geometry={parts.ring} material={parts.layer} renderOrder={3} raycast={() => undefined} />;
}
