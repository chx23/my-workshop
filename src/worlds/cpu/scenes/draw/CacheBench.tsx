import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { codeFont, Painting } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { mapAddress, type CacheResult } from '../../engine/cache.ts';
import { PALETTE_16 } from '../../engine/isa.ts';
import { TRAY_TINTS } from '../../levels/beltView.ts';
import { heldBlocks, lineCell, PLATE_COLS, type Held } from '../../levels/cacheView.ts';
import { accessesOf, baseOf, pct, R08_CONFIGS, R08_DATA, R08_TARGET, replayOf, type R08Action, type R08State, type WalkOrder } from '../../levels/r08Runtime.ts';
import { FACE_Z, OnDesk, PRINT } from '../hall/Hall.tsx';
import { AMBER, Couriers, DIM, FLAT, GREEN, Key, Lamps, RED, useReplay, Window, type Trip } from '../hall/parts.tsx';

/** Place three of the drawing chapter: one array, two walks, two copies of the same small cache. Blocks travel as trays. */

const MEM: V3 = [-5.36, 6.2, FACE_Z + 0.1];
const MEM_S = 4.3;
const CACHE_X: Record<WalkOrder, number> = { row: -0.42, col: 4.66 };
const PLATE_Y = 6.86;
const WORD_W = 0.575;
const WORD_H = 0.64;
const ROW_H = 1.02;
const NAMES: Record<WalkOrder, string> = { row: '按行读', col: '按列读' };
const OTHER: Record<WalkOrder, WalkOrder> = { row: 'col', col: 'row' };
const PAINTS = PALETTE_16.map((c, i) => (i ? c : '#26333a'));

const side = (s: R08State) => (s.own ? 16 : 8);
const valueAt = (s: R08State, word: number) => (s.own ? s.own[word] : R08_DATA[word]);
const nameOf = (s: R08State, word: number) => (s.own ? `屏幕第 ${word >> 4} 行第 ${word % 16} 个灯` : `a[${word >> 3}][${word % 8}]`);
const wordSpot = (word: number, n: number): V3 => [MEM[0] + ((word % n) - n / 2 + 0.5) * (MEM_S / n), MEM[1] - (Math.floor(word / n) - n / 2 + 0.5) * (MEM_S / n), MEM[2] + 0.12];
const rowY = (row: number) => PLATE_Y + (0.5 - row) * ROW_H - 0.13;
const lineSpot = (order: WalkOrder, line: number, config: number): V3 => {
  const c = R08_CONFIGS[config];
  const { col, row } = lineCell(line, c);
  return [CACHE_X[order] + (col + c.blockWords / 2 - PLATE_COLS / 2) * WORD_W, rowY(row), FACE_Z + 0.2];
};

