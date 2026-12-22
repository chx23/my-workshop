import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { averageLooks, bucketOf, lookUp } from '../../engine/hashing.ts';
import { HASH_QUESTIONS, KEYS, LOAD_MAX, LOAD_STEP, PROBE_MAX, PROBE_MIN, freePlay, hashOpen, hashTable, type HashAction, type HashState } from '../../levels/hashRuntime.ts';
import { AnswerDesk, Roller, type Tool } from '../archive/AnswerDesk.tsx';
import { Grab } from '../archive/Grab.tsx';
import { Plate, Rows, Sheet, useChime, type At } from '../archive/parts.tsx';
import { Wing } from '../archive/strings.tsx';
import { DESK, PLACES } from './layout.ts';
import { HUB, LABEL_R, RACK, RING, bucketAngle, chainAt, onRing, outputAt, waitingAt, windTo } from './sortingMath.ts';

const X = PLACES[1];
const TOOLS: Readonly<Record<string, Tool>> = {
  c40: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] },
  b54: { kind: 'wheels', groups: [{ digits: 2, after: '号' }] },
  c41: { kind: 'wheels', groups: [{ digits: 2, after: '次' }] },
  birthday: { kind: 'wheels', groups: [{ digits: 4, decimals: 3 }] },
};
const FACING: V3 = [-0.55, 0, 0];

/* ---------------- the round table ---------------- */

const drum = new THREE.CylinderGeometry(4.72, 4.5, 0.36, 120);
const lip = new THREE.TorusGeometry(4.72, 0.075, 14, 160);
const felt = new THREE.CircleGeometry(3.1, 96);
const inlay = new THREE.RingGeometry(3.14, 3.8, 120);
const foot = new THREE.CylinderGeometry(1.1, 1.6, 1.4, 48);

