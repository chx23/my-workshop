import type { ThreeEvent } from '@react-three/fiber';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Halo, PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Label, type V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { hex, listAddresses, readNode, traverseTrace, unreachable, type Memory } from '../../engine/linkedList.ts';
import { CAROL, INITIAL_MEMORY, LIST_QUESTIONS, MEM_BASE, NODE_ADDRESSES, TARGET_NAMES, listEvents, reduceList, traversalUnlocked, type ListAction, type ListState } from '../../levels/listRuntime.ts';
import { AnswerDesk, type Tool } from '../archive/AnswerDesk.tsx';
import { nearestSpot } from '../archive/Grab.tsx';
import { Glide, HitBox, Plate, useChime, useRefusal } from '../archive/parts.tsx';
import { Cord, Wing } from '../archive/strings.tsx';
import { BED, LIST_TILES, LYING, TILES, bedAt, lipAt } from './bedMath.ts';
import { DESK } from './layout.ts';
import { ROW_TINTS } from './TableAct.tsx';
import type { Face } from './Tray.tsx';

const TOOLS: Readonly<Record<string, Tool>> = {
  path: { kind: 'tiles', tokens: NODE_ADDRESSES.map(hex) },
  first: { kind: 'keys' },
  delete: { kind: 'tiles', tokens: NODE_ADDRESSES.map((a) => hex(a + 1)) },
};
const HEAD: V3 = [-6.7, 0.86, 1.2];
const NIL: V3 = [6.8, 0.86, 1.2];
const TINT: Readonly<Record<string, string>> = { Alice: ROW_TINTS[0], Bill: ROW_TINTS[1], Carol: ROW_TINTS[2], David: ROW_TINTS[3], Fred: '#cdbbd6' };
const nameAt = (a: number, off: number) => bedAt(a - MEM_BASE, off);
/** A cord ends at the back edge of a name, so that it does not lie across the letters. */
const entryAt = (a: number): V3 => {
  const p = nameAt(a, 0.24);
  return [p[0] - 0.3, p[1] + 0.11, p[2] - 0.27];
};
/** The slip under the socket, with the address that is stored there. */
const pointerTagAt = (a: number): V3 => {
  const p = bedAt(a + 1 - MEM_BASE, 0.26);
  return [p[0], p[1] - 0.1, p[2] + 0.24];
};
const pointerAt = (a: number, off = 0.32) => bedAt(a + 1 - MEM_BASE, off);

/** Where a pointer cell can be plugged: any entry, or the end. */
const SOCKETS = [...NODE_ADDRESSES.map((a) => ({ id: String(a), address: a as number | null, at: nameAt(a, 0.24), plug: entryAt(a) })), { id: 'NIL', address: null, at: NIL, plug: NIL }];

export interface Wire {
  /** The pointer cell being rewired; null is the head. */
  readonly from: number | null;
  readonly tip: V3;
  readonly target: (typeof SOCKETS)[number] | null;
  /** Taken up by a click: the next click plugs it in. */
  readonly armed: boolean;
}

/** One cord at a time: dragged to its new end, or picked up with one click and put down with another. */
export function useWire(live: boolean, connect: (from: number | null, to: number | null) => void) {
  const [wire, setWire] = useState<Wire | null>(null);
  const start = useBenchDrag(live);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!live) setWire(null);
  }, [live]);
  const source = (from: number | null): V3 => (from === null ? HEAD : pointerAt(from - 1));
  const down = (e: ThreeEvent<PointerEvent>, from: number | null) => {
    const v = new THREE.Vector3();
    const screen = (p: V3 | THREE.Vector3) => {
      v.set(...(p instanceof THREE.Vector3 ? p.toArray() : (p as [number, number, number]))).project(camera);
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
    };
    const marks = SOCKETS.map((s) => ({ id: s.id, ...screen(s.at), reach: 46 }));
    const at = source(from);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), new THREE.Vector3(at[0], at[1] + 0.2, at[2]));
    let origin: { x: number; y: number } | null = null;
    let far = false;
    let target: Wire['target'] = null;
    start(e, {
      plane,
      move(p) {
        const q = screen(p);
        origin ??= q;
        if (!far && Math.hypot(q.x - origin.x, q.y - origin.y) < 8) return;
        far = true;
        const id = nearestSpot(q.x, q.y, marks);
        const next = SOCKETS.find((s) => s.id === id) ?? null;
        if (next && next !== target) sfx('tick', { gain: 0.45 });
        target = next;
        setWire({ from, target, tip: next?.plug ?? [p.x, p.y, p.z], armed: false });
      },
      finish(commit) {
        if (!far) return setWire(commit ? (w) => (w?.armed && w.from === from ? null : { from, target: null, tip: [at[0], at[1] + 0.9, at[2] + 0.3], armed: true }) : null);
        setWire(null);
        if (commit && target) {
          connect(from, target.address);
          sfx('relay');
        }
      },
    });
  };
  const plugIn = (to: number | null) => {
    if (!wire?.armed) return;
    connect(wire.from, to);
    sfx('relay');
    setWire(null);
  };
  return { wire, down, plugIn };
}
export type Wiring = ReturnType<typeof useWire>;

