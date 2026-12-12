import { stageBridge } from '../three/stageBridge.ts';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, type V3 } from '../three/primitives.tsx';
import { circuitTexture, rng } from '../three/textures.ts';

export const STEEL = '#8392a4',
  COPPER = '#d59250',
  GOLD = '#ffc778',
  GRAPHITE = '#26313e',
  CERAMIC = '#414d5b';
type Part = [V3, V3, string, number?];

/** One draw per family of repeated components, including the radial solder pads. */
export function Parts({ parts, metal = 0.76, rough = 0.33 }: { parts: Part[]; metal?: number; rough?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current!;
    const obj = new THREE.Object3D();
    const color = new THREE.Color();
    parts.forEach(([pos, size, hex, angle], i) => {
      obj.position.set(...pos);
      obj.scale.set(...size);
      obj.rotation.y = angle ?? 0;
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      m.setColorAt(i, color.set(hex));
    });
    m.count = parts.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [parts]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, parts.length]} castShadow receiveShadow>
      <boxGeometry />
      <meshStandardMaterial metalness={metal} roughness={rough} envMapIntensity={1.5} />
    </instancedMesh>
  );
}

function chamfer(path: THREE.Path, r: number, cut: number) {
  path.moveTo(-r, -r + cut);
  for (const [x, y] of [
    [-r + cut, -r],
    [r - cut, -r],
    [r, -r + cut],
    [r, r - cut],
    [r - cut, r],
    [-r + cut, r],
    [-r, r - cut],
    [-r, -r + cut],
  ])
    path.lineTo(x, y);
}

export function Frame({ outer, inner, y, height, color }: { outer: number; inner: number; y: number; height: number; color: string }) {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    chamfer(s, outer, 0.82);
    if (inner > 0) {
      const h = new THREE.Path();
      chamfer(h, inner, 0.82);
      s.holes.push(h);
    }
    return s;
  }, [outer, inner]);
  const options = useMemo(
    () => ({ depth: height, bevelSize: Math.min(0.055, (outer - inner) / 5), bevelThickness: Math.min(0.06, height / 3), bevelSegments: 2 }),
    [height, outer, inner]
  );
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow castShadow>
      <extrudeGeometry args={[shape, options]} />
      <meshStandardMaterial color={color} metalness={0.84} roughness={0.29} envMapIntensity={1.65} />
    </mesh>
  );
}

function rimParts(high: boolean) {
  const parts: Part[] = [];
  const r = rng(8192);
  for (let edge = 0; edge < 4; edge++) {
    const angle = (Math.PI / 2) * edge;
    const add = (x: number, y: number, z: number, w: number, h: number, d: number, c: string) => {
      parts.push([[x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle)], [w, h, d], c, angle]);
    };
    for (let i = 0; i < 48; i++) {
      const x = (i - 23.5) * 0.51;
      add(x, -0.81, 13.81, 0.28, 0.24, 1.02, STEEL);
      add(x, -0.66, 14.05, 0.29, 0.08, 0.46, GOLD);
      if (i % 6 === 0) continue;
      add(x, -0.16, 12.12, 0.29, 0.075, 0.68, COPPER);
      if (high) {
        add(x, -0.13, 12.12, 0.12, 0.09, 0.44, GOLD);
        add(x * 0.73, 0.07, 9.16, 0.23, 0.06, 0.34, GOLD);
        const z = 10.25 + r() * 0.42;
        add(x * 0.81, -0.07, z, 0.22, 0.23, 0.64, GRAPHITE);
        for (const t of [-1, 1]) add(x * 0.81, -0.056, z + 0.245 * t, 0.23, 0.24, 0.11, STEEL);
      }
    }
  }
  return parts;
}

