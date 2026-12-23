import { useEffect, useMemo } from 'react';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { ownDrawing } from '../../levels/ownDrawing.ts';
import { beltSchedule, createR07State, r07Schedule, R07_BUDGET, type R07State } from '../../levels/r07Runtime.ts';
import { accessesOf, baseOf, createR08State, pct, R08_TARGET, replayOf, type R08State } from '../../levels/r08Runtime.ts';
import { createRiscState, type RiscState } from '../../levels/riscRuntime.ts';
import { Hall } from '../hall/Hall.tsx';
import { AMBER, GREEN, PunchedCard } from '../hall/parts.tsx';
import { LampScreen } from '../word/LampScreen.tsx';
import { KeepsakeStand } from '../word/ProgramRoom.tsx';
import { ProgramStation } from '../word/ProgramStation.tsx';
import { CacheBench } from './CacheBench.tsx';
import { Conveyor } from './Conveyor.tsx';
import { DRAW_DESKS, DRAW_HALL, DRAW_SEAMS, DRAW_STATIONS, DRAW_TAPES } from './layout.ts';

const IDLE = () => undefined;

/** The last chapter's stretch of the machine: one drawing program, seen as a picture, as a queue and as a string of reads. */
export function DrawRoom({ dispatch, phase, autoPlaying, chapter }: LevelViewProps<any, any>) {
  const { index, acts, handingOver, closing } = chapter;
  const a = useMemo(() => (acts[0]?.state as RiscState | undefined) ?? createRiscState('R06'), [acts]);
  const b = useMemo(() => (acts[1]?.state as R07State | undefined) ?? createR07State(), [acts]);
  const c = useMemo(() => (acts[2]?.state as R08State | undefined) ?? createR08State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const own = useMemo(() => ownDrawing(acts[0]?.state as RiscState | undefined), [acts[0]?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  // the room finishes by reading the player's own picture out of memory, lamp by lamp
  useEffect(() => {
    if (!closing) return;
    dispatch({ type: 'load', own: own.pixels });
    dispatch(stageBridge.motionReduced() ? { type: 'cursor', n: own.pixels.length } : { type: 'play', on: true });
    // once for every closing and every replay of it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing, chapter.replay]);
  const cards = [
    { title: '第 1 幕：画图程序', text: own.mine ? `点亮 ${own.lit} 个灯` : '还没有画' },
    { title: '第 2 幕：流水线', text: `${r07Schedule(b).totalCycles} 拍` },
  ];
  const from = handingOver ? index : Math.max(0, index - 1);
  return (
    <group>
      <Hall x0={DRAW_HALL.x0} x1={DRAW_HALL.x1} skin="word" tapes={DRAW_TAPES} seams={DRAW_SEAMS} desks={DRAW_DESKS} />
      <KeepsakeStand />
      <ProgramStation state={a} dispatch={index === 0 ? dispatch : IDLE} live={live && index === 0} />
      <group position={[DRAW_STATIONS[1], 0, 0]}>
        <Conveyor state={b} dispatch={index === 1 ? dispatch : IDLE} live={live && index === 1} own={own.program} ownNote={own.mine ? '你的画图程序' : '示例画图程序'} />
      </group>
      <group position={[DRAW_STATIONS[2], 0, 0]}>
        <CacheBench state={c} dispatch={index === 2 ? dispatch : IDLE} live={live && index === 2} own={own.pixels} ownNote={own.mine ? '你画的画面' : '示例画面'} />
        {closing ? <Gantry own={own.pixels} program={b} cache={c} belt={beltSchedule({ ...b, own: own.program }).totalCycles} mine={own.mine} /> : null}
      </group>
      <PunchedCard from={DRAW_STATIONS[from]} to={DRAW_STATIONS[index]} moving={handingOver} y={5} z={5} {...cards[Math.min(1, from)]} />
    </group>
  );
}

/** Everything the chapter made, lit at once. The picture is redrawn lamp by lamp while the cache reads it. */
function Gantry({ own, program, cache, belt, mine }: { own: readonly number[]; program: R07State; cache: R08State; belt: number; mine: boolean }) {
  const pixels = useMemo(() => {
    if (!cache.own || cache.cursor === 0) return own;
    const out = new Array<number>(256).fill(0);
    for (const r of accessesOf(cache).slice(0, cache.cursor)) out[r.addr - baseOf(cache)] = cache.own[r.addr - baseOf(cache)];
    return out;
  }, [own, cache]);
  const pipeline = useMemo(
    () => [
      { text: '流水线', size: 0.4, color: '#e9dcb8' },
      { text: `${r07Schedule(program).totalCycles} 拍`, size: 1, color: r07Schedule(program).totalCycles <= R07_BUDGET ? GREEN : AMBER },
      { text: `${mine ? '你的画图程序' : '示例画图程序'} ${belt} 拍`, size: 0.38, color: AMBER },
    ],
    [program, belt, mine]
  );
  const rate = useMemo(() => {
    const q = replayOf({ ...cache, own: null });
    const d = replayOf({ ...cache, own });
    return [
      { text: '缓存命中率', size: 0.4, color: '#e9dcb8' },
      { text: pct(q.hitRate), size: 1, color: q.hitRate >= R08_TARGET ? GREEN : AMBER },
      { text: `读${mine ? '你的' : '示例'}画面 ${pct(d.hitRate)}`, size: 0.38, color: AMBER },
    ];
  }, [cache, own, mine]);
  return (
    <group position={[0, 11.15, 1.5]}>
      <Block mat="brass" size={[14.6, 0.12, 0.12]} position={[0, 1.95, -0.1]} bevel={0.03} />
      <LampScreen position={[-0.4, 0, 0]} size={3.5} pixels={pixels} stagger={0.012} />
      <GlassDisplay position={[-5.1, 0, 0]} width={4.9} height={2.7} lines={pipeline} />
      <GlassDisplay position={[4.3, 0, 0]} width={4.9} height={2.7} lines={rate} />
    </group>
  );
}
