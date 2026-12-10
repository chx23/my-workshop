import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, Label, PulseRing } from '../../../platform/three/primitives.tsx';
import { ALGO_NAME, arrayAt, runOf, type SandboxAction, type SandboxState } from '../levels/sandboxRuntime.ts';
import { DownArrow } from './common.tsx';

/*
 * Each number is a bar whose height is its value. Searches dim everything outside the part
 * still in play and mark the probed entry; insertion sort shows the two bars being compared
 * and lets bars swap places as the replay advances.
 */

const DX = 0.62;
const SCALE = 2.8;

export function SandboxScene({ state }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = runOf(state);
  const cursor = Math.min(state.cursor, run.events.length);
  const ev = cursor > 0 ? run.events[cursor - 1] : null;
  const a = arrayAt(state, run.events, cursor);
  const max = Math.max(1, ...a);
  const x = (i: number) => (i - (a.length - 1) / 2) * DX;
  const live = (i: number) => (ev?.kind === 'probe' ? i >= ev.lo && i <= ev.hi : true);
  const hot = new Set<number>(ev?.kind === 'probe' || ev?.kind === 'found' ? [ev.index] : ev?.kind === 'compare' ? [ev.j - 1, ev.j] : ev?.kind === 'swap' ? [ev.i, ev.j] : []);
  const sortedUpTo = ev?.kind === 'pass' ? ev.pass : -1;
  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      <ChipBlock position={[0, 0.03, 0]} size={[Math.max(1, a.length) * DX + 0.4, 0.06, 0.9]} color={COLORS.oxide2} />
      {a.map((v, i) => {
        const h = 0.2 + (v / max) * SCALE;
        const found = ev?.kind === 'found' && ev.index === i;
        const color = found ? COLORS.green : hot.has(i) ? COLORS.gold : i <= sortedUpTo ? COLORS.cyan : live(i) ? COLORS.world.algo : COLORS.ink3;
        return (
          <group key={i}>
            <ChipBlock position={[x(i), 0.06 + h / 2, 0]} size={[0.48, h, 0.48]} color={color} glow={hot.has(i) || found ? 0.9 : live(i) ? 0.35 : 0.05} opacity={live(i) ? 1 : 0.45} />
            <Label position={[x(i), 0.2 + h, 0]} size="sm" tone={hot.has(i) ? 'gold' : live(i) ? 'default' : 'dim'}>
              <span className="mono">{v}</span>
            </Label>
          </group>
        );
      })}
      {ev?.kind === 'probe' ? <DownArrow at={[x(ev.index), 0.3 + (a[ev.index] / max) * SCALE + 0.6, 0]} color={COLORS.gold} height={0.7} /> : null}
      {ev?.kind === 'found' ? <PulseRing position={[x(ev.index), 0.05, 0]} color={COLORS.green} radius={0.5} trigger={cursor} /> : null}
      <Label position={[0, SCALE + 1.4, 0]} size="lg">
        {ALGO_NAME[state.algo]}：{a.length ? (ev ? ev.note : '点「播放」开始回放') : '先在下面输入几个数'}
      </Label>
    </group>
  );
}
