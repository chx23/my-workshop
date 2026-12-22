import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { RelicData } from '../../../../platform/relics.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { allDone, isBlocked, isDone, type ExecState, type System } from '../../engine/interleave.ts';
import { BREAD_PLANS, type BreadPlan } from '../../engine/programs.ts';
import { activeBread, casualTally, FIX_PLANS, planVerdict, ROOMMATES, tallyOf, WARM_UP, type O05Action, type O05State } from '../../levels/O05.runtime.ts';
import { BAD_LIGHT, OK_LIGHT, taskTint } from '../parts.tsx';
import { LOOKS } from './Doll.tsx';
import { breadErrand, breadStation, carriesLoaf, heading, lasts, plainStep, toldStep, touches } from './errands.ts';
import { AT_FRIDGE, CLIPS, DOOR, FRIDGE, FRIDGE_AT, HOMES, RAIL_AT, RESET_AT, RULES_AT, SLATE_AT } from './layout.ts';
import { Person } from './Person.tsx';
import { usePlayback } from './playback.ts';
import { Beads, Chalkboard, Key, Loaf, Pop, StepList, type ChalkLine } from './props.tsx';

type Slots = RelicData['timetable']['slots'];

const SHELL = '#8fb5a6';
const { w: W, h: H, d: D } = FRIDGE;
const LOW: readonly [number, number] = [0.24, 2.98];
const TOP_Y = (LOW[1] + H) / 2 + 0.03;

const lining = new THREE.MeshStandardMaterial({ color: '#dfe8e4', emissive: '#d5ecff', emissiveIntensity: 0, roughness: 0.6 });

function Note({ text, tint, on, at, turn }: { text: string; tint: string; on: boolean; at: V3; turn: number }) {
  return (
    <Pop on={on} position={at} rotation={[0, 0, turn]}>
      <Block mat="paper" tint={tint} size={[0.92, 0.62, 0.03]} bevel={0.01} />
      <Engraving text={text} height={0.42} weight={700} color="#2a1c08" position={[0, -0.02, 0.018]} />
      <mesh material={material('enamel', '#b8412f')} position={[0, 0.25, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.05, 20]} />
      </mesh>
    </Pop>
  );
}