export function MicroCells({ w, d, seed, high }: { w: number; d: number; seed: number; high: boolean }) {
  const parts = useMemo(() => {
    const r = rng(91 + seed);
    const out: Part[] = [];
    const nx = Math.floor(w / 1.34),
      nz = Math.floor(d / 1.34);
    const sx = (w - 0.36) / nx,
      sz = (d - 0.36) / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = (i - (nx - 1) / 2) * sx,
          z = (j - (nz - 1) / 2) * sz;
        const c = ['#3e5063', '#1d2c40', '#506073', '#33404d'][Math.floor(r() * 4)];
        const h = r() * 0.13 + 0.04;
        out.push([[x, h / 2, z], [sx - 0.09, h, sz - 0.09], c]);
        const n = high ? 7 : 3;
        if ((i + j + seed) % 3) {
          for (let k = 0; k < n; k++)
            out.push([
              [x + ((k - (n - 1) / 2) * sx) / (n + 2), h + 0.02, z],
              [(sx / (n + 2)) * 0.55, 0.038, sz * 0.68],
              k % 4 === 0 ? COPPER : STEEL,
            ]);
        } else {
          out.push([[x, h + 0.08, z], [sx * 0.56, 0.15, sz * 0.52], GRAPHITE]);
          for (const t of [-1, 1])
            for (let k = 0; k < n; k++)
              out.push([[x + ((k - (n - 1) / 2) * sx) / (n + 3), h + 0.045, z + t * sz * 0.3], [0.05, 0.08, 0.23], GOLD]);
        }
      }
    return out;
  }, [w, d, seed, high]);
  return <Parts parts={parts} />;
}

// The curved gold wires are the most expensive static mesh to rebuild. Each
// quality tier has exactly one immutable design, just like circuitTexture().
function buildBonds(high: boolean) {
  const paths: THREE.CatmullRomCurve3[] = [];
  for (let edge = 0; edge < 4; edge++) {
    const angle = (edge * Math.PI) / 2;
    for (let i = 0; i < 48; i += high ? 1 : 3) {
      if (i % 6 === 0) continue;
      const x = (i - 23.5) * 0.51;
      const pts = [
        [x, -0.11, 12.12],
        [x * 0.94, 0.81, 11.35],
        [x * 0.79, 1.03, 9.72],
        [x * 0.73, 0.09, 9.16],
      ];
      paths.push(
        new THREE.CatmullRomCurve3(pts.map(([a, b, c]) => new THREE.Vector3(a, b, c).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)))
      );
    }
  }
  const tubes = paths.map((p) => new THREE.TubeGeometry(p, high ? 13 : 7, 0.028, 5, false));
  const geom = mergeGeometries(tubes);
  tubes.forEach((t) => t.dispose());
  return { geom, paths };
}

const bonds = new Map<boolean, ReturnType<typeof buildBonds>>();

