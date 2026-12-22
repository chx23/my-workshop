import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { decodeV8, describeV8, formatV8, hex2, hex4, type V8State } from '../../engine/v8.ts';
import { answerTable, destLabel, parseHexByte, roundProgram, STRAY_ADDR, TRACE_ROUNDS, type Dest, type V02Action, type V02State } from '../../levels/v02Runtime.ts';
import { fieldsOf, flowOf } from '../../levels/v8Meaning.ts';
import { CELL_H, CELL_W, cellPoint, CoreMemory, type Mark } from '../hall/CoreMemory.tsx';
import { deskPoint, DESK_TILT, FACE_Z, OnDesk } from '../hall/Hall.tsx';
import { AMBER, Conduit, Couriers, DIM, Flap, FLAT, GREEN, HexWheel, Key, RED, useReplay, Window, type Trip } from '../hall/parts.tsx';

/** Place two: guess what the next instruction changes, then let the machine do it and watch the data move. */

const z = FACE_Z + 0.12;
const CORE: V3 = [-0.95, 6.36, z];
const regPoint = (i: number): V3 => [3.5 + (i % 4) * 1.06, 8.26 - Math.floor(i / 4) * 1.2, z];
const PC_X = -5.75;
const IR_X = -4.05;
/** Left edge of each nameplate; the first is wider, it carries the name of the operation. */
const FLAP = [-3.08, -1.62, -0.52, 0.58, 1.66] as const;
const ALU_X = 2.2;
const WHEELS = [3.7, 5.05] as const;
const ROW = -0.95;
const KEY_X = -7.15;
const GUTTER = 3.68;
/** Seconds: the instruction arrives, is read, its operands arrive, the result lands. */
const MARKS = [0.42, 0.6, 1.05, 1.5] as const;

function Listing({ state, pc, onFlip }: { state: V02State; pc: number | null; onFlip?: () => void }) {
  const rows = useMemo(() => {
    const p = roundProgram(state.round);
    return Object.values(p.lineToAddr).sort((a, b) => a - b).map((a) => ({ a, word: (p.bytes[a] << 8) | p.bytes[(a + 1) & 0xff] }));
  }, [state.round]);
  const { handlers } = useHot(Boolean(onFlip));
  const w = 2.7;
  const h = 5.1;
  return (
    <group position={[-6.42, 6.36, FACE_Z + 0.06]} {...handlers} onClick={onFlip && ((e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onFlip())))}>
      <Block mat="walnut" size={[w + 0.24, h + 0.3, 0.08]} position={[0, 0, -0.01]} bevel={0.04} />
      <Block mat="brass" size={[1.3, 0.3, 0.16]} position={[0, h / 2 + 0.08, 0.06]} bevel={0.06} />
      <Painting
        width={w}
        height={h}
        px={150}
        position={[0, 0, 0.035]}
        text={'程序打印稿点纸面看译文收起' + TRACE_ROUNDS[state.round].title}
        deps={[rows, pc, state.showText]}
        draw={(c, cw, ch) => {
          c.fillStyle = '#f0e8d2';
          c.fillRect(0, 0, cw, ch);
          const row = ch / 16.4;
          for (let i = 0; i < 9; i += 1) {
            c.fillStyle = 'rgba(94,140,112,0.16)';
            c.fillRect(0, row * (1.4 + i * 2), cw, row);
          }
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.fillStyle = '#4b3a20';
          c.font = uiFont(row * 0.66);
          c.fillText(TRACE_ROUNDS[state.round].title, cw * 0.06, row * 0.8);
          rows.forEach(({ a, word }, i) => {
            const y = row * (1.9 + i);
            const now = pc === a;
            if (now) {
              c.fillStyle = '#e6a93c';
              c.fillRect(cw * 0.02, y - row / 2, cw * 0.96, row);
            }
            c.fillStyle = now ? '#1a1002' : '#38301f';
            c.font = codeFont(row * 0.62, now ? 700 : 600);
            c.fillText(hex2(a), cw * 0.06, y + 1);
            c.fillText(state.showText ? formatV8(decodeV8(word)) : `${hex2(word >> 8)} ${hex2(word)}`, cw * 0.26, y + 1);
          });
          c.fillStyle = '#6d5a35';
          c.font = uiFont(row * 0.6);
          c.fillText(state.showText ? '点纸面收起译文' : '点纸面看译文', cw * 0.06, ch - row * 0.7);
        }}
      />
    </group>
  );
}

