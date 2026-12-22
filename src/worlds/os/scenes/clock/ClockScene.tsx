import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { LevelViewProps } from '../../../../platform/contracts.ts';
import { carriedAs } from '../../../../platform/relics.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';
import { PushButton, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { POLICY_NAMES, slotsPerPeriod } from '../../engine/scheduler.ts';
import { focusRound, num } from '../../levels/common.ts';
import { createO03State, formatFraction, O03_ROUNDS, OPTIONS, parseSlots, revealed, SECOND_US, SLICE_US, SWITCH_US, TUNE, tuneVerdict, type O03Action, type O03State } from '../../levels/O03.runtime.ts';
import { createO04State, loadOf, O04_ROUNDS, parseAnswer, prediction, queueAt, RACE_KINDS, raceOf, winners, type O04Action, type O04State } from '../../levels/O04.runtime.ts';
import { RACE_S, beatAt, beatsOf, longestGap, sectorsOf, sliverZoom, viewOf, type Beat } from './clockMath.ts';
import { Console, Counter, SliceKeys, Tiles } from './Console.tsx';
import { Dial, type Now } from './Dial.tsx';
import { Gauges } from './Gauges.tsx';
import { GoingTrain } from './gears.tsx';
import { Frame, Lane } from './Lane.tsx';
import { CONSOLE_AT, GO_AT, LANE_W } from './layout.ts';
import { Loft } from './Loft.tsx';
import { Rack } from './Rack.tsx';
import { takenPolicy } from './relic.ts';
import { Turntable } from './Turntable.tsx';

const IDLE = () => undefined;

/** Walks the hand through the timeline. A new timeline starts again at twelve o'clock. */
function useNow(beats: readonly Beat[]): MutableRefObject<Now> {
  const now = useRef<Now>({ at: 0, f: 0.5 });
  const t = useRef(0);
  const seen = useRef(beats);
  if (seen.current !== beats) {
    seen.current = beats;
    t.current = 0;
    now.current.at = 0;
    now.current.f = 0;
  }
  useFrame((_, dt) => {
    if (stageBridge.motionReduced()) return;
    t.current += Math.min(dt, 0.05);
    if (t.current >= beats[beats.length - 1].to) t.current = 0;
    const at = beatAt(beats, t.current, now.current.at);
    now.current.at = at;
    now.current.f = (t.current - beats[at].from) / Math.max(1e-6, beats[at].to - beats[at].from);
  }, -1);
  return now;
}

/** Simulated time of the race. `over` flips once, when the last sleeve is on. */
function useRace(makespan: number, raced: boolean, tick: number, loop: boolean) {
  const time = useRef(raced ? makespan : 0);
  const seen = useRef(`${tick}:${makespan}`);
  const [over, setOver] = useState(raced);
  const key = `${tick}:${makespan}`;
  const fresh = seen.current !== key;
  if (fresh) {
    const again = seen.current.split(':')[0] !== String(tick);
    seen.current = key;
    time.current = raced && (!again || stageBridge.motionReduced()) ? makespan : 0;
  }
  useEffect(() => setOver(raced && time.current >= makespan), [key, raced, makespan]);
  const rest = useRef(0);
  useFrame((_, dt) => {
    if (!raced || stageBridge.motionReduced()) return;
    if (time.current < makespan) {
      const before = Math.floor(time.current);
      time.current = Math.min(makespan, time.current + (Math.min(dt, 0.05) * makespan) / RACE_S);
      if (!loop && Math.floor(time.current) > before) sfx('tick', { gain: 0.4, pitch: 0.8 + (time.current / makespan) * 0.5 });
      if (time.current >= makespan) {
        rest.current = 0;
        if (!loop) sfx('arrive', { gain: 0.6 });
        setOver(true);
      }
    } else if (loop && (rest.current += dt) > 2.4) time.current = 0;
  });
  return { time, over };
}

/** A clock loft for both acts: first cut one processor into slices, then decide who gets the next slice. */
export function ClockScene({ dispatch, phase, autoPlaying, grade, chapter }: LevelViewProps<any, any>) {
  const { index, acts, closing, handingOver, carried } = chapter;
  const a = useMemo(() => (acts[0]?.state as O03State | undefined) ?? createO03State(), [acts]);
  const b = useMemo(() => (acts[1]?.state as O04State | undefined) ?? createO04State(), [acts]);
  const live = !autoPlaying && phase !== 'intro' && phase !== 'grading' && !handingOver;
  const slice = index === 0 ? (dispatch as (x: O03Action) => void) : IDLE;
  const race = index === 1 ? (dispatch as (x: O04Action) => void) : IDLE;
  const [first, second] = [live && index === 0, live && index === 1];
  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const name = carriedAs(carried, 'process')?.name ?? null;

  // act one: the dial, the turntable and the two tubes all read this one run
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => viewOf(a), [Math.max(1, a.round), a.quantum]);
  const sectors = useMemo(() => sectorsOf(view.sim, view.window), [view]);
  const beats = useMemo(() => beatsOf(sectors, view.pace), [sectors, view]);
  const now = useNow(beats);
  const hue = useMemo(() => {
    const ids = view.sim.procs.map((p) => p.id);
    return (pid: string | null) => Math.max(0, ids.indexOf(pid ?? ''));
  }, [view.sim]);
  const shown = revealed(a, a.round);
  const tuning = a.round === 3;
  const verdict = tuneVerdict(a.quantum);
  const slots = parseSlots(a.slotsText);
  const exact = slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US);
  const cards = O03_ROUNDS.map((r, i) => ({ label: r.label, state: index === 0 && failed === i ? ('fail' as const) : (i === 3 ? verdict.okU && verdict.okGap : revealed(a, i)) ? ('done' as const) : ('todo' as const) }));

  // act two: one workload, three shafts
  const load = loadOf(b);
  const runs = useMemo(() => raceOf(load), [load]);
  const raced = b.raced[b.round];
  const { time, over } = useRace(runs.fcfs.makespan, raced, b.raceTick, closing);
  const best = useMemo(() => winners(load), [load]);
  const pid = useMemo(() => {
    const ids = load.procs.map((p) => p.id);
    return (id: string) => Math.max(0, ids.indexOf(id));
  }, [load]);
  const near = useSpring(index === 1 ? 1 : 0, 80, 16);
  const board = useRef<THREE.Group>(null);
  useFrame(() => {
    board.current!.scale.setScalar(Math.max(0.001, near.current));
  });
  const raceCards = O04_ROUNDS.map((r, i) => ({ label: r.label, state: index === 1 && failed === i ? ('fail' as const) : b.raced[i] ? ('done' as const) : ('todo' as const) }));
  const answer = parseAnswer(b.answer);
  const rule = { fcfs: '谁先到，谁先做完', rr: `轮流来，每次 ${load.quantum} 格`, sjf: '谁最短，谁先做' } as const;
  const takes = closing ? takenPolicy(b) : null;

  return (
    <GoingTrain>
      <Loft />
      <Dial view={view} sectors={sectors} hue={hue} now={now} open={a.round === 0 || shown} tuning={tuning} live={first} quantum={a.quantum} counted={a.round === 0 && shown} onQuantum={(quantum) => slice({ type: 'setQuantum', quantum })} />
      <Turntable view={view} sectors={sectors} now={now} />
      <Gauges share={view.sim.utilisation} gap={longestGap(view.sim)} shown={shown && a.round > 0} asking={a.round > 0} tuning={tuning} />
      <CardBoard position={[-6.5, 1.5, -1.0]} rotation={[-0.3, 0.2, 0]} cards={cards} value={a.round} live={first} onPick={(i) => slice({ type: 'selectRound', index: i })} />
      <Console position={CONSOLE_AT} width={8.4}>
        {a.round === 0 ? (
          <group>
            <Counter position={[-0.4, 0.55, 0]} places={2} value={slots} live={first} onValue={(v) => slice({ type: 'setSlots', text: String(v) })} />
            <PushButton position={[1.35, 0, 0]} radius={0.4} color={shown ? '#5fb27d' : '#e0a63c'} lit={shown} disabled={!first || slots === null} onPress={() => slice({ type: 'commitSlots' })}>
              <Engraving text="揭晓" weight={700} height={0.46} color="#1b1206" position={[0, 0.32, 0]} rotation={[-Math.PI / 2, 0, 0]} />
            </PushButton>
            <GlassDisplay position={[-2.7, 0.5, 0]} rotation={[-0.34, 0, 0]} width={2.3} height={0.84} lines={[{ text: '1 秒能排几片？', size: 0.4, color: '#ffc46a' }, { text: shown ? `算出来 ${exact.toFixed(4)}` : '转动数字', size: 0.36, color: shown ? '#86e2a6' : '#cbb892' }]} />
            <GlassDisplay position={[3.1, 0.5, 0]} rotation={[-0.34, 0, 0]} width={1.9} height={0.84} lines={[{ text: '红缝放大了', size: 0.36, color: '#cbb892' }, { text: `${Math.round(sliverZoom(sectors, view.window))} 倍`, size: 0.4, color: '#ff9a78' }]} />
          </group>
        ) : null}
        {a.round === 1 || a.round === 2 ? (
          <Tiles
            tiles={OPTIONS[a.round].map((o) => ({ id: o.id, text: formatFraction(o.value), tone: !shown || a.picks[a.round] !== o.id ? 'plain' : Math.abs(o.value.num / o.value.den - view.sim.utilisation) < 1e-9 ? 'right' : 'wrong' }))}
            value={a.picks[a.round]}
            live={first}
            onPick={(id) => slice({ type: 'pick', round: a.round as 1 | 2, id })}
          />
        ) : null}
        {tuning ? <SliceKeys quantum={a.quantum} min={TUNE.min} max={TUNE.max} step={TUNE.step} live={first} ok={verdict.okU && verdict.okGap} line={!verdict.okU ? `换一次人 ${TUNE.switchCost} 毫秒，换得太勤` : !verdict.okGap ? '一人占太久，别人等不及' : '两头都够'} onChange={(quantum) => slice({ type: 'setQuantum', quantum })} /> : null}
      </Console>

      <Frame />
      {RACE_KINDS.map((k, i) => {
        const sum = runs[k].procs.reduce((x, p) => x + p.waiting, 0);
        const look = b.inspect?.policy === k && over ? b.inspect : closing && takes === k ? { time: 0 } : null;
        const q = look && queueAt(runs[k], look.time);
        return (
          <Lane
            key={`${k}-${b.round}-${b.rush ? 1 : 0}`}
            index={i}
            title={POLICY_NAMES[k]}
            rule={over ? `${sum} 颗 ÷ ${load.procs.length} 人 = ${num(runs[k].avgWaiting)}` : rule[k]}
            sim={runs[k]}
            time={time}
            hue={pid}
            turning={index === 1 || handingOver}
            chosen={closing ? takes === k : b.round < 2 ? b.picks[b.round] === k : k === 'sjf'}
            verdict={over ? (best.includes(k) ? 'best' : 'other') : null}
            inspect={look && q && !closing ? { time: look.time, text: `第 ${look.time} 格：${q.active ?? '没人'} 在做，${q.waiting.length ? `${q.waiting.join('、')} 在等` : '没人等'}` } : null}
            pickable={second && (closing || b.round < 2)}
            scrubbable={second && over && !closing}
            onPick={() => race(closing ? { type: 'inspect', policy: k, time: 0 } : { type: 'pick', policy: k })}
            onInspect={(t) => race({ type: 'inspect', policy: k, time: t })}
          />
        );
      })}
      <Rack procs={load.procs} scale={LANE_W / runs.fcfs.makespan} name={name} rush={b.round === 2 && raced && !closing ? { on: !!b.rush, live: second && over, onPress: () => race({ type: 'rush', on: !b.rush }) } : null} />
      <group ref={board} position={[7.95, 0.3, 4.4]}>
        {index === 1 ? <CardBoard position={[0, 0, 0]} rotation={[-0.42, 0.2, 0]} cards={raceCards} value={b.round} live={second} onPick={(i) => race({ type: 'selectRound', index: i })} /> : null}
      </group>
      {b.round === 2 && !b.rush ? <Counter position={[17.9, 1.55, 4.3]} places={2} value={answer} live={second && !closing} onValue={(v) => race({ type: 'setAnswer', text: String(v) })} /> : null}
      <PushButton position={GO_AT} radius={0.5} color={raced ? '#5fb27d' : '#e0a63c'} lit={raced} disabled={!second || prediction(b, b.round) === null} onPress={() => race({ type: 'race' })}>
        <Engraving text={raced ? '再跑' : '开跑'} weight={700} height={0.46} color="#1b1206" position={[0, 0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </PushButton>
    </GoingTrain>
  );
}
