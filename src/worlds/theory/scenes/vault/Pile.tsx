import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { Print } from '../kit.tsx';

/**
 * Every possibility as a box of ten centimetres, all of them stacked into one cube, seen through a
 * round door. When the cube outgrows the view the view steps back; what stands beside it tells how far.
 */

export type Shape = 'person' | 'house' | 'tower' | 'mountain' | 'ball' | 'disc';
export interface Reference {
  readonly shape: Shape;
  /** Height in metres. */
  readonly size: number;
  readonly name: string;
  readonly color?: string;
}

export const EARTHLY: readonly Reference[] = [
  { shape: 'person', size: 1.7, name: '人 1.7 米' },
  { shape: 'house', size: 9, name: '三层楼 9 米' },
  { shape: 'tower', size: 330, name: '铁塔 330 米' },
  { shape: 'mountain', size: 8849, name: '珠峰 8849 米' },
];
export const COSMIC: readonly Reference[] = [
  ...EARTHLY,
  { shape: 'ball', size: 1.27e7, name: '地球', color: '#4d86c9' },
  { shape: 'ball', size: 1.39e9, name: '太阳', color: '#ffc46b' },
  { shape: 'disc', size: 3e11, name: '地球绕太阳的轨道', color: '#8fb4e8' },
  { shape: 'disc', size: 9.5e20, name: '银河系', color: '#cdbcf5' },
  { shape: 'ball', size: 4.9e24, name: '我们所在的超星系团', color: '#8a6fc9' },
  { shape: 'ball', size: 8.8e26, name: '看得见的宇宙', color: '#3b4a86' },
];

const VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying float vZ;
void main(){ vP = position + vec3(0.5, 0.0, 0.5); vN = normal; vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;
/* Box edges at every power of ten; the finest one that still resolves fades in as it grows. */
const FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying float vZ;
uniform float uEdge; uniform float uDone; uniform float uGlow;
float lines(vec2 p, float period, float w){ vec2 q = p / period; vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(1e-7)); return (1.0 - min(min(g.x, g.y) / w, 1.0)) * step(max(fwidth(q).x, fwidth(q).y), 0.34); }
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
/* No two box fronts are quite the same colour. */
float grain(vec2 p, float period){ return hash(mod(floor(p / period), 997.0)) - 0.5; }
void main(){
  vec3 a = abs(vN);
  vec2 p = a.y > 0.5 ? vP.xz : a.x > 0.5 ? vP.zy : vP.xy;
  p *= uEdge;
  float px = max(fwidth(p.x), fwidth(p.y));
  float lv = max(log(px * 9.0) / log(10.0), -1.0);
  float k = floor(lv); float t = fract(lv);
  float p1 = max(1.0, pow(10.0, k + 1.0));
  float fine = lines(p, p1, 1.1) * (k < 0.0 ? 1.0 : 1.0 - t);
  float mid = lines(p, p1 * 10.0, 1.3);
  float big = lines(p, p1 * 100.0, 1.7);
  float shade = a.y > 0.5 ? 1.0 : (vN.z > 0.5 ? 0.62 : 0.36);
  vec3 body = mix(vec3(0.20,0.27,0.37), vec3(0.42,0.54,0.68), shade) * shade;
  float cut = 1.0 - 0.55 * fine - 0.42 * mid * (1.0 - fine) - 0.3 * big;
  body *= 1.0 + 0.34 * grain(p, p1) * (k < 0.0 ? 1.0 : 1.0 - t) + 0.3 * grain(p, p1 * 10.0) + 0.16 * grain(p, p1 * 100.0);
  // moonlight from above, dark towards the ground
  body *= a.y > 0.5 ? 1.12 : 0.5 + 0.72 * vP.y;
  vec3 c = body * cut;
  vec3 q = vec3(vP.x, vP.y, 1.0 - vP.z);
  float d = max(q.x, max(q.y, q.z));
  float done = step(d, uDone);
  c = mix(c, vec3(1.0, 0.72, 0.28) * (0.45 + 0.75 * shade) * (1.0 - 0.45 * fine), done);
  c += vec3(0.55, 0.72, 1.0) * uGlow * (0.12 + 0.3 * mid);
  c = mix(c, vec3(0.055, 0.085, 0.14), clamp((vZ - 26.0) / 60.0, 0.0, 0.75));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

const cold = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, emissive: c, emissiveIntensity: 0.34 });
const paint = { skin: cold('#d9c6ae'), wall: cold('#a9b2bd'), roof: cold('#7c4a38'), iron: cold('#8c97a5'), rock: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#5c6c84', emissiveIntensity: 0.3, flatShading: true }) };
const body = new THREE.CapsuleGeometry(0.17, 0.42, 6, 14).translate(0, 0.38, 0);
const head = new THREE.SphereGeometry(0.12, 18, 14).translate(0, 0.88, 0);
const houseBody = new THREE.BoxGeometry(1.15, 0.72, 0.9).translate(0, 0.36, 0);
const houseRoof = new THREE.ConeGeometry(0.86, 0.3, 4).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(0, 0.86, 0);
const tower = new THREE.LatheGeometry([[0.2, 0], [0.135, 0.13], [0.1, 0.24], [0.068, 0.42], [0.038, 0.66], [0.018, 0.9], [0.004, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 4).rotateY(Math.PI / 4);
const deck = new THREE.BoxGeometry(0.24, 0.02, 0.24);
const mountain = (() => {
  const g = new THREE.ConeGeometry(1.15, 1, 46, 14).translate(0, 0.5, 0);
  const p = g.getAttribute('position');
  const color = new Float32Array(p.count * 3);
  const r = rng(77);
  const ridge = Array.from({ length: 47 }, () => 0.72 + r() * 0.5);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 1) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = ridge[Math.round(((a + Math.PI) / (Math.PI * 2)) * 46) % 47];
    const f = 1 + (k - 1) * Math.min(1, (1 - y) * 2.2) * (0.6 + 0.4 * Math.sin(y * 19 + a * 7));
    p.setX(i, p.getX(i) * f);
    p.setZ(i, p.getZ(i) * f);
    c.set(y > 0.6 + 0.12 * Math.sin(a * 9) ? '#e9eff7' : '#4c5663');
    color.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
})();
const ball = new THREE.SphereGeometry(0.5, 40, 24).translate(0, 0.5, 0);
const disc = new THREE.TorusGeometry(0.47, 0.03, 10, 72).rotateX(Math.PI / 2 - 0.5).translate(0, 0.32, 0);
/** How far the thing reaches sideways, as a part of its height. */
const HALF: Readonly<Record<Shape, number>> = { person: 0.2, house: 0.62, tower: 0.2, mountain: 1.15, ball: 0.5, disc: 0.5 };

function Figure({ shape, color }: { shape: Shape; color?: string }) {
  const tinted = useMemo(() => (color ? cold(color) : paint.iron), [color]);
  if (shape === 'person')
    return (
      <>
        <mesh geometry={body} material={paint.skin} />
        <mesh geometry={head} material={paint.skin} />
      </>
    );
  if (shape === 'house')
    return (
      <>
        <mesh geometry={houseBody} material={paint.wall} />
        <mesh geometry={houseRoof} material={paint.roof} />
      </>
    );
  if (shape === 'tower')
    return (
      <>
        <mesh geometry={tower} material={paint.iron} />
        <mesh geometry={deck} material={paint.iron} position={[0, 0.18, 0]} />
        <mesh geometry={deck} material={paint.iron} position={[0, 0.36, 0]} scale={0.62} />
      </>
    );
  if (shape === 'mountain') return <mesh geometry={mountain} material={paint.rock} />;
  return <mesh geometry={shape === 'ball' ? ball : disc} material={tinted} />;
}

let skyMap: THREE.CanvasTexture | null = null;
function voidSky() {
  if (skyMap) return skyMap;
  const el = document.createElement('canvas');
  el.width = 1024;
  el.height = 512;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#04070d');
  g.addColorStop(0.42, '#0b1424');
  g.addColorStop(0.585, '#2b4468');
  g.addColorStop(0.6, '#1c2c45');
  g.addColorStop(0.75, '#0b1220');
  g.addColorStop(1, '#070b13');
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  const r = rng(5);
  for (let i = 0; i < 420; i += 1) {
    const y = r() ** 1.3 * 290;
    c.fillStyle = `rgba(215,228,255,${0.15 + r() * 0.65})`;
    c.beginPath();
    c.arc(r() * 1024, y, 0.4 + r() * 1.0, 0, 7);
    c.fill();
  }
  skyMap = new THREE.CanvasTexture(el);
  skyMap.colorSpace = THREE.SRGBColorSpace;
  return skyMap;
}

const ground = new THREE.MeshStandardMaterial({ color: '#22303f', roughness: 0.7, metalness: 0.1 });

/** Cube edge on the stage when the view has come to rest. */
const VIEW = 4.5;

export function Pile({ position, logEdge, references, done, glow = false, hidden = false }: {
  position: V3;
  /** log10 of the cube's edge in metres. */
  logEdge: number;
  references: readonly Reference[];
  /** Part of all boxes that has been looked into, called every frame. */
  done: () => number;
  glow?: boolean;
  /** Nothing is drawn behind a closed door. */
  hidden?: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const box = useRef<THREE.Mesh>(null);
  const items = useRef<(THREE.Group | null)[]>([]);
  const tags = useRef<(THREE.Group | null)[]>([]);
  const edge = useRef(logEdge);
  const view = useRef(logEdge);
  const lit = useRef(0);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uEdge: { value: 1 }, uDone: { value: 0 }, uGlow: { value: 0 } } }), []);
  useFrame((_, raw) => {
    root.current!.visible = !hidden;
    if (hidden) return;
    const dt = Math.min(raw, 0.05);
    // the pile shoots up first, then the view steps back to take it in
    const still = stageBridge.motionReduced();
    edge.current += (logEdge - edge.current) * (still ? 1 : 1 - Math.exp(-dt * 5.5));
    view.current += (logEdge - view.current) * (still ? 1 : 1 - Math.exp(-dt * 1.7));
    const size = VIEW * 10 ** Math.min(1.2, edge.current - view.current);
    box.current!.scale.setScalar(size);
    mat.uniforms.uEdge.value = 10 ** Math.min(12, edge.current + 1);
    mat.uniforms.uDone.value = Math.cbrt(Math.min(1, done()));
    lit.current += ((glow ? 1 : 0) - lit.current) * (1 - Math.exp(-dt * 3));
    mat.uniforms.uGlow.value = lit.current;
    // left front corner of the turned cube; everything else stands beside it
    let x = 1.65 - size * 0.4;
    references.forEach((r, i) => {
      const g = items.current[i]!;
      const h = VIEW * 10 ** Math.min(2, Math.log10(r.size) - view.current);
      const show = h > 0.012 && h < 6.4;
      g.visible = show;
      const tag = tags.current[i]!;
      tag.visible = h > 0.09 && h < 6.4;
      if (!show) return;
      const half = h * HALF[r.shape];
      g.scale.setScalar(h);
      const left = x - half - 0.08;
      g.position.set(left, 0, 0.5);
      tag.position.set(Math.max(-2.3, left), Math.min(h, 5.4) + 0.4, 2.4);
      x -= half * 2 + 0.22;
    });
  });
  return (
    <group ref={root} position={[...position]}>
      <mesh position={[0, 1.1, -52]}>
        <planeGeometry args={[150, 75]} />
        <meshBasicMaterial map={voidSky()} fog={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -18]} material={ground} receiveShadow>
        <planeGeometry args={[140, 66]} />
      </mesh>
      <mesh ref={box} geometry={cube} material={mat} position={[1.75, 0, -1]} rotation={[0, 0.52, 0]} />
      {references.map((r, i) => (
        <group key={r.name}>
          <group ref={(g) => void (items.current[i] = g)}>
            <Figure shape={r.shape} color={r.color} />
          </group>
          <group ref={(g) => void (tags.current[i] = g)}>
            <Print text={r.name} height={0.52} glow color="#e6efff" />
          </group>
        </group>
      ))}
    </group>
  );
}
