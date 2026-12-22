import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Forged, roundedRect, type Forge } from '../exhibits/forge.tsx';
import { material } from '../three/kit/materials.ts';
import { ground, HILLS, hillOutline, LINE, outline, SHEET, STATIONS, TABLE, TERMINI } from './route.ts';

/** Card in the colours of a relief map: deep water below, warm rock and snow above. */
const TINTS = ['#1c3137', '#274149', '#33544f', '#476555', '#66785a', '#878a63', '#a99b70', '#c5b487', '#dac9a3', '#e9dcbd', '#f3ead3', '#fbf6e8'];

function sheet(f: Forge, points: [number, number][], k: number) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: SHEET - 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 1 });
  const uv = g.getAttribute('uv');
  // shift the grain so the layers do not line up
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 5 + k * 0.37, uv.getY(i) / 5 + k * 0.21);
  g.rotateX(-Math.PI / 2);
  g.translate(0, k * SHEET + 0.015, 0);
  f.add('felt', g, { tint: TINTS[k] });
  g.dispose();
}
function forgeRelief(f: Forge) {
  for (let k = 0; k < 10; k += 1) sheet(f, outline(k), k);
  for (const h of HILLS) h.r.forEach((_, i) => sheet(f, hillOutline(h, i), h.from + i));
}
function forgeTable(f: Forge) {
  const top = roundedRect(TABLE.w, TABLE.d, 0.9);
  f.cut('walnut', top, 0.7, [0, -0.72, 0], { rot: [-Math.PI / 2, 0, 0], bevel: 0.08 });
  const rim = roundedRect(TABLE.w - 0.2, TABLE.d - 0.2, 0.8);
  rim.holes.push(new THREE.Path(roundedRect(TABLE.w - 0.9, TABLE.d - 0.9, 0.55).getPoints(10).reverse()));
  f.cut('walnut', rim, 0.42, [0, -0.06, 0], { rot: [-Math.PI / 2, 0, 0], bevel: 0.05, tint: '#b9a595' });
  const inlay = roundedRect(TABLE.w - 0.46, TABLE.d - 0.46, 0.7);
  inlay.holes.push(new THREE.Path(roundedRect(TABLE.w - 0.58, TABLE.d - 0.58, 0.65).getPoints(10).reverse()));
  f.cut('brass', inlay, 0.03, [0, 0.35, 0], { rot: [-Math.PI / 2, 0, 0], bevel: 0.005 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    f.turned('walnut', [[0, 0], [0.62, 0], [0.62, -0.5], [0.42, -0.8], [0.5, -2.4], [0.3, -5.6], [0.34, -6.2], [0, -6.2]], [x * (TABLE.w / 2 - 1.3), -0.7, z * (TABLE.d / 2 - 1.3)], { sides: 28 });
    f.ring('brass', 0.44, 0.05, [x * (TABLE.w / 2 - 1.3), -1.5, z * (TABLE.d / 2 - 1.3)]);
  }
}

const GAUGE = 0.17;
/** Two polished rails, laid at a fixed distance from the middle of the line. */
function forgeRails(f: Forge) {
  const side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const s of [-1, 1]) {
    const pts = LINE.filter((_, i) => i % 5 === 0).map(({ p }, i, all) => {
      const a = all[Math.max(0, i - 1)].p, b = all[Math.min(all.length - 1, i + 1)].p;
      side.subVectors(b, a).cross(up).normalize().multiplyScalar(GAUGE * s);
      return [p.x + side.x, p.y + 0.05, p.z + side.z] as const;
    });
    f.tube('brass', pts, 0.026, { steps: 900 });
  }
}

/** Sleepers and piers: a few hundred identical timbers, two draws. */
function Trackbed() {
  const ties = useRef<THREE.InstancedMesh>(null), piers = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const out: { p: THREE.Vector3; yaw: number; drop: number }[] = [];
    let next = 0;
    LINE.forEach(({ p, s }, i) => {
      if (s < next || i === 0) return;
      next = s + 0.27;
      const q = LINE[i - 1].p;
      out.push({ p, yaw: Math.atan2(-(p.z - q.z), p.x - q.x), drop: p.y - ground(p.x, p.z) });
    });
    return out;
  }, []);
  const high = useMemo(() => spots.filter((s, i) => i % 4 === 0 && s.drop > 0.3), [spots]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    spots.forEach((s, i) => {
      o.position.set(s.p.x, s.p.y - 0.02, s.p.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.set(0.1, 0.06, 0.56);
      o.updateMatrix();
      ties.current!.setMatrixAt(i, o.matrix);
    });
    high.forEach((s, i) => {
      o.position.set(s.p.x, s.p.y - s.drop / 2 - 0.04, s.p.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.set(0.16, s.drop, 0.34);
      o.updateMatrix();
      piers.current!.setMatrixAt(i, o.matrix);
    });
    for (const m of [ties.current!, piers.current!]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [spots, high]);
  return (
    <>
      <instancedMesh ref={ties} args={[undefined, material('walnut'), spots.length]} castShadow receiveShadow raycast={() => undefined}><boxGeometry /></instancedMesh>
      <instancedMesh ref={piers} args={[undefined, material('blackSteel'), Math.max(1, high.length)]} castShadow receiveShadow raycast={() => undefined}><boxGeometry /></instancedMesh>
    </>
  );
}
/** Round pedestals under the stations and the machines at the end of each leg, down to whatever ground is there. */
function forgePosts(f: Forge) {
  for (const { at } of STATIONS) {
    const h = at.y - 0.06 - ground(at.x, at.z);
    f.rod('blackSteel', 0.62, Math.max(0.12, h + 0.02), [at.x, at.y - 0.05 - h / 2, at.z], { r2: 0.68 });
    f.ring('brass', 0.62, 0.022, [at.x, at.y - 0.05, at.z], { sides: 48 });
  }
  for (const { at: [x, y, z] } of TERMINI) {
    const low = Math.min(...[-1, 1].flatMap((dx) => [-1, 1].map((dz) => ground(x + dx, z + dz))));
    const h = y - low;
    f.rod('blackSteel', 1.24, h, [x, low + h / 2, z], { r2: 1.3 });
    f.rod('walnut', 1.16, 0.03, [x, y + 0.01, z]);
    f.ring('brass', 1.2, 0.035, [x, y, z]);
    f.ring('brass', 1.29, 0.03, [x, low + 0.04, z]);
  }
}
export function Table() {
  return (
    <group>
      <Forged name="map-table" make={forgeTable} />
      <Forged name="map-relief" make={forgeRelief} />
      <Forged name="map-posts" make={forgePosts} />
      <Forged name="map-rails" make={forgeRails} />
      <Trackbed />
    </group>
  );
}