export const previewOf = (state: ListState, wire: Wire | null): Memory => {
  if (!wire?.target || wire.armed) return state.mem;
  const action: ListAction = wire.from === null ? { type: 'head', value: wire.target.address } : { type: 'write', address: wire.from, value: wire.target.address };
  return reduceList(state, action).mem;
};
/**
 * Names nobody can find any more. Carol starts outside the list, and Fred alone being cut off is
 * the job itself, so neither counts.
 */
const MEMBERS = listAddresses(INITIAL_MEMORY);
export function lostIn(mem: Memory): ReadonlySet<number> {
  const gone = unreachable(mem, MEMBERS);
  return new Set(gone.length === 1 && readNode(mem, gone[0])!.name === 'Fred' ? [] : gone);
}

export function listFaces(state: ListState, mem: Memory, wiring: Wiring): Face[] {
  const lost = lostIn(mem);
  const steps = traversalUnlocked(state) && mem === state.mem ? listEvents(mem).slice(0, state.cursor) : [];
  const seen = new Set(steps.flatMap((e) => (e.kind === 'visit' ? [e.address] : [])));
  const now = steps[steps.length - 1];
  const faces: Face[] = Array.from({ length: TILES }, (_, t) => ({ at: bedAt((t * 7) % 32, -0.5), rotation: LYING, scale: 0.001, text: '', tint: '#d8caa6' }));
  for (const a of NODE_ADDRESSES) {
    const { name } = readNode(mem, a)!;
    const here = now?.kind === 'visit' && now.address === a;
    const tile = LIST_TILES[name];
    faces[tile.name] = {
      at: nameAt(a, here ? 0.42 : 0.14),
      rotation: LYING,
      scale: 1.08,
      text: name,
      tint: here ? '#ffd25e' : lost.has(a) ? '#e0705a' : seen.has(a) ? '#a9cf8f' : TINT[name],
      ink: lost.has(a) ? '#fff2e6' : undefined,
      grab: wiring.wire?.armed ? { spots: [], onDrop: () => undefined, onTap: () => wiring.plugIn(a) } : undefined,
    };
    faces[tile.pointer] = { at: pointerAt(a, 0.14), rotation: LYING, scale: 1, text: '', tint: '#d8caa6', socket: true };
  }
  return faces;
}

/** Something a cord can be pulled out of. */
function Jack({ at, live, locked, armed, hit, onDown }: { at: V3; live: boolean; /** Answers a pull with a reason instead of coming out. */ locked: boolean; armed: boolean; hit: V3; onDown: (e: ThreeEvent<PointerEvent>) => void }) {
  const { hot, handlers } = useHot(live, locked ? 'not-allowed' : 'grab');
  return (
    <group position={[...at]} {...handlers} onPointerDown={live ? onDown : undefined}>
      <mesh material={material('brass', hot || armed ? '#ffe2a0' : undefined)} scale={hot || armed ? 1.25 : 1} rotation={[BED.tilt, 0, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.21, 0.12, 28]} />
      </mesh>
      <HitBox size={hit} />
    </group>
  );
}

/** Two posts the list hangs between: where it starts and where it ends. */
function Post({ at, text, tint, children }: { at: V3; text: string; tint: string; children?: React.ReactNode }) {
  return (
    <group position={[at[0], 0, at[2]]}>
      <Block mat="walnut" tint="#a08468" size={[1.5, 0.66, 1.3]} position={[0, 0.33, 0]} bevel={0.08} />
      <Block mat="enamel" tint={tint} size={[1.3, 0.1, 1.1]} position={[0, 0.7, 0]} bevel={0.04} />
      <Plate text={text} height={0.4} width={1.46} position={[0, 0.3, 0.84]} rotation={[-0.75, 0, 0]} />
      {children}
    </group>
  );
}

