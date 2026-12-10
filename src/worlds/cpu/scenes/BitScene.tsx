import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, lerpColor, type V3 } from '../../../platform/three/primitives.tsx';
import { hex2 } from '../engine/v8.ts';
import { BIT_PUZZLES, runChoice, type V03Action, type V03State } from '../levels/v03Runtime.ts';
import { DelayedPacket } from './V8Scene.tsx';

/* Four upright rows of 8 bit-blocks: input R1, mask R2 (or the rotation), result R3, and the goal. */

const DX = 0.78;
const X0 = -3.5 * DX;
const ROW_Y = { x: 4.3, mask: 3.1, out: 1.55, goal: 0.45 } as const;
const CPU = COLORS.world.cpu;

const colX = (col: number) => X0 + col * DX; // col 0 = bit 7 (left)

function BitRow({ value, y, tone, mismatch, ghost }: { value: number; y: number; tone: string; mismatch?: number; ghost?: boolean }) {
  return (
    <group>
      {Array.from({ length: 8 }, (_, col) => {
        const bit = 7 - col;
        const on = ((value >> bit) & 1) === 1;
        const bad = mismatch !== undefined && ((mismatch >> bit) & 1) === 1;
        return (
          <ChipBlock
            key={col}
            position={[colX(col), y, 0]}
            size={[0.62, 0.62, ghost ? 0.12 : 0.4]}
            color={bad ? COLORS.coral : on ? tone : COLORS.bit0}
            glow={bad ? 0.9 : on ? (ghost ? 0.35 : 0.85) : 0.05}
            opacity={ghost ? 0.55 : 1}
          />
        );
      })}
    </group>
  );
}

export function BitScene({ state, quality }: LevelViewProps<V03State, V03Action>) {
  const p = BIT_PUZZLES[state.selected];
  const c = state.choices[state.selected];
  const x = p.samples[state.sample] ?? p.samples[0];
  const out = runChoice(c, x);
  const goal = p.target(x);
  const diff = out ^ goal;
  const left = X0 - 1.1;
  const right = X0 + 7 * DX + 0.85;
  const opText = c.op === 'ROT' ? `循环右移 ${c.rot} 位` : c.op;
  // One packet per bit: where each input bit lands in the result.
  const packets: { from: V3; to: V3; on: boolean }[] = Array.from({ length: 8 }, (_, col) => {
    const toCol = c.op === 'ROT' ? (col + c.rot) % 8 : col;
    return { from: [colX(col), ROW_Y.x - 0.35, 0.3], to: [colX(toCol), ROW_Y.out + 0.35, 0.3], on: ((x >> (7 - col)) & 1) === 1 };
  });
  return (
    <group>
      <DieFloor size={30} color={CPU} />
      <ChipBlock position={[0, 2.4, -0.45]} size={[8 * DX + 2.9, 5.3, 0.12]} color={COLORS.oxide} glow={0.05} />
      <BitRow value={x} y={ROW_Y.x} tone={COLORS.cyan} />
      {c.op === 'ROT' ? null : <BitRow value={c.mask} y={ROW_Y.mask} tone={COLORS.violet} />}
      <BitRow value={out} y={ROW_Y.out} tone={COLORS.gold} mismatch={diff} />
      <BitRow value={goal} y={ROW_Y.goal} tone={COLORS.green} ghost />

      <Label position={[left, ROW_Y.x, 0]} tone="cyan" size="sm">R1 输入</Label>
      <Label position={[left, ROW_Y.mask, 0]} tone="violet" size="sm">{c.op === 'ROT' ? '' : 'R2 掩码'}</Label>
      <Label position={[left, ROW_Y.out, 0]} tone="gold" size="sm">R3 结果</Label>
      <Label position={[left, ROW_Y.goal, 0]} tone="green" size="sm">目标</Label>
      <Label position={[right, ROW_Y.x, 0]} size="sm">{hex2(x)}</Label>
      {c.op === 'ROT' ? null : <Label position={[right, ROW_Y.mask, 0]} size="sm">{hex2(c.mask)}</Label>}
      <Label position={[right, ROW_Y.out, 0]} tone={diff ? 'coral' : 'green'} size="sm">{hex2(out)}</Label>
      <Label position={[right, ROW_Y.goal, 0]} tone="dim" size="sm">{hex2(goal)}</Label>
      <Label position={[0, (ROW_Y.mask + ROW_Y.out) / 2 - 0.05, 0.4]} tone="accent" size="md">{opText}</Label>
      {Array.from({ length: 8 }, (_, col) => (
        <Label key={col} position={[colX(col), ROW_Y.x + 0.62, 0]} tone="dim" size="sm">
          {7 - col}
        </Label>
      ))}

      {quality === 'high' || c.op === 'ROT'
        ? packets.map((pk, i) => <DelayedPacket key={i} from={pk.from} to={pk.to} trigger={state.tick} delay={i * 0.04} duration={0.7} color={pk.on ? COLORS.gold : COLORS.ink3} arc={c.op === 'ROT' ? 0.6 : 0.2} />)
        : null}
    </group>
  );
}