function HalfDoor({ side, open, children }: { side: -1 | 1; open: boolean; children?: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const a = useSpring(open ? 1 : 0, 70, 12);
  useFrame(() => {
    ref.current!.rotation.y = side * 1.95 * a.current;
  });
  const h = LOW[1] - LOW[0] - 0.02;
  const w = W / 2 - 0.02;
  return (
    <group ref={ref} position={[(side * W) / 2, (LOW[0] + LOW[1]) / 2, D / 2]}>
      <group position={[(-side * w) / 2, 0, 0.1]}>
        <Block mat="enamel" tint={SHELL} size={[w, h, 0.2]} bevel={0.09} />
        <Block mat="plastic" tint="#dfe8e4" size={[w - 0.16, h - 0.16, 0.05]} position={[0, 0, -0.11]} bevel={0.02} cast={false} />
        <mesh material={material('steel')} position={[-side * (w / 2 - 0.16), 0.1, 0.19]} castShadow>
          <capsuleGeometry args={[0.055, 1.0, 6, 16]} />
        </mesh>
        <group position={[side * 0.1, 0.42, 0.12]}>{children}</group>
      </group>
    </group>
  );
}

/** What was carried out of the clock loft hangs on the fridge: who had the processor, and when. */
function Rota({ slots, from, to }: { slots: Slots; from: number; to: number }) {
  return (
    <group position={[-0.84, 0.08, 0.02]} rotation={[0, 0, 0.05]}>
      <Block mat="paper" tint="#e6dcc2" size={[0.62, 0.86, 0.02]} bevel={0.005} cast={false} />
      <Painting width={0.54} height={0.76} px={200} position={[0, 0, 0.014]} deps={[slots]} draw={(c, w, h) => {
        c.fillStyle = '#e6dcc2';
        c.fillRect(0, 0, w, h);
        const tasks = [...new Set(slots.map((s) => s.task))];
        const rows = Math.max(3, tasks.length);
        slots.forEach((s) => {
          const y = (tasks.indexOf(s.task) + 0.5) / rows;
          c.fillStyle = taskTint(tasks.indexOf(s.task));
          c.fillRect(((s.from - from) / (to - from)) * w, y * h - h * 0.08, Math.max(2, ((s.to - s.from) / (to - from)) * w - 1), h * 0.16);
        });
      }} />
      <mesh material={material('enamel', '#3d86ad')} position={[0, 0.36, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.05, 20]} />
      </mesh>
    </group>
  );
}

function Fridge({ s, opening, lockable, holder, rota }: { s: ExecState; opening: readonly [boolean, boolean]; lockable: boolean; holder: number | null; rota: RelicData['timetable'] | null }) {
  const lit = useSpring(opening[0] || opening[1] ? 1 : 0, 60, 13);
  useFrame(() => {
    lining.emissiveIntensity = 0.75 * lit.current;
  });
  const span = useMemo(() => (rota ? [Math.min(...rota.slots.map((x) => x.from)), Math.max(...rota.slots.map((x) => x.to))] : null), [rota]);
  return (
    <group position={[...FRIDGE_AT]}>
      <Block mat="blackSteel" size={[W - 0.2, 0.24, D - 0.2]} position={[0, 0.12, 0]} />
      {[-1, 1].map((x) => (
        <Block key={x} mat="enamel" tint={SHELL} size={[0.12, H - 0.24, D]} position={[x * (W / 2 - 0.06), (H + 0.24) / 2, 0]} bevel={0.05} />
      ))}
      <Block mat="enamel" tint={SHELL} size={[W, 0.14, D]} position={[0, LOW[0] + 0.04, 0]} bevel={0.05} />
      <mesh material={lining} position={[0, (LOW[0] + LOW[1]) / 2, -D / 2 + 0.1]} receiveShadow>
        <boxGeometry args={[W - 0.24, LOW[1] - LOW[0], 0.06]} />
      </mesh>
      {[-1, 1].map((x) => (
        <mesh key={x} material={lining} position={[x * (W / 2 - 0.14), (LOW[0] + LOW[1]) / 2, 0]} receiveShadow>
          <boxGeometry args={[0.03, LOW[1] - LOW[0], D - 0.1]} />
        </mesh>
      ))}
      {[0.62, 1.42, 2.22].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <Block mat="glass" size={[W - 0.3, 0.04, D - 0.3]} cast={false} />
          <Block mat="steel" size={[W - 0.3, 0.06, 0.05]} position={[0, 0, D / 2 - 0.16]} />
        </group>
      ))}
      {/* the usual leftovers, and an empty middle shelf */}
      {[[-0.75, '#c9553a', 0.17, 0.46], [-0.3, '#d9a441', 0.13, 0.36], [0.62, '#5f8a54', 0.2, 0.3]].map(([x, tint, r, h]) => (
        <mesh key={String(x)} material={material('ceramic', tint as string)} position={[x as number, 0.64 + (h as number) / 2, 0.1]} castShadow>
          <cylinderGeometry args={[r as number, (r as number) * 1.05, h as number, 22]} />
        </mesh>
      ))}
      {[[0.7, '#e8e0cc', 0.16, 0.5], [0.3, '#9fb9d0', 0.12, 0.4]].map(([x, tint, r, h]) => (
        <mesh key={String(x)} material={material('ceramic', tint as string)} position={[x as number, 2.24 + (h as number) / 2, 0.1]} castShadow>
          <cylinderGeometry args={[(r as number) * 0.8, r as number, h as number, 22]} />
        </mesh>
      ))}
      {[0, 1].map((i) => (
        <Pop key={i} on={s.vars.bread > i} position={[-0.52 + i * 1.04, 1.45, 0.28]} rotation={[0, 0.12 - i * 0.3, 0]}>
          <Loaf scale={1.12} />
        </Pop>
      ))}
      {/* the freezer on top is the notice board of the flat */}
      <Block mat="enamel" tint={SHELL} size={[W, H - LOW[1] - 0.06, D + 0.2]} position={[0, TOP_Y, 0.1]} bevel={0.14} />
      <mesh material={material('steel')} position={[0, LOW[1] + 0.16, D / 2 + 0.24]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.04, 1.3, 6, 14]} />
      </mesh>
      <group position={[0, TOP_Y + 0.06, D / 2 + 0.21]}>
        {rota && span ? <Rota slots={rota.slots} from={span[0]} to={span[1]} /> : null}
        <Note text="去买" tint="#f2d468" on={s.vars.note === 1} at={[0.06, 0.06, 0.02]} turn={-0.06} />
        <mesh material={material('brass')} position={[0.86, 0.34, 0.07]} rotation={[Math.PI / 2, 0, 0]} visible={lockable}>
          <cylinderGeometry args={[0.04, 0.06, 0.14, 16]} />
        </mesh>
        <Pop on={lockable && holder === null} position={[0.86, 0.2, 0.12]}>
          <Key scale={1.05} />
        </Pop>
      </group>
      <HalfDoor side={-1} open={opening[0]}>
        <Note text="小明" tint="#f0bd62" on={s.vars.note1 === 1} at={[0, 0, 0]} turn={0.05} />
      </HalfDoor>
      <HalfDoor side={1} open={opening[1]}>
        <Note text="小红" tint="#8cc4e0" on={s.vars.note2 === 1} at={[0, 0, 0]} turn={-0.05} />
      </HalfDoor>
      <Pop on={lockable && holder !== null && !opening[0] && !opening[1]} position={[0, 1.7, D / 2 + 0.36]}>
        <Block mat="brass" size={[0.42, 0.36, 0.16]} position={[0, -0.16, 0]} bevel={0.06} />
        <mesh material={material('steel')} position={[0, 0.04, 0]} castShadow>
          <torusGeometry args={[0.13, 0.036, 10, 24, Math.PI]} />
        </mesh>
      </Pop>
    </group>
  );
}