/** The array as it lies in memory. Bright cells are also in the chosen cache; the ring is the word just read. */
function Memory({ state, held, live, dispatch }: { state: R08State; held: readonly Held[]; live: boolean; dispatch: (a: R08Action) => void }) {
  const root = useRef<THREE.Group>(null);
  const { handlers } = useHot(live);
  const n = side(state);
  const c = R08_CONFIGS[state.config];
  const at = state.cursor > 0 ? accessesOf(state)[state.cursor - 1].addr - baseOf(state) : -1;
  const other = state.cursor > 0 ? accessesOf({ ...state, order: OTHER[state.order] })[state.cursor - 1].addr - baseOf(state) : -1;
  return (
    <group ref={root} position={MEM}>
      <Block mat="steel" size={[MEM_S + 0.2, MEM_S + 0.2, 0.1]} position={[0, 0, -0.04]} bevel={0.05} />
      <Painting
        width={MEM_S}
        height={MEM_S}
        px={170}
        position={[0, 0, 0.02]}
        lit
        text="0123456789"
        deps={[state.own, state.config, state.order, state.cursor]}
        draw={(g, w) => {
          const k = w / n;
          g.fillStyle = '#10181b';
          g.fillRect(0, 0, w, w);
          const inside = new Set<number>();
          for (const b of held) if (!b.leaving) for (let i = 0; i < c.blockWords; i += 1) inside.add(b.start - baseOf(state) + i);
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          for (let i = 0; i < n * n; i += 1) {
            const [x, y] = [(i % n) * k, Math.floor(i / n) * k];
            const on = inside.has(i);
            g.globalAlpha = on ? 1 : 0.34;
            g.fillStyle = state.own ? PAINTS[state.own[i]] : TRAY_TINTS[Math.floor(i / 8)];
            g.beginPath();
            g.roundRect(x + k * 0.06, y + k * 0.06, k * 0.88, k * 0.88, k * 0.12);
            g.fill();
            g.globalAlpha = 1;
            if (!state.own) {
              g.fillStyle = on ? '#15100a' : '#d9d2bd';
              g.font = codeFont(k * 0.58, 700);
              g.fillText(String(R08_DATA[i]), x + k / 2, y + k * 0.53);
            } else if (on) {
              g.strokeStyle = '#ffe9b0';
              g.lineWidth = k * 0.1;
              g.strokeRect(x + k * 0.08, y + k * 0.08, k * 0.84, k * 0.84);
            }
          }
          // the walls between blocks: what travels together
          g.strokeStyle = '#f0e2bd';
          g.lineWidth = Math.max(2, w * 0.004);
          for (let i = 0; i < n * n; i += c.blockWords) {
            if (c.blockWords === 1) break;
            g.strokeRect((i % n) * k + 2, Math.floor(i / n) * k + 2, k * c.blockWords - 4, k - 4);
          }
          const ring = (word: number, color: string, width: number) => {
            if (word < 0) return;
            g.strokeStyle = color;
            g.lineWidth = k * width;
            g.beginPath();
            g.arc(((word % n) + 0.5) * k, (Math.floor(word / n) + 0.5) * k, k * 0.46, 0, Math.PI * 2);
            g.stroke();
          };
          ring(other, '#4db4ee', 0.09);
          ring(at, '#ffffff', 0.13);
        }}
      />
      <mesh
        visible={false}
        position={[0, 0, 0.05]}
        {...handlers}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (!live || e.delta > 6) return;
          const p = root.current!.worldToLocal(e.point.clone());
          const [col, row] = [Math.floor((p.x / MEM_S + 0.5) * n), Math.floor((0.5 - p.y / MEM_S) * n)];
          if (col < 0 || row < 0 || col >= n || row >= n) return;
          sfx('tick');
          dispatch({ type: 'locate', word: row * n + col });
        }}
      >
        <planeGeometry args={[MEM_S, MEM_S]} />
      </mesh>
    </group>
  );
}

