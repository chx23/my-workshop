import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { isBlocked, isDeadlocked, isDone, type ExecState, type System } from '../../engine/interleave.ts';
import type { DiningStrategy } from '../../engine/programs.ts';
import { activeRun, cycleOf, FIX_STRATEGIES, FORKS, N, strategyName, strategyVerdict, systemOf, type O07Action, type O07State } from '../../levels/O07.runtime.ts';
import { BAD_LIGHT, OK_LIGHT } from '../parts.tsx';
import { DINERS } from './Doll.tsx';
import { lasts, plainTable, tableErrand, tableFace, tableSpot, whyTable } from './errands.ts';
import { forkAngle, RULE_CARDS_AT, SEAT_PEGS_AT, SEAT_R, seatAngle, TABLE_AT, TABLE_BOARD_AT, TABLE_GO_AT, TABLE_R, TABLE_Y } from './layout.ts';
import { Person } from './Person.tsx';
import { usePlayback } from './playback.ts';
import { Chalkboard, Loaf, MealBox, Pop, Token, type ChalkLine } from './props.tsx';

const local = (angle: number, r: number): [number, number] => [r * Math.sin(angle), r * Math.cos(angle)];

const tine = new THREE.CapsuleGeometry(0.013, 0.17, 4, 8);
function Fork() {
  const m = material('steel', '#e2e6ea');
  return (
    <group>
      <mesh material={m} position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.7]} castShadow>
        <capsuleGeometry args={[0.032, 0.5, 6, 12]} />
      </mesh>
      <mesh material={m} position={[0, 0, -0.17]} scale={[0.085, 0.022, 0.075]} castShadow>
        <sphereGeometry args={[1, 20, 14]} />
      </mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => (
        <mesh key={x} geometry={tine} material={m} position={[x * 0.042, 0.008, -0.31]} rotation={[Math.PI / 2 + 0.08, 0, 0]} castShadow />
      ))}
    </group>
  );
}

/** One fork: on the cloth between two diners, or upright in the hand of the one who has it. */
function ForkAt({ k, owner }: { k: number; owner: number | null }) {
  const ref = useRef<THREE.Group>(null);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  const up = useSpring(owner === null ? 0 : 1, 130, 16);
  useFrame((_, dt) => {
    const g = ref.current!;
    const a = forkAngle(k);
    if (owner === null) {
      const [x, z] = local(a, 1.72);
      goal.set(x, 0.05, z);
    } else {
      // the hand on this side of the owner: left for fork `owner`, right for the next one
      const side = owner === k ? -1 : 1;
      const [x, z] = local(seatAngle(owner) + side * 0.24, 2.22);
      goal.set(x, 0.42, z);
    }
    const snap = first.current || stageBridge.motionReduced();
    first.current = false;
    const far = Math.hypot(goal.x - g.position.x, goal.z - g.position.z);
    goal.y += snap ? 0 : Math.min(0.5, far * 0.55);
    g.position.lerp(goal, snap ? 1 : 1 - Math.exp(-11 * Math.min(dt, 0.05)));
    g.rotation.set(1.15 * up.current, owner === null ? a : seatAngle(owner), 0, 'YXZ');
  });
  return (
    <group ref={ref} scale={1.3}>
      <Fork />
    </group>
  );
}

const STEP = (2 * Math.PI) / N;
const arc = new THREE.TorusGeometry(TABLE_R + 0.13, 0.068, 12, 40, STEP * 0.72);
const tip = new THREE.ConeGeometry(0.19, 0.36, 24);
/** "I wait for the one who has my fork." Five of them bite into each other's tail when it locks. */
function WaitArc({ from, to, on, hot }: { from: number; to: number; on: boolean; hot: boolean }) {
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const root = useRef<THREE.Group>(null);
  const k = useSpring(on ? 1 : 0, 90, 14);
  const base = useMemo(() => new THREE.Color('#ff4a36'), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    root.current!.visible = k.current > 0.02;
    root.current!.scale.set(1, Math.max(0.01, k.current), 1);
    if (!root.current!.visible) return;
    t.current += stageBridge.motionReduced() ? 0 : dt;
    glow.current!.color.copy(base).multiplyScalar(hot ? 1.5 + 0.5 * Math.sin(t.current * 5 - from) : 0.85);
  });
  const forward = (to - from + N) % N === 1;
  const mid = seatAngle(from) + (forward ? STEP / 2 : -STEP / 2);
  const end = mid + (forward ? 1 : -1) * STEP * 0.38;
  const [x, z] = local(end, TABLE_R + 0.13);
  const mat = <meshBasicMaterial ref={glow} color={BAD_LIGHT} toneMapped={false} />;
  return (
    <group ref={root} visible={false}>
      {/* the torus starts at +x and runs towards −z once it lies flat */}
      <mesh geometry={arc} rotation={[-Math.PI / 2, 0, mid - Math.PI / 2 - STEP * 0.36]}>
        {mat}
      </mesh>
      <mesh geometry={tip} position={[x, 0, z]} rotation={[Math.PI / 2, end + (forward ? Math.PI / 2 : -Math.PI / 2), 0, 'YXZ']}>
        <meshBasicMaterial color="#ff6a55" toneMapped={false} />
      </mesh>
    </group>
  );
}

