import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Knob, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Slider } from '../../../../platform/three/kit/handling.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { countTours, enumerateTours, log10Big, pileEdgeLog, sciText, tourLength } from '../../engine/tsp.ts';
import { durationText, raised, takes } from '../../levels/scale.ts';
import { N_MAX, N_MIN, Q1_CHOICES, Q1_N, Q2_CHOICES, Q2_N, SPEEDS, TSP_ROUNDS, bruteSeconds, citiesInTime, routeKey, solutionOf, timeBucket, type T04Action, type T04State } from '../../levels/T04.runtime.ts';
import { Plate, Print } from '../kit.tsx';
import { NamePlate } from '../attic/RuleRack.tsx';
import { Riser } from '../attic/Desk.tsx';
import { AskBoard, Notice } from './Boards.tsx';
import { EARTHLY, Pile } from './Pile.tsx';
import { BOXES, Lights, RoundDoor, boxesFrom } from './Room.tsx';
import { RouteTable, RouteTags } from './RouteTable.tsx';
import { DOOR } from './layout.ts';

const TRACK = 7.0;
/** From here on the wall has fewer boxes than there are routes. */
export const OUTGROWN = Array.from({ length: N_MAX - N_MIN + 1 }, (_, i) => N_MIN + i).find((n) => countTours(n) > BigInt(BOXES.length))!;

const slot = (n: number) => ((n - N_MIN) / (N_MAX - N_MIN) - 0.5) * TRACK;

/** The lever of cities, with a flag where an hour of patience ends. */
function CityLever({ state, dispatch, live }: { state: T04State; dispatch: (a: T04Action) => void; live: boolean }) {
  const limit = citiesInTime(SPEEDS[state.speed]);
  const flag = useRef<THREE.Group>(null);
  const x = useSpring(slot(Math.min(limit, N_MAX)), 90, 14);
  useFrame(() => {
    flag.current!.position.x = x.current;
  });
  return (
    <group position={[2.35, 0.34, 2.95]} rotation={[0.3, 0, 0]}>
      <Block mat="iron" size={[TRACK + 1.3, 0.3, 1.7]} position={[0, -0.18, 0.16]} bevel={0.09} />
      <Slider position={[0, 0, -0.1]} length={TRACK} value={(state.n - N_MIN) / (N_MAX - N_MIN)} steps={N_MAX - N_MIN + 1} disabled={!live} onChange={(v) => dispatch({ type: 'setN', n: Math.round(N_MIN + v * (N_MAX - N_MIN)) })}>
        <group position={[0, 0.72, 0.05]} rotation={[-0.3, 0, 0]}>
          <Block mat="brass" size={[0.07, 0.62, 0.07]} position={[0, -0.28, -0.04]} />
          <Plate text={`${state.n} 座城`} width={1.42} height={0.52} size={0.44} color="#ffd27a" />
        </group>
      </Slider>
      {Array.from({ length: N_MAX - N_MIN + 1 }, (_, i) => (
        <group key={i} position={[slot(N_MIN + i), 0.0, 0.42]} rotation={[-Math.PI / 2, 0, 0]}>
          <Print text={String(N_MIN + i)} height={0.33} glow color={N_MIN + i <= limit ? '#bfe9cd' : '#ff9d86'} />
        </group>
      ))}
      <group ref={flag} position={[slot(16), 0, 0.42]}>
        <Block mat="copper" tint="#ff9a4d" size={[0.05, 0.1, 0.7]} position={[0.22, 0.02, 0]} cast={false} />
        <group position={[0.22, 0.1, 0.66]} rotation={[-0.7, 0, 0]}>
          <Plate text="一小时只查得到这里" position={[-1.36, 0, 0]} width={2.7} height={0.38} size={0.33} color="#bfe9cd" />
        </group>
      </group>
    </group>
  );
}