export function ListAct({ state, mem, wiring, dispatch, refuse, on, live, words, bad }: { state: ListState; mem: Memory; wiring: Wiring; dispatch: (a: ListAction) => void; refuse: (t: string) => void; on: boolean; live: boolean; words: string; bad: boolean }) {
  const { wire, down, plugIn } = wiring;
  const open = traversalUnlocked(state);
  const refusal = useRefusal(live);
  const pull = (e: ThreeEvent<PointerEvent>, from: number | null) =>
    open ? down(e, from) : refusal(e, () => refuse('线先不能动：第 1 题问的是最初的接线。猜好路线，盖章再改。'));
  const [running, setRunning] = useState(false);
  const events = useMemo(() => listEvents(state.mem), [state.mem]);
  useEffect(() => setRunning(false), [state.mem, on]);
  useEffect(() => {
    if (!running || !live) return;
    if (state.cursor >= events.length) return setRunning(false);
    const t = window.setTimeout(() => dispatch({ type: 'cursor', cursor: state.cursor + 1 }), state.cursor ? 720 : 200);
    return () => window.clearTimeout(t);
  }, [running, live, state.cursor, events.length, dispatch]);
  useChime(state.cursor, () => on && state.cursor && sfx('pluck', { pitch: 0.8 + state.cursor * 0.12 }));
  const lost = lostIn(mem);
  const { names, ok } = traverseTrace(mem).result;
  const seen = new Set(open && !wire ? events.slice(0, state.cursor).flatMap((e) => (e.kind === 'visit' ? [e.address] : [])) : []);
  const nilHot = useHot(live && Boolean(wire?.armed));
  const done = ok && names.join() === TARGET_NAMES.join();
  const cable = (from: number | null, to: number | null, at: V3, color: string) =>
    wire?.from === from && !wire.armed ? null : <Cord key={from ?? 'head'} from={at} to={to === null ? NIL : entryAt(to)} color={color} lift={to === null ? 0.16 : 0.26} />;
  return (
    <>
      <Wing on={on} from={[0, 6, 0]}>
        {/* what comes out when the pointers are followed */}
        <group position={[BED.x, 4.7, -3.3]} rotation={[-0.14, 0, 0]}>
          <Block mat="walnut" tint="#8d6f52" size={[9.6, 1.5, 0.12]} position={[0, 0.12, -0.1]} bevel={0.05} />
          <Engraving text="从头指针读到的" height={0.32} glow color="#f6e6bf" position={[0, 0.62, 0]} />
          <Block mat="brass" size={[9.0, 0.05, 0.2]} position={[0, -0.36, 0.04]} bevel={0.02} cast={false} />
          {/* the order is the answer to the first question: nothing to read here before the stamp */}
          {open ? null : <Engraving text="先猜，盖章后揭晓" height={0.46} glow color="#ffd98a" position={[0, 0.06, 0]} />}
          {(open ? names : []).map((n, i) => (
            <Glide key={n} at={[(i - (names.length - 1) / 2) * 1.86, 0.02, 0.08]} rate={9}>
              <Block mat="ceramic" tint={TINT[n]} size={[1.34, 0.66, 0.14]} bevel={0.06} />
              <Engraving text={n} height={0.46} weight={700} color="#1d1208" position={[0, 0, 0.075]} />
              {i ? <Engraving text="→" height={0.5} glow color="#ffd98a" position={[-0.93, 0, 0.02]} /> : null}
            </Glide>
          ))}
        </group>
        {[-4.2, 4.6].map((x) => (
          <Block key={x} mat="walnut" tint="#7a5c42" size={[0.16, 5.4, 0.16]} position={[x, 2.5, -3.7]} rotation={[0.05, 0, 0]} bevel={0.04} />
        ))}
      </Wing>
      <Wing on={on} from={[0, -5, 0]}>
        <Post at={HEAD} text="头指针" tint="#d9a640">
          <Halo on={wire?.from === null && wire.armed} radius={0.9} y={0.77} />
        </Post>
        <Post at={NIL} text="NIL 到头了" tint="#4a4038">
          <group {...nilHot.handlers} onClick={live && wire?.armed ? () => plugIn(null) : undefined}>
            <mesh material={material('brass', nilHot.hot || wire?.target?.address === null ? '#ffe2a0' : undefined)} position={[0, 0.8, 0]} castShadow>
              <cylinderGeometry args={[0.17, 0.21, 0.12, 28]} />
            </mesh>
            <HitBox size={[1.4, 1.2, 1.2]} position={[0, 0.7, 0]} />
          </group>
        </Post>
        <PushButton position={[-6.5, 0, 3.1]} radius={0.36} lit={running} disabled={!live} color={running ? '#e8894b' : '#f5c451'} onPress={() => (!open ? refuse('先在桌上摆出你猜的路线，盖章，再顺着指针走。') : (state.cursor >= events.length && dispatch({ type: 'cursor', cursor: 0 }), setRunning((r) => !r)))}>
          <Plate text={running ? '停一停' : '顺着走'} height={0.36} position={[0, 0.04, 0.78]} rotation={[-0.95, 0, 0]} />
        </PushButton>
        <PushButton position={[6.5, 0, 3.1]} radius={0.32} disabled={!live || !state.undo.length} color="#8fbf9a" onPress={() => dispatch({ type: 'undo' })}>
          <Plate text="撤销" height={0.36} position={[0, 0.04, 0.74]} rotation={[-0.95, 0, 0]} />
        </PushButton>
        <Plate text={words} height={0.42} width={9.4} position={[BED.x + 0.2, 0.14, 3.5]} rotation={[-0.85, 0, 0]} tint={bad || lost.size || !ok ? '#e8a08a' : done ? '#b9d08a' : '#dcbd80'} />
      </Wing>
      {on ? (
        <>
          <Jack at={[HEAD[0], HEAD[1] - 0.06, HEAD[2]]} live={live} locked={!open} armed={wire?.from === null && wire.armed} hit={[1.4, 1.2, 1.2]} onDown={(e) => pull(e, null)} />
          {cable(null, mem.head, HEAD, '#e0a52e')}
          <Label position={[HEAD[0], HEAD[1] + 0.28, HEAD[2] + 0.42]} size="sm" className="al-tag">
            {hex(mem.head)}
          </Label>
          {NODE_ADDRESSES.map((a) => {
            const node = readNode(mem, a)!;
            const next = node.next as number | null;
            const at = pointerAt(a);
            const carolIdle = a === CAROL && next === null && !names.includes('Carol');
            return (
              <group key={a}>
                <Jack at={at} live={live} locked={!open} armed={wire?.from === a + 1 && wire.armed} hit={[1.15, 0.6, 1.0]} onDown={(e) => pull(e, a + 1)} />
                {carolIdle ? null : cable(a + 1, next, at, lost.has(a) ? '#c9452f' : seen.has(a) ? '#6fae62' : '#3f7f8f')}
                <Label position={pointerTagAt(a)} size="sm" className="al-tag">
                  {hex(next)}
                </Label>
                <Label position={lipAt(a - MEM_BASE)} size="sm" className="al-tag al-tag--at">
                  <span className="al-tag__name">{node.name} </span>
                  {hex(a)}
                </Label>
              </group>
            );
          })}
          {wire ? <Cord from={wire.from === null ? HEAD : pointerAt(wire.from - 1)} to={wire.tip} color={wire.target ? '#6fae62' : '#e0a52e'} lift={0.3} /> : null}
          {wire ? (
            <Label position={[wire.tip[0], wire.tip[1] + 1.1, wire.tip[2]]} className="al-tag al-tag--loud">
              {wire.armed ? '点一个名字，或点 NIL' : wire.target ? (ok ? `松开写入 ${hex(wire.target.address)}` : '会绕成圈') : '拖到名字或 NIL'}
            </Label>
          ) : null}
          {!ok || lost.size > 0 ? (
            <Label position={[BED.x, 3.5, -2.6]} className="al-tag al-tag--bad">
              {!ok ? '指针绕成圈了，走不到 NIL' : `从头指针无法到达 ${[...lost].map((a) => readNode(mem, a)!.name).join('、')}`}
            </Label>
          ) : null}
          <AnswerDesk questions={LIST_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} />
        </>
      ) : null}
    </>
  );
}

export function listWords(s: ListState, mem: Memory, wire: Wire | null): string {
  if (!traversalUnlocked(s)) return '名字散在各处，每个名字右边那格记着下一个在哪。猜一猜走的路线。';
  const { names, ok } = traverseTrace(mem).result;
  const lost = lostIn(mem);
  if (!ok) return '指针绕成了圈，永远走不到 NIL。撤销一步。';
  if (lost.size) return `先断后接，后半段就丢了：没人记得 ${[...lost].map((a) => readNode(mem, a)!.name).join('、')} 在哪。按撤销。`;
  if (wire) return '拖到要指向的那个名字上松手。';
  if (names.join() === TARGET_NAMES.join()) return '接好了：Carol 插进来，Fred 掉了出去，谁都没有搬家。';
  if (names.includes('Carol')) return 'Carol 进来了。再让 David 指向 NIL，Fred 就出去了。';
  return names.includes('Fred') ? '要把 Carol 插到 Bill 后面：先接好哪一根，再动哪一根？' : 'Fred 出去了。再把 Carol 插到 Bill 后面：先接好哪一根？';
}