/** One block on its way from memory to its line, or falling out when another takes the place. */
function BlockTray({ state, order, block, hot }: { state: R08State; order: WalkOrder; block: Held; hot: number | null }) {
  const ref = useRef<THREE.Group>(null);
  const words = R08_CONFIGS[state.config].blockWords;
  const first = block.start - baseOf(state);
  const from = useMemo<V3>(() => {
    const p = wordSpot(first, side(state));
    return [p[0] + ((words - 1) / 2) * (MEM_S / side(state)), p[1], p[2] + 0.2];
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const home = lineSpot(order, block.line, state.config);
  const t = useRef({ first: true });
  useFrame((_, dt) => {
    const g = ref.current!;
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(block.leaving ? 6 : 11) * (state.playing ? 2 : 1) * Math.min(dt, 0.05));
    if (t.current.first) {
      t.current.first = false;
      g.position.set(...from);
      g.scale.setScalar(0.6);
    }
    const [x, y, z] = block.leaving ? [home[0], 4.2, home[2] + 0.7] : home;
    const far = Math.abs(x - g.position.x);
    g.position.x += (x - g.position.x) * k;
    g.position.y += (y - g.position.y) * k;
    g.position.z += (z + Math.min(0.7, far * 0.35) - g.position.z) * k;
    g.rotation.z = block.leaving ? g.rotation.z + (-0.35 - g.rotation.z) * k : 0;
    g.scale.setScalar(g.scale.x + ((block.leaving ? 0 : 1) - g.scale.x) * k);
    g.visible = g.scale.x > 0.02;
  });
  const w = words * WORD_W - 0.05;
  return (
    <group ref={ref}>
      <Block mat="steel" size={[w, WORD_H, 0.09]} bevel={0.03} />
      <Painting
        width={w - 0.06}
        height={WORD_H - 0.06}
        px={170}
        position={[0, 0, 0.047]}
        lit
        text="0123456789"
        deps={[hot, state.own]}
        draw={(g, cw, ch) => {
          const k = cw / words;
          for (let i = 0; i < words; i += 1) {
            g.fillStyle = state.own ? PAINTS[valueAt(state, first + i)] : TRAY_TINTS[Math.floor(first / 8)];
            g.fillRect(i * k + 2, 2, k - 4, ch - 4);
            if (!state.own) {
              g.fillStyle = '#15100a';
              g.textAlign = 'center';
              g.textBaseline = 'middle';
              g.font = codeFont(Math.min(ch * 0.6, k * 0.62), 700);
              g.fillText(String(valueAt(state, first + i)), (i + 0.5) * k, ch * 0.53);
            }
            if (hot === i) {
              g.strokeStyle = '#ffffff';
              g.lineWidth = ch * 0.1;
              g.strokeRect(i * k + ch * 0.06, ch * 0.06, k - ch * 0.12, ch * 0.88);
            }
          }
        }}
      />
    </group>
  );
}

/** Four rows for the question's 64 reads, eight for a screen of 256. */
const lampGrid = (total: number) => (total === 64 ? { cols: 16, rows: 4, pitch: 0.272 } : { cols: 32, rows: total / 32, pitch: 0.143 });

function Cache({ state, order, live, dispatch }: { state: R08State; order: WalkOrder; live: boolean; dispatch: (a: R08Action) => void }) {
  const mine = { ...state, order };
  const chosen = state.order === order;
  const c = R08_CONFIGS[state.config];
  const all = useMemo(() => replayOf({ order, own: state.own, config: state.config }), [order, state.own, state.config]);
  const now = useMemo(() => replayOf({ order, own: state.own, config: state.config }, state.cursor), [order, state.own, state.config, state.cursor]);
  const held = useMemo(() => heldBlocks(now.events, c), [now, c]);
  const last = now.events[now.events.length - 1] ?? null;
  const total = all.events.length;
  const done = state.cursor >= total;
  const x = CACHE_X[order];
  const grid = lampGrid(total);
  const lampAt = useMemo<V3[]>(() => {
    const { cols, rows, pitch } = lampGrid(total);
    return Array.from({ length: total }, (_, i) => [x + ((i % cols) - (cols - 1) / 2) * pitch, 5.22 + ((rows - 1) / 2 - Math.floor(i / cols)) * pitch, FACE_Z + 0.06]);
  }, [total, x]);
  const lamps = useMemo(() => all.events.map((e, i) => (i >= state.cursor ? null : e.hit ? '#5fd68c' : '#ff5f4d')), [all, state.cursor]);
  const { hot, handlers } = useHot(live);
  const choose = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!live || e.delta > 6 || chosen) return;
    sfx('relay');
    dispatch({ type: 'order', order });
  };
  const out = now.events.filter((e) => e.evictedTag !== null).length;
  return (
    <group>
      <Block mat="steel" size={[4.84, 5.02, 0.08]} position={[x, 6.62, FACE_Z - 0.02]} bevel={0.05} />
      <Block mat="enamel" tint={chosen ? '#dcb868' : '#b8ac92'} size={[4.72, 4.9, 0.08]} position={[x, 6.62, FACE_Z]} bevel={0.05} cast={false} />
      <group position={[x - 1.42, 8.66, FACE_Z + 0.08]} {...handlers} onClick={choose} userData={{ order }}>
        <Block mat="enamel" tint={chosen ? '#d9662b' : hot ? '#fff0c8' : '#d9cfb4'} size={[1.72, 0.6, 0.14]} bevel={0.06} />
        {/* the same colour as this walk's ring on the memory board */}
        <mesh position={[-0.68, 0, 0.078]}>
          <ringGeometry args={[0.07, 0.115, 24]} />
          <meshBasicMaterial color={chosen ? '#ffffff' : '#2f8fc4'} toneMapped={false} />
        </mesh>
        <Engraving text={NAMES[order]} height={0.4} weight={700} color={chosen ? '#fff6e2' : '#1b1409'} position={[0.12, 0, 0.078]} />
      </group>
      <Window position={[x + 0.98, 8.66, FACE_Z + 0.08]} width={2.5} height={0.56} frame="steel" text={done ? pct(all.hitRate) : `${now.hits}/${now.events.length}`} size={0.46} color={done ? (all.hitRate >= R08_TARGET ? GREEN : RED) : AMBER} />
      <Plate state={mine} live={live} chosen={chosen} last={last} dispatch={dispatch} choose={choose} />
      {held.map((b) => (
        <BlockTray key={`${state.own ? 'o' : 'q'}${state.config}:${b.serial}`} state={mine} order={order} block={b} hot={last && !b.leaving && b.line === last.index ? last.access.addr - b.start : null} />
      ))}
      <Lamps key={total} at={lampAt} size={grid.pitch * 0.8} colors={lamps} dark="#5b5545" onPick={live ? (i) => (sfx('tick'), dispatch({ type: 'cursor', n: i + 1 })) : undefined} />
      <Engraving text={`搬进 ${now.misses} 次，挤掉 ${out} 块`} height={0.32} weight={700} color="#2a2013" position={[x, 4.42, FACE_Z + 0.05]} />
    </group>
  );
}