/** Guess first; the lever then shows who was right. */
function Question({ state, dispatch, live }: { state: T04State; dispatch: (a: T04Action) => void; live: boolean }) {
  const second = state.q1 !== null && state.reach >= Q1_N;
  const q = second
    ? { ask: `${Q2_N} 座城，每秒查 10 亿条，要多久？`, options: Q2_CHOICES, value: state.q2, right: timeBucket(bruteSeconds(Q2_N)), seen: state.reach >= Q2_N, type: 'q2' as const }
    : { ask: `${Q1_N} 座城，大约有多少条路线？`, options: Q1_CHOICES.map((e) => `10 的 ${e} 次方`), value: state.q1, right: Q1_CHOICES.indexOf(Math.floor(log10Big(countTours(Q1_N)))), seen: state.reach >= Q1_N, type: 'q1' as const };
  const right = q.seen && q.value !== null ? q.right : null;
  return (
    <AskBoard
      position={[-5.2, 0.6, 0.2]}
      rotation={[-0.14, 0.2, 0]}
      ask={q.ask}
      options={q.options}
      value={q.value}
      right={right}
      note={q.value === null ? '先猜一个，再推下面的拉杆' : q.seen ? (q.value === q.right ? '猜对了' : `是${q.options[q.right]}，可以改`) : `把拉杆推到 ${second ? Q2_N : Q1_N} 看看`}
      noteColor={q.seen && q.value === q.right ? '#8df0b4' : undefined}
      live={live}
      onPick={(index) => dispatch({ type: q.type, index })}
    />
  );
}