function RuleCard({ id, x, chosen, ok, live, onPick }: { id: DiningStrategy; x: number; chosen: boolean; ok: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live && !chosen);
  const out = useSpring(chosen ? 1 : hot ? 0.5 : 0, 260, 20);
  useFrame(() => {
    ref.current!.position.set(x, 0.08 * out.current, 0.05 + 0.12 * out.current);
  });
  return (
    <group ref={ref} {...handlers} onClick={live && !chosen ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPick())) : undefined}>
      <Block mat="walnut" tint="#7c5638" size={[2.3, 0.86, 0.06]} position={[0, 0, -0.03]} bevel={0.03} />
      <Block mat="paper" tint={chosen ? '#ecd192' : '#c5b891'} size={[2.16, 0.72, 0.05]} bevel={0.03} />
      <Engraving text={strategyName(id)} height={0.5} weight={700} color="#1c1206" position={[chosen ? -0.13 : 0, 0, 0.03]} />
      <mesh position={[0.94, 0, 0.03]} visible={chosen}>
        <circleGeometry args={[0.1, 24]} />
        <meshBasicMaterial color={ok ? '#2f9a5c' : '#e0503c'} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Furniture({ boxes, loaves }: { boxes: number; loaves: number }) {
  return (
    <group>
      <mesh material={material('walnut', '#8f6444')} position={[0, 0.08, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.95, 1.1, 0.16, 56]} />
      </mesh>
      <mesh material={material('walnut', '#8f6444')} position={[0, 0.6, 0]} castShadow>
        <cylinderGeometry args={[0.26, 0.4, 0.95, 36]} />
      </mesh>
      <mesh material={material('walnut', '#a97a52')} position={[0, TABLE_Y - 0.07, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[TABLE_R, TABLE_R - 0.06, 0.14, 96]} />
      </mesh>
      <mesh material={material('felt', '#37474f')} position={[0, TABLE_Y + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[TABLE_R - 0.16, 96]} />
      </mesh>
      <mesh material={material('felt', '#a8925f')} position={[0, TABLE_Y + 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[TABLE_R - 0.34, TABLE_R - 0.26, 96]} />
      </mesh>
      {/* the bread that was bought and the boxes that came: dinner */}
      <group position={[0, TABLE_Y, 0]}>
        <mesh material={material('beech', '#a77c54')} position={[0, 0.04, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.78, 0.74, 0.07, 56]} />
        </mesh>
        {Array.from({ length: Math.min(4, boxes) }, (_, i) => (
          <group key={i} position={[-0.23 + (i % 2) * 0.46, 0.07, -0.38 + Math.floor(i / 2) * 0.4]} rotation={[0, i * 0.12 - 0.18, 0]}>
            <MealBox scale={0.52} />
          </group>
        ))}
        {Array.from({ length: Math.min(2, loaves) }, (_, i) => (
          <group key={i} position={[-0.26 + i * 0.52, 0.06, 0.45 - i * 0.02]} rotation={[0, 0.25 - i * 0.5, 0]}>
            <Loaf scale={0.6} />
          </group>
        ))}
      </group>
      {boxes + loaves === 0 ? (
        <group position={[0, TABLE_Y + 0.07, 0]}>
          <mesh material={material('ceramic', '#5f8a8a')} position={[0, 0.24, 0]} scale={[1, 0.86, 1]} castShadow>
            <sphereGeometry args={[0.29, 32, 24]} />
          </mesh>
          <mesh material={material('ceramic', '#5f8a8a')} position={[0.32, 0.3, 0]} rotation={[0, 0, -0.85]} castShadow>
            <cylinderGeometry args={[0.04, 0.075, 0.32, 14]} />
          </mesh>
          <mesh material={material('brass')} position={[0, 0.52, 0]}>
            <sphereGeometry args={[0.05, 16, 12]} />
          </mesh>
        </group>
      ) : null}
      {Array.from({ length: N }, (_, i) => {
        const [x, z] = local(seatAngle(i), 1.72);
        const [cx, cz] = local(seatAngle(i), 1.14);
        const [sx, sz] = local(seatAngle(i), SEAT_R);
        const [fx, fz] = local(forkAngle(i), 1.16);
        return (
          <group key={i}>
            <mesh material={material('ceramic', '#b9b2a2')} position={[x, TABLE_Y + 0.03, z]} castShadow receiveShadow>
              <cylinderGeometry args={[0.4, 0.28, 0.05, 44]} />
            </mesh>
            <mesh material={material('ceramic', DINERS[i].coat)} position={[x, TABLE_Y + 0.058, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <ringGeometry args={[0.29, 0.33, 44]} />
            </mesh>
            {/* a tent card with the diner's number, always turned to the viewer */}
            <group position={[cx, TABLE_Y + 0.2, cz]} rotation={[-0.45, 0, 0]}>
              <Block mat="enamel" tint={DINERS[i].coat} size={[0.46, 0.44, 0.04]} bevel={0.03} />
              <Engraving text={String(i)} mono height={0.48} weight={700} color="#fff4dc" position={[0, 0, 0.022]} />
            </group>
            <mesh material={material('enamel', '#c9b88c')} position={[fx, TABLE_Y + 0.02, fz]} receiveShadow>
              <cylinderGeometry args={[0.24, 0.25, 0.03, 36]} />
            </mesh>
            <Engraving text={String(i)} mono height={0.52} weight={700} color="#1c1206" position={[fx, TABLE_Y + 0.038, fz]} rotation={[-Math.PI / 2, 0, 0]} />
            <mesh material={material('walnut', '#7c5638')} position={[sx, 0.09, sz]} castShadow receiveShadow>
              <cylinderGeometry args={[0.52, 0.56, 0.16, 36]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** The waiter's board: one place fewer than there are diners. */
function SeatBoard({ left }: { left: number }) {
  const n = N - 1;
  return (
    <group position={[...SEAT_PEGS_AT]} rotation={[-0.4, 0.2, 0]}>
      <Block mat="walnut" tint="#8f6444" size={[2.5, 1.4, 0.12]} bevel={0.05} />
      <Block mat="felt" tint={left ? '#2c3b38' : '#6e2f26'} size={[2.34, 0.74, 0.04]} position={[0, -0.2, 0.06]} cast={false} />
      <Engraving text={`还有 ${left} 个座位`} height={0.4} weight={700} color="#f0e2c2" position={[0, 0.44, 0.07]} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[(i - (n - 1) / 2) * 0.54, -0.2, 0.12]}>
          <Pop on={i < left}>
            <Token kind="full" />
          </Pop>
        </group>
      ))}
    </group>
  );
}

/** Act three: five friends, five forks, and everyone needs two. */
export function Table({ c, here, live, act, run, closing, boxes, loaves }: {
  c: O07State;
  /** This is the act being played: only then do people talk. */
  here: boolean;
  live: boolean;
  act: (a: O07Action) => void;
  run: { readonly sys: System; readonly schedule: readonly number[]; readonly states: readonly ExecState[]; readonly push: (p: number) => void } | null;
  closing: boolean;
  boxes: number;
  loaves: number;
}) {
  const mine = useMemo(() => activeRun(c), [c]);
  const fixing = c.round === 1 && !run;
  const strategy = mine.strategy;
  const sys = run?.sys ?? systemOf(strategy);
  const schedule = run?.schedule ?? mine.schedule;
  const states = run?.states ?? mine.run.states;
  const secs = (k: number) => lasts(tableErrand(sys, states[k], schedule[k])) + 0.04;
  const sound = (k: number) => {
    const ins = sys.programs[schedule[k]].code[states[k].pcs[schedule[k]]];
    if (!closing) sfx(ins.op === 'acquire' ? 'pluck' : 'tick', { gain: 0.45 });
  };
  const { shown, clock } = usePlayback(schedule, sys, secs, sound);
  const s = states[Math.min(shown, states.length - 1)];
  const moving = shown < schedule.length ? schedule[shown] : null;
  const settled = moving === null;
  const errand = useMemo(() => (moving === null ? null : tableErrand(sys, s, moving)), [sys, s, moving]);
  const stuck = settled && isDeadlocked(sys, s);
  const cycle = useMemo(() => (stuck && !run ? cycleOf(strategy, schedule) : null), [stuck, run, strategy, schedule]);
  const waits = Array.from({ length: N }, (_, p) => {
    if (!isBlocked(sys, s, p)) return null;
    const ins = sys.programs[p].code[s.pcs[p]];
    return ins.op === 'acquire' ? (s.vars[ins.v] ?? 0) - 1 : null;
  });
  const v = fixing && c.strategy ? strategyVerdict(c.strategy) : null;
  const idle = fixing && c.strategy === null;
  const full = Array.from({ length: N }, (_, p) => isDone(sys, s, p)).filter(Boolean).length;

  const board: ChalkLine[] = stuck
    ? [{ text: '死锁：每人握一把，等一把', size: 0.56, color: BAD_LIGHT }]
    : idle
      ? [{ text: '换哪条规矩就不会卡死？', size: 0.56 }]
      : v && settled && schedule.length === 0
        ? [{ text: v.ok ? `查完 ${v.states} 个状态，没有死锁` : `有一种走法，${v.deadlock?.length} 步就卡死`, size: 0.56, color: v.ok ? OK_LIGHT : BAD_LIGHT }]
        : full
          ? [{ text: `${full} 个人吃完了`, size: 0.56, color: OK_LIGHT }]
          : [{ text: strategy === 'naive' && !run ? '先拿左边，再拿右边' : strategyName(run ? (c.strategy && strategyVerdict(c.strategy).ok ? c.strategy : 'ordered') : strategy), size: 0.56 }];

  return (
    <group>
      <Chalkboard position={TABLE_BOARD_AT} width={6.6} height={0.86} lines={board} />
      {fixing ? (
        <group position={[...RULE_CARDS_AT]}>
          {FIX_STRATEGIES.map((id, i) => (
            <RuleCard key={id} id={id} x={(i - 1) * 2.42} chosen={c.strategy === id} ok={v?.ok ?? false} live={live} onPick={() => act({ type: 'chooseStrategy', strategy: id })} />
          ))}
        </group>
      ) : null}
      <group position={[...TABLE_AT]}>
        <Furniture boxes={boxes} loaves={loaves} />
        <group position={[0, TABLE_Y, 0]}>
          {FORKS.map((f, k) => (
            <ForkAt key={f} k={k} owner={s.vars[f] ? s.vars[f] - 1 : null} />
          ))}
          <group position={[0, 0.1, 0]}>
            {waits.map((q, p) => (
              <WaitArc key={p} from={p} to={q ?? (p + 1) % N} on={q !== null} hot={cycle !== null} />
            ))}
          </group>
        </group>
      </group>
      {Array.from({ length: N }, (_, p) => {
        const ins = sys.programs[p].code[s.pcs[p]];
        const blocked = isBlocked(sys, s, p);
        const done = isDone(sys, s, p);
        const why = blocked ? whyTable(ins) : null;
        return (
          <Person
            key={p}
            look={DINERS[p]}
            seed={p + 6}
            home={tableSpot(sys, s, p)}
            face={tableFace(p)}
            errand={moving === p ? errand : null}
            clock={clock}
            mood={{ sad: blocked ? 1 : 0 }}
            live={live && !idle}
            refusal={why ?? (done ? '我吃完了' : null)}
            say={closing || !here ? null : why}
            hint={ins ? plainTable(ins) : undefined}
            tone={blocked ? 'coral' : undefined}
            height={2.35}
            beckon={here && schedule.length === 0}
            onPush={() => (run ? run.push(p) : act({ type: 'step', proc: p }))}
          />
        );
      })}
      {s.vars.seats !== undefined ? <SeatBoard left={s.vars.seats} /> : null}
      {run || !here ? null : (
        <PushButton position={TABLE_GO_AT} rotation={[0.5, 0, 0]} radius={0.42} color="#c98a4a" disabled={!live || schedule.length === 0} onPress={() => act({ type: 'clear' })}>
          <Engraving text="重来" height={0.38} weight={700} color="#1b1206" position={[0, 0.34, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </PushButton>
      )}
    </group>
  );
}
