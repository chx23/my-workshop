import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { sfx } from '../../../platform/audio/sfx.ts';
import { usePatchCable } from '../../../platform/three/useBenchDrag.ts';
import { canStep, isBlocked, replay, type ExecState, type System } from '../engine/interleave.ts';
import { pcSystem } from '../engine/programs.ts';
import { BUFFER, bufferSlots, cfgKey, SEM_FIELDS, SEM_MAX, SYS0, verdictOf, type O06Action, type O06State } from '../levels/O06.runtime.ts';
import { Arc } from './common.tsx';

/*
 * A ring buffer lies on the floor between the producer (left) and the consumer (right). Behind it
 * stand three semaphore columns whose lit lamps are the current values of empty, full and mutex.
 * A process stopped by P glows coral in place; in round 1 the stage replays the run the engine
 * found for the configuration that was last checked.
 */

const RING: V3 = [0, 0, -0.6];
const R_IN = 1.25;
const R_OUT = 2.25;
const SIDE_X = 5.2;
const LAMP_Z = -4.4;
const LAMP_X = [-2.6, 0, 2.6];
const LAMP_COLOR = [COLORS.cyan, COLORS.gold, COLORS.coral];

function slotCenter(k: number): V3 {
  const a = ((k + 0.5) / BUFFER) * Math.PI * 2;
  const r = (R_IN + R_OUT) / 2;
  return [RING[0] + r * Math.sin(a), 0.32, RING[2] - r * Math.cos(a)];
}

function view(state: O06State): { sys: System; s: ExecState; note: string | null; tone: 'green' | 'coral' } {
  if (state.round === 0) return { sys: SYS0, s: replay(SYS0, state.schedule).final, note: null, tone: 'green' };
  const sys = pcSystem(state.cfg);
  if (state.checked !== cfgKey(state.cfg)) return { sys, s: replay(sys, []).final, note: '还没检查这组配置', tone: 'coral' };
  const v = verdictOf(state.cfg);
  return { sys, s: replay(sys, v.witness).final, note: v.ok ? '所有交错都正常' : v.reason, tone: v.ok ? 'green' : 'coral' };
}

