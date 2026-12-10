import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { binaryProbes, MS_PER_COMPARE, SHELF, SHELF_SIZE, TARGET, TARGET_INDEX, searchFinished, type SearchAction, type SearchState } from '../levels/searchRuntime.ts';
import { DownArrow, ease, useReplayClock } from './common.tsx';

/*
 * A wall of 30,000 books: 20 shelves × 1,500 thin spines in key order (reading order,
 * left to right, top shelf first). The part of the shelf binary search has ruled out sinks
 * and goes dark; the middle record of what is left glows gold. When few books remain, a
 * magnifier strip in front shows them one by one. Committing the sequential-search
 * prediction sends a scanner crawling along the shelves from the first book.
 */

export const ROWS = 20;
export const COLS = SHELF_SIZE / ROWS;
const BOOK_W = 0.0078;
const ROW_H = 0.34;
const TOP_Y = 7.1;
const X0 = -(COLS * BOOK_W) / 2;
const MAG_MAX = 31;
const MAG_Y = 3.0;
const MAG_Z = 2.2;
const MAG_W = 0.34;

export function bookPosition(index: number): V3 {
  const row = Math.floor(index / COLS);
  const col = index % COLS;
  return [X0 + (col + 0.5) * BOOK_W, TOP_Y - row * ROW_H, 0];
}

/** Book height from its key, so the wall has texture. */
const heightOf = (k: number) => 0.17 + ((SHELF[k] * 2654435761) % 997) / 997 * 0.1;

interface View {
  lo: number;
  hi: number;
  mid: number | null;
  found: number | null;
  past: number[];
}

function viewOf(state: SearchState): View {
  const probes = binaryProbes();
  const done = searchFinished(state);
  const past = probes.slice(0, state.picks.length).map((p) => p.index);
  if (done) {
    const f = probes[probes.length - 1].index;
    return { lo: f, hi: f, mid: null, found: f, past };
  }
  const p = probes[state.picks.length];
  return { lo: p.lo, hi: p.hi, mid: p.index, found: null, past };
}

function buildCells(view: View, prev: View, t: number): CellSpec[] {
  const cells: CellSpec[] = new Array(SHELF_SIZE);
  const live = COLORS.world.algo;
  for (let k = 0; k < SHELF_SIZE; k += 1) {
    const [x, y] = bookPosition(k);
    const h = heightOf(k);
    const inNow = k >= view.lo && k <= view.hi;
    const inPrev = k >= prev.lo && k <= prev.hi;
    // Books that just got ruled out sink over the clock; older ones stay sunk.
    const sink = inNow ? 0 : inPrev ? t : 1;
    const hh = h * (1 - 0.55 * sink);
    let color = inNow ? lerpColor(live, COLORS.ink2, ((k * 7919) % 13) / 30) : lerpColor(lerpColor(live, COLORS.ink3, 0.55), COLORS.bit0, 0.15 + 0.4 * sink);
    if (k === view.mid) color = COLORS.gold;
    if (k === view.found) color = COLORS.green;
    cells[k] = { position: [x, y + hh / 2, 0], scale: [BOOK_W * 0.82, hh, 0.16], color };
  }
  return cells;
}