function Registers({ regs, hot, onPick }: { regs: readonly number[]; hot: ReadonlyMap<number, string>; onPick?: (i: number) => void }) {
  return (
    <group>
      <Block mat="blackSteel" size={[4.44, 5.2, 0.08]} position={[5.09, 6.36, FACE_Z + 0.02]} bevel={0.06} />
      <Block mat="brass" size={[4.58, 5.34, 0.05]} position={[5.09, 6.36, FACE_Z]} bevel={0.05} />
      {regs.map((v, i) => (
        <Register key={i} at={regPoint(i)} index={i} value={v} color={hot.get(i)} onPick={onPick} />
      ))}
    </group>
  );
}

function Register({ at, index, value, color, onPick }: { at: V3; index: number; value: number; color?: string; onPick?: (i: number) => void }) {
  const { hot, handlers } = useHot(Boolean(onPick));
  return (
    <group {...handlers} onClick={onPick && ((e) => (e.stopPropagation(), e.delta < 6 && (sfx('tick'), onPick(index))))}>
      <Window position={at} width={0.8} height={0.58} size={0.5} text={hex2(value)} label={`R${index.toString(16).toUpperCase()}`} color={color ?? (value ? AMBER : '#9a7a48')} frame={hot ? 'brass' : 'steel'} />
      <mesh visible={false} position={[at[0], at[1] + 0.12, at[2] + 0.1]}>
        <boxGeometry args={[1.0, 1.1, 0.1]} />
      </mesh>
    </group>
  );
}

interface Spot {
  readonly at: V3;
  readonly w: number;
  readonly h: number;
  readonly desk?: boolean;
}

/** A lit frame that slides to whatever the player thinks will change. */
function Finder({ spot, tone, visible }: { spot: Spot; tone: string; visible: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const bars = useRef<(THREE.Mesh | null)[]>([]);
  const now = useRef<{ w: number; h: number } | null>(null);
  const goal = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const g = ref.current!;
    const k = !now.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-13 * Math.min(dt, 0.05));
    const n = (now.current ??= { w: spot.w, h: spot.h });
    goal.set(spot.at[0], spot.at[1], spot.at[2]);
    const far = g.position.distanceTo(goal);
    if (far > 0.1 && k < 1) goal.z += Math.min(0.5, far * 0.2);
    g.position.lerp(goal, k);
    g.rotation.x += ((spot.desk ? DESK_TILT - Math.PI / 2 : 0) - g.rotation.x) * k;
    n.w += (spot.w - n.w) * k;
    n.h += (spot.h - n.h) * k;
    const t = 0.055;
    bars.current.forEach((b, i) => {
      if (!b) return;
      const s = i % 2 ? 1 : -1;
      if (i < 2) {
        b.position.set((s * n.w) / 2, 0, 0);
        b.scale.set(t, n.h + t, t);
      } else {
        b.position.set(0, (s * n.h) / 2, 0);
        b.scale.set(n.w + t, t, t);
      }
    });
  });
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  mat.color.set(tone).multiplyScalar(1.5);
  return (
    <group ref={ref} visible={visible}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => void (bars.current[i] = m)} material={mat}>
          <boxGeometry />
        </mesh>
      ))}
    </group>
  );
}

