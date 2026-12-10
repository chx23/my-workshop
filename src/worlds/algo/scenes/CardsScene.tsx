import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, PulseRing } from '../../../platform/three/primitives.tsx';
import { passBlocked, sortFinished, SORT_DATA, type SortAction, type SortState } from '../levels/sortRuntime.ts';
import { Glide } from './common.tsx';

/*
 * Insertion sort as a hand of cards standing in a row. The sorted prefix glows blue; the
 * card of the current pass is lifted out and floats in front, waiting to be dropped into one
 * of the glowing gaps. Cards glide to their new places, so the "shift right" is visible.
 */

const DX = 0.95;
const MAXV = Math.max(...SORT_DATA);
const x0 = -((SORT_DATA.length - 1) * DX) / 2;
const hOf = (v: number) => 0.5 + (v / MAXV) * 2.4;

export function CardsScene({ state, dispatch, autoPlaying, quality }: LevelViewProps<SortState, SortAction>) {
  const done = sortFinished(state);
  const p = state.pass;
  const picked = done ? null : state.array[p];
  const blocked = passBlocked(state);
  // While a card is lifted, the prefix stays where it is and the gaps open between them.
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <ChipBlock position={[0, 0.04, 0]} size={[SORT_DATA.length * DX + 0.6, 0.08, 1.1]} color={COLORS.world.algo} glow={0.12} />
      {state.array.map((v, k) => {
        const lifted = k === p && !done;
        const sorted = done || k < p;
        const h = hOf(v);
        const pos: [number, number, number] = lifted ? [x0 + k * DX, 1.6 + h / 2, 1.6] : [x0 + k * DX, 0.08 + h / 2, 0];
        const color = done ? COLORS.green : lifted ? COLORS.gold : sorted ? COLORS.world.algo : COLORS.ink3;
        return (
          <Glide key={v} to={pos} speed={6}>
            <ChipBlock position={[0, 0, 0]} size={[0.7, h, 0.36]} color={color} glow={lifted ? 0.9 : sorted ? 0.45 : 0.1} />
            <Label position={[0, h / 2 + 0.25, 0]} size="md" tone={lifted ? 'gold' : sorted ? 'default' : 'dim'}>
              <span className="mono">{v}</span>
            </Label>
          </Glide>
        );
      })}
      {!done && !blocked
        ? Array.from({ length: p + 1 }, (_, at) => {
            const x = x0 + (at - 0.5) * DX;
            const wrong = state.wrong === at;
            return (
              <ChipBlock
                key={`gap-${at}`}
                position={[x, 0.12, 0.75]}
                size={[0.2, 0.08, 0.5]}
                color={wrong ? COLORS.coral : COLORS.cyan}
                glow={wrong ? 1 : 0.6}
                onClick={autoPlaying ? undefined : (e) => (e.stopPropagation(), dispatch({ type: 'insert', at }))}
              />
            );
          })
        : null}
      {state.wrong !== null && !done ? <PulseRing position={[x0 + (state.wrong - 0.5) * DX, 0.1, 0.75]} color={COLORS.coral} radius={0.5} trigger={state.mistakes} /> : null}
      <Label position={[0, 4.6, 0]} size="lg" tone={done ? 'green' : 'default'}>
        {done ? '排好了：每一趟都把一张牌插进左边的有序部分' : blocked ? `做第 ${p} 趟之前，先预测它之后的样子` : `第 ${p} 趟：${picked} 该插到哪个缝里？`}
      </Label>
      {done ? <PulseRing position={[0, 0.1, 0]} color={COLORS.green} radius={quality === 'low' ? 3 : 4} trigger={state.pass} /> : null}
      <Label position={[x0 + (p - 0.5) * DX, -0.2, 0.9]} size="sm" tone="dim">
        {done ? '' : `左边 ${p} 张已有序`}
      </Label>
    </group>
  );
}
