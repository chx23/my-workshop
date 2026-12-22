import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { Screw } from '../parts.tsx';
import { BOARD, CPU_AT, DISK_AT, FETCH_PATH, PADS, ROM_AT, STICK_X, STICK_Z } from './layout.ts';

const W = BOARD.x1 - BOARD.x0;
const D = BOARD.z1 - BOARD.z0;
const MID: readonly [number, number] = [(BOARD.x0 + BOARD.x1) / 2, (BOARD.z0 + BOARD.z1) / 2];
const BEIGE = '#c9bea2';

/** The circuit board: solder mask, copper traces, solder pads and white print. */
function drawBoard(c: CanvasRenderingContext2D, w: number, h: number) {
  const k = w / W;
  const X = (x: number) => (x - BOARD.x0) * k;
  const Z = (z: number) => (z - BOARD.z0) * k;
  const r = rng(77);
  c.fillStyle = '#0e3327';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i += 1) {
    c.fillStyle = `rgba(${r() < 0.5 ? '10,40,30' : '32,92,68'},${0.05 + r() * 0.08})`;
    c.fillRect(r() * w, r() * h, 10 + r() * 90, 3 + r() * 40);
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // bundles of parallel traces with 45 degree bends
  const bundle = (from: readonly [number, number], to: readonly [number, number], n: number, gap = 0.1, tint = '#1f6a4c') => {
    c.strokeStyle = tint;
    c.lineWidth = k * 0.034;
    for (let i = 0; i < n; i += 1) {
      const o = (i - (n - 1) / 2) * gap;
      const [ax, az, bx, bz] = [from[0], from[1] + o, to[0], to[1] + o];
      const turn = Math.min(Math.abs(bx - ax) * 0.4, Math.abs(bz - az));
      const mx = ax + (bx - ax) * 0.45 + o * (bz > az ? -1 : 1);
      c.beginPath();
      c.moveTo(X(ax), Z(az));
      c.lineTo(X(mx - (Math.sign(bx - ax) * turn) / 2), Z(az));
      c.lineTo(X(mx + (Math.sign(bx - ax) * turn) / 2), Z(bz));
      c.lineTo(X(bx), Z(bz));
      c.stroke();
    }
  };
  STICK_Z.forEach((z) => bundle([STICK_X + 3.4, z + 0.5], [DISK_AT[0] - 2.4, DISK_AT[2] + 0.4], 9));
  bundle([-7.8, 0.4], [CPU_AT[0] - 1.2, CPU_AT[2] - 0.7], 12);
  bundle([CPU_AT[0] + 1.2, CPU_AT[2] - 0.8], [7.4, 0.9], 10);
  bundle([-8.2, 4.4], [-2.6, 4.6], 8);
  bundle([-7.9, 7.9], [7.2, 7.9], 6);
  bundle([-8.2, -4.9], [3, -4.95], 7);
  for (let i = 0; i < 70; i += 1) {
    // short stubs that end in a via
    const [x, z, l] = [BOARD.x0 + r() * W, BOARD.z0 + r() * D, 0.4 + r() * 1.4];
    c.strokeStyle = '#1b5c43';
    c.lineWidth = k * 0.03;
    c.beginPath();
    c.moveTo(X(x), Z(z));
    c.lineTo(X(x + (r() < 0.5 ? l : l * 0.7)), Z(z + (r() < 0.5 ? 0 : l * 0.7)));
    c.stroke();
    c.fillStyle = '#b79a5a';
    c.beginPath();
    c.arc(X(x), Z(z), k * 0.055, 0, 7);
    c.fill();
    c.fillStyle = '#0a1712';
    c.beginPath();
    c.arc(X(x), Z(z), k * 0.025, 0, 7);
    c.fill();
  }
  // the bare copper line the first instruction travels on
  c.strokeStyle = '#0a241b';
  c.lineWidth = k * 0.3;
  c.beginPath();
  FETCH_PATH.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z))));
  c.stroke();
  c.strokeStyle = '#a8803c';
  c.lineWidth = k * 0.16;
  c.stroke();
  const outline = (x: number, z: number, ww: number, dd: number) => {
    c.strokeStyle = 'rgba(226,232,220,0.62)';
    c.lineWidth = k * 0.026;
    c.strokeRect(X(x - ww / 2), Z(z - dd / 2), ww * k, dd * k);
  };
  outline(ROM_AT[0], ROM_AT[2], 2.5, 2.5);
  outline(CPU_AT[0], CPU_AT[2], 3.0, 3.0);
  for (const p of Object.values(PADS)) if (p !== PADS.running) outline(p.at[0], p.at[2], p.size[0] + 0.3, p.size[1] + 0.3);
}

