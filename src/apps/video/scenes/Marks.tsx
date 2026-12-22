import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { drawWithFonts } from '../../../platform/three/canvasText.ts';
import { blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { codeFont, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { references, type Plan } from '../engine/clip.ts';
import type { Kind } from '../engine/codec.ts';
import { FRAMES } from '../engine/movie.ts';
import { endOf, filmHeight, placeOn, poseAt, STRIP_Y, type Track } from './layout.ts';

/** Everything that is fastened to a strip: clips and numbers under it, tapes below, links above. */

export const TONE: Readonly<Record<Kind, string>> = { I: '#f5c451', P: '#57e3f0', B: '#a98fff' };
export const BROKEN = '#ff5a4d';

/** Height of the row with letters and numbers. */
export const TAG = 0.62;
export const tagTop = (t: Track) => STRIP_Y - filmHeight(t) / 2 - 0.2;

/** A sheet bent along the arc of the strip; u runs from its first picture to its last. */
function bent(t: Track, y0: number, y1: number, off: number, segments = 48) {
  const end = endOf(t), at: number[] = [], uv: number[] = [], normal: number[] = [], index: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const p = poseAt((i / segments - 0.5) * end * 2), nx = Math.sin(p.yaw), nz = Math.cos(p.yaw);
    for (const y of [y0, y1]) at.push(p.x + nx * off, y, p.z + nz * off), uv.push(i / segments, y === y0 ? 0 : 1), normal.push(nx, 0, nz);
    if (i < segments) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

export interface TagText {
  /** The number of the picture, left of its letter. */
  readonly number?: number;
  readonly kind?: Kind;
  /** The large line under the letter. */
  readonly text?: string;
  readonly tone?: string;
  readonly small?: string;
}

/** One printed ribbon for all pictures: letter on a coloured field, bytes below it. */
export function Tags({ track, tags, y = tagTop(track) - TAG / 2, height = TAG }: { track: Track; tags: readonly TagText[]; y?: number; height?: number }) {
  const { g, texture } = useParts(() => {
    const el = document.createElement('canvas');
    el.width = 4096;
    el.height = Math.round((4096 / (endOf(track) * 2)) * height);
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return { g: bent(track, y - height / 2, y + height / 2, 0.06), texture: t };
  });
  const key = JSON.stringify(tags);
  useLayoutEffect(() => {
    const el = texture.image as HTMLCanvasElement, c = el.getContext('2d')!;
    const u = el.height / height, w = el.width / track.length;
    drawWithFonts([uiFont(20, 700), codeFont(20, 700)], key + '0123456789,', () => {
      c.clearRect(0, 0, el.width, el.height);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      tags.forEach((t, i) => {
        const x = (i + 0.5) * w;
        if (t.kind) {
          const bw = Math.min(0.42 * u, w * 0.46), left = t.number === undefined ? x : x + w * 0.22;
          c.fillStyle = TONE[t.kind];
          c.beginPath();
          c.roundRect(left - bw / 2, 0.01 * u, bw, 0.3 * u, 0.07 * u);
          c.fill();
          c.fillStyle = '#0b0d11';
          c.font = codeFont(0.27 * u, 700);
          c.fillText(t.kind, left, 0.175 * u);
          if (t.number !== undefined) {
            c.fillStyle = '#c3cccf';
            c.font = codeFont(0.25 * u, 700);
            c.fillText(String(t.number), x - w * 0.22, 0.175 * u);
          }
        }
        if (t.text) {
          let px = 0.25 * u;
          c.font = codeFont(px, 700);
          const wide = c.measureText(t.text).width;
          if (wide > w * 0.88) c.font = codeFont((px *= (w * 0.88) / wide), 700);
          c.fillStyle = t.tone ?? '#e9eef0';
          c.fillText(t.text, x, (t.kind ? 0.46 : 0.18) * u);
        }
        if (t.small) {
          c.font = uiFont(0.24 * u, 600);
          c.fillStyle = t.tone ?? '#b7c2c6';
          c.fillText(t.small, x, 0.46 * u);
        }
      });
    }, texture);
    texture.needsUpdate = true;
  }, [key, texture]);
  return (
    <mesh geometry={g} renderOrder={5} raycast={() => undefined}>
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/* ---------------- tapes ---------------- */

const LINES = 64;
/** The first bytes of every picture as they were really written, for the holes in the tape. */
function tape() {
  const map = new THREE.DataTexture(new Uint8Array(FRAMES * LINES), LINES, FRAMES, THREE.RedFormat, THREE.UnsignedByteType);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.unpackAlignment = 1;
  const g = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1, 1, 12);
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('uv', plane.attributes.uv);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(FRAMES * 3), 3), look = new THREE.InstancedBufferAttribute(new Float32Array(FRAMES * 4), 4), size = new THREE.InstancedBufferAttribute(new Float32Array(FRAMES * 2), 2).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('place', place);
  g.setAttribute('look', look);
  g.setAttribute('size', size);
  g.instanceCount = FRAMES;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { bytes: { value: map }, time: { value: 0 } },
    vertexShader: `attribute vec3 place; attribute vec4 look; attribute vec2 size; uniform float time; varying vec2 vP; varying vec4 vLook; flat varying float vI; varying float vL; varying float vBend;
      void main(){ float down = 0.5 - position.y; float len = size.x; vP = vec2(position.x * size.y, down * len); vLook = look; vI = float(gl_InstanceID); vL = len;
        float curl = 0.10 * pow(down, 3.0) * min(len, 1.0) + 0.02 * sin(time * 0.9 + place.x * 1.3) * down; vBend = curl;
        float c = cos(place.z), s = sin(place.z); vec3 p = vec3(place.x + position.x * size.y * c + curl * s, look.w - down * len, place.y - position.x * size.y * s + curl * c);
        gl_Position = size.x < 0.001 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D bytes; varying vec2 vP; varying vec4 vLook; flat varying float vI; varying float vL; varying float vBend;
      void main(){
        float row = floor(vP.y / 0.052), fy = (fract(vP.y / 0.052) - 0.5) * 0.052;
        float col = floor(vP.x / 0.05 + 4.0), fx = (fract(vP.x / 0.05 + 4.0) - 0.5) * 0.05;
        float b = floor(texture2D(bytes, vec2((mod(row, ${LINES}.0) + 0.5) / ${LINES}.0, (vI + 0.5) / ${FRAMES}.0)).r * 255.0 + 0.5);
        float one = col >= 0.0 && col < 8.0 ? mod(floor(b / exp2(7.0 - col)), 2.0) : 0.0;
        float r = length(vec2(fx, fy)), aa = fwidth(vP.y);
        float hole = one * (1.0 - smoothstep(0.016 - aa, 0.016 + aa, r)) * step(0.05, vP.y) * step(vP.y, vL - 0.05);
        vec3 paper = mix(vec3(0.62, 0.58, 0.48), vLook.rgb, 0.5) * (0.62 + 0.3 * smoothstep(0.0, 0.2, vP.y)) ;
        gl_FragColor = vec4(mix(paper, vec3(0.012, 0.016, 0.02), hole * 0.9), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return { map, g, plane, m };
}
/** Units of tape for a thousand bytes. */
export const lengthOfTape = (bytes: number, per: number) => Math.max(0.04, (bytes / 1000) * per);

/** A tape hangs from every picture, as long as its bytes. */
export function Tapes({ track, stream, sizes, kinds, per, y, red, hide }: { track: Track; stream: readonly Uint8Array[]; sizes: readonly number[]; kinds: Plan; per: number; y: number; red?: (i: number) => boolean; hide?: (i: number) => boolean }) {
  const { map, g, m } = useParts(tape);
  const w = Math.min(0.46, track.pitch * 0.56);
  const goal = useRef<number[]>([]);
  goal.current = sizes.map((b, i) => (hide?.(i) ? 0.0001 : lengthOfTape(b, per)));
  const redKey = kinds.map((_, i) => (red?.(i) ? 1 : 0)).join('');
  useLayoutEffect(() => {
    const data = map.image.data as Uint8Array, place = g.attributes.place, look = g.attributes.look, tone = new THREE.Color();
    data.fill(0);
    for (let i = 0; i < FRAMES; i += 1) {
      const p = poseAt(placeOn(track, i));
      place.setXYZ(i, p.x, p.z + 0.03, p.yaw);
      if (i < track.length) data.set(stream[i].subarray(0, LINES), i * LINES);
      tone.set(redKey[i] === '1' ? BROKEN : TONE[kinds[i] ?? 'I']);
      look.setXYZW(i, tone.r, tone.g, tone.b, y);
    }
    map.needsUpdate = place.needsUpdate = look.needsUpdate = true;
  }, [stream, kinds, redKey, track, y, g, map]);
  useFrame(({ clock }, raw) => {
    const size = g.attributes.size, calm = stageBridge.motionReduced(), k = calm ? 1 : 1 - Math.exp(-7 * Math.min(raw, 0.05));
    m.uniforms.time.value = calm ? 0 : clock.elapsedTime;
    for (let i = 0; i < FRAMES; i += 1) {
      const to = goal.current[i] ?? 0.0001, from = size.getX(i);
      if (from !== to || size.getY(i) !== w) size.setXY(i, from ? from + (to - from) * k : to, w), (size.needsUpdate = true);
    }
  });
  return <mesh geometry={g} material={m} frustumCulled={false} renderOrder={4} raycast={() => undefined} />;
}

/* ---------------- clips ---------------- */

/** The jaws that hold each picture: a small spring clip in the colour of its kind. */
export function Clips({ track, kinds, hide }: { track: Track; kinds: Plan; hide?: (i: number) => boolean }) {
  const jaws = useRef<THREE.InstancedMesh>(null), pins = useRef<THREE.InstancedMesh>(null);
  const size = track.pitch > 1 ? 0.4 : 0.3;
  const hidden = kinds.map((_, i) => (hide?.(i) ? 1 : 0)).join('');
  const { jaw, pin } = useParts(() => ({ jaw: new THREE.MeshStandardMaterial({ metalness: 0.55, roughness: 0.38 }), pin: new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 1, roughness: 0.35 }) }));
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0), c = new THREE.Color();
    kinds.forEach((k, i) => {
      const p = poseAt(placeOn(track, i)), y = STRIP_Y - filmHeight(track) / 2 + 0.03, scale = hidden[i] === '1' ? none : one;
      q.setFromAxisAngle(up, p.yaw);
      jaws.current!.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, y, p.z + 0.02), q, scale));
      jaws.current!.setColorAt(i, c.set(TONE[k]));
      pins.current!.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, y, p.z + 0.1), q, scale));
    });
    for (const r of [jaws, pins]) {
      r.current!.instanceMatrix.needsUpdate = true;
      r.current!.computeBoundingSphere();
    }
    if (jaws.current!.instanceColor) jaws.current!.instanceColor.needsUpdate = true;
  }, [kinds, track, hidden]);
  return (
    <group>
      <instancedMesh ref={jaws} args={[blockGeometry(size, 0.15, 0.16, 0.04), jaw, track.length]} raycast={() => undefined} />
      <instancedMesh ref={pins} args={[blockGeometry(size * 0.5, 0.045, 0.06, 0.02), pin, track.length]} raycast={() => undefined} />
    </group>
  );
}

/* ---------------- links ---------------- */

const LINKS = FRAMES * 2, ALONG = 28;
/** Bent arrows from the picture that is needed to the picture that needs it. */
function arrows() {
  const g = new THREE.InstancedBufferGeometry(), at: number[] = [], index: number[] = [];
  for (let i = 0; i <= ALONG; i += 1) {
    at.push(i / ALONG, -1, 0, i / ALONG, 1, 0);
    if (i < ALONG) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.setAttribute('span', new THREE.InstancedBufferAttribute(new Float32Array(LINKS * 4), 4));
  g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(LINKS * 4), 4));
  g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `attribute vec4 span; attribute vec4 tone; varying vec4 vTone; varying float vT; varying float vS; varying float vLong;
      vec3 on(float t){ float s = mix(span.x, span.y, t), a = s / 27.0; float rise = pow(max(0.0, 1.0 - pow(abs(2.0 * t - 1.0), 2.4)), 0.62); return vec3(27.0 * sin(a), span.z + rise * span.w, 27.0 * (1.0 - cos(a)) + 0.05 + 0.10 * rise); }
      void main(){ float t = position.x, e = 0.004; vec3 p = on(t), d = normalize(on(min(1.0, t + e)) - on(max(0.0, t - e))); vec3 side = normalize(cross(d, vec3(0.0, 0.0, 1.0)));
        float len = abs(span.y - span.x) + span.w * 1.6, head = 1.0 - 0.2 / len; float wide = (t > head ? 0.095 * (1.0 - t) / (1.0 - head) : 0.024) * (0.75 + 0.5 * tone.w);
        vT = t; vS = position.y; vLong = len; vTone = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(p + side * position.y * wide, 1.0); }`,
    fragmentShader: `uniform float time; varying vec4 vTone; varying float vT; varying float vS; varying float vLong;
      void main(){ float run = fract(vT * vLong * 0.9 - time * 0.9); float bead = smoothstep(0.75, 1.0, run) * vTone.w; gl_FragColor = vec4(vTone.rgb * (0.75 + 1.2 * bead), (0.28 + 0.72 * vTone.w) * (1.0 - 0.3 * abs(vS)));
        #include <colorspace_fragment>
      }`,
  });
  return { g, m };
}

export interface Link {
  readonly from: number;
  readonly to: number;
}
export const linksOf = (plan: Plan): Link[] => plan.flatMap((_, to) => references(plan, to).map((from) => ({ from, to })));

/** `strong` picks the links that matter now, `red` the ones that lead to a loss. */
export function Links({ track, plan, strong, red, hide }: { track: Track; plan: Plan; strong?: (l: Link) => boolean; red?: (l: Link) => boolean; hide?: boolean }) {
  const { g, m } = useParts(arrows);
  const links = useMemo(() => linksOf(plan), [plan]);
  const looks = links.map((l) => `${strong?.(l) ? 1 : 0}${red?.(l) ? 1 : 0}`).join();
  useLayoutEffect(() => {
    const span = g.attributes.span, tone = g.attributes.tone, c = new THREE.Color(), any = looks.includes('1');
    links.forEach(({ from, to }, i) => {
      const forward = Math.sign(to - from), far = Math.abs(to - from), flags = looks.split(',')[i];
      // a link leaves right of the middle and lands left of it, so that arrows at one picture stay apart
      const a = placeOn(track, from) + forward * track.pitch * 0.16, b = placeOn(track, to) - forward * track.pitch * 0.2;
      span.setXYZW(i, a, b, STRIP_Y + filmHeight(track) / 2 + 0.05, plan[to] === 'P' ? Math.min(1.15, 0.42 + 0.17 * far) : Math.min(0.8, 0.12 + 0.17 * far));
      c.set(flags[1] === '1' ? BROKEN : TONE[plan[to]]);
      tone.setXYZW(i, c.r, c.g, c.b, flags[0] === '1' ? 1 : any ? 0.06 : 0.55);
    });
    g.instanceCount = hide ? 0 : links.length;
    span.needsUpdate = tone.needsUpdate = true;
  }, [links, looks, hide, track, plan, g]);
  useFrame(({ clock }) => {
    m.uniforms.time.value = stageBridge.motionReduced() ? 0 : clock.elapsedTime;
  });
  return <mesh geometry={g} material={m} frustumCulled={false} renderOrder={7} raycast={() => undefined} />;
}

/* ---------------- the light table behind the strip ---------------- */

/** A bar that follows the strip. */
function bar(t: Track, y0: number, y1: number, z0: number, z1: number, more = 0.12) {
  const end = endOf(t) + more, n = 40, at: number[] = [], index: number[] = [];
  const ring = [[y0, z0], [y0, z1], [y1, z1], [y1, z0]];
  // every face has its own corners, so the edges stay sharp
  ring.forEach(([ya, za], f) => {
    const [yb, zb] = ring[(f + 1) % 4], base = at.length / 3;
    for (let i = 0; i <= n; i += 1) {
      const p = poseAt((i / n - 0.5) * end * 2), nx = Math.sin(p.yaw), nz = Math.cos(p.yaw);
      at.push(p.x + nx * za, ya, p.z + nz * za, p.x + nx * zb, yb, p.z + nz * zb);
      if (i < n) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export { bar, bent };
