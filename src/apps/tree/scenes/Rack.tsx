import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { cellsOf, heights, type Moves } from '../engine/board.ts';
import type { Odds } from '../model.ts';
import { RACK } from './layout.ts';

export const GAP = 1.2;
const SEAT = 0.42, RISE = 0.435, ROD = 2.12, WIDE = 5.3;
export const LIGHT = '#fff4dc', DARK = '#2458c4';
const BOWL: readonly [number, number, number] = [-3.55, 0.32, 1.9];
const still = () => undefined;
/** Middle of a cell in the frame of the rack. */
export const beadAt = (cell: number): [number, number, number] => [((cell & 3) - 1.5) * GAP, SEAT + (cell >> 4) * RISE, (1.5 - ((cell >> 2) & 3)) * GAP];

/** A turned wooden bead with a hole for the rod and a soft waist. */
function bead() {
  const p: THREE.Vector2[] = [new THREE.Vector2(0.075, -0.205)];
  for (let k = 0; k <= 14; k += 1) {
    const a = (k / 14) * Math.PI - Math.PI / 2;
    p.push(new THREE.Vector2(0.09 + 0.37 * Math.cos(a) ** 0.72, 0.21 * Math.sin(a)));
  }
  p.push(new THREE.Vector2(0.075, 0.205));
  return new THREE.LatheGeometry(p, 36);
}
const G = 26;
/** Seconds a bead needs to fall this far, and where it is on the way, one small bounce included. */
export function fallen(height: number, t: number): number {
  const down = Math.sqrt((2 * height) / G);
  if (t < down) return height - 0.5 * G * t * t;
  const v = G * down * 0.2, u = t - down;
  return Math.max(0, v * u - 0.5 * G * u * u);
}

interface Flying { readonly cell: number; readonly side: number; readonly from: number; readonly delay: number; age: number; hit: boolean; landed: boolean }

export interface RackProps {
  readonly moves: Moves;
  /** Beads of an imagined position, on top of the real ones. */
  readonly ghost?: Moves;
  /** Who moves when a rod is pressed; the ghost of the next bead has this colour. */
  readonly next: 0 | 1;
  readonly live: boolean;
  readonly turn: number;
  /** Cells of a finished line. */
  readonly line: readonly number[] | null;
  /** Cells to point at: the answer of a puzzle, or the killing move. */
  readonly hint?: { readonly cell: number; readonly color: string } | null;
  /** What the policy network thinks of every rod: a light on top, dark where nobody looks. */
  readonly odds?: readonly Odds[] | null;
  readonly onRod: (rod: number) => void;
  /** Where the hand takes a bead from, in the frame of the rack. */
  readonly bowl?: boolean;
}

