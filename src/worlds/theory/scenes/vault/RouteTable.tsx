import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { tourLength, validTour } from '../../engine/tsp.ts';
import { TSP_ROUNDS, openLength, solutionOf, type T04Action, type T04State } from '../../levels/T04.runtime.ts';
import { Plate, Press, Print } from '../kit.tsx';

const S = 0.94;
const PEG = 0.62;
const ropeGeometry = new THREE.CylinderGeometry(0.055, 0.055, 1, 12).rotateX(Math.PI / 2);
const roadGeometry = new THREE.BoxGeometry(0.05, 0.012, 1);
const ropeMaterial = new THREE.MeshStandardMaterial({ color: '#e2a35a', roughness: 0.75, emissive: '#b8651c', emissiveIntensity: 0.35 });
const ropeBest = new THREE.MeshStandardMaterial({ color: '#7fe3a1', roughness: 0.6, emissive: '#29b866', emissiveIntensity: 0.7 });
const pin = new THREE.CylinderGeometry(0.1, 0.15, PEG, 24).translate(0, PEG / 2, 0);
const knob = new THREE.SphereGeometry(0.17, 24, 18);

function Line({ a, b, y, geometry, mat }: { a: readonly [number, number]; b: readonly [number, number]; y: number; geometry: THREE.BufferGeometry; mat: THREE.Material }) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return <mesh geometry={geometry} material={mat} position={[(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2]} rotation={[0, Math.atan2(dx, dz), 0]} scale={[1, 1, Math.hypot(dx, dz)]} castShadow />;
}

function Peg({ at, name, visited, last, home, live, onDown }: { at: readonly [number, number]; name: string; visited: boolean; last: boolean; home: boolean; live: boolean; onDown: (e: ThreeEvent<PointerEvent>) => void }) {
  const { hot, handlers } = useHot(live && (!visited || last), last ? 'grab' : 'pointer');
  const ref = useRef<THREE.Group>(null);
  const up = useSpring(hot || last ? 1 : 0, 300, 18);
  useFrame(() => {
    ref.current!.position.y = up.current * 0.08;
  });
  return (
    <group position={[at[0], 0, at[1]]}>
      <group ref={ref} {...handlers} onPointerDown={live ? onDown : undefined}>
        <mesh geometry={pin} material={material(visited ? 'brass' : 'steel')} castShadow />
        <mesh geometry={knob} material={material(home ? 'copper' : visited ? 'brass' : 'steel', last || hot ? '#ffd587' : undefined)} position={[0, PEG + 0.05, 0]} castShadow />
        <mesh visible={false} position={[0, 0.4, 0]}>
          <cylinderGeometry args={[0.46, 0.46, 1, 16]} />
        </mesh>
      </group>
      <group position={[0.34, 0.09, 0.3]} rotation={[-Math.PI / 2 + 0.25, 0, 0]}>
        <Block mat="enamel" tint={home ? '#3a2408' : '#101a24'} size={[0.46, 0.46, 0.05]} bevel={0.05} cast={false} />
        <Print text={name} height={0.44} glow weight={700} color={visited ? '#ffd27a' : '#dbe7f7'} position={[0, 0, 0.03]} />
      </group>
    </group>
  );
}

const { lerp } = THREE.MathUtils;
/** Two roads of the slide's map cross in the middle; their numbers keep clear of each other. */
const tagAt = (a: number, b: number) => (a === 0 && b === 2 ? 0.66 : a === 1 && b === 3 ? 0.28 : 0.5);

