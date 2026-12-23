import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { cloneMachineState, stepInstruction, type MachineState } from '../../engine/machine.ts';
import { rackRows } from '../../levels/riscPlay.ts';
import { bootMachine, createRiscState, type RiscAction, type RiscState } from '../../levels/riscRuntime.ts';
import { Hall } from '../hall/Hall.tsx';
import { CardFace, PunchedCard } from '../hall/parts.tsx';
import { KEEPSAKE_STAND, PROGRAM_PITCH } from './layout.ts';
import { ProgramStation } from './ProgramStation.tsx';

const IDLE = () => undefined;
const ownLines = (s: RiscState) => rackRows(s.levelId, s.source, s.assembled.lineToAddr).filter((r) => r.own).map((r) => r.text);

interface RoomPlan {
  readonly ids: readonly string[];
  readonly titles: readonly string[];
  readonly seams: readonly number[];
  readonly tapes: readonly number[];
  /** Once the chapter is finished the last place replays its run, stopping wherever this changes. */
  readonly film: { readonly by: 'sp' | 'lastAccessAddr'; readonly seconds: number };
}

function useRoom(plan: RoomPlan, { phase, autoPlaying, chapter }: LevelViewProps<RiscState, RiscAction>) {
  const { index, acts, handingOver } = chapter;
  const states = useMemo(() => plan.ids.map((id, i) => (acts[i]?.state as RiscState | undefined) ?? createRiscState(id)), [plan, acts]);
  const sources = states.map((s) => s.source).join('\u0000');
  const own = useMemo(() => states.map(ownLines), [sources]); // eslint-disable-line react-hooks/exhaustive-deps
  const past = useMemo(() => plan.ids.map((_, n) => own.slice(0, n).flatMap((lines, i) => (lines.length ? [plan.titles[i], ...lines] : []))), [plan, own]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  return { index, states, own, past, live, from: handingOver ? index : Math.max(0, index - 1), handingOver };
}

/** A chapter of programs: places side by side at one machine. What was written at one stays on the rack of the next. */
function ProgramRoom({ plan, ...view }: LevelViewProps<RiscState, RiscAction> & { plan: RoomPlan }) {
  const { index, states, own, past, live, from, handingOver } = useRoom(plan, view);
  const last = plan.ids.length - 1;
  const { closing } = view.chapter;
  // the film gives way as soon as the player touches the last program again
  const atClose = useRef<RiscState | null>(null);
  if (!closing) atClose.current = null;
  else atClose.current ??= states[last];
  const film = useFilm(plan.film, atClose.current === states[last] && states[last].assembled.ok ? states[last] : null, view.chapter.replay);
  return (
    <group>
      <Hall x0={-20} x1={PROGRAM_PITCH * last + 20} skin="word" tapes={plan.tapes} seams={plan.seams} desks={states.map((_, i) => i * PROGRAM_PITCH + 5.45)} />
      <KeepsakeStand />
      {states.map((s, i) => (
        <group key={s.levelId} position={[i * PROGRAM_PITCH, 0, 0]}>
          <ProgramStation state={s} dispatch={i === index ? view.dispatch : IDLE} live={live && i === index} past={past[i]} film={i === last ? film : null} />
        </group>
      ))}
      {closing ? (
        <group position={[last * PROGRAM_PITCH, 10.25, 1.5]}>
          <Block mat="brass" size={[10.4, 0.09, 0.09]} position={[0, 0.78, -0.02]} bevel={0.03} />
          {plan.titles.map((title, i) => (
            <group key={title} position={[(i - last / 2) * 3.42, 0, 0]} scale={0.79}>
              <CardFace title={title} text={own[i].filter((l) => !l.endsWith(':')).slice(0, 1).join('') || '用现成的程序'} />
            </group>
          ))}
        </group>
      ) : null}
      <PunchedCard from={from * PROGRAM_PITCH} to={index * PROGRAM_PITCH} moving={handingOver} y={5} z={5} title={plan.titles[from]} text={own[from][0] ?? ''} />
    </group>
  );
}

/** A wedge of wood that gives the last chapter's keepsake a level place on the sloping desk. */
export function KeepsakeStand() {
  const [x, y, z] = KEEPSAKE_STAND;
  return <Block mat="walnut" size={[2.96, 1.2, 1.04]} position={[x, y - 0.5, z - 0.02]} bevel={0.04} />;
}

/** Frames spent looking at the full tower, and at the empty one before it rises again. */
const HOLD = 12;
const REST = 9;
/** The player's own run, one frame for every push, pop or memory access, played round and round. */
function useFilm({ by, seconds }: RoomPlan['film'], state: RiscState | null, replay: number): MachineState | null {
  const frames = useMemo(() => {
    const m = state ? bootMachine(state) : null;
    if (!m) return [];
    const out: MachineState[] = [];
    const mark = () => (by === 'sp' ? m.sp : m.trace.lastAccessAddr);
    let was = mark();
    while (!m.halted && out.length < 160) {
      stepInstruction(m);
      if (mark() === was && !m.halted) continue;
      was = mark();
      out.push(cloneMachineState(m));
    }
    return out;
    // replay starts the film again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.assembled, state?.inputCase, replay]);
  const top = useMemo(() => frames.reduce((best, f, i) => (by === 'lastAccessAddr' || f.sp < frames[best].sp ? i : best), 0), [frames, by]);
  const [at, setAt] = useState(0);
  const clock = useRef(0);
  const seen = useRef(frames);
  if (seen.current !== frames) {
    seen.current = frames;
    clock.current = 0;
  }
  useFrame((_, dt) => {
    if (!frames.length) return;
    clock.current += Math.min(dt, 0.05);
    const n = Math.floor(clock.current / seconds);
    if (n >= frames.length + HOLD + REST) clock.current = 0;
    const next = stageBridge.motionReduced() ? top : Math.min(frames.length - 1, n <= top ? n : Math.max(top, n - HOLD));
    if (next !== at) setAt(next);
  });
  return frames[Math.min(at, frames.length - 1)] ?? null;
}

const ARRAY: RoomPlan = { ids: ['R01', 'R02', 'R03'], titles: ['第 1 幕：取位', '第 2 幕：比较', '第 3 幕：走数组'], seams: [-6.5, 6.5, 19.5, 32.5], tapes: [-10, 36], film: { by: 'lastAccessAddr', seconds: 0.5 } };
const TOWER: RoomPlan = { ids: ['R04', 'R05'], titles: ['第 1 幕：存返回地址', '第 2 幕：调用自己'], seams: [-6.5, 6.5, 19.5], tapes: [-10, 23], film: { by: 'sp', seconds: 0.16 } };

export const ArrayRoom = (p: LevelViewProps<RiscState, RiscAction>) => <ProgramRoom plan={ARRAY} {...p} />;
export const TowerRoom = (p: LevelViewProps<RiscState, RiscAction>) => <ProgramRoom plan={TOWER} {...p} />;
