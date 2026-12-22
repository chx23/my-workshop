import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { pitch, pixelAt } from '../console/pixels.ts';
import { LAST, MARK, STROKES } from '../console/strokes.ts';
import { stageBridge } from '../three/stageBridge.ts';
import { lettering } from './opening.ts';
import { onConsole, SCREEN_Y } from './view.ts';

/** One cube of the word mark covers this many units of its drawing. */
const CELL = 2.8;
const COLS = Math.ceil(MARK.w / CELL), ROWS = Math.ceil(MARK.h / CELL);
/** Where the letters hang in the hall, and how large a cube is there. */
const AT = new THREE.Vector3(0, 14.3, -33);
const SIZE = 0.285;

/** Which cells of the grid the drawn strokes cover, by column and row. */
function cells(): readonly (readonly [number, number])[] {
  const el = document.createElement('canvas');
  el.width = COLS;
  el.height = ROWS;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.lineJoin = 'bevel';
  for (const s of STROKES) {
    c.setTransform(1 / CELL, 0, 0, 1 / CELL, s.x / CELL, 0);
    c.lineWidth = s.width;
    for (const d of s.d) c.stroke(new Path2D(d));
  }
  const { data } = c.getImageData(0, 0, COLS, ROWS);
  const out: [number, number][] = [];
  for (let y = 0; y < ROWS; y += 1) for (let x = 0; x < COLS; x += 1) if (data[(y * COLS + x) * 4 + 3] > 118) out.push([x, y]);
  return out;
}

function build(): THREE.InstancedBufferGeometry {
  const lit = cells();
  const n = lit.length + 1;
  const g = new THREE.InstancedBufferGeometry();
  const box = new THREE.BoxGeometry();
  g.index = box.index;
  g.setAttribute('position', box.getAttribute('position'));
  g.setAttribute('normal', box.getAttribute('normal'));
  g.instanceCount = n;
  const from = new Float32Array(n * 3), to = new Float32Array(n * 3), lot = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  // the same swarm every time
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i += 1) {
    const last = i === n - 1;
    const [cx, cy] = last ? [LAST.x / CELL - 0.5, LAST.y / CELL - 0.5] : lit[i];
    const [x, , z] = pixelAt(Math.floor(rnd() * 256), 0);
    onConsole(x, SCREEN_Y + 0.05, z, p).toArray(from, i * 3);
    p.set(AT.x + (cx - (COLS - 1) / 2) * SIZE, AT.y - (cy - (ROWS - 1) / 2) * SIZE, AT.z + (last ? SIZE * 0.55 : 0)).toArray(to, i * 3);
    // written from left to right, loosely; the gold one after all the others
    lot[i * 3] = last ? 0.52 : 0.46 * (0.72 * (cx / COLS) + 0.28 * rnd());
    lot[i * 3 + 1] = rnd();
    lot[i * 3 + 2] = Number(last);
  }
  g.setAttribute('from', new THREE.InstancedBufferAttribute(from, 3));
  g.setAttribute('to', new THREE.InstancedBufferAttribute(to, 3));
  g.setAttribute('lot', new THREE.InstancedBufferAttribute(lot, 3));
  return g;
}

/** The one that comes last is the pixel the whole opening began with. */
export function setLastPixel(g: THREE.InstancedBufferGeometry, focus: number) {
  const from = g.getAttribute('from') as THREE.InstancedBufferAttribute;
  const [x, , z] = pixelAt(focus, 0);
  onConsole(x, SCREEN_Y + 0.05, z).toArray(from.array, (g.instanceCount - 1) * 3);
  from.needsUpdate = true;
}

const material = () =>
  new THREE.ShaderMaterial({
    fog: false,
    uniforms: { k: { value: 1 }, show: { value: 1 }, time: { value: 0 }, size: { value: SIZE * 0.9 }, first: { value: pitch * 0.9 } },
    vertexShader: `attribute vec3 from, to, lot; uniform float k, show, time, size, first; varying vec3 vN; varying float vGold, vFar;
      vec3 bend(vec3 a, vec3 b, vec3 c, float t){ return mix(mix(a,b,t), mix(b,c,t), t); }
      void main(){
        float t = clamp((k - lot.x) / .48, 0., 1.);
        float e = t * t * (3. - 2. * t); e = mix(e, 1. - pow(1. - t, 3.), .5);
        // up from the screen in a loose column, then over to its place
        vec3 mid = vec3(from.x * 2.6 + (lot.y - .5) * 9., 9. + lot.y * 9., -6. - fract(lot.y * 7.) * 9.);
        vec3 at = bend(from, mid, to, e);
        float spin = (1. - e) * (1. - e) * (4. + lot.y * 9.);
        float a = spin, b = spin * .7;
        mat3 turn = mat3(cos(a),0.,-sin(a), 0.,1.,0., sin(a),0.,cos(a)) * mat3(1.,0.,0., 0.,cos(b),sin(b), 0.,-sin(b),cos(b));
        float edge = mix(first, size, smoothstep(0., .7, e)) * smoothstep(0., .04, t) * show * mix(1., 2.9, lot.z);
        // at rest the letters breathe by a hair, column by column
        at.z += .1 * sin(time * .9 + to.x * .22) * e;
        vN = turn * normal; vGold = lot.z; vFar = 1. - e;
        gl_Position = projectionMatrix * viewMatrix * vec4(at + turn * position * edge, 1.);
      }`,
    fragmentShader: `varying vec3 vN; varying float vGold, vFar;
      void main(){
        vec3 n = normalize(vN);
        vec3 face = mix(vec3(.86,.9,.97), vec3(.36,.9,1.), smoothstep(.15,.9,vFar));
        face = mix(face, vec3(1.35,.86,.2), vGold);
        float light = .13 + .87 * max(0., n.z) + .42 * max(0., n.y) + .1 * max(0., -n.x);
        gl_FragColor = vec4(face * light, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

/** 「像素之下」 over the hall, every cube of it once a pixel on the console's screen. */
export function Letters({ focus, sunk }: { focus: number; sunk: { readonly current: number } }) {
  const [g, m] = useMemo(() => [build(), material()], []);
  useEffect(
    () => () => {
      g.dispose();
      m.dispose();
    },
    [g, m]
  );
  useEffect(() => setLastPixel(g, focus), [g, focus]);
  useFrame((_, dt) => {
    m.uniforms.k.value = lettering();
    if (!stageBridge.motionReduced()) m.uniforms.time.value += Math.min(dt, 0.05);
  });
  const camera = useThree((s) => s.camera);
  // the mirror in the floor does not see them: their reflection would lie under the buttons
  const seen = (_r: unknown, _s: unknown, eye: THREE.Camera) => {
    m.uniforms.show.value = eye === camera ? (1 - sunk.current) ** 2 : 0;
    m.uniformsNeedUpdate = true;
  };
  return <mesh geometry={g} material={m} onBeforeRender={seen} frustumCulled={false} raycast={() => undefined} />;
}