/** Small parts that make a board a board. One instanced mesh per shape. */
function Parts() {
  const cans = useRef<THREE.InstancedMesh>(null);
  const tops = useRef<THREE.InstancedMesh>(null);
  const chips = useRef<THREE.InstancedMesh>(null);
  const beads = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const r = rng(12);
    const taken = (x: number, z: number, pad: number) =>
      [ROM_AT, CPU_AT].some((p) => Math.abs(x - p[0]) < 1.7 + pad && Math.abs(z - p[2]) < 1.7 + pad) ||
      Object.values(PADS).some((p) => Math.abs(x - p.at[0]) < p.size[0] / 2 + 0.3 + pad && Math.abs(z - p.at[2]) < p.size[1] / 2 + 0.75 + pad) ||
      (x < 2.4 && z < 0.9) || (x > 2.1 && z < 1.5) || (x > -5 && x < 0.3 && z > 1.2 && z < 4.9) || (x > -0.9 && x < 4 && z > 3.8 && z < 8);
    const pick = (n: number, pad: number) => {
      const out: [number, number, number][] = [];
      for (let i = 0; i < 4000 && out.length < n; i += 1) {
        const x = BOARD.x0 + 0.5 + r() * (W - 1);
        const z = BOARD.z0 + 0.5 + r() * (D - 1);
        if (taken(x, z, pad) || out.some((o) => Math.hypot(o[0] - x, o[1] - z) < pad * 2 + 0.16)) continue;
        out.push([x, z, r()]);
      }
      return out;
    };
    // the regulators stand in a row beside the processor, as they do on every old board
    const row = Array.from({ length: 6 }, (_, i): [number, number, number] => [-0.3 + i * 0.56, 0.98, 0.1 + (i % 2) * 0.2]);
    return { cans: [...row, ...pick(11, 0.26)], chips: pick(26, 0.3), beads: pick(90, 0.1) };
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) =>
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sz)));
    spots.cans.forEach(([x, z, v], i) => {
      const s = 0.34 + v * 0.16;
      put(cans.current!, i, x, s * 0.75, z, s, s * 1.5, s);
      put(tops.current!, i, x, s * 1.5 + 0.004, z, s * 0.9, 0.012, s * 0.9);
    });
    spots.chips.forEach(([x, z, v], i) => put(chips.current!, i, x, 0.07, z, 0.34 + v * 0.5, 0.14, 0.34, v > 0.5 ? Math.PI / 2 : 0));
    spots.beads.forEach(([x, z, v], i) => put(beads.current!, i, x, 0.04, z, 0.16, 0.08, 0.08, v > 0.5 ? Math.PI / 2 : 0));
    for (const mesh of [cans.current!, tops.current!, chips.current!, beads.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [spots]);
  return (
    <group>
      <instancedMesh ref={cans} args={[undefined, undefined, spots.cans.length]} material={material('plastic', '#2d3f7a')} castShadow receiveShadow>
        <cylinderGeometry args={[0.5, 0.5, 1, 24]} />
      </instancedMesh>
      <instancedMesh ref={tops} args={[undefined, undefined, spots.cans.length]} material={material('aluminium')}>
        <cylinderGeometry args={[0.5, 0.5, 1, 24]} />
      </instancedMesh>
      <instancedMesh ref={chips} args={[undefined, undefined, spots.chips.length]} material={material('plastic', '#15171b')} castShadow receiveShadow>
        <boxGeometry />
      </instancedMesh>
      <instancedMesh ref={beads} args={[undefined, undefined, spots.beads.length]} material={material('ceramic', '#b8a587')} receiveShadow>
        <boxGeometry />
      </instancedMesh>
    </group>
  );
}

