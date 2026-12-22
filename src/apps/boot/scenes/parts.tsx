import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import type { Forge } from '../../../platform/exhibits/forge.tsx';
import { useHot } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { PROBE_NAME, PROBES, type BootAction, type BootState } from '../model.ts';

export interface StationProps {
  readonly state: BootState;
  readonly dispatch: (a: BootAction) => void;
  /** The player may touch things. */
  readonly live: boolean;
  /** The camera is here. */
  readonly active: boolean;
  /** Seconds since the thing that takes time began, or -1. */
  readonly clock: MutableRefObject<number>;
}
/** 0…1 through something that takes `seconds`. At the end at once for players who asked for less motion. */
export const portion = (clock: MutableRefObject<number>, seconds: number) => (clock.current < 0 ? 0 : stageBridge.motionReduced() ? 1 : Math.min(1, clock.current / seconds));
export const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Colours that mean the same at every place. */
export const HUE = { cpu: '#ffb35c', dma: '#5fd8ff', good: '#6df0b4', bad: '#ff6a4d', empty: '#123029', amber: '#ffc466', kernel: '#6ff2cf', junk: '#ff9a72' } as const;

/* ---------------- roads ---------------- */

export type Point = readonly [number, number];
/** Cuts the corners of a road at 45 degrees, as a board designer would. */
export function route(points: readonly Point[], cut = 0.7): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [p, q, r] = [points[i - 1], points[i], points[i + 1]];
    for (const o of [p, r]) {
      const d = Math.hypot(o[0] - q[0], o[1] - q[1]), k = Math.min(cut, d / 2) / d;
      out.push([q[0] + (o[0] - q[0]) * k, q[1] + (o[1] - q[1]) * k]);
    }
  }
  return [...out, points[points.length - 1]];
}
/** The same road, `d` to the right of the way it runs. */
function beside(points: readonly Point[], d: number): Point[] {
  const dirs = points.slice(1).map((p, i) => {
    const l = Math.hypot(p[0] - points[i][0], p[1] - points[i][1]);
    return [(p[0] - points[i][0]) / l, (p[1] - points[i][1]) / l] as const;
  });
  return points.map((p, i) => {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)];
    const nx = -(a[1] + b[1]), nz = a[0] + b[0], l = Math.hypot(nx, nz), k = d / (l / 2) / l;
    return [p[0] + nx * k, p[1] + nz * k];
  });
}
/** Parallel gold lanes with solder joints at both ends. */
export function pave(f: Forge, points: readonly Point[], lanes = 8, gap = 0.17, y = 0.035) {
  for (let k = 0; k < lanes; k += 1) {
    const line = beside(points, (k - (lanes - 1) / 2) * gap);
    for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      f.block('brass', [l + 0.03, 0.05, gap * 0.52], [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], { rot: [0, -Math.atan2(b[1] - a[1], b[0] - a[0]), 0], tint: '#b98f45', r: 0.012 });
    }
    for (const p of [line[0], line[line.length - 1]]) f.ball('steel', gap * 0.42, [p[0], y, p[1]], { tint: '#d5d8dc' });
  }
}