function PlanCard({ plan, y, chosen, ok, live, onPick }: { plan: BreadPlan; y: number; chosen: boolean; ok: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live && !chosen);
  const out = useSpring(chosen ? 1 : hot ? 0.5 : 0, 260, 20);
  useFrame(() => {
    ref.current!.position.set(0.1 * out.current, y, 0.05 + 0.1 * out.current);
  });
  const [number, name] = BREAD_PLANS[plan - 1].name.split('：');
  return (
    <group ref={ref} {...handlers} onClick={live && !chosen ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="paper" tint={chosen ? '#ecd192' : '#c5b891'} size={[4.5, 0.5, 0.05]} bevel={0.03} />
      <Engraving text={number} height={0.43} weight={700} color="#7a2f1c" position={[-2.14, 0, 0.03]} align="left" />
      <Engraving text={name} height={0.43} weight={700} color="#1c1206" position={[-0.95, 0, 0.03]} align="left" />
      <mesh position={[2.04, 0, 0.03]}>
        <circleGeometry args={[0.1, 24]} />
        <meshBasicMaterial color={!chosen ? '#6a5f49' : ok ? '#2f9a5c' : '#e0503c'} toneMapped={false} />
      </mesh>
    </group>
  );
}

const total = (t: ReadonlyMap<number, number> | null) => (t ? [...t.values()].reduce((a, b) => a + b, 0) : null);

/** What stands on the slate: a question first, the engine's count of every interleaving afterwards. */
function slateLines(b: O05State, s: ExecState, over: boolean): ChalkLine[] {
  const bread: ChalkLine = { text: `冰箱里 ${s.vars.bread} 份面包`, color: s.vars.bread > 1 ? BAD_LIGHT : s.vars.bread === 1 ? '#f5d58a' : '#efe9d8' };
  if (b.round !== 1) {
    const tally = b.round === WARM_UP ? casualTally : tallyOf(1);
    if (!over) return [bread, { text: b.round === WARM_UP ? '各买各的会怎样？' : '有便签还会买重吗？', color: '#b9b49f' }];
    const all = `一共 ${total(tally)} 种次序`;
    if (b.round === 0 && s.vars.bread < 2) return [bread, { text: '这回没买重', color: OK_LIGHT }, { text: '换个次序再试', color: '#b9b49f' }];
    return [bread, { text: all }, { text: `${tally?.get(2) ?? 0} 种买了两份`, color: BAD_LIGHT }];
  }
  if (b.plan === null) return [{ text: '哪个方案不会出错？' }, { text: '挑一个试试', color: '#b9b49f' }];
  const v = planVerdict(b.plan);
  const tally = tallyOf(b.plan);
  if (v.ok) return [bread, { text: tally ? `一共 ${total(tally)} 种次序` : `查完 ${v.states} 个状态` }, { text: '次次正好一份', color: OK_LIGHT }];
  const wrong = [...(tally ?? [])].filter(([n]) => n !== 1);
  const worst = wrong.sort((x, y) => y[1] - x[1])[0];
  return [bread, { text: `一共 ${total(tally)} 种次序` }, { text: worst[0] === 0 ? `${worst[1]} 种谁也没买` : `${worst[1]} 种买了两份`, color: BAD_LIGHT }];
}

/** Act one: two roommates, one fridge, and the order in which they move. */
export function Kitchen({ b, here, live, act, rota, closing, run }: {
  b: O05State;
  /** This is the act being played: only then do people talk. */
  here: boolean;
  live: boolean;
  act: (a: O05Action) => void;
  rota: RelicData['timetable'] | null;
  closing: boolean;
  /** A schedule that replaces the player's once the chapter is over. */
  run: { readonly sys: System; readonly plan: BreadPlan | null; readonly schedule: readonly number[]; readonly states: readonly ExecState[]; readonly push: (p: number) => void } | null;
}) {
  const mine = useMemo(() => activeBread(b), [b]);
  const { sys, plan, schedule } = run ?? mine;
  const states = run?.states ?? mine.run.states;
  const secs = (k: number) => lasts(breadErrand(sys, states[k], schedule[k])) + 0.05;
  const sound = (k: number) => {
    const t = touches(sys.programs[schedule[k]].code[states[k].pcs[schedule[k]]]);
    if (!closing) sfx(t === 'key' ? 'relay' : t === 'fridge' ? 'press' : 'tick', { gain: 0.5 });
  };
  const { shown, clock } = usePlayback(schedule, sys, secs, sound);
  const s = states[Math.min(shown, states.length - 1)];
  const moving = shown < schedule.length ? schedule[shown] : null;
  const errand = useMemo(() => (moving === null ? null : breadErrand(sys, s, moving)), [sys, s, moving]);
  const ins = moving === null ? null : sys.programs[moving].code[s.pcs[moving]];
  const reaches = ins ? touches(ins) : 'none';
  const over = allDone(sys, s) && shown === schedule.length;
  const holder = s.vars.lock ? s.vars.lock - 1 : null;
  // both doors stay open once nobody needs the fridge, so the loaves can be counted
  const opening = [0, 1].map((p) => over || (moving === p && reaches === 'fridge')) as [boolean, boolean];
  const last = shown > 0 && moving === null ? shown - 1 : null;
  const bad = over && s.vars.bread !== 1;
  const picked = b.round === 1 && b.plan !== null ? planVerdict(b.plan) : null;
  const choosing = b.round === 1 && !run;
  const waitingForPlan = choosing && b.plan === null;

  return (
    <group>
      <Fridge s={s} opening={opening} lockable={plan === 5} holder={holder} rota={rota} />
      {[0, 1].map((p) => {
        const done = isDone(sys, s, p);
        const blocked = isBlocked(sys, s, p);
        const told = last !== null && schedule[last] === p ? toldStep(sys.programs[p].code[states[last].pcs[p]], states[last], s, p) : null;
        const outside = breadStation(sys, s, p) === DOOR;
        return (
          <Person
            key={p}
            look={LOOKS[p]}
            seed={p + 1}
            lefty={p === 0}
            home={breadStation(sys, s, p)}
            face={done || s.pcs[p] === 0 ? (p ? -0.35 : 0.35) : outside ? 0 : heading(AT_FRIDGE[p], [FRIDGE_AT[0], FRIDGE_AT[2] + 2.6])}
            errand={moving === p ? errand : null}
            clock={clock}
            mood={{ sad: (over && bad) || blocked ? 1 : 0, reach: holder === p ? 0.62 : 0 }}
            held={(loaded) => (loaded || carriesLoaf(sys, s, p) ? <Loaf scale={0.8} /> : holder === p ? <Key scale={0.8} /> : null)}
            live={live && !waitingForPlan}
            refusal={blocked ? `钥匙在${ROOMMATES[1 - p]}手里，等他还回来` : done ? '我的事做完了' : null}
            say={closing || !here ? null : blocked && moving === null ? '等钥匙' : told}
            tone={blocked ? 'coral' : undefined}
            beckon={here && schedule.length === 0}
            hint={done ? undefined : plainStep(sys.programs[p].code[s.pcs[p]], p)}
            onPush={() => (run ? run.push(p) : act({ type: 'step', proc: p }))}
          />
        );
      })}

      {choosing ? (
        <group position={[...RULES_AT]}>
          <Block mat="beech" tint="#a47a4e" size={[4.96, 2.5, 0.12]} position={[0.05, 0, -0.07]} bevel={0.04} />
          <Block mat="felt" tint="#3c4c44" size={[4.7, 2.24, 0.04]} position={[0.05, 0, 0]} cast={false} />
          {FIX_PLANS.map((p, i) => (
            <PlanCard key={p} plan={p} y={0.82 - i * 0.545} chosen={b.plan === p} ok={picked?.ok ?? false} live={live} onPick={() => act({ type: 'choosePlan', plan: p })} />
          ))}
        </group>
      ) : (
        <Chalkboard position={RULES_AT} width={4.7} height={2.2} lines={plan === null ? [{ text: '没有约定', size: 0.62 }, { text: '各看各的', color: '#c9c4ae' }, { text: '没有就去买', color: '#c9c4ae' }] : [{ text: BREAD_PLANS[plan - 1].name.split('：')[0], size: 0.62 }, { text: BREAD_PLANS[plan - 1].name.split('：')[1], color: '#f5d58a' }]} />
      )}
      <Chalkboard position={[SLATE_AT[0] - 0.55, 2.38, SLATE_AT[2] - 0.38]} rotation={[-0.14, 0, 0]} width={3.4} height={1.6} tint="#2b2f35" lines={slateLines(b, s, over)} />

      {[0, 1].map((p) => (
        <StepList
          key={`${p}-${plan}`}
          position={CLIPS[p]}
          rotation={[-0.86, 0, 0]}
          title={ROOMMATES[p]}
          tint={LOOKS[p].coat}
          lines={sys.programs[p].code.map((x) => plainStep(x, p))}
          next={s.pcs[p]}
          blocked={isBlocked(sys, s, p)}
          live={live && !waitingForPlan}
          onPick={() => (run ? run.push(p) : act({ type: 'step', proc: p }))}
        />
      ))}
      <Beads position={RAIL_AT} order={schedule.slice(0, shown + (moving === null ? 0 : 1))} tints={[LOOKS[0].coat, LOOKS[1].coat]} slots={8} />
      <PushButton position={RESET_AT} rotation={[0.55, 0, 0]} radius={0.36} color="#c98a4a" disabled={!live || schedule.length === 0} onPress={() => act({ type: 'clear' })}>
        <Engraving text="重来" height={0.31} weight={700} color="#1b1206" position={[0, 0.29, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </PushButton>
      <Pop on={choosing && picked !== null && !picked.ok} position={[RESET_AT[0], RESET_AT[1], RESET_AT[2] - 1.2]}>
        <PushButton position={[0, 0, 0]} rotation={[0.55, 0, 0]} radius={0.36} color="#d8604a" disabled={!live || !picked || picked.ok} onPress={() => act({ type: 'counterexample' })}>
          <Engraving text="反例" height={0.31} weight={700} color="#1b0d06" position={[0, 0.29, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </PushButton>
      </Pop>
    </group>
  );
}