/** Sixteen words behind glass. The brass walls show where one line ends and the next begins. */
function Plate({ state, live, chosen, last, dispatch, choose }: { state: R08State; live: boolean; chosen: boolean; last: CacheResult['events'][number] | null; dispatch: (a: R08Action) => void; choose: (e: ThreeEvent<MouseEvent>) => void }) {
  const c = R08_CONFIGS[state.config];
  const x = CACHE_X[state.order];
  const { handlers } = useHot(live);
  const lines = Array.from({ length: c.lines }, (_, i) => ({ i, at: lineSpot(state.order, i, state.config) }));
  const w = c.blockWords * WORD_W;
  return (
    <group>
      <Block mat="blackSteel" size={[PLATE_COLS * WORD_W + 0.1, ROW_H * 2 + 0.12, 0.06]} position={[x, PLATE_Y, FACE_Z + 0.05]} bevel={0.03} cast={false} />
      {lines.map(({ i, at }) => (
        <group key={`${state.config}:${i}`} position={[at[0], at[1], 0]}>
          <Block mat="felt" tint={last?.index === i ? (last.hit ? '#3f8a5c' : '#a8402f') : '#26302f'} size={[w - 0.03, WORD_H + 0.06, 0.03]} position={[0, 0, FACE_Z + 0.08]} bevel={0.01} cast={false} />
          <Engraving glow text={c.lines > 8 ? String(i) : `缓存行 ${i}`} height={0.29} color="#e0d3ae" position={[0, WORD_H / 2 + 0.17, FACE_Z + 0.1]} />
          {[-1, 1].map((s) => (
            <Block key={s} mat="brass" size={[0.045, WORD_H + 0.12, 0.16]} position={[(s * w) / 2, 0, FACE_Z + 0.13]} bevel={0.01} cast={false} />
          ))}
          <mesh
            visible={false}
            position={[0, 0.1, FACE_Z + 0.34]}
            {...handlers}
            userData={{ line: i, order: state.order }}
            onClick={(e) => {
              if (!chosen) return choose(e);
              e.stopPropagation();
              if (!live || e.delta > 6) return;
              sfx('tick');
              dispatch({ type: 'line', index: i });
            }}
          >
            <planeGeometry args={[w, ROW_H - 0.05]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

const bits = (n: number, w: number) => (w ? n.toString(2).padStart(w, '0') : '-');
const wide = (t: string) => [...t].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0);

export function CacheBench({ state, dispatch, live, own, ownNote }: { state: R08State; dispatch: (a: R08Action) => void; live: boolean; own: readonly number[]; ownNote: string }) {
  const c = R08_CONFIGS[state.config];
  const accesses = accessesOf(state);
  const total = accesses.length;
  const now = useMemo(() => replayOf(state, state.cursor), [state]);
  const held = useMemo(() => heldBlocks(now.events, c), [now, c]);
  const last = now.events[now.events.length - 1] ?? null;
  const next = accesses[state.cursor] ?? null;
  const shown = last?.access.addr ?? next?.addr ?? 0;
  const m = mapAddress(shown, c);
  const [off, idx] = [Math.log2(c.blockWords), Math.log2(c.lines)];

  const key = `${state.cursor}:${state.order}:${state.config}:${state.own ? 1 : 0}`;
  const { clock } = useReplay(key, last ? [last.hit ? 0.05 : 0.3] : [], () => sfx(last?.hit ? 'tick' : 'relay', { gain: last?.hit ? 0.5 : 0.35 }));
  const trips = useMemo<Trip[]>(() => {
    if (!last) return [];
    const s = lineSpot(state.order, last.index, state.config);
    const start: V3 = [s[0] + (mapAddress(last.access.addr, c).offset + 0.5 - c.blockWords / 2) * WORD_W, s[1], s[2] + 0.2];
    const wait = last.hit ? 0 : 0.42;
    return [{ path: [start, [start[0], 7.95, start[2]], [CACHE_X[state.order] + 0.98, 8.5, start[2]]], from: wait, to: wait + 0.34, color: last.hit ? '#7fe0a2' : '#ff8a6b' }];
  }, [last, state.order, state.config, c]);

  const verdict = useMemo(() => {
    const word = (a: number) => nameOf(state, a - baseOf(state));
    const told = state.guess ? (state.guess.right ? '你猜对了。' : '你猜错了。') : '';
    if (state.cursor >= total) {
      const [r, k] = (['row', 'col'] as const).map((order) => pct(replayOf({ ...state, order }).hitRate));
      return [`走完 ${total} 次：按行 ${r}，按列 ${k}`, now.hitRate >= R08_TARGET ? '读的是同一批数，只差先后次序' : `目标 ${pct(R08_TARGET)}，换个次序，或换一种缓存行再走`];
    }
    if (!last) return [`先猜：第一次读${word(next!.addr)}，缓存里有吗？`, '在下面按「会命中」或「不命中」'];
    if (last.hit) return [`${told}${word(last.access.addr)}已在缓存行 ${last.index} 里：命中`, '前面某次搬运顺路带来的，不用再去内存'];
    return [
      `${told}${word(last.access.addr)}不在缓存：未命中`,
      last.evictedTag === null ? `缓存行 ${last.index} 空着，搬进${c.blockWords > 1 ? '整整一块' : '这'} ${c.blockWords} 个字` : `缓存行 ${last.index} 的旧块被挤掉，换进${c.blockWords > 1 ? '新的' : '这'} ${c.blockWords} 个字`,
    ];
  }, [state, last, next, total, now, c]);
  const glass = useMemo(
    () => verdict.map((text, i) => ({ text, size: Math.min(i ? 0.34 : 0.4, 7 / (wide(text) * 0.76)), color: i ? '#e9dcb8' : !last ? AMBER : state.cursor >= total ? (now.hitRate >= R08_TARGET ? GREEN : RED) : last.hit ? GREEN : '#ff9a86' })),
    [verdict, last, state.cursor, total, now]
  );

  const plates = [
    { label: '地址', text: shown.toString(16).toUpperCase(), w: 1.05, color: AMBER },
    { label: '标记', text: bits(m.tag, 12 - idx - off), w: 2.1, color: '#8fd8e8' },
    { label: '缓存行', text: bits(m.index, idx), w: 1.3, color: '#ffb84a' },
    { label: '块内', text: bits(m.offset, off), w: 1.05, color: '#c9a6e8' },
  ];
  let x = -7.75;
  return (
    <group>
      <Engraving text={state.own ? `${ownNote}：256 个灯` : '内存里的数组：64 个数'} height={0.34} weight={700} color={PRINT} position={[MEM[0], 8.66, FACE_Z + 0.02]} />
      <Memory state={state} held={held} live={live} dispatch={dispatch} />
      <Cache state={state} order="row" live={live} dispatch={dispatch} />
      <Cache state={state} order="col" live={live} dispatch={dispatch} />
      <Couriers trips={trips} clock={clock} />
      <OnDesk x={0}>
        {plates.map((p) => {
          const at = x + p.w / 2;
          x += p.w + 0.2;
          return (
            <Window key={p.label} position={[at, 0.1, -1.12]} rotation={FLAT} width={p.w} height={0.52} frame="steel" text={p.text} size={0.42} color={last || p.label === '地址' ? p.color : DIM}>
              <Engraving text={p.label} height={0.3} weight={700} color={PRINT} position={[0, 0.5, -0.02]} />
            </Window>
          );
        })}
        <group position={[2.85, 0.12, -1.22]} rotation={FLAT}>
          <GlassDisplay position={[0, 0, 0]} width={8.1} height={1.06} lines={glass} />
        </group>
        {R08_CONFIGS.map((k, i) => (
          <Key key={i} position={[-7.05 + i * 1.76, 0.02, -0.12]} width={1.66} depth={0.5} label={`${k.lines} 缓存行×${k.blockWords} 字`} size={0.27} state="none" active={state.config === i} disabled={!live} onPress={() => dispatch({ type: 'config', index: i })} />
        ))}
        {[
          { label: '题目的数组', on: !state.own, act: () => dispatch({ type: 'load', own: null }) },
          { label: ownNote, on: state.own !== null, act: () => dispatch({ type: 'load', own }) },
        ].map((k, i) => (
          <Key key={i} position={[2.0 + i * 2.2, 0.02, -0.12]} width={2.06} depth={0.5} label={k.label} size={0.3} state="none" active={k.on} tint={k.on ? undefined : '#c9bd9c'} disabled={!live} onPress={k.act} />
        ))}
        {[
          { label: '读一次', w: 1.5, on: false, tint: undefined, act: () => dispatch({ type: 'step' }) },
          { label: state.playing ? '暂停' : '连续', w: 1.3, on: state.playing, tint: '#9ccf9b', act: () => dispatch({ type: 'play', on: !state.playing }) },
          { label: '从头', w: 1.3, on: false, tint: undefined, act: () => dispatch({ type: 'cursor', n: 0 }) },
          { label: '会命中', w: 1.7, on: state.guess?.said === true, tint: '#c3d3d8', act: () => dispatch({ type: 'guess', hit: true }) },
          { label: '不命中', w: 1.7, on: state.guess?.said === false, tint: '#c3d3d8', act: () => dispatch({ type: 'guess', hit: false }) },
        ].map((k, i, a) => (
          <Key key={i} position={[-7.86 + a.slice(0, i).reduce((s, p) => s + p.w + 0.14, 0) + k.w / 2, 0.02, 0.56]} width={k.w} depth={0.5} label={k.label} size={0.3} state="none" active={k.on} tint={k.on ? undefined : k.tint} disabled={!live || (i > 2 && !next)} onPress={k.act} />
        ))}
        <Engraving text={state.score[1] ? `猜了 ${state.score[1]} 次，对 ${state.score[0]} 次` : '按键先猜下一次，再看它读'} height={0.3} weight={700} color={PRINT} position={[2.7, 0.03, 0.56]} rotation={FLAT} />
      </OnDesk>
    </group>
  );
}