const vertex = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const fragment = `varying vec2 vUv; uniform vec3 color; uniform float on, time, lanes, head;
void main(){
  float lane = abs(fract(vUv.y*lanes)-0.5);
  float line = smoothstep(0.34,0.06,lane);
  float id = floor(vUv.y*lanes);
  float dash = smoothstep(0.55,1.0,fract(vUv.x*0.22 - time*1.5 + fract(sin(id*12.9)*43.7)));
  float near = exp(-pow((vUv.x-head)*0.42,2.0));
  float side = smoothstep(0.0,0.12,vUv.y)*smoothstep(1.0,0.88,vUv.y);
  float a = on*(line*(0.22+0.9*dash+1.3*near) + side*(0.10+0.5*near));
  gl_FragColor = vec4(color*a, a);
}`;
/** Light that runs along a road. `power` is read every frame, `head` is where the glow is strongest. */
export function Flow({ points, width = 1.5, color, power, head, y = 0.08 }: { points: readonly Point[]; width?: number; color: string; power: () => number; head?: () => number; y?: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { geometry, mat } = useMemo(() => {
    const a = beside(points, -width / 2), b = beside(points, width / 2), pos: number[] = [], uv: number[] = [], index: number[] = [];
    let s = 0;
    points.forEach((p, i) => {
      if (i) s += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
      pos.push(a[i][0], y, a[i][1], b[i][0], y, b[i][1]);
      uv.push(s, 0, s, 1);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return {
      geometry: g,
      mat: new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { color: { value: new THREE.Color() }, on: { value: 0 }, time: { value: 0 }, lanes: { value: 8 }, head: { value: -99 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }),
    };
  }, [points, width, y]);
  useEffect(() => () => (geometry.dispose(), mat.dispose()), [geometry, mat]);
  useLayoutEffect(() => void (mat.uniforms.color.value as THREE.Color).set(color), [color, mat]);
  useFrame((_, dt) => {
    const u = mat.uniforms, to = power();
    u.on.value += (to - u.on.value) * Math.min(1, dt * 9);
    if (!stageBridge.motionReduced()) u.time.value += dt;
    u.head.value = head ? head() : -99;
    mesh.current!.visible = u.on.value > 0.01;
  });
  return <mesh ref={mesh} geometry={geometry} material={mat} raycast={() => undefined} renderOrder={3} />;
}

/* ---------------- things that travel ---------------- */

/** A way through the air and along the road, walked at an even pace. */
export class Way3 {
  private readonly at: number[] = [0];
  constructor(private readonly points: readonly V3[]) {
    for (let i = 1; i < points.length; i += 1) this.at.push(this.at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]));
  }
  get length() {
    return this.at[this.at.length - 1];
  }
  put(k: number, out: THREE.Vector3) {
    const s = Math.min(1, Math.max(0, k)) * this.length;
    let i = 1;
    while (i < this.at.length - 1 && this.at[i] < s) i += 1;
    const a = this.points[i - 1], b = this.points[i], t = (s - this.at[i - 1]) / Math.max(1e-6, this.at[i] - this.at[i - 1]);
    return out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
}

/* ---------------- lamps and labels ---------------- */

const lit = new THREE.MeshBasicMaterial({ toneMapped: false });
/** Many small lamps in one draw. `paint` sets the colour of each; it runs every frame while `busy`. */
export function Lamps({ spots, size, paint, busy, deps }: { spots: readonly V3[]; size: V3; paint: (i: number, c: THREE.Color) => void; busy: boolean; deps: readonly unknown[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const c = useMemo(() => new THREE.Color(), []);
  const all = () => {
    for (let i = 0; i < spots.length; i += 1) {
      paint(i, c);
      mesh.current!.setColorAt(i, c);
    }
    mesh.current!.instanceColor!.needsUpdate = true;
  };
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    spots.forEach((p, i) => mesh.current!.setMatrixAt(i, m.makeTranslation(...p)));
    mesh.current!.instanceMatrix.needsUpdate = true;
  }, [spots]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(all, [spots, busy, ...deps]);
  useFrame(() => {
    if (busy) all();
  });
  return <instancedMesh ref={mesh} args={[blockGeometry(size[0], size[1], size[2], 0.02), lit, spots.length]} frustumCulled={false} raycast={() => undefined} />;
}

/** An enamel plate that leans back towards the eye. It lights up when chosen, and can be pressed. */
export function Plate({ text, position, rotation = [-0.5, 0, 0], width, height = 0.42, on = false, tint = '#14201f', color = '#e9f2ea', onPress }: { text: string; position: V3; rotation?: V3; width: number; height?: number; on?: boolean; tint?: string; color?: string; onPress?: () => void }) {
  const { hot, handlers } = useHot(Boolean(onPress));
  return (
    <group position={[...position]} rotation={[...rotation]} {...handlers} onClick={onPress ? (e) => (e.stopPropagation(), e.delta <= 6 && onPress()) : undefined}>
      <Block mat="brass" size={[width + 0.1, height + 0.26, 0.09]} bevel={0.03} />
      <Block mat="enamel" tint={on ? '#ffc466' : hot ? '#2b423f' : tint} size={[width, height + 0.16, 0.09]} position={[0, 0, 0.02]} bevel={0.02} cast={false} />
      <Engraving glow={!on} text={text} height={height} weight={700} color={on ? '#1a1206' : color} position={[0, 0, 0.07]} />
    </group>
  );
}

/** Something large that can be chosen by pressing anywhere on it. */
export function Target({ position, size, active, onPress, children }: { position?: V3; size: V3; active: boolean; onPress: () => void; children: (hot: boolean) => ReactNode }) {
  const { hot, handlers } = useHot(active);
  return (
    <group position={position ? [...position] : undefined}>
      <mesh visible={false} position={[0, size[1] / 2, 0]} {...handlers} onClick={active ? (e) => (e.stopPropagation(), e.delta <= 6 && onPress()) : undefined}>
        <boxGeometry args={[...size]} />
      </mesh>
      {children(hot)}
    </group>
  );
}

/** Two signs above the second act: which of its two places to go to. */
export function Signs({ state, dispatch, live }: StationProps) {
  return (
    <group position={[0.8, 6.4, -7]}>
      {PROBES.map((p, i) => (
        <Plate key={p} text={`${state.shown[p] ? '✓ ' : ''}${PROBE_NAME[p]}`} position={[i ? 2.05 : -2.05, 0, 0]} rotation={[-0.35, 0, 0]} width={3.7} height={0.56} on={state.probe === p} onPress={live && !state.busy && state.probe !== p ? () => (sfx('press'), dispatch({ type: 'probe', probe: p })) : undefined} />
      ))}
    </group>
  );
}

/** Breaks a sentence into rows of about `n` wide characters. Numbers, addresses and words stay in one piece. */
export function rowsOf(text: string, n: number): string[] {
  const out: string[] = [];
  let row = '', wide = 0;
  for (const part of text.match(/[!-~–…]+ ?|\s|[^!-~\s–…]/g) ?? []) {
    const w = [...part].reduce((s, ch) => s + (ch.charCodeAt(0) < 0x2100 ? 0.56 : 1), 0);
    if (row && wide + w > n && !/^[，。、：；」）？]/.test(part)) {
      out.push(row);
      [row, wide] = ['', 0];
    }
    row += part;
    wide += w;
  }
  return row ? [...out, row] : out;
}