function Wires({ high, powered }: { high: boolean; powered: boolean }) {
  let model = bonds.get(high);
  if (!model) {
    model = buildBonds(high);
    bonds.set(high, model);
  }
  const { geom, paths } = model;
  const electrons = useRef<THREE.InstancedMesh>(null);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const mat = useMemo(() => new THREE.Matrix4(), []);
  const time = useRef(0);
  useFrame((_, dt) => {
    if (!powered || !electrons.current) return;
    time.current += Math.min(dt, 0.06);
    const m = electrons.current;
    for (let i = 0; i < 12; i++) {
      const phase = time.current * 0.75 + i / 12;
      const path = paths[i === 0 && phase < 1 ? Math.floor(paths.length / 8) : (Math.floor(phase) * 13 + i * 17) % paths.length];
      path.getPoint(phase % 1, pos);
      m.setMatrixAt(i, mat.makeTranslation(pos.x, pos.y, pos.z));
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh geometry={geom}>
        <meshStandardMaterial color={GOLD} metalness={0.9} roughness={0.24} emissive={COPPER} emissiveIntensity={0.24} />
      </mesh>
      <instancedMesh ref={electrons} args={[undefined, undefined, 12]} visible={powered} frustumCulled={false}>
        <sphereGeometry args={[0.078, 8, 6]} />
        <meshBasicMaterial color={[4, 2.4, 1]} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

export function Package({ high, layers, still, night }: { high: boolean; layers: boolean; still: boolean; night: boolean }) {
  const rim = useMemo(() => rimParts(high), [high]);
  const pillars = useRef<THREE.Group>(null);
  const sockets = useRef<THREE.Group>(null);
  const traces = useMemo(() => circuitTexture('die'), []);
  const lid = useRef<THREE.Group>(null),
    base = useRef<THREE.Group>(null),
    interconnect = useRef<THREE.Group>(null);
  const lift = useRef(0);
  useFrame((_, dt) => {
    lift.current = stageBridge.motionReduced() ? Number(layers) : THREE.MathUtils.damp(lift.current, Number(layers), 2.2, dt);
    const k = lift.current;
    const top = THREE.MathUtils.smoothstep(k, 0, 0.72);
    const bottom = THREE.MathUtils.smoothstep(k, 0.18, 0.96);
    lid.current!.position.y = 5.4 * top;
    interconnect.current!.position.y = -2 * THREE.MathUtils.smoothstep(k, 0.32, 1);
    base.current!.position.y = -4.5 * bottom;
    pillars.current!.scale.y = 1 + 2.7 * bottom + 3.2 * top;
    sockets.current!.position.y = 4.5 * bottom;
  });
  return (
    <>
      <group ref={base}>
        <Frame outer={13.56} inner={0} y={-1.69} height={0.6} color={CERAMIC} />
        <Frame outer={13.5} inner={12.86} y={-1.09} height={0.12} color={COPPER} />
        <group ref={sockets}>
          <Parts parts={rim} />
        </group>
        <group ref={pillars} position={[0, -1, 0]}>
          {[-1, 1].flatMap((x) =>
            [-1, 1].map((z) => (
              <group key={x + ':' + z} position={[x * 11.96, 0.74, z * 11.96]}>
                <mesh>
                  <cylinderGeometry args={[0.24, 0.25, 1.6, 24]} />
                  <meshStandardMaterial color={GOLD} metalness={0.8} />
                </mesh>
                <mesh position={[0, 0.87, 0]}>
                  <cylinderGeometry args={[0.36, 0.36, 0.16, 24]} />
                  <meshStandardMaterial color={STEEL} metalness={0.87} roughness={0.26} />
                </mesh>
                <mesh position={[0, 0.952, 0]}>
                  <cylinderGeometry args={[0.16, 0.16, 0.01, 6]} />
                  <meshStandardMaterial color={GRAPHITE} />
                </mesh>
              </group>
            ))
          )}
        </group>
      </group>
      <group ref={interconnect}>
        <Frame outer={12.93} inner={0} y={-0.91} height={0.46} color={GRAPHITE} />
        <mesh position={[0, -0.37, 0]}>
          <boxGeometry args={[24.4, 0.21, 24.4]} />
          <meshStandardMaterial color={COPPER} map={traces} metalness={0.67} roughness={0.35} />
        </mesh>
      </group>
      <mesh receiveShadow position={[0, -0.11, 0]}>
        <boxGeometry args={[18.84, 0.22, 18.84]} />
        <meshStandardMaterial
          color={COLORS.oxide}
          metalness={0.75}
          roughnessMap={traces}
          emissive={COLORS.cyan}
          emissiveMap={traces}
          emissiveIntensity={night ? 0.05 : 0.25}
        />
      </mesh>
      <Wires high={high} powered={!still && !night} />
      <group ref={lid}>
        <Frame outer={13.42} inner={12.48} y={-0.46} height={0.66} color={STEEL} />
        <Frame outer={12.7} inner={12.52} y={0.23} height={0.035} color={GOLD} />
        <Frame outer={13.38} inner={13.25} y={0.23} height={0.035} color={GRAPHITE} />
      </group>
    </>
  );
}
