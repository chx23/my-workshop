import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { parentIndex } from '../engine/tree.ts';
import { SLOT_COUNT, TARGET_SLOTS, traversalOpen, treeEvents, type TreeAction, type TreeState } from '../levels/treeRuntime.ts';

/*
 * The tree hangs in the air in the shape its array indices give it (cell i at depth
 * ⌊log₂ i⌋); below it lies the array, 15 cells in a row. Every node the player has placed
 * drops a thread from the tree to its cell, so a correct layout reads as threads falling
 * level by level, left to right. Traversal replays light the nodes in visiting order.
 */

const W = 9.6;
const TOP = 5.4;
const DY = 1.05;
const SLOT_X = 0.66;
const ARR_Z = 0.4;
const ARR_Y = 1.15;

export function nodePos(i: number): V3 {
  const d = Math.floor(Math.log2(i));
  const k = i - 2 ** d;
  return [((k + 0.5) / 2 ** d - 0.5) * W, TOP - d * DY, 0];
}
export const slotPos = (i: number): V3 => [(i - (SLOT_COUNT + 1) / 2) * SLOT_X, ARR_Y, ARR_Z];

export function TreeScene({ state, dispatch, autoPlaying, grade }: LevelViewProps<TreeState, TreeAction>) {
  const nodes = TARGET_SLOTS.map((l, i) => ({ l, i })).filter((n) => n.i > 0 && n.l !== null) as { l: string; i: number }[];
  const where = new Map(state.slots.map((l, i) => [l, i] as const).filter(([l]) => l !== null));
  const open = traversalOpen(state);
  const events = treeEvents(state.order);
  const cursor = open ? state.cursor : 0;
  const seen = new Set(events.slice(0, cursor).flatMap((e) => (e.kind === 'tvisit' ? [e.index] : [])));
  const now = cursor > 0 && events[cursor - 1].kind === 'tvisit' ? (events[cursor - 1] as { index: number }).index : null;
  const focus = grade && !grade.passed ? (grade.focus as { kind?: string; wrong?: number[] } | undefined) : undefined;
  const wrong = new Set(focus?.kind === 'slots' ? focus.wrong ?? [] : []);
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      {nodes.map(({ i }) => (i > 1 ? <GlowLine key={`e${i}`} points={[nodePos(parentIndex(i)), nodePos(i)]} color={COLORS.ink3} width={1.5} intensity={0.3} /> : null))}
      {nodes.map(({ l, i }) => {
        const sel = state.selected === l;
        const color = now === i ? COLORS.gold : seen.has(i) ? COLORS.green : sel ? COLORS.cyan : where.has(l) ? COLORS.world.algo : COLORS.ink3;
        return (
          <group key={l}>
            <ChipBlock
              position={nodePos(i)}
              size={[0.62, 0.5, 0.5]}
              color={color}
              glow={now === i || sel ? 1 : seen.has(i) ? 0.6 : 0.3}
              onClick={autoPlaying ? undefined : (e) => (e.stopPropagation(), dispatch({ type: 'select', label: l }))}
            />
            <Label position={[nodePos(i)[0], nodePos(i)[1], 0.32]} size="md" tone={sel ? 'cyan' : now === i ? 'gold' : 'default'}>
              {l}
            </Label>
            {where.has(l) ? (
              <GlowLine points={[[nodePos(i)[0], nodePos(i)[1] - 0.25, 0], [slotPos(where.get(l)!)[0], slotPos(where.get(l)!)[1] + 0.25, ARR_Z]]} color={wrong.has(where.get(l)!) ? COLORS.coral : COLORS.cyan} width={1.2} intensity={0.5} opacity={0.55} dashed />
            ) : null}
          </group>
        );
      })}
      {now !== null ? <PulseRing position={[nodePos(now)[0], nodePos(now)[1] - 0.3, 0]} color={COLORS.gold} radius={0.6} trigger={cursor} /> : null}
      <ChipBlock position={[0, ARR_Y - 0.21, ARR_Z]} size={[SLOT_COUNT * SLOT_X + 0.4, 0.08, 0.8]} color={COLORS.world.algo} glow={0.12} />
      {Array.from({ length: SLOT_COUNT }, (_, k) => {
        const i = k + 1;
        const l = state.slots[i];
        const bad = wrong.has(i);
        return (
          <group key={i}>
            <ChipBlock
              position={slotPos(i)}
              size={[0.54, l ? 0.4 : 0.14, 0.54]}
              color={bad ? COLORS.coral : l ? COLORS.world.algo : COLORS.bit0}
              glow={l ? 0.5 : 0.05}
              onClick={autoPlaying ? undefined : (e) => (e.stopPropagation(), dispatch(state.selected ? { type: 'place', index: i } : { type: 'clear', index: i }))}
            />
            {l ? (
              <Label position={[slotPos(i)[0], ARR_Y + 0.47, ARR_Z]} size="sm" tone={bad ? 'coral' : 'default'}>
                {l}
              </Label>
            ) : null}
            <Label position={[slotPos(i)[0], ARR_Y - 0.45, ARR_Z + 0.3]} size="sm" tone="dim">
              {i}
            </Label>
          </group>
        );
      })}
      <Label position={[0, TOP + 0.75, 0]} size="lg">
        {state.selected ? `把 ${state.selected} 放进哪一格？点下面的格子` : '点树上的节点，再点它该去的格子'}
      </Label>
    </group>
  );
}
