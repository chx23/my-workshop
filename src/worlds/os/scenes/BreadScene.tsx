import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { allDone, isBlocked, replay } from '../engine/interleave.ts';
import { breadSystem, type BreadPlan } from '../engine/programs.ts';
import { exploreFor, planVerdict, type O05Action, type O05State } from '../levels/O05.runtime.ts';
import { Glide } from './common.tsx';

/*
 * Two roommates' plans as twin tracks of stations, one station per atomic step. Each roommate's
 * token sits at the step it will run next. Between them stands the fridge with its loaves and
 * notes; along the front, a ribbon of cubes records the interleaving step by step.
 */

const TRACK_X = [-3.6, 3.6];
const Z0 = -2.8;
const DZ = 1.05;
const WHO_COLOR = [COLORS.gold, COLORS.cyan];
const RIBBON_Z = 3.3;

function stationPos(p: number, k: number): V3 {
  return [TRACK_X[p], 0.15, Z0 + k * DZ];
}

export function BreadScene({ state }: LevelViewProps<O05State, O05Action>) {
  const plan: BreadPlan = state.round === 1 && state.plan !== null ? state.plan : 1;
  const sys = breadSystem(plan);
  const verdict = state.round === 1 && state.plan !== null ? planVerdict(state.plan) : null;
  const schedule = state.round === 0 ? state.schedule : verdict ? (verdict.bad?.schedule ?? exploreFor(plan).outcomes[0].schedule) : [];
  const run = replay(sys, schedule);
  const s = run.final;
  const done = allDone(sys, s);
  const bread = s.vars.bread;
  const breadTone = done ? (bread === 1 ? 'green' : 'coral') : bread > 1 ? 'coral' : 'default';
  const notes = [
    { v: 'note', color: COLORS.ink, label: '便签' },
    { v: 'note1', color: COLORS.gold, label: '便签1' },
    { v: 'note2', color: COLORS.cyan, label: '便签2' },
    { v: 'lock', color: COLORS.coral, label: '锁' },
  ].filter((n) => (s.vars[n.v] ?? 0) !== 0);

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {sys.programs.map((prog, p) => (
        <group key={p}>
          <Label position={[TRACK_X[p], 0.2, Z0 - 1.05]} tone={p === 0 ? 'gold' : 'cyan'}>
            {p === 0 ? '室友 A' : '室友 B'}
          </Label>
          <GlowLine points={[stationPos(p, 0), stationPos(p, prog.code.length)]} color={WHO_COLOR[p]} width={1.5} intensity={0.3} />
          {prog.code.map((ins, k) => {
            const here = s.pcs[p] === k;
            return (
              <group key={k}>
                <ChipBlock position={stationPos(p, k)} size={[2.6, 0.3, 0.72]} color={WHO_COLOR[p]} glow={here ? 0.7 : 0.08} />
                <Label position={[TRACK_X[p] + (p === 0 ? -0.15 : 0.15), 0.42, Z0 + k * DZ]} size="sm" tone={here ? (isBlocked(sys, s, p) ? 'coral' : p === 0 ? 'gold' : 'cyan') : 'dim'}>
                  <span className="mono">{ins.text}</span>
                </Label>
              </group>
            );
          })}
          <Glide position={[TRACK_X[p] + (p === 0 ? 1.65 : -1.65), 0.45, Z0 + Math.min(s.pcs[p], prog.code.length) * DZ]}>
            <mesh>
              <sphereGeometry args={[0.28, 24, 24]} />
              <meshStandardMaterial color={COLORS.oxide2} emissive={WHO_COLOR[p]} emissiveIntensity={1.4} />
            </mesh>
          </Glide>
          <Label position={[TRACK_X[p], 0.2, Z0 + prog.code.length * DZ]} size="sm" tone={s.pcs[p] >= prog.code.length ? 'green' : 'dim'}>
            {s.pcs[p] >= prog.code.length ? '做完了' : '终点'}
          </Label>
        </group>
      ))}

      {/* fridge */}
      <ChipBlock position={[0, 1.25, -1.4]} size={[1.7, 2.5, 1.2]} color={COLORS.ink2} glow={0.15} />
      {Array.from({ length: bread }, (_, i) => (
        <ChipBlock key={i} position={[0, 0.55 + i * 0.5, -0.72]} size={[1, 0.36, 0.3]} color={i >= 1 ? COLORS.coral : COLORS.gold} glow={0.9} />
      ))}
      {notes.map((n, i) => (
        <mesh key={n.v} position={[-0.45 + i * 0.45, 2.15, -0.78]}>
          <planeGeometry args={[0.36, 0.36]} />
          <meshBasicMaterial color={n.color} />
        </mesh>
      ))}
      <Label position={[0, 3.0, -1.4]} tone={breadTone} size="lg">
        冰箱：面包 {bread} 份
      </Label>
      {notes.length ? (
        <Label position={[0, 2.6, -0.5]} size="sm" tone="dim">
          {notes.map((n) => n.label).join('、')}
        </Label>
      ) : null}
      {done ? <PulseRing position={[0, 0.05, -1.4]} color={bread === 1 ? COLORS.green : COLORS.coral} radius={1.6} trigger={`${plan}-${schedule.length}-${bread}`} /> : null}

      {/* interleaving ribbon */}
      <Label position={[-4.9, 0.2, RIBBON_Z]} size="sm" tone="dim">
        交错顺序
      </Label>
      {schedule.map((p, k) => (
        <ChipBlock key={k} position={[-3.9 + k * 0.42, 0.12, RIBBON_Z]} size={[0.34, 0.24, 0.5]} color={WHO_COLOR[p]} glow={k === schedule.length - 1 ? 1 : 0.4} />
      ))}
      {verdict ? (
        <Label position={[0, 3.6, -1.4]} tone={verdict.ok ? 'green' : 'coral'}>
          {verdict.ok ? `穷举 ${verdict.states} 个状态：每种交错都正好一份` : `引擎找到的反例：最后有 ${verdict.bad?.bread} 份面包`}
        </Label>
      ) : null}
    </group>
  );
}