/** Act four: first by hand on a small map, then the same question with more towns than anyone can wait for. */
export function RouteBench({ state, dispatch, live, active }: { state: T04State; dispatch: (a: T04Action) => void; live: boolean; active: boolean }) {
  const growth = state.round >= TSP_ROUNDS.length;
  const r = Math.min(state.round, TSP_ROUNDS.length - 1);
  const map = TSP_ROUNDS[r].map;
  const count = countTours(state.n);
  const open = growth && state.n >= OUTGROWN;
  const speed = SPEEDS[state.speed];
  const seconds = bruteSeconds(state.n) / speed;

  const order = useMemo(() => boxesFrom(-4.6, 4.7).filter((b) => b.x < 14), []);
  const survey = useMemo(() => {
    const all = enumerateTours(map.names.length);
    return all.map((t) => ({ key: routeKey(t), length: tourLength(map, t) }));
  }, [map]);
  const found = state.found[r];
  const lengths = useMemo(() => {
    if (growth) return [];
    if (state.surveyed[r]) return survey.map((s) => s.length);
    return found.map((k) => survey.find((s) => s.key === k)?.length ?? null);
  }, [growth, state.surveyed, r, survey, found]);
  const lit = growth ? Number(count > BigInt(order.length) ? BigInt(order.length) : count) : lengths.length;
  const [tagged, setTagged] = useState(0);
  // the numbers come up as the lamps behind them do
  useEffect(() => {
    if (lengths.length <= tagged || stageBridge.motionReduced()) {
      setTagged(lengths.length);
      return;
    }
    const id = window.setTimeout(() => setTagged((n) => Math.min(lengths.length, n + Math.max(1, Math.ceil(lengths.length / 14)))), 60);
    return () => window.clearTimeout(id);
  }, [lengths, tagged]);

  /* the machine has been checking since the lever came to rest */
  const since = useRef(0);
  const last = useRef('');
  const key = `${state.n}|${state.speed}|${growth}`;
  if (last.current !== key) {
    last.current = key;
    since.current = performance.now();
  }
  const done = () => (stageBridge.motionReduced() ? 0 : Math.min(1, (performance.now() - since.current) / 1000 / seconds));

  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current && active) sfx('whoosh', { gain: 0.8, pitch: 0.6 });
    wasOpen.current = open;
  }, [open, active]);
  const wasN = useRef(state.n);
  useEffect(() => {
    if (open && active && state.n > wasN.current) sfx('swell', { gain: 0.5, pitch: 1.3 - (state.n - OUTGROWN) * 0.05 });
    wasN.current = state.n;
  }, [state.n, open, active]);

  const best = solutionOf(r);
  const path = state.paths[r];
  const complete = path.length === map.names.length;
  const line = growth
    ? open
      ? { text: `${raised(sciText(count))} 条路线，每秒查 ${speed === 1 ? '' : `${speed} 个 `}10 亿条，${takes(durationText(seconds))}`, color: seconds > 3.156e7 ? '#ff9a7c' : '#ffd48a' }
      : { text: `一只亮着的盒子就是一条路线：${raised(sciText(count))} 条`, color: '#ffd48a' }
    : state.surveyed[r]
      ? { text: `${best.examined} 条全量过，最短的是 ${best.bestLength}${complete && tourLength(map, path) === best.bestLength ? '，就是你这条' : ''}`, color: '#8df0b4' }
      : complete
        ? { text: tourLength(map, path) === best.bestLength ? '绳子已经最短了。怎么证明？只能把每条都量一遍' : '还能更短。换个顺序再走一圈', color: tourLength(map, path) === best.bestLength ? '#8df0b4' : '#ff9a7c' }
        : { text: '从 A 拉绳子，每座城去一次，再回到 A，绳子越短越好', color: '#ffd48a' };

  return (
    <group>
      <Lights order={order} count={lit} color={growth ? '#ffb650' : '#ffc670'} />
      {growth ? null : <RouteTags boxes={order} lengths={lengths.slice(0, tagged)} best={best.bestLength} />}
      <RoundDoor x={DOOR.x} open={open} />
      <Pile position={[DOOR.x + 0.4, -0.1, -12.6]} logEdge={pileEdgeLog(log10Big(count))} references={EARTHLY} done={done} hidden={!growth} />

      <Riser up={!growth} depth={5}>
        <RouteTable key={r} state={state} dispatch={dispatch} live={live && !growth} />
      </Riser>
      <Riser up={growth} depth={5}>
        <Question state={state} dispatch={dispatch} live={live && growth} />
        <CityLever state={state} dispatch={dispatch} live={live && growth} />
        <group position={[-3.75, 0.12, 2.7]} rotation={[0.3, 0, 0]}>
          <Block mat="iron" size={[3.0, 0.3, 2.1]} position={[0, -0.1, 0.05]} bevel={0.09} />
          <Knob position={[0, 0.08, 0.12]} radius={0.44} steps={SPEEDS.length} value={state.speed / (SPEEDS.length - 1)} disabled={!live || !growth} reach={1.1} onChange={(v) => dispatch({ type: 'speed', index: Math.round(v * (SPEEDS.length - 1)) })}>
            {SPEEDS.map((s, i) => {
              const a = -Math.PI * 0.75 + (i / (SPEEDS.length - 1)) * Math.PI * 1.5;
              return (
                <group key={s} position={[Math.sin(a) * 0.98, 0.08, -Math.cos(a) * 0.84]} rotation={[-Math.PI / 2, 0, 0]}>
                  <Print text={`×${s}`} height={0.38} glow color={i === state.speed ? '#ffd27a' : '#a9b7c9'} />
                </group>
              );
            })}
          </Knob>
          <group position={[0, 0.1, 1.22]} rotation={[-0.9, 0, 0]}>
            <Plate text="机器快几倍" width={2.0} height={0.42} size={0.36} />
          </group>
        </group>
      </Riser>

      <Notice text={line.text} color={line.color} />
      {[...TSP_ROUNDS.map((x) => `${x.map.names.length} 座城`), '更多的城'].map((text, i) => (
        <NamePlate key={text} position={[8.0, 6.0 - i * 0.82, -3.8]} text={text} on={state.round === i} done={i < TSP_ROUNDS.length && state.paths[i].length === TSP_ROUNDS[i].map.names.length && tourLength(TSP_ROUNDS[i].map, state.paths[i]) === solutionOf(i).bestLength} disabled={!live} onPress={() => dispatch({ type: 'round', index: i })} />
      ))}
    </group>
  );
}