export function StepDesk({ state, dispatch, live }: { state: V02State; dispatch: (a: V02Action) => void; live: boolean }) {
  // The machine before the last step: what the replay starts from.
  const shown = state.stray ?? state.machine;
  const past = useRef<{ now: V8State; before: V8State }>({ now: shown, before: shown });
  if (past.current.now !== shown) {
    const from = state.stray ? { ...state.machine, pc: STRAY_ADDR, halted: false } : past.current.now;
    // only a real step plays; opening the other question or coming back from a side trip does not
    const steps = state.stray ? 1 : shown.steps - from.steps;
    past.current = { now: shown, before: steps === 1 ? from : shown };
  }
  const { before } = past.current;
  const moving = before !== shown;
  const flow = useMemo(() => (moving ? flowOf(before) : null), [before, moving]);
  const { clock, passed } = useReplay(moving ? state.tick : -1, moving ? MARKS : [], (m) => sfx(m === 3 ? 'arrive' : m === 1 ? 'relay' : 'tick', { gain: 0.5 }));
  const done = !moving || passed >= 4;
  const regs = done ? shown.regs : before.regs;
  const mem = done ? shown.mem : before.mem;
  const pc = done ? shown.pc : passed >= 1 ? (before.pc + 2) & 0xff : before.pc;
  const fetched = moving ? passed >= 1 : shown.irAddr !== null;
  const read = moving ? passed >= 2 : shown.irAddr !== null;

  const prog = roundProgram(state.round);
  const code = useMemo(() => new Set(Object.keys(prog.bytes).map(Number)), [prog]);
  const trace = flow?.after.trace;
  const marks = useMemo<Mark[]>(() => {
    const out: Mark[] = [];
    const watch = TRACE_ROUNDS[state.round].asked.flatMap((q) => (q.kind === 'mem' ? [q.addr] : []));
    out.push({ addrs: [...watch, ...Object.keys(TRACE_ROUNDS[state.round].memory ?? {}).map(Number)], fill: '#24424c', ink: '#bfe6ee' });
    if (!done) out.push({ addrs: [before.pc, (before.pc + 1) & 0xff], fill: '#e6a93c', ink: '#1a1002' });
    else if (!shown.halted) out.push({ addrs: [shown.pc, (shown.pc + 1) & 0xff], fill: '#e6a93c', ink: '#1a1002' });
    if (done && shown.lastEffect?.kind === 'mem') out.push({ addrs: [shown.lastEffect.addr], fill: '#3f8f5d', ink: '#f2fff4' });
    return out;
  }, [state.round, done, before, shown]);
  const hot = useMemo(() => {
    const m = new Map<number, string>();
    if (!done && passed >= 2) for (const r of trace?.readRegs ?? []) m.set(r, '#fff0c4');
    if (done && shown.lastEffect?.kind === 'reg') m.set(shown.lastEffect.index, GREEN);
    return m;
  }, [done, passed, trace, shown]);

  const trips = useMemo<Trip[]>(() => {
    if (!flow) return [];
    const ir = deskPoint(IR_X, ROW);
    const alu = deskPoint(ALU_X, ROW);
    const fromCell = (a: number): V3 => {
      const p = cellPoint(a);
      return [CORE[0] + p[0], CORE[1] + p[1], z + 0.12];
    };
    const drop = (p: V3, to: V3): V3[] => [p, [p[0], GUTTER, z + 0.12], [to[0], GUTTER, z + 0.12], to];
    const out: Trip[] = [{ path: drop(fromCell(before.pc), ir), from: 0.02, to: MARKS[0] }, { path: drop(fromCell((before.pc + 1) & 0xff), ir), from: 0.07, to: MARKS[0] }];
    const t = flow.after.trace;
    for (const r of t.readRegs) out.push({ path: drop(regPoint(r), alu), from: MARKS[1], to: MARKS[2] });
    if (t.memKind === 'read') for (const a of t.memAddrs) out.push({ path: drop(fromCell(a), alu), from: MARKS[1], to: MARKS[2] });
    if (flow.ins.op === 'LOADI' || flow.ins.op === 'JUMP') out.push({ path: [ir, deskPoint(IR_X, ROW, 0.5), deskPoint(ALU_X, ROW, 0.5), alu], from: MARKS[1], to: MARKS[2] });
    const e = flow.after.lastEffect;
    const to = e?.kind === 'reg' ? regPoint(e.index) : e?.kind === 'mem' ? fromCell(e.addr) : null;
    if (to) out.push({ path: [...drop(to, alu)].reverse(), from: MARKS[2], to: MARKS[3], color: '#9fe8b4' });
    if (e?.kind === 'jump') out.push({ path: [alu, deskPoint(ALU_X, ROW, 0.6), deskPoint(PC_X, ROW, 0.6), deskPoint(PC_X, ROW)], from: MARKS[2], to: MARKS[3], color: '#9fe8b4' });
    return out;
  }, [flow, before]);
  const gutter = useMemo<V3[]>(() => [[-4.6, GUTTER, z], [8, GUTTER, z]], []);

  const can = live && !state.machine.halted && !state.stray;
  const pick = (dest: Dest) => dispatch({ type: 'setDest', dest });
  const typed = parseHexByte(state.valueText);
  const byte = typed ?? 0;
  const d = state.dest;
  const setNibble = (place: number, v: number) => dispatch({ type: 'setValue', text: hex2(place === 0 ? (v << 4) | (byte & 15) : (byte & 0xf0) | v) });
  const spot: Spot =
    d.kind === 'reg'
      ? { at: [regPoint(d.index)[0], regPoint(d.index)[1], z + 0.1], w: 0.96, h: 0.74 }
      : d.kind === 'mem'
        ? { at: [CORE[0] + cellPoint(d.addr)[0], CORE[1] + cellPoint(d.addr)[1], z + 0.1], w: CELL_W + 0.04, h: CELL_H + 0.04 }
        : { at: deskPoint(d.kind === 'jump' ? PC_X : KEY_X, d.kind === 'jump' ? ROW + 0.08 : 0.62, 0.26), w: d.kind === 'jump' ? 1.2 : 1.3, h: d.kind === 'jump' ? 0.84 : 0.66, desk: true };

  const lines = useMemo(() => {
    if (state.stray) {
      const w = state.stray.ir;
      return [
        { text: `PC 指到 A0，机器把数据 ${hex4(w)} 当成了指令`, size: 0.44, color: RED },
        { text: state.stray.fault ? '这个数字不是合法指令，机器停住了' : `它照做了：${describeV8(decodeV8(w))}。内存里没有标签`, size: 0.36, color: '#f0dfb8' },
      ];
    }
    if (!done) return [{ text: passed < 1 ? '取指：两个字节送进 IR' : passed < 2 ? '译码：先看第一位数字' : flow?.after.trace.summary ?? '', size: 0.46, color: AMBER }];
    if (state.machine.halted)
      return [
        { text: `停机。${answerTable(state.round, state.machine).map((x) => `${x.label} = ${x.value}`).join('，')}`, size: 0.46, color: GREEN },
        { text: state.round < TRACE_ROUNDS.length - 1 ? '这就是题目要的答案。按「第 2 题」继续' : '两道题都走到了停机，可以提交', size: 0.36, color: '#cfe6d2' },
      ];
    const guess = d.kind === 'halt' ? '我猜：这一步停机' : `我猜：${destLabel(d)} 变成 ${typed === null ? '??' : hex2(typed)}`;
    const said = (state.feedback?.text ?? '点一格会变的地方，再拨出新的值').split(/(?<=。)(?=.)/);
    const tone = state.feedback ? (state.feedback.ok ? GREEN : RED) : DIM;
    return [{ text: guess, size: said.length > 1 ? 0.4 : 0.46, color: AMBER }, ...said.slice(0, 2).map((text) => ({ text, size: said.length > 1 ? 0.33 : 0.36, color: tone }))];
  }, [state, done, passed, flow, d, typed]);

  const commit = () => {
    if (d.kind !== 'halt' && typed === null) dispatch({ type: 'setValue', text: hex2(byte) });
    dispatch({ type: 'commit' });
  };
  const word = shown.ir;
  return (
    <group>
      <Listing state={state} pc={state.stray || (done && shown.halted) ? null : done ? pc : before.pc} onFlip={live ? () => dispatch({ type: 'toggleText' }) : undefined} />
      <CoreMemory position={CORE} mem={mem} code={code} marks={marks} onPick={can ? (addr) => pick({ kind: 'mem', addr }) : undefined} />
      <Registers regs={regs} hot={hot} onPick={can ? (index) => pick({ kind: 'reg', index }) : undefined} />
      <Conduit path={gutter} radius={0.06} />
      <Couriers trips={trips} clock={clock} />
      <Finder spot={spot} visible={!state.machine.halted && !state.stray} tone={state.feedback && !state.feedback.ok ? '#ff5f4d' : '#ffa63c'} />

      <OnDesk x={0}>
        <Block mat="blackSteel" size={[9.5, 0.08, 1.7]} position={[-1.75, 0, ROW]} bevel={0.04} cast={false} />
        <PcWindow pc={pc} live={can} onPick={() => pick({ kind: 'jump' })} />
        <group position={[IR_X, 0.14, ROW]} rotation={FLAT}>
          <Window position={[0, -0.08, 0]} width={1.62} height={0.66} text={fetched ? hex4(word) : '----'} label="IR 正在做" color={fetched ? '#ffd489' : DIM} />
        </group>
        {(read ? fieldsOf(word) : [{ from: 0, to: 3, text: '取来以后，这里翻译', tone: 'blank' as const }]).map((f) => (
          <Flap key={`${f.from}-${f.to}`} position={[(FLAP[f.from] + FLAP[f.to + 1]) / 2 - 0.02, 0.12, ROW]} rotation={FLAT} width={FLAP[f.to + 1] - FLAP[f.from] - 0.08} height={0.62} size={0.32} text={f.text} tone={f.tone} />
        ))}
        <group position={[ALU_X, 0.1, ROW]}>
          <mesh material={material('brass')} castShadow>
            <cylinderGeometry args={[0.62, 0.7, 0.3, 40]} />
          </mesh>
          <mesh material={material('enamel', '#e7dbbb')} position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.04, 40]} />
          </mesh>
          <Engraving text={!done && passed >= 3 ? flow?.through || '照搬' : 'ALU'} height={0.34} weight={700} color="#1b1409" position={[0, 0.19, 0]} rotation={FLAT} />
        </group>
        <group position={[-1.75, 0.16, 0.98]} rotation={FLAT}>
          <GlassDisplay position={[0, 0, 0]} width={8.9} height={1.22} lines={lines} />
        </group>
        <Key position={[KEY_X - 0.1, 0.02, ROW - 0.38]} width={1.24} depth={0.6} label="第 1 题" size={0.3} active={state.round === 0} state={state.round > 0 || state.machine.halted ? 'done' : 'todo'} disabled={!live} onPress={() => dispatch({ type: 'goRound', round: 0 })} />
        <Key position={[KEY_X - 0.1, 0.02, ROW + 0.38]} width={1.24} depth={0.6} label="第 2 题" size={0.3} active={state.round === 1} state={state.round === 1 && state.machine.halted ? 'done' : 'todo'} disabled={!live} onPress={() => dispatch(state.round === 0 && state.machine.halted ? { type: 'nextRound' } : { type: 'goRound', round: 1 })} />
        <Key position={[KEY_X, 0.02, 0.62]} width={1.24} depth={0.6} label="停机" size={0.34} state="none" active={d.kind === 'halt'} disabled={!can} onPress={() => pick({ kind: 'halt' })} />
        <Key position={[KEY_X, 0.02, 1.38]} width={1.24} depth={0.6} label="PC 指乱" size={0.29} state="none" tint="#c9573f" disabled={!live} onPress={() => dispatch({ type: 'stray' })} />
        {WHEELS.map((x, place) => (
          <HexWheel key={place} name={`v02-${place}`} position={[x, 0.02, 0.05]} digit={place === 0 ? byte >> 4 : byte & 15} disabled={!can || d.kind === 'halt'} accent onDigit={(v) => setNibble(place, v)} />
        ))}
        <Engraving text="新的值" height={0.36} color="#efe3c0" position={[(WHEELS[0] + WHEELS[1]) / 2, 0.03, 1.66]} rotation={FLAT} />
        <PushButton position={[6.65, 0.02, -0.1]} radius={0.54} color="#7fd08a" lit={can} disabled={!can} onPress={commit}>
          <Engraving text="执行一步" height={0.38} color="#efe3c0" position={[0, 0.03, 1.12]} rotation={FLAT} />
        </PushButton>
      </OnDesk>
    </group>
  );
}

function PcWindow({ pc, live, onPick }: { pc: number; live: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[PC_X, 0.14, ROW]} rotation={FLAT} {...handlers} onClick={(e) => (e.stopPropagation(), live && e.delta < 6 && (sfx('tick'), onPick()))}>
      <Window position={[0, -0.08, 0]} width={1.02} height={0.66} text={hex2(pc)} label="PC 下一条" color="#9fd8ff" frame={hot ? 'steel' : 'brass'} />
    </group>
  );
}