/** The rack: sixteen brass rods on a walnut board, held tilted in a fork like a telescope. */
export function Rack({ moves, ghost = [], next, live, turn, line, hint = null, odds = null, onRod, bowl = false }: RackProps) {
  const { camera, gl } = useThree();
  const stand = useRef<THREE.Group>(null), frame = useRef<THREE.Group>(null);
  const beads = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)] as const;
  const shades = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)] as const;
  const glow = useRef<THREE.InstancedMesh>(null), aim = useRef<THREE.Group>(null), foot = useRef<THREE.Mesh>(null), spare = useRef<THREE.Group>(null);
  const [over, setOver] = useState<number | null>(null);
  const held = useRef<THREE.Vector3 | null>(null);
  const parts = useParts(() => ({
    bead: bead(),
    rod: new THREE.CylinderGeometry(0.052, 0.052, ROD, 18).translate(0, ROD / 2, 0),
    cap: new THREE.SphereGeometry(0.075, 18, 14),
    collar: new THREE.CylinderGeometry(0.12, 0.2, 0.07, 28),
    disc: new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2),
    ringed: new THREE.RingGeometry(0.44, 0.52, 40).rotateX(-Math.PI / 2),
    band: new THREE.TorusGeometry(0.465, 0.028, 10, 44).rotateX(Math.PI / 2),
    ghost: new THREE.MeshStandardMaterial({ color: '#f6e2b6', transparent: true, opacity: 0.5, roughness: 0.4, emissive: '#c08a3a', emissiveIntensity: 0.35, depthWrite: false }),
    ghostDark: new THREE.MeshStandardMaterial({ color: '#4f8dff', transparent: true, opacity: 0.55, roughness: 0.4, emissive: '#1f58d8', emissiveIntensity: 0.55, depthWrite: false }),
    flame: new THREE.CylinderGeometry(0.1, 0.13, 1, 20),
    warm: new THREE.MeshBasicMaterial({ color: '#ffb63d', transparent: true, opacity: 0.88, toneMapped: false }),
    cold: new THREE.MeshBasicMaterial({ color: '#4a5a94', transparent: true, opacity: 0.7, toneMapped: false }),
    lit: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd873').multiplyScalar(1.8), toneMapped: false }),
    arc: new THREE.TorusGeometry(2.2, 0.06, 10, 72, Math.PI * 0.55).rotateY(Math.PI / 2),
  }));
  const yaw = useSpring(turn, 42, 11);

  /* Beads that are new since the last look fall from above; beads that are gone are taken away. */
  const flights = useRef<Flying[]>([]);
  const shown = useRef<Moves | null>(null);
  const dirty = useRef(true);
  useLayoutEffect(() => {
    const old = shown.current;
    shown.current = moves;
    dirty.current = true;
    if (old === null || stageBridge.motionReduced()) {
      flights.current = [];
      return;
    }
    let same = 0;
    while (same < old.length && same < moves.length && old[same] === moves[same]) same += 1;
    const cells = cellsOf(moves);
    // beads that were only taken away leave the others where they are
    const swap = same < old.length && same < moves.length;
    // one bead falls with weight; a whole new position rains down quickly
    const many = moves.length - (swap ? 0 : same) > 2;
    flights.current = [
      ...(swap ? [] : flights.current.filter((f) => !f.landed)),
      ...cells.slice(swap ? 0 : same).map((cell, k) => ({ cell, side: ((swap ? 0 : same) + k) & 1, from: many ? 2.6 : 3.1 - (cell >> 4) * RISE, delay: many ? 0.05 + (cell >> 4) * 0.13 + ((cell * 7) % 16) * 0.012 : 0, age: 0, hit: false, landed: false })),
    ];
  }, [moves]);

  const scratch = useMemo(() => ({ m: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3() }), []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), { m } = scratch;
    stand.current!.rotation.y = yaw.current;
    let moving = false;
    for (const f of flights.current) {
      if (f.landed) continue;
      f.age += dt;
      moving = true;
      const t = f.age - f.delay;
      if (t > Math.sqrt((2 * f.from) / G) && !f.hit) {
        f.hit = true;
        if (f.delay === 0) sfx('wall', { gain: 0.55, pitch: f.side ? 1.55 : 1.9 });
        else if (f.cell % 5 === 0) sfx('tick', { gain: 0.25 });
      }
      if (t > 1.1) f.landed = true;
    }
    if (moving || dirty.current) {
      dirty.current = false;
      const air = new Map(flights.current.filter((f) => !f.landed).map((f) => [f.cell, f]));
      const n = [0, 0];
      cellsOf(shown.current ?? []).forEach((cell, i) => {
        const [x, y, z] = beadAt(cell), f = air.get(cell), t = f ? f.age - f.delay : 9;
        const lift = f ? (t <= 0 ? -99 : fallen(f.from, t)) : 0;
        const side = i & 1;
        beads[side].current!.setMatrixAt(n[side]++, m.makeTranslation(x, y + lift, z));
      });
      for (const s of [0, 1] as const) {
        beads[s].current!.count = n[s];
        beads[s].current!.instanceMatrix.needsUpdate = true;
      }
    }
    // the free bead follows the hand and goes home when it is let go
    const g = spare.current;
    if (g) {
      const h = held.current;
      scratch.a.set(...BOWL);
      if (h) scratch.a.copy(h);
      g.position.lerp(scratch.a, stageBridge.motionReduced() ? 1 : 1 - Math.exp(-18 * dt));
    }
  });

  useLayoutEffect(() => {
    // imagined beads on top of the real ones
    const all = [...moves, ...ghost], cells = cellsOf(all), n = [0, 0], { m } = scratch;
    for (let i = moves.length; i < all.length; i += 1) shades[i & 1].current!.setMatrixAt(n[i & 1]++, m.makeTranslation(...beadAt(cells[i])));
    for (const s of [0, 1] as const) {
      shades[s].current!.count = n[s];
      shades[s].current!.instanceMatrix.needsUpdate = true;
    }
  }, [moves, ghost, scratch, shades]);
  useLayoutEffect(() => {
    const cells = line ?? [];
    cells.forEach((c, i) => glow.current!.setMatrixAt(i, scratch.m.makeTranslation(...beadAt(c))));
    glow.current!.count = cells.length;
    glow.current!.instanceMatrix.needsUpdate = true;
  }, [line, scratch]);

  /* Which rod is meant: the one whose axis passes closest to the pointer on the screen. */
  const tall = useMemo(() => heights(moves), [moves]);
  const rodUnder = (x: number, y: number): number | null => {
    const f = frame.current!, box = gl.domElement.getBoundingClientRect();
    let best: number | null = null, d0 = 34;
    for (let r = 0; r < 16; r += 1) {
      const [bx, , bz] = beadAt(r);
      const put = (v: THREE.Vector3, h: number) => {
        f.localToWorld(v.set(bx, h, bz)).project(camera);
        v.x = ((v.x + 1) / 2) * box.width + box.left;
        v.y = ((1 - v.y) / 2) * box.height + box.top;
      };
      put(scratch.a, 0.3);
      put(scratch.b, ROD + 0.25);
      const dx = scratch.b.x - scratch.a.x, dy = scratch.b.y - scratch.a.y;
      const k = THREE.MathUtils.clamp(((x - scratch.a.x) * dx + (y - scratch.a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      // between two rods the free end decides, because that is the part one sees
      const d = Math.hypot(x - scratch.a.x - k * dx, y - scratch.a.y - k * dy) + (1 - k) * 2;
      if (d < d0) [best, d0] = [r, d];
    }
    return best;
  };
  const point = (r: number | null) => {
    setOver((was) => {
      if (was !== r && r !== null) sfx('hover');
      return r;
    });
    document.body.style.cursor = r !== null ? 'pointer' : '';
  };
  useEffect(() => {
    if (!live) point(null);
    return () => {
      document.body.style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  const free = over !== null && tall[over] < 4;
  const landing = over !== null ? beadAt(over + 16 * Math.min(3, tall[over])) : null;
  const lift = useSpring(free ? 1 : 0, 220, 20);
  useFrame(({ clock }) => {
    if (aim.current) aim.current.position.y = 2.62 + 0.05 * Math.sin(clock.elapsedTime * 3) * (stageBridge.motionReduced() ? 0 : 1) + (1 - lift.current) * 0.3;
    foot.current!.visible = over !== null;
  });

  const start = useBenchDrag(live);
  const drag = (e: ThreeEvent<PointerEvent>) => {
    if (!live) return;
    const f = frame.current!, canvas = gl.domElement;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), f.localToWorld(new THREE.Vector3(0, 1.8, 0.6)));
    let rod: number | null = null;
    sfx('press', { gain: 0.5 });
    start(e, {
      plane,
      move(p) {
        const box = canvas.getBoundingClientRect(), v = p.clone().project(camera);
        held.current = f.worldToLocal(p.clone());
        rod = rodUnder(((v.x + 1) / 2) * box.width + box.left, ((1 - v.y) / 2) * box.height + box.top);
        point(rod);
      },
      finish(commit) {
        held.current = null;
        point(null);
        if (!commit || rod === null || tall[rod] >= 4) return;
        spare.current?.position.set(...BOWL);
        onRod(rod);
      },
    });
  };

  const edge = WIDE / 2;
  return (
    <group>
      <Pillar />
      <group ref={stand} position={[0, RACK.y, 0]} rotation={[0, turn, 0]}>
        <Fork />
        <group rotation={[RACK.tilt, 0, 0]}>
          <mesh geometry={parts.arc} material={material('brass')} position={[edge + 0.42, -0.15, 0]} rotation={[-2.35, 0, 0]} castShadow raycast={still} />
          <group ref={frame} rotation={[0, RACK.turn, 0]}>
              <Block mat="walnut" size={[WIDE, 0.34, WIDE]} position={[0, 0, 0]} bevel={0.09} />
              <Block mat="felt" tint="#16264f" size={[WIDE - 0.62, 0.05, WIDE - 0.62]} position={[0, 0.165, 0]} bevel={0.02} cast={false} />
              {[-1, 1].map((s) => (
                <group key={s}>
                  <Block mat="brass" size={[WIDE - 0.52, 0.05, 0.05]} position={[0, 0.18, s * (edge - 0.29)]} bevel={0.012} cast={false} />
                  <Block mat="brass" size={[0.05, 0.05, WIDE - 0.52]} position={[s * (edge - 0.29), 0.18, 0]} bevel={0.012} cast={false} />
                </group>
              ))}
              {Array.from({ length: 16 }, (_, r) => {
                const [x, , z] = beadAt(r);
                return (
                  <group key={r} position={[x, 0.19, z]}>
                    <mesh geometry={parts.rod} material={material('brass', over === r ? '#ffdf9c' : '#c9a364')} castShadow raycast={still} />
                    <mesh geometry={parts.cap} material={material('brass')} position={[0, ROD, 0]} raycast={still} />
                    <mesh geometry={parts.collar} material={material('brass')} position={[0, 0.03, 0]} raycast={still} />
                  </group>
                );
              })}
              {'ABCD'.split('').map((t, i) => (
                <Engraving key={t} text={t} height={0.32} weight={700} color="#f0d59c" position={[(i - 1.5) * GAP, 0.185, edge - 0.14]} rotation={[-Math.PI / 2 + 0.2, 0, 0]} />
              ))}
              {'1234'.split('').map((t, i) => (
                <Engraving key={t} text={t} height={0.32 + i * 0.03} weight={700} color="#f0d59c" position={[-edge + 0.14, 0.185, (1.5 - i) * GAP]} rotation={[-Math.PI / 2 + 0.3, 0, 0]} />
              ))}
              <instancedMesh ref={beads[0]} args={[parts.bead, material('beech', LIGHT), 32]} castShadow receiveShadow frustumCulled={false} raycast={still} />
              <instancedMesh ref={beads[1]} args={[parts.bead, material('enamel', DARK), 32]} castShadow receiveShadow frustumCulled={false} raycast={still} />
              <instancedMesh ref={shades[0]} args={[parts.bead, parts.ghost, 32]} frustumCulled={false} raycast={still} renderOrder={6} />
              <instancedMesh ref={shades[1]} args={[parts.bead, parts.ghostDark, 32]} frustumCulled={false} raycast={still} renderOrder={6} />
              <instancedMesh ref={glow} args={[parts.band, parts.lit, 4]} frustumCulled={false} raycast={still} renderOrder={7} />
              {/* where the next bead would come to rest */}
              <mesh ref={foot} geometry={parts.ringed} position={landing ? [landing[0], 0.205, landing[2]] : [0, 0.2, 0]} visible={false} raycast={still}>
                <meshBasicMaterial color={free ? '#ffdc8a' : '#ff6b4a'} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
              </mesh>
              <group visible={free}>
                <mesh geometry={parts.bead} material={next ? parts.ghostDark : parts.ghost} position={landing ?? [0, 0, 0]} raycast={still} renderOrder={6} />
                <group ref={aim} position={[landing?.[0] ?? 0, 2.6, landing?.[2] ?? 0]}>
                  <mesh geometry={parts.bead} material={material(next ? 'enamel' : 'beech', next ? DARK : LIGHT)} visible={!bowl || held.current === null} raycast={still} />
                </group>
              </group>
              {odds?.map(({ share, kept }, r) => {
                const [x, , z] = beadAt(r), up = 0.16 + 1.5 * Math.sqrt(share);
                return tall[r] >= 4 ? null : (
                  <mesh key={r} position={[x, 0.25 + ROD + up / 2, z]} scale={[1, up, 1]} geometry={parts.flame} material={kept ? parts.warm : parts.cold} raycast={still} renderOrder={6} />
                );
              })}
              {hint ? (
                <group position={beadAt(hint.cell)}>
                  <mesh geometry={parts.band} scale={1.12} raycast={still}>
                    <meshBasicMaterial color={hint.color} toneMapped={false} />
                  </mesh>
                </group>
              ) : null}
              {/* one box takes the pointer for all the rods; the closest axis is chosen on the screen */}
              <mesh
                visible={false}
                position={[0, 1.25, 0]}
                onPointerMove={live ? (e) => (e.stopPropagation(), point(rodUnder(e.nativeEvent.clientX, e.nativeEvent.clientY))) : undefined}
                onPointerOut={live ? () => !held.current && point(null) : undefined}
                onClick={
                  live
                    ? (e) => {
                        e.stopPropagation();
                        const r = rodUnder(e.nativeEvent.clientX, e.nativeEvent.clientY);
                        if (e.delta > 6 || r === null) return;
                        if (tall[r] >= 4) return sfx('error', { gain: 0.5 });
                        onRod(r);
                      }
                    : undefined
                }
              >
                <boxGeometry args={[WIDE + 0.3, 2.9, WIDE + 0.3]} />
              </mesh>
              {bowl ? (
                <group>
                  <group position={[BOWL[0], 0, BOWL[2]]}>
                    <mesh material={material('brass')} position={[0, 0.02, 0]} castShadow raycast={still}>
                      <cylinderGeometry args={[0.62, 0.5, 0.18, 40]} />
                    </mesh>
                  </group>
                  <group ref={spare} position={[...BOWL]}>
                    <mesh geometry={parts.bead} material={material(next ? 'enamel' : 'beech', next ? DARK : LIGHT)} castShadow raycast={still} />
                    <mesh visible={false} onPointerDown={live ? drag : undefined} onPointerOver={live ? () => (document.body.style.cursor = 'grab') : undefined} onPointerOut={live ? () => (document.body.style.cursor = '') : undefined}>
                      <sphereGeometry args={[0.62, 12, 10]} />
                    </mesh>
                  </group>
                </group>
              ) : null}
          </group>
        </group>
      </group>
    </group>
  );
}

/** What carries the rack: a turned column on three feet. It does not turn. */
function Pillar() {
  const parts = useParts(() => ({
    column: new THREE.LatheGeometry([[0, 0], [1.25, 0], [1.28, 0.1], [1.05, 0.2], [0.62, 0.3], [0.42, 0.55], [0.36, 1.2], [0.44, 1.42], [0.7, 1.5], [0.74, 1.62], [0, 1.62]].map(([x, y]) => new THREE.Vector2(x, y)), 64),
    dial: new THREE.CylinderGeometry(1.02, 1.08, 0.1, 72),
  }));
  return (
    <group position={[0, 0.22, 0]}>
      <mesh geometry={parts.column} material={material('walnut', '#b08c6e')} castShadow receiveShadow raycast={still} />
      <mesh geometry={parts.dial} material={material('brass')} position={[0, 1.66, 0]} castShadow raycast={still} />
    </group>
  );
}

/** The fork the board swings in, with its two bearings. It turns with whoever walks round. */
function Fork() {
  return (
    <group>
      <Block mat="brass" tint="#b08d55" size={[2.2, 0.16, 0.7]} position={[0, -1.02, 0]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="brass" tint="#b08d55" size={[0.2, 1.0, 0.5]} position={[s * 1.0, -0.56, 0]} bevel={0.05} />
          <mesh material={material('steel')} position={[s * 1.0, -0.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow raycast={still}>
            <cylinderGeometry args={[0.24, 0.24, 0.36, 28]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