function Magnifier({ view, quality }: { view: View; quality: 'high' | 'low' }) {
  const len = view.hi - view.lo + 1;
  if (len > MAG_MAX) return null;
  const xs = (k: number) => (k - view.lo - (len - 1) / 2) * MAG_W;
  const cells: CellSpec[] = [];
  for (let k = view.lo; k <= view.hi; k += 1) {
    const color = k === view.found ? COLORS.green : k === view.mid ? COLORS.gold : lerpColor(COLORS.world.algo, COLORS.ink2, ((k * 7919) % 13) / 30);
    const h = heightOf(k) * 3.2;
    cells.push({ position: [xs(k), MAG_Y + h / 2, MAG_Z], scale: [MAG_W * 0.78, h, 0.3], color });
  }
  const a = bookPosition(view.lo);
  const b = bookPosition(view.hi);
  const ends = [...new Set([view.lo, view.hi])];
  return (
    <group>
      <ChipBlock position={[0, MAG_Y - 0.06, MAG_Z]} size={[Math.max(1, len * MAG_W + 0.4), 0.08, 0.5]} color={COLORS.world.algo} glow={0.2} />
      <InstancedCells cells={cells} size={1} emissive={quality === 'low' ? 0.5 : 0.7} />
      <GlowLine points={[[a[0], a[1], 0.1], [xs(view.lo) - MAG_W / 2, MAG_Y + 0.2, MAG_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.5} dashed />
      <GlowLine points={[[b[0], b[1], 0.1], [xs(view.hi) + MAG_W / 2, MAG_Y + 0.2, MAG_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.5} dashed />
      {(view.found !== null ? [view.found] : view.mid !== null ? [...ends.filter((k) => Math.abs(k - view.mid!) * MAG_W >= 1.3), view.mid] : ends).map((k) => (
        <Label key={k} position={[xs(k), MAG_Y + heightOf(k) * 3.2 + 0.28, MAG_Z]} size="sm" tone={k === view.found ? 'green' : k === view.mid ? 'gold' : 'dim'} className="al-key">
          {SHELF[k]}
        </Label>
      ))}
    </group>
  );
}

/** Translucent strips over the shelves the sequential scanner has already read. */
function SweepOverlay({ upTo }: { upTo: number }) {
  if (upTo <= 0) return null;
  const fullRows = Math.floor(upTo / COLS);
  const rest = upTo % COLS;
  const strips: { row: number; cols: number }[] = [];
  for (let r = 0; r < fullRows; r += 1) strips.push({ row: r, cols: COLS });
  if (rest > 0) strips.push({ row: fullRows, cols: rest });
  return (
    <group>
      {strips.map((s) => {
        const w = s.cols * BOOK_W;
        return (
          <mesh key={s.row} position={[X0 + w / 2, TOP_Y - s.row * ROW_H + 0.14, 0.12]}>
            <planeGeometry args={[w, 0.3]} />
            <meshBasicMaterial color={COLORS.coral} transparent opacity={0.22} depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
}

export function BookshelfScene({ state, quality }: LevelViewProps<SearchState, SearchAction>) {
  const view = useMemo(() => viewOf(state), [state.picks]);
  const prev = useMemo(() => viewOf({ ...state, picks: state.picks.slice(0, Math.max(0, state.picks.length - 1)) }), [state.picks]);
  const sinkT = useReplayClock(state.picks.length, 1);
  // Quantise the sink animation so the 30,000 instances are re-uploaded a handful of times.
  const phase = quality === 'low' ? 1 : Math.round(ease(sinkT) * 5) / 5;
  const cells = useMemo(() => buildCells(view, state.picks.length === 0 ? view : prev, phase), [view, prev, phase, state.picks.length]);

  const raceEnd = 5;
  const raceT = useReplayClock(state.raceTick, raceEnd);
  const racing = state.raceTick > 0;
  const scanned = racing ? Math.round(ease(raceT / (raceEnd - 0.6)) * (TARGET_INDEX + 1)) : 0;
  const scanPos = bookPosition(Math.max(0, scanned - 1));

  const midPos = view.mid !== null ? bookPosition(view.mid) : null;
  const foundPos = view.found !== null ? bookPosition(view.found) : null;
  const loPos = bookPosition(view.lo);
  const hiPos = bookPosition(view.hi);
  const remaining = view.hi - view.lo + 1;
  const boards = Array.from({ length: ROWS }, (_, r) => r);
  const wallW = COLS * BOOK_W;

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.algo} />
      {boards.map((r) => (
        <mesh key={r} position={[0, TOP_Y - r * ROW_H - 0.012, 0]}>
          <boxGeometry args={[wallW + 0.2, 0.024, 0.24]} />
          <meshStandardMaterial color={COLORS.oxide2} metalness={0.4} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, TOP_Y - ((ROWS - 1) * ROW_H) / 2 + 0.1, -0.14]}>
        <planeGeometry args={[wallW + 0.4, ROWS * ROW_H + 0.3]} />
        <meshStandardMaterial color={COLORS.wafer} metalness={0.2} roughness={0.9} />
      </mesh>
      <InstancedCells cells={cells} size={1} emissive={quality === 'low' ? 0.45 : 0.6} />

      {/* the part still in play, bracketed */}
      {view.found === null ? (
        <group>
          <GlowLine points={[[loPos[0] - BOOK_W, loPos[1] - 0.02, 0.14], [loPos[0] - BOOK_W, loPos[1] + 0.3, 0.14]]} color={COLORS.cyan} width={2.5} intensity={0.9} />
          <GlowLine points={[[hiPos[0] + BOOK_W, hiPos[1] - 0.02, 0.14], [hiPos[0] + BOOK_W, hiPos[1] + 0.3, 0.14]]} color={COLORS.cyan} width={2.5} intensity={0.9} />
        </group>
      ) : null}
      {midPos ? (
        <group>
          <DownArrow at={[midPos[0], midPos[1] + 0.3, 0.1]} color={COLORS.gold} height={0.7} />
          <Label position={[midPos[0], midPos[1] + 1.25, 0.1]} tone="gold" size="md">
            中间：第 {view.mid! + 1} 本 <span className="mono">{SHELF[view.mid!]}</span>
          </Label>
          <PulseRing position={[midPos[0], midPos[1] + 0.12, 0.15]} color={COLORS.gold} radius={0.35} trigger={state.picks.length} />
        </group>
      ) : null}
      {foundPos ? (
        <group>
          <DownArrow at={[foundPos[0], foundPos[1] + 0.3, 0.1]} color={COLORS.green} height={0.7} />
          <Label position={[foundPos[0], foundPos[1] + 1.25, 0.1]} tone="green" size="md">
            找到：第 {view.found! + 1} 本，比较了 {state.picks.length} 次
          </Label>
          <PulseRing position={[foundPos[0], foundPos[1] + 0.12, 0.15]} color={COLORS.green} radius={0.8} trigger={state.picks.length} />
        </group>
      ) : null}

      {/* where earlier probes landed */}
      {view.past.map((k, n) => {
        const p = bookPosition(k);
        // Keep the gold / green caption readable: skip numbers that would sit underneath it.
        const anchor = midPos ?? foundPos;
        if (anchor && Math.abs(p[0] - anchor[0]) < 2.2 && p[1] > anchor[1] + 0.4 && p[1] < anchor[1] + 1.7) return null;
        return (
          <Label key={n} position={[p[0], p[1] - 0.06, 0.2]} size="sm" tone="cyan">
            {n + 1}
          </Label>
        );
      })}

      <Magnifier view={view} quality={quality} />

      <Label position={[0, TOP_Y + 0.62, 0]} size="lg" tone="default">
        要找的学号 <span className="mono">{TARGET}</span>　剩下 {remaining.toLocaleString('en-US')} 本
      </Label>

      {racing ? (
        <group>
          <SweepOverlay upTo={scanned} />
          <mesh position={[scanPos[0], scanPos[1] + 0.15, 0.16]}>
            <boxGeometry args={[0.05, 0.42, 0.05]} />
            <meshBasicMaterial color={COLORS.coral} toneMapped={false} />
          </mesh>
          <Label position={[X0 + wallW + 0.3, TOP_Y - ROWS * ROW_H * 0.5, 0]} tone="coral" size="md">
            顺序查找：已看 {scanned.toLocaleString('en-US')} 条，约 {((scanned * MS_PER_COMPARE) / 1000).toFixed(0)} 秒
          </Label>
        </group>
      ) : null}
    </group>
  );
}