const LEDS = 34;
/** Indicator lamps come on one after another, outwards from the power button. */
function Leds({ power }: { power: { readonly current: number } }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const r = rng(41);
    const edge = [-7.95, 7.5, 0.55, 5.02];
    return Array.from({ length: LEDS }, (_, i) => {
      const [x, z] = i < 12 ? [edge[i % 2], -4 + i * 0.95] : i < 24 ? [-3.6 + (i - 12) * 0.42, edge[2]] : [-7 + (i - 24) * 0.42, edge[3]];
      return { x, z, at: Math.min(0.9, Math.hypot(x - 4.75, z - 4.35) / 15 + r() * 0.12), tint: r() < 0.22 ? '#ffb45c' : r() < 0.4 ? '#7fcdf0' : '#7fe8ae' };
    });
  }, []);
  const c = useMemo(() => ({ out: new THREE.Color('#18231e'), now: new THREE.Color(), on: spots.map((s) => new THREE.Color(s.tint)) }), [spots]);
  const last = useRef(-1);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => ref.current!.setMatrixAt(i, m.makeTranslation(s.x, 0.05, s.z)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
    last.current = -1;
  }, [spots]);
  useFrame(() => {
    if (Math.abs(last.current - power.current) < 0.002) return;
    last.current = power.current;
    spots.forEach((s, i) => ref.current!.setColorAt(i, c.now.copy(c.out).lerp(c.on[i], THREE.MathUtils.smoothstep(power.current, s.at, s.at + 0.08))));
    ref.current!.instanceColor!.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, LEDS]}>
      <boxGeometry args={[0.15, 0.08, 0.1]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** The power supply in the back corner; its fan starts with the machine. */
function Supply({ power }: { power: { readonly current: number } }) {
  const fan = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    fan.current!.rotation.z -= power.current * 9 * Math.min(dt, 0.05);
  });
  return (
    <group position={[-6.9, 0, -8.0]}>
      <Block mat="aluminium" tint="#8f959c" size={[3.6, 1.9, 2.8]} position={[0, 0.35, 0]} bevel={0.06} />
      <group position={[0, 0.42, 1.42]}>
        <mesh material={material('rubber')}>
          <circleGeometry args={[0.78, 40]} />
        </mesh>
        <group ref={fan} position={[0, 0, 0.02]}>
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} material={material('plastic', '#3a4048')} rotation={[0, 0, (i / 7) * Math.PI * 2]} position={[0, 0, 0]}>
              <ringGeometry args={[0.16, 0.72, 5, 1, 0, 0.62]} />
            </mesh>
          ))}
        </group>
        {[0.28, 0.5, 0.74].map((r) => (
          <mesh key={r} material={material('steel')} position={[0, 0, 0.07]}>
            <torusGeometry args={[r, 0.018, 8, 44]} />
          </mesh>
        ))}
        {[0, 1].map((i) => (
          <mesh key={i} material={material('steel')} position={[0, 0, 0.07]} rotation={[0, 0, (i * Math.PI) / 2 + 0.78]}>
            <boxGeometry args={[1.5, 0.03, 0.02]} />
          </mesh>
        ))}
      </group>
      {[-1.6, 1.6].map((x) => (
        <group key={x} position={[x, 1.1, 1.41]} rotation={[Math.PI / 2, 0, 0]}>
          <Screw at={[0, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

const CORNERS = [[BOARD.x0 + 0.35, BOARD.z0 + 0.35], [BOARD.x1 - 0.35, BOARD.z0 + 0.35], [BOARD.x0 + 0.35, BOARD.z1 - 0.35], [BOARD.x1 - 0.35, BOARD.z1 - 0.35], [-7.9, 0.25], [2.0, -4.95]] as const;

export function Case({ power }: { power: { readonly current: number } }) {
  const wall = 0.16;
  const out = 0.34;
  const h = 0.92;
  const [x0, x1, z0, z1] = [BOARD.x0 - out, BOARD.x1 + out, BOARD.z0 - out, BOARD.z1 + out];
  return (
    <group>
      {/* tray */}
      <Block mat="aluminium" tint="#7d838b" size={[x1 - x0, 0.12, z1 - z0]} position={[(x0 + x1) / 2, -0.2, (z0 + z1) / 2]} bevel={0.02} />
      <Block mat="plastic" tint="#0f2a20" size={[W, 0.12, D]} position={[MID[0], -0.065, MID[1]]} bevel={0.02} />
      <Painting width={W} height={D} px={112} position={[MID[0], 0.002, MID[1]]} rotation={[-Math.PI / 2, 0, 0]} draw={drawBoard} deps={[]} />
      {/* beige sheet steel, folded at the top */}
      {[z0, z1].map((z) => (
        <group key={z}>
          <Block mat="enamel" tint={BEIGE} size={[x1 - x0 + wall, h, wall]} position={[(x0 + x1) / 2, h / 2 - 0.26, z]} bevel={0.05} />
          <Block mat="aluminium" size={[x1 - x0 + wall, 0.04, wall + 0.12]} position={[(x0 + x1) / 2, h - 0.25, z]} bevel={0.015} cast={false} />
        </group>
      ))}
      {[x0, x1].map((x) => (
        <group key={x}>
          <Block mat="enamel" tint={BEIGE} size={[wall, h, z1 - z0]} position={[x, h / 2 - 0.26, (z0 + z1) / 2]} bevel={0.05} />
          <Block mat="aluminium" size={[wall + 0.12, 0.04, z1 - z0]} position={[x, h - 0.25, (z0 + z1) / 2]} bevel={0.015} cast={false} />
        </group>
      ))}
      {CORNERS.map(([x, z], i) => (
        <Screw key={i} at={[x, 0.03, z]} turn={i * 0.9} scale={1.3} />
      ))}
      <Parts />
      <Leds power={power} />
      <Supply power={power} />
    </group>
  );
}