function RoundTable({ n, lit }: { n: number; lit: number | null }) {
  const fences = useMemo(() => Array.from({ length: n }, (_, k): At => {
    const a = bucketAngle(k + 0.5, n);
    return [Math.sin(a) * 4.2, 0.12, -Math.cos(a) * 4.2, -a];
  }), [n]);
  // with many buckets only every fifth is named
  const every = n > 46 ? 5 : 1;
  const size = Math.min(0.46, ((2 * Math.PI * LABEL_R) / n) * every * 0.88);
  const a = lit === null ? 0 : bucketAngle(lit, n);
  return (
    <group position={[RING.x, RING.y, RING.z]} rotation={[RING.tilt, 0, 0]}>
      <mesh geometry={drum} material={material('enamel', '#46636a')} position={[0, -0.18, 0]} castShadow receiveShadow />
      <mesh geometry={lip} material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow />
      <mesh geometry={felt} material={material('felt', '#33473c')} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      <mesh geometry={inlay} material={material('paper', '#e6d9b8')} position={[0, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      {lit !== null ? (
        <mesh position={[Math.sin(a) * 3.76, 0.022, -Math.cos(a) * 3.76]} rotation={[-Math.PI / 2, 0, -a]}>
          <planeGeometry args={[Math.min(1.1, (2 * Math.PI * LABEL_R) / n), 1.3]} />
          <meshBasicMaterial color="#f2b632" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
      <Rows at={fences} size={[0.055, 0.3, 0.86]} mat="brass" bevel={0.02} />
      <Painting
        width={7.8}
        height={7.8}
        px={200}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        transparent
        text="0123456789"
        deps={[n]}
        draw={(c, w) => {
          const u = w / 7.8;
          c.translate(w / 2, w / 2);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = uiFont(size * u, 700);
          for (let k = 0; k < n; k += 1) {
            const t = bucketAngle(k, n);
            c.fillStyle = '#e8d6a4';
            c.save();
            c.rotate(t);
            c.fillRect(-u * 0.015, -u * 3.06, u * 0.03, u * (k % 5 ? 0.12 : 0.24));
            c.restore();
            if (k % every) continue;
            c.fillStyle = '#21150a';
            c.fillText(String(k), Math.sin(t) * LABEL_R * u, -Math.cos(t) * LABEL_R * u + size * u * 0.05);
          }
        }}
      />
    </group>
  );
}

/** The counting hand. For every key it starts from bucket 0 and counts off `key` buckets. */
function Hand({ angle, beat }: { angle: number; beat: string }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(9);
  const now = useRef(angle);
  const from = useRef(angle);
  const last = useRef(beat);
  if (last.current !== beat) {
    last.current = beat;
    t.current = 0;
    from.current = ((now.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  }
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    const back = Math.min(1, t.current / 0.16);
    const go = Math.min(1, Math.max(0, (t.current - 0.16) / 0.5));
    now.current = stageBridge.motionReduced() ? angle : go > 0 ? angle * (1 - (1 - go) ** 3) : from.current * (1 - back);
    ref.current!.rotation.y = -now.current;
  });
  return (
    <group position={[RING.x, RING.y, RING.z]} rotation={[RING.tilt, 0, 0]}>
      <group ref={ref}>
        <Block mat="brass" size={[0.16, 0.1, 2.7]} position={[0, 0.2, -1.35]} bevel={0.04} />
        <mesh material={material('brass', '#ffdf9a')} position={[0, 0.2, -2.86]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
          <coneGeometry args={[0.2, 0.42, 4]} />
        </mesh>
      </group>
      <mesh material={material('brass')} position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.42, 0.34, 40]} />
      </mesh>
    </group>
  );
}

/* ---------------- records ---------------- */

const tokenBox = blockGeometry(0.56, 0.48, 0.13, 0.05);

function Token({ text, tint, from, at, rate = 8, spots, live, onDrop, onTap, onOver }: { text: string; tint: string; /** Where it is first seen. */ from?: V3; at: V3; rate?: number; spots?: boolean; live: boolean; onDrop?: (s: string | null) => void; onTap: () => void; onOver?: (s: string | null) => void }) {
  const [here, setHere] = useState(from ?? at);
  const key = at.join();
  useEffect(() => setHere(at), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Grab at={here} rotation={FACING} rate={rate} hop={0.14} spots={spots ? SPOTS.list : []} disabled={!live} onDrop={(s) => onDrop?.(s)} onTap={onTap} onOver={onOver}>
      {({ hot }) => (
        <group>
          <mesh geometry={tokenBox} material={material('ceramic', hot ? '#fff3d6' : tint)} castShadow receiveShadow />
          <Engraving text={text} height={0.42} weight={700} color="#1c130a" position={[0, 0, 0.07]} />
        </group>
      )}
    </Grab>
  );
}
/** Filled in by the act before a token is picked up: the mouths of the buckets on show. */
const SPOTS: { list: { id: string; at: V3; reach: number }[] } = { list: [] };

const blanks = blockGeometry(0.46, 0.38, 0.1, 0.04);
const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...FACING));
const one = new THREE.Vector3(1, 1, 1);
/** Records without a number, there only to fill the buckets. */
function Swarm({ goals }: { goals: readonly V3[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const v = useMemo(() => ({ at: Array.from({ length: LOAD_MAX }, () => new THREE.Vector3()), m: new THREE.Matrix4(), g: new THREE.Vector3(), shown: 0, moving: true }), []);
  useLayoutEffect(() => {
    // newcomers are tipped out of the hub
    for (let i = v.shown; i < goals.length; i += 1) v.at[i].set(HUB[0], HUB[1] + 0.4 + (i % 9) * 0.12, HUB[2]);
    v.shown = goals.length;
    v.moving = true;
  }, [goals, v]);
  useFrame((_, dt) => {
    if (!v.moving) return;
    const mesh = ref.current!;
    const still = stageBridge.motionReduced();
    let far = 0;
    for (let i = 0; i < goals.length; i += 1) {
      const p = v.at[i];
      p.lerp(v.g.set(...(goals[i] as [number, number, number])), still ? 1 : 1 - Math.exp(-(3.4 + (i % 7) * 0.5) * Math.min(dt, 0.05)));
      far = Math.max(far, p.distanceToSquared(v.g));
      mesh.setMatrixAt(i, v.m.compose(p, quat, one));
    }
    mesh.count = goals.length;
    mesh.instanceMatrix.needsUpdate = true;
    v.moving = far > 1e-5;
  });
  return <instancedMesh ref={ref} args={[blanks, material('ceramic', '#cfc3a2'), LOAD_MAX]} castShadow frustumCulled={false} raycast={() => null} />;
}

/** The reading glass: it goes through a bucket one record at a time. */
function Glass({ path }: { path: readonly V3[] }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  const key = path.map((p) => p.join()).join('|');
  useEffect(() => {
    t.current = 0;
  }, [key]);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const heard = useRef(-1);
  useFrame((_, dt) => {
    const g = ref.current!;
    g.visible = path.length > 0;
    if (!path.length) return;
    t.current += Math.min(dt, 0.05);
    const still = stageBridge.motionReduced();
    const i = still ? path.length - 1 : Math.max(0, Math.min(path.length - 1, Math.floor((t.current - 0.66) / 0.3)));
    if (i !== heard.current) {
      if (t.current > 0.6) sfx('tick', { gain: 0.5 });
      heard.current = i;
    }
    goal.set(path[i][0], path[i][1] + 0.08, path[i][2] + 0.3);
    g.position.lerp(goal, still ? 1 : 1 - Math.exp(-14 * Math.min(dt, 0.05)));
  });
  return (
    <group ref={ref} rotation={FACING} visible={false}>
      <mesh material={material('brass', '#ffdf9a')} castShadow>
        <torusGeometry args={[0.42, 0.05, 14, 40]} />
      </mesh>
      <mesh material={material('walnut')} position={[0.42, -0.42, 0]} rotation={[0, 0, Math.PI / 4]} castShadow>
        <cylinderGeometry args={[0.06, 0.07, 0.5, 14]} />
      </mesh>
    </group>
  );
}

/* ---------------- the act ---------------- */

/** The key whose remainder is being counted right now. */
function useCounting(cursor: number): number | null {
  const [key, setKey] = useState<number | null>(null);
  const was = useRef(cursor);
  useEffect(() => {
    const step = cursor === was.current + 1;
    was.current = cursor;
    if (!step || stageBridge.motionReduced()) return setKey(null);
    setKey(KEYS[cursor - 1]);
    const t = window.setTimeout(() => setKey(null), 720);
    return () => window.clearTimeout(t);
  }, [cursor]);
  return key;
}

export function HashAct({ state, merged, dispatch, refuse, on, live, closing, words, bad }: { state: HashState; /** The file merged one station back. */ merged: readonly number[]; dispatch: (a: HashAction) => void; refuse: (t: string) => void; on: boolean; live: boolean; closing: boolean; words: string; bad: boolean }) {
  // at the end everything is filed, whatever was on the table a moment ago
  const shown = useMemo(() => (closing && state.probe === null ? { ...state, cursor: KEYS.length } : state), [closing, state]);
  const table = useMemo(() => hashTable(shown, closing ? merged : []), [shown, closing, merged]);
  const n = table.buckets.length;
  const place = useMemo(() => new Map(table.buckets.flatMap((b, k) => b.map((key, d) => [key, { k, d, held: b.length }] as const))), [table]);
  const open = hashOpen(state);
  const free = freePlay(state);
  const counting = useCounting(state.cursor);
  const [over, setOver] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => setRunning(false), [state.size, state.probe, on]);
  useEffect(() => {
    if (!running || !live) return;
    if (state.cursor >= KEYS.length) return setRunning(false);
    const t = window.setTimeout(() => dispatch({ type: 'cursor', cursor: state.cursor + 1 }), state.cursor < 4 ? 860 : 480);
    return () => window.clearTimeout(t);
  }, [running, live, state.cursor, dispatch]);
  const last = state.probe === null && state.cursor ? KEYS[state.cursor - 1] : null;
  const asked = state.find ?? (state.load ? null : last);
  const hit = last !== null && table.buckets[bucketOf(last, n)].length > 1;
  useChime(state.cursor, () => {
    if (!on || last === null) return;
    sfx('whoosh', { pitch: 1.3, gain: 0.25 });
    window.setTimeout(() => sfx(hit ? 'error' : 'relay', { pitch: hit ? 0.8 : 1, gain: 0.6 }), 700);
  });
  useChime(state.load, () => on && sfx('compile', { gain: 0.5 }));
  useChime(n, () => on && sfx('press', { pitch: 0.8 }));

  // a record tips out of its box on the belt, one after another
  const [poured, setPoured] = useState(0);
  useEffect(() => {
    if (!closing) return setPoured(0);
    if (stageBridge.motionReduced()) return setPoured(merged.length);
    const t = window.setInterval(() => setPoured((k) => Math.min(merged.length, k + 1)), 170);
    return () => window.clearInterval(t);
  }, [closing, merged.length]);

  SPOTS.list = Array.from({ length: n }, (_, k) => ({ id: String(k), at: chainAt(k, n, 0, 1), reach: 34 }));
  const drop = (key: number, spot: string | null) => {
    if (!open) return refuse(state.size === 40 ? '先猜 40 个桶会撞几次，盖章，再动手投。' : '先猜 41 个桶会撞几次，盖章，再动手投。');
    if (key !== KEYS[state.cursor]) return refuse(`按到的先后投：现在轮到 ${KEYS[state.cursor]}。`);
    if (spot !== null && Number(spot) !== bucketOf(key, n)) return refuse(`${key} 里最多减去 ${Math.floor(key / n)} 个 ${n}，还剩几？剩几就进几号桶，不是 ${spot} 号。`);
    dispatch({ type: 'cursor', cursor: state.cursor + 1 });
  };
  const turn = (to: number) => {
    if (to === state.size && state.probe === null) return;
    if (to !== 40 && to !== 41 && !free) return refuse('先把 40 个桶和 41 个桶这两题猜完，再随便拨。');
    if (to < PROBE_MIN || to > PROBE_MAX) return refuse(`桶数在 ${PROBE_MIN} 到 ${PROBE_MAX} 之间。`);
    if (free) dispatch({ type: 'probe', n: to });
    else dispatch({ type: 'size', size: to as 40 | 41 });
  };
  const more = useMemo(() => {
    const known = new Set([...KEYS, ...(closing ? merged : [])]);
    return state.load ? table.buckets.flatMap((b, k) => b.flatMap((key, d) => (known.has(key) ? [] : [chainAt(k, n, d, b.length)]))) : [];
  }, [table, state.load, closing, merged, n]);
  const look = state.find === null ? null : lookUp(table.buckets, state.find);
  const glass = useMemo(() => (look?.found ? Array.from({ length: look.looks }, (_, d) => chainAt(look.bucket, n, d, table.buckets[look.bucket].length)) : []), [look?.found, look?.looks, look?.bucket, n, table]);
  const lit = over ?? (counting !== null ? null : asked === null ? null : bucketOf(asked, n));
  const divided = counting ?? asked;
  const token = (key: number, i: number, tint: string, from?: V3) => {
    const p = place.get(key);
    const waiting = !p || (from && i >= poured);
    const at = waiting ? (from ?? waitingAt(i)) : counting === key ? HUB : chainAt(p.k, n, p.d, p.held);
    const next = !p && open && key === KEYS[state.cursor];
    return (
      <Token
        key={key}
        text={String(key)}
        tint={next || state.find === key ? '#ffd25e' : p && p.d > 0 && !waiting ? '#eba184' : tint}
        from={from}
        at={next ? [at[0], at[1] + 0.05, at[2] + 0.16] : at}
        rate={from ? 4 : 8}
        spots={!p}
        live={live}
        onDrop={(s) => !p && drop(key, s)}
        onTap={() => (p ? dispatch({ type: 'find', key: state.find === key ? null : key }) : drop(key, null))}
        onOver={(s) => setOver(s === null ? null : Number(s))}
      />
    );
  };
  return (
    <group>
      <mesh geometry={foot} material={material('enamel', '#3b545a')} position={[RING.x, 0.55, RING.z]} castShadow />
      <RoundTable n={n} lit={lit} />
      <Hand angle={divided === null ? 0 : windTo(divided, n)} beat={`${divided}/${n}`} />
      <group position={onRing(Math.PI, 1.55, 0.62)} rotation={[-0.62, 0, 0]}>
        <Block mat="walnut" tint="#7a5c42" size={[3.7, 0.92, 0.12]} position={[0, 0, -0.08]} bevel={0.05} />
<Block mat="felt" tint="#1c2b25" size={[3.5, 0.72, 0.03]} position={[0, 0, -0.01]} bevel={0.01} cast={false} />
        <Engraving text={divided === null ? `除以 ${n}，看余数` : `${divided} ÷ ${n} = ${Math.floor(divided / n)} 余 ${bucketOf(divided, n)}`} height={0.52} glow color="#ffe9b4" weight={700} position={[0, 0, 0.02]} />
      </group>
      <Wing on={!closing} from={[0, -5, 0]}>
      {/* the rack of waiting keys */}
      <group position={[RACK.x, 0, RACK.z]}>
        <Block mat="walnut" tint="#c2a27c" size={[2.7, 2.9, 0.12]} position={[0, RACK.y + 0.06, -0.06]} rotation={[-0.19, 0, 0]} bevel={0.05} />
        <Block mat="walnut" tint="#7a5c42" size={[2.9, 0.3, 1.0]} position={[0, 0.15, 0.1]} bevel={0.06} />
        <Plate text="等着进桶" height={0.36} position={[0, RACK.y + 1.42, -0.28]} rotation={[-0.19, 0, 0]} />
      </group>
      <PushButton position={[X - 4.7, 0, 3.1]} radius={0.36} lit={running} disabled={!live} color={running ? '#e8894b' : '#f5c451'} onPress={() => (!open ? drop(KEYS[state.cursor] ?? KEYS[0], null) : (state.cursor >= KEYS.length && dispatch({ type: 'cursor', cursor: 0 }), setRunning((r) => !r)))}>
        <Plate text={running ? '停一停' : state.cursor >= KEYS.length ? '重投一遍' : '投完它'} height={0.36} position={[0, 0.04, 0.78]} rotation={[-0.95, 0, 0]} />
      </PushButton>
      <Plate text={words} height={0.42} width={8.7} position={[X + 0.4, 0.14, 4.2]} rotation={[-0.85, 0, 0]} tint={bad ? '#e8a08a' : '#dcbd80'} />
      </Wing>
      {KEYS.map((key, i) => token(key, i, '#e6d9b6'))}
      {closing ? merged.map((key, i) => { const p = outputAt(i, 1); return token(key, i, '#b9d3d6', [p[0], p[1] + 0.5, p[2] + 0.2]); }) : null}
      <Swarm goals={more} />
      <Glass path={glass} />
      {/* what it costs so far */}
      <group position={[X + 7.8, 0.5, -3.9]} rotation={[0, -0.2, 0]}>
        <Block mat="walnut" tint="#7a5c42" size={[2.9, 1.96, 0.12]} position={[0, 2.3, -0.08]} rotation={[-0.16, 0, 0]} bevel={0.05} />
        <Sheet width={2.7} height={1.76} position={[0, 2.3, 0]} rotation={[-0.16, 0, 0]} size={0.32} ground="#22332c" color="#f3ead0" text={`撞了 ${table.collisions} 次\n最挤的桶 ${table.longest} 条\n平均翻 ${averageLooks(table.buckets).toFixed(2)} 条`} />
        {[-1, 1].map((d) => (
          <Block key={d} mat="walnut" tint="#7a5c42" size={[0.12, 3.1, 0.12]} position={[d * 1.1, 0.9, -0.36]} rotation={[0.08, 0, 0]} bevel={0.03} />
        ))}
      </group>
      <group position={[X + 7.3, 0, 0.7]} rotation={[0, -0.2, 0]}>
        <Block mat="walnut" tint="#a08468" size={[2.2, 1.7, 0.7]} position={[0, 0.85, -0.3]} rotation={[-0.2, 0, 0]} bevel={0.08} />
        <group position={[0, 0.98, 0.14]} rotation={[-0.2, 0, 0]}>
          <Plate text="一共几个桶" height={0.36} position={[0, 0.72, 0.02]} />
          {[Math.floor(n / 10), n % 10].map((d, i) => (
            <group key={i} position={[(i - 0.5) * 0.62, 0.0, 0.1]} scale={0.95}>
              <Roller digit={d} x={0} live={live} onChange={(v) => turn(i ? Math.floor(n / 10) * 10 + v : v * 10 + (n % 10))} />
            </group>
          ))}
        </group>
      </group>
      <group position={[X + 6.15, 0.12, 3.3]}>
        <Slider position={[0, 0, 0]} length={1.9} value={state.load / LOAD_MAX} steps={LOAD_MAX / LOAD_STEP + 1} disabled={!live} onChange={(v) => (free ? dispatch({ type: 'load', count: v * LOAD_MAX }) : refuse('先把 40 个桶和 41 个桶这两题猜完，再往里加。'))} />
        <Plate text={`再放 ${state.load} 条`} height={0.36} width={1.8} position={[0, 0, 0.62]} rotation={[-0.9, 0, 0]} />
      </group>
      {on ? <AnswerDesk questions={HASH_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={[X + DESK[0], DESK[1], DESK[2]]} away={closing} onOpen={(id) => (id === 'c40' || id === 'c41' || id === 'b54') && dispatch({ type: 'size', size: id === 'c40' ? 40 : 41 })} /> : null}
    </group>
  );
}

export function hashWords(s: HashState): string {
  const table = hashTable(s);
  const n = table.buckets.length;
  if (s.find !== null) {
    const { bucket, looks } = lookUp(table.buckets, s.find);
    return `找 ${s.find}：算出 ${bucket} 号桶，翻了 ${looks} 条就找到了。`;
  }
  if (s.load) return `${KEYS.length + s.load} 条记录挤在 ${n} 个桶里，每个桶越来越长，找一条平均要翻 ${averageLooks(table.buckets).toFixed(2)} 条。`;
  if (s.probe !== null) return table.longest > 4 ? `${n} 个桶：${table.longest} 条挤进同一个桶，跟一条条翻没两样了。` : `${n} 个桶：撞了 ${table.collisions} 次。拨到 5 或 10，看看会怎样。`;
  if (!hashOpen(s)) return `记录号除以 ${n}，余几就进几号桶。12 条记录会撞上几次？`;
  if (!s.cursor) return `把 ${KEYS[0]} 拖到它该去的桶；算不准就点它，看指针一格格数。`;
  if (s.cursor < KEYS.length) {
    const key = KEYS[s.cursor - 1], b = bucketOf(key, n), held = table.buckets[b].length;
    return held > 1 ? `撞上了：${b} 号桶里已经有 ${held - 1} 条，${key} 只好排在后面。` : `${key} 进了 ${b} 号桶。下一个是 ${KEYS[s.cursor]}。`;
  }
  if (freePlay(s)) return '点桶里任意一条，看找到它要翻几条。右边能改桶数，也能再往里加。';
  return s.size === 40 ? '5 的倍数全挤在八个桶里。换成 41 个桶再投一次。' : '5 的倍数散开了。再用 40 个桶投一次对比。';
}
