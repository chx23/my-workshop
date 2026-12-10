import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, lerpColor, type V3 } from '../../../platform/three/primitives.tsx';
import { addressOf } from '../engine/arrays.ts';
import { BASE, COLS, ROWS, specOf, unfoldEvents, unfoldUnlocked, type ArrayAction, type ArrayState } from '../levels/arrayRuntime.ts';
import { Glide } from './common.tsx';

/*
 * The array stands up as a 4 × 5 board; memory is one long strip of cells on the floor in
 * front of it. As the replay advances, entries peel off the board in memory order — a whole
 * row at a time for row major, a whole column for column major — and drop into consecutive
 * addresses. Rows (or columns) keep their colour, so the bands in memory show the order.
 */

const CX = 0.82;
const CY = 0.72;
const BOARD_Y = 2.5;
const MEM_X = 0.52;
const MEM_Y = 1.0;
const MEM_Z = 0.5;

const boardPos = (i: number, j: number): V3 => [(j - 1 - (COLS - 1) / 2) * CX, BOARD_Y + (ROWS - i) * CY, 0];
const memPos = (offset: number): V3 => [(offset - (ROWS * COLS - 1) / 2) * MEM_X, MEM_Y + 0.2, MEM_Z];
const BAND = [COLORS.cyan, COLORS.gold, COLORS.green, COLORS.world.algo, COLORS.coral];

export function ArrayScene({ state, dispatch, autoPlaying }: LevelViewProps<ArrayState, ArrayAction>) {
  const spec = specOf(state.order);
  const unlocked = unfoldUnlocked(state);
  const cursor = unlocked ? state.cursor : 0;
  const events = unfoldEvents(state.order);
  const placed = new Set(events.slice(0, cursor).map((e) => (e.kind === 'place' ? `${e.i},${e.j}` : '')));
  const entries = [];
  for (let i = 1; i <= ROWS; i += 1) for (let j = 1; j <= COLS; j += 1) entries.push({ i, j });
  const picked = state.picked;
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <ChipBlock position={[0, BOARD_Y + ((ROWS - 1) * CY) / 2, -0.3]} size={[COLS * CX + 0.3, ROWS * CY + 0.3, 0.1]} color={COLORS.oxide2} />
      <ChipBlock position={[0, MEM_Y - 0.05, MEM_Z]} size={[ROWS * COLS * MEM_X + 0.3, 0.1, 0.7]} color={COLORS.world.algo} glow={0.15} />
      {Array.from({ length: ROWS * COLS }, (_, k) => (
        <ChipBlock key={`slot-${k}`} position={[memPos(k)[0], MEM_Y + 0.03, MEM_Z]} size={[0.42, 0.06, 0.42]} color={COLORS.bit0} />
      ))}
      {entries.map(({ i, j }) => {
        const down = placed.has(`${i},${j}`);
        const offset = addressOf(spec, i, j) - BASE;
        const band = BAND[(state.order === 'row' ? i - 1 : j - 1) % BAND.length];
        const isPicked = picked?.i === i && picked?.j === j;
        const color = isPicked ? COLORS.gold : lerpColor(band, COLORS.ink3, down ? 0.1 : 0.45);
        return (
          <Glide key={`${i},${j}`} to={down ? memPos(offset) : boardPos(i, j)} speed={6}>
            <ChipBlock
              position={[0, 0, 0]}
              size={down ? [0.44, 0.34, 0.44] : [0.7, 0.6, 0.22]}
              color={color}
              glow={isPicked ? 1 : down ? 0.5 : 0.2}
              onClick={autoPlaying ? undefined : (e) => (e.stopPropagation(), dispatch({ type: 'pick', i, j }))}
            />
            <Label position={[0, down ? 0.33 : 0, down ? 0 : 0.16]} size="sm" tone={isPicked ? 'gold' : 'default'}>
              <span className="mono">
                {i},{j}
              </span>
            </Label>
          </Glide>
        );
      })}
      {[0, 5, 10, 15, 19].map((k) => (
        <Label key={k} position={[memPos(k)[0], MEM_Y - 0.35, MEM_Z + 0.3]} size="sm" tone="dim">
          <span className="mono">{BASE + k}</span>
        </Label>
      ))}
      {picked ? (
        <Label position={[memPos(addressOf(spec, picked.i, picked.j) - BASE)[0], MEM_Y + 0.85, MEM_Z + 0.3]} size="md" tone="gold">
          {unlocked ? `A[${picked.i},${picked.j}] → ${addressOf(spec, picked.i, picked.j)}` : `A[${picked.i},${picked.j}] → ?`}
        </Label>
      ) : null}
      <Label position={[0, BOARD_Y + ROWS * CY + 0.25, 0]} size="lg">
        {state.order === 'row' ? '行优先：一行一行地排进内存' : '列优先：一列一列地排进内存'}
      </Label>
      {!unlocked ? (
        <Label position={[0, MEM_Y + 0.6, MEM_Z + 0.4]} size="md">
          先预测{state.order === 'row' ? '行' : '列'}优先的地址，再看数组展开
        </Label>
      ) : null}
    </group>
  );
}