/** A map of pegs and one length of cord: pull it from peg to peg and home again. */
export function RouteTable({ state, dispatch, live }: { state: T04State; dispatch: (a: T04Action) => void; live: boolean }) {
  const r = Math.min(state.round, TSP_ROUNDS.length - 1);
  const { map, layout, showWeights } = TSP_ROUNDS[r];
  const path = state.paths[r];
  const n = map.names.length;
  const at = useMemo(() => layout.map(([x, z]) => [x * S, z * S] as const), [layout]);
  const complete = validTour(map, path);
  const best = solutionOf(r);
  const len = complete ? tourLength(map, path) : openLength(map, path);
  const isBest = complete && len === best.bestLength;

  const root = useRef<THREE.Group>(null);
  const start = useBenchDrag(live);
  const [tip, setTip] = useState<readonly [number, number] | null>(null);
  const now = useRef(path);
  now.current = path;
  const down = (city: number) => (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const lastCity = path[path.length - 1];
    if (city !== lastCity) {
      if (path.includes(city)) return;
      e.stopPropagation();
      sfx('pluck', { gain: 0.7 });
      dispatch({ type: 'visit', city });
      return;
    }
    if (complete) return;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.localToWorld(new THREE.Vector3(0, PEG * 0.7, 0)));
    const sent = new Set(path);
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        setTip([q.x, q.z]);
        at.forEach(([x, z], i) => {
          if (sent.has(i) || Math.hypot(q.x - x, q.z - z) > 0.42) return;
          sent.add(i);
          sfx('pluck', { gain: 0.7, pitch: 1 + sent.size * 0.06 });
          dispatch({ type: 'visit', city: i });
        });
      },
      finish: () => setTip(null),
    });
  };
  const legs = path.slice(1).map((c, i) => [path[i], c] as const);
  if (complete) legs.push([path[n - 1], path[0]]);
  const from = at[path[path.length - 1]];
  const y = PEG * 0.62;
  const roads = useMemo(() => {
    const out: { a: number; b: number }[] = [];
    for (let a = 0; a < n; a += 1) for (let b = a + 1; b < n; b += 1) out.push({ a, b });
    return out;
  }, [n]);

  return (
    <group position={[-3.45, 2.02, 0.95]} rotation={[0.56, 0, 0]}>
      <Block mat="iron" size={[8.5, 0.24, 6.1]} position={[0, -0.22, 0]} bevel={0.1} />
      <Block mat="felt" tint="#1f3b42" size={[8.1, 0.12, 5.7]} position={[0, -0.07, 0]} bevel={0.05} cast={false} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="brass" size={[8.6, 0.16, 0.12]} position={[0, -0.06, s * 3.0]} bevel={0.03} />
          <Block mat="brass" size={[0.12, 0.16, 6.1]} position={[s * 4.24, -0.06, 0]} bevel={0.03} />
          <Block mat="iron" size={[0.3, 3.2, 0.3]} position={[s * 3.2, -1.7, -0.6]} rotation={[-0.56, 0, 0]} bevel={0.06} />
        </group>
      ))}
      <group ref={root}>
        {roads.map(({ a, b }) => (
          <group key={`${a}${b}`}>
            <Line a={at[a]} b={at[b]} y={0} geometry={roadGeometry} mat={material('blackSteel')} />
            {showWeights ? (
              <group position={[lerp(at[a][0], at[b][0], tagAt(a, b)), 0.05, lerp(at[a][1], at[b][1], tagAt(a, b))]} rotation={[-Math.PI / 2 + 0.2, 0, 0]}>
                <Block mat="ceramic" tint="#cfd8e0" size={[0.44, 0.4, 0.05]} bevel={0.06} cast={false} />
                <Print text={String(map.dist[a][b])} height={0.42} weight={700} color="#142029" position={[0, 0, 0.03]} />
              </group>
            ) : null}
          </group>
        ))}
        {legs.map(([a, b]) => (
          <Line key={`${a}-${b}`} a={at[a]} b={at[b]} y={y} geometry={ropeGeometry} mat={isBest ? ropeBest : ropeMaterial} />
        ))}
        {tip && !complete ? <Line a={from} b={tip} y={y} geometry={ropeGeometry} mat={ropeMaterial} /> : null}
        {at.map((p, i) => (
          <Peg key={map.names[i]} at={p} name={map.names[i]} visited={path.includes(i)} last={!complete && path[path.length - 1] === i} home={i === 0} live={live} onDown={down(i)} />
        ))}
      </group>
      {/* the cord is measured at the edge of the table */}
      <group position={[0, 0.02, 3.3]} rotation={[-0.56 - 0.35, 0, 0]}>
        <Plate text={complete ? `绳长 ${len}` : `已用 ${len}`} position={[-3.05, 0, 0]} width={2.0} height={0.54} size={0.46} color={complete ? (isBest ? '#8df0b4' : '#ffb09a') : undefined} />
        {(
          [
            { text: '退一步', w: 1.36, x: -1.24, on: path.length > 1, act: { type: 'undo' } },
            { text: '重走', w: 1.0, x: 0.06, on: path.length > 1, act: { type: 'clearPath' } },
            { text: state.surveyed[r] ? `${best.examined} 条都量过了` : '让机器全量一遍', w: 2.6, x: 2.02, on: !state.surveyed[r], act: { type: 'survey' } },
          ] as const
        ).map((b) => (
          <group key={b.x} position={[b.x, 0, 0]}>
            <Press onPress={() => dispatch(b.act as T04Action)} disabled={!live || !b.on} sound="relay" reach={[b.w, 0.6, 0.2]}>
              {(hot) => <Plate text={b.text} width={b.w} height={0.54} size={0.4} tint={hot ? '#3a2408' : undefined} color={b.on ? '#ffd27a' : '#8a94a3'} />}
            </Press>
          </group>
        ))}
      </group>
    </group>
  );
}

/** The distances of the routes that have been measured, written on their boxes. */
export function RouteTags({ boxes, lengths, best }: { boxes: readonly { readonly x: number; readonly y: number }[]; lengths: readonly (number | null)[]; best: number; }) {
  return (
    <>
      {lengths.map((l, i) =>
        l === null || !boxes[i] ? null : (
          <Print key={i} text={String(l)} height={lengths.length < 5 ? 0.42 : 0.34} weight={700} color={l === best ? '#06351a' : '#3a1f04'} position={[boxes[i].x, boxes[i].y, -6.4 + 0.225] as V3} />
        )
      )}
    </>
  );
}