export function RingBufferScene({ state, dispatch, autoPlaying, phase }: LevelViewProps<O06State, O06Action>) {
  const { sys, s, note, tone } = view(state);
  const count = s.vars.count;
  const { first, next, occupied } = bufferSlots(sys,s);
  const active = !autoPlaying && phase === 'play';
  const manual = active && state.round === 0;
  const { plug, wire } = usePatchCable<{ point: V3 }>(manual);
  const shared = next === first && canStep(sys, s, 0) && canStep(sys, s, 1);
  const marker = (proc:number): V3 => {
    const slot = proc === 0 ? next : first;
    const [x, , z] = slotCenter(slot);
    return [x + (shared ? (proc ? 0.34 : -0.34) : 0), occupied.has(slot) ? 0.64 : 0.4, z];
  };
  const step = (proc:number) => {
    if (!manual || !canStep(sys,s,proc)) return;
    dispatch({type:'step',proc});
    sfx('relay');
  };
  const change = (field: typeof SEM_FIELDS[number], value: number) => {
    sfx('tick');
    dispatch({type:'setSem',field,value});
  };
  const sides = [0, 1].map((p) => {
    const done = s.pcs[p] >= sys.programs[p].code.length;
    const blocked = isBlocked(sys, s, p);
    return { done, blocked, text: done ? '做完了' : sys.programs[p].code[s.pcs[p]].text };
  });

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      <group position={RING} rotation={[-Math.PI / 2, 0, 0]}>
        {Array.from({ length: BUFFER }, (_, k) => (
          <Arc key={k} from={(k / BUFFER) * Math.PI * 2 + 0.06} to={((k + 1) / BUFFER) * Math.PI * 2 - 0.06} inner={R_IN} outer={R_OUT} color={occupied.has(k) ? COLORS.gold : COLORS.ink3} strength={occupied.has(k) ? 0.9 : 0.25} opacity={0.85} />
        ))}
      </group>
      {manual && [0,1].map(proc => {
        if (!canStep(sys,s,proc)) return null;
        return <mesh key={proc} position={marker(proc)} onClick={e => {
          e.stopPropagation();
          if (e.delta < 5) step(proc);
        }}>
          <cylinderGeometry args={[shared ? 0.28 : 0.43, shared ? 0.3 : 0.47, 0.16, 24]} />
          <meshStandardMaterial color={proc === 0 ? COLORS.cyan : COLORS.green} transparent opacity={0.66}
            emissive={proc === 0 ? COLORS.cyan : COLORS.green} emissiveIntensity={0.5} />
        </mesh>;
      })}
      {wire && <>
        <GlowLine points={[wire.source,wire.tip]} color={wire.target ? COLORS.green : COLORS.gold} width={3} />
        <Label position={[wire.tip[0],1.0,wire.tip[2]]} tone="gold">{wire.target ? '松开走一步' : '移到对应色的缓冲槽'}</Label>
      </>}
      {[...occupied].map((k) => (
        <ChipBlock key={k} position={slotCenter(k)} size={[0.6, 0.5, 0.6]} color={COLORS.gold} glow={0.9} />
      ))}
      {count > BUFFER || count < 0 ? (
        <Label position={[RING[0], 1.6, RING[2]]} tone="coral">
          count = {count}：{count > BUFFER ? '溢出了' : '取空了'}
        </Label>
      ) : null}
      <Label position={[RING[0], 0.2, RING[2] + R_OUT + 0.55]} tone="dim">
        缓冲区 {Math.max(0, count)}/{BUFFER}
      </Label>

      {[0, 1].map((p) => {
        const x = p === 0 ? -SIDE_X : SIDE_X;
        const c = p === 0 ? COLORS.cyan : COLORS.green;
        const st = sides[p];
        return (
          <group key={p}>
            <group onPointerDown={manual && canStep(sys,s,p) ? e => {
              const point = marker(p);
              plug(e, [x,0.44,RING[2]], [{point}], 0.79, () => dispatch({type:'step', proc:p}));
            } : undefined}>
              <ChipBlock position={[x, 0.45, RING[2]]} size={[1.6, 0.9, 1.6]}
                color={st.blocked ? COLORS.coral : c} glow={st.blocked ? 1 : st.done ? 0.15 : 0.5}
                onClick={manual && canStep(sys,s,p) ? e => { e.stopPropagation(); if (e.delta < 5) step(p); } : undefined} />
            </group>
            <Label position={[x, 1.35, RING[2]]} tone={p === 0 ? 'cyan' : 'green'}>
              {sys.programs[p].name}
            </Label>
            <Label position={[x, 0.2, RING[2] + 1.35]} size="sm" tone={st.blocked ? 'coral' : 'dim'}>
              <span className="mono">{st.blocked ? `卡在 ${st.text}` : st.text}</span>
            </Label>
            <GlowLine points={p === 0 ? [[x + 0.9, 0.2, RING[2]], [RING[0] - R_OUT - 0.15, 0.2, RING[2]]] : [[RING[0] + R_OUT + 0.15, 0.2, RING[2]], [x - 0.9, 0.2, RING[2]]]} color={c} width={1.5} intensity={0.4} />
            {st.blocked ? <PulseRing position={[x, 0.05, RING[2]]} color={COLORS.coral} radius={1.3} loop={1.6} /> : null}
          </group>
        );
      })}

      {SEM_FIELDS.map((f, i) => {
        const v = s.vars[f];
        return (
          <group key={f}>
            <ChipBlock position={[LAMP_X[i], 0.1, LAMP_Z]} size={[1, 0.2, 1]} color={LAMP_COLOR[i]} glow={0.2}
              onClick={active && state.round === 1 ? e => {e.stopPropagation(); if (e.delta < 5) change(f,0);} : undefined} />
            {Array.from({ length: SEM_MAX }, (_, k) => (
              <mesh key={k} position={[LAMP_X[i], 0.5 + k * 0.42, LAMP_Z]}
                onClick={active && state.round === 1 ? e => { e.stopPropagation(); if (e.delta < 5) change(f,k+1); } : undefined}>
                <sphereGeometry args={[0.16, 16, 16]} />
                <meshStandardMaterial color={COLORS.oxide2} emissive={LAMP_COLOR[i]} emissiveIntensity={k < v ? 1.6 : 0.04} />
              </mesh>
            ))}
            <Label position={[LAMP_X[i], 0.5 + SEM_MAX * 0.42 + 0.2, LAMP_Z]} tone={v <= 0 ? 'coral' : 'default'}>
              <span className="mono">
                {f} = {v}
              </span>
            </Label>
          </group>
        );
      })}
      {note ? (
        <Label position={[RING[0], 0.9, RING[2]]} tone={tone}>
          {note}
        </Label>
      ) : null}
    </group>
  );
}
