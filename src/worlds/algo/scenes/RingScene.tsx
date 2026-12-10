import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { playerQueue, playerStack, queueOpen, stackOpen, STACK_CAPACITY, type QueueLevelAction, type QueueLevelState } from '../levels/queueRuntime.ts';
import { DownArrow, Glide } from './common.tsx';

/*
 * The circular queue as a ring of 12 cells on the floor: the last cell sits next to the
 * first, so the head (green) and tail (gold) pointers simply keep walking round. Beside it a
 * stack of four cells: pushes land on top, pops lift the top one off onto the output tray.
 */

const R = 2.5;
const RING: V3 = [-1.6, 0, 0];
const N = 12;
export function ringPos(k: number, lift = 0, radius = R): V3 {
  // Cell 0 at the back, numbers increasing clockwise when seen from above.
  const a = -Math.PI / 2 + (k / N) * Math.PI * 2;
  return [RING[0] + Math.cos(a) * radius, lift, RING[2] + Math.sin(a) * radius];
}
const STACK_X = 3.6;
const slotY = (k: number) => 0.3 + k * 0.55;

export function RingScene({ state }: LevelViewProps<QueueLevelState, QueueLevelAction>) {
  const qt = playerQueue(state);
  const q = qt.result;
  const last = qt.events[qt.events.length - 1];
  const st = playerStack(state);
  const s = st.result;
  const lastS = st.events[st.events.length - 1];
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <mesh position={[RING[0], 0.02, RING[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[R - 0.55, R + 0.55, 64]} />
        <meshStandardMaterial color={COLORS.oxide2} metalness={0.4} roughness={0.6} />
      </mesh>
      {q.cells.map((v, k) => {
        const p = ringPos(k, 0.22);
        const isHead = k === q.head && q.count > 0;
        return (
          <group key={k}>
            <ChipBlock position={p} size={[0.78, 0.36, 0.78]} color={v ? (isHead ? COLORS.green : COLORS.world.algo) : COLORS.bit0} glow={v ? 0.45 : 0.05} />
            {v ? (
              <Label position={[p[0], 0.62, p[2]]} size="md" tone={isHead ? 'green' : 'default'}>
                <span className="mono">{v}</span>
              </Label>
            ) : null}
            <Label position={ringPos(k, 0.05, R * 1.38)} size="sm" tone="dim">
              {k}
            </Label>
          </group>
        );
      })}
      <Glide to={ringPos(q.head, 0.5)}>
        <DownArrow at={[0, 0, 0]} color={COLORS.green} height={0.9} />
        <Label position={[0, 1.35, 0]} size="sm" tone="green">
          头 {q.head}
        </Label>
      </Glide>
      <Glide to={ringPos(q.tail, 0.5)}>
        <DownArrow at={[0, 0, 0]} color={COLORS.gold} height={0.9} />
        <Label position={[0, 1.35, 0]} size="sm" tone="gold">
          尾 {q.tail}
        </Label>
      </Glide>
      {last && last.kind !== 'push' && last.kind !== 'pop' && 'slot' in last && last.slot >= 0 ? <PulseRing position={ringPos(last.slot, 0.05)} color={last.kind === 'enqueue' ? COLORS.gold : COLORS.green} radius={0.6} trigger={state.qOps.length} /> : null}
      <Label position={[RING[0], 0.4, RING[2]]} size="md" tone={queueOpen(state) ? 'default' : 'dim'}>
        {queueOpen(state) ? `队列里 ${q.count} 个：${q.count ? '从头读起' : '空'}` : '先预测头尾指针'}
      </Label>

      {/* stack */}
      <ChipBlock position={[STACK_X, 0.03, 0]} size={[1.3, 0.06, 1.3]} color={COLORS.world.algo} glow={0.15} />
      {Array.from({ length: STACK_CAPACITY }, (_, k) => {
        const v = s.state.cells[k];
        const top = k === s.state.top - 1;
        return (
          <group key={k}>
            <ChipBlock position={[STACK_X, slotY(k), 0]} size={[1.0, 0.46, 1.0]} color={v ? (top ? COLORS.gold : COLORS.world.algo) : COLORS.bit0} glow={v ? (top ? 0.8 : 0.35) : 0.03} opacity={v ? 1 : 0.4} />
            {v ? (
              <Label position={[STACK_X, slotY(k), 0.6]} size="md" tone={top ? 'gold' : 'default'}>
                <span className="mono">{v}</span>
              </Label>
            ) : null}
          </group>
        );
      })}
      <Label position={[STACK_X, slotY(STACK_CAPACITY) + 0.2, 0]} size="md" tone={stackOpen(state) ? 'default' : 'dim'}>
        栈：后进先出
      </Label>
      {s.popped.map((v, k) => (
        <group key={k}>
          <ChipBlock position={[STACK_X + 1.3 + k * 0.62, 0.2, 1.6]} size={[0.5, 0.3, 0.5]} color={COLORS.cyan} glow={k === s.popped.length - 1 ? 0.9 : 0.3} />
          <Label position={[STACK_X + 1.3 + k * 0.62, 0.55, 1.6]} size="sm" tone="cyan">
            <span className="mono">{v}</span>
          </Label>
        </group>
      ))}
      {s.popped.length ? (
        <Label position={[STACK_X + 0.5, 0.2, 1.6]} size="sm" tone="dim">
          弹出
        </Label>
      ) : null}
      {lastS?.kind === 'pop' && lastS.ok ? <PulseRing position={[STACK_X, slotY(lastS.slot), 0]} color={COLORS.cyan} radius={0.8} trigger={state.sOps.length} /> : null}
    </group>
  );
}
