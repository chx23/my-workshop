import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { Label, type V3 } from '../../../../platform/three/primitives.tsx';
import { isBlocked, isDone, replay, type ExecState, type System } from '../../engine/interleave.ts';
import { pcSystem } from '../../engine/programs.ts';
import { BUFFER, bufferSlots, cfgKey, SEM_FIELDS, SEM_MAX, soloFill, SYS0, verdictOf, type O06Action, type O06State, type SemField } from '../../levels/O06.runtime.ts';
import { BAD_LIGHT, OK_LIGHT } from '../parts.tsx';
import { COURIER, LOOKS, type Look } from './Doll.tsx';
import { hasBox, heading, holding, lasts, pegOf, plainRack, rackErrand, rackStation, whyRack } from './errands.ts';
import { HALL, HALL_GO_AT, LISTS, PEG_GAP, PEGS, RACK_AT, RACK_HOMES, RACK_R } from './layout.ts';
import { Person } from './Person.tsx';
import { usePlayback } from './playback.ts';
import { Chalkboard, Key, Loaf, MealBox, Pop, StepList, Token, type ChalkLine } from './props.tsx';

/** The courier brings dinner, 阿德 fetches it: producer and consumer of the course. */
const RACK_WHO: readonly { readonly role: string; readonly look: Look }[] = [{ role: '外卖员是生产者', look: COURIER }, { role: '阿德是消费者', look: LOOKS[2] }];

const TILT = 0.42;
const SLOT_R = RACK_R * 0.6;
const slotAngle = (k: number) => ((k + 0.5) / BUFFER) * Math.PI * 2;
const slotAt = (k: number): V3 => [SLOT_R * Math.sin(slotAngle(k)), 0.09, -SLOT_R * Math.cos(slotAngle(k))];

/** Two flags that walk round the ring: where the next box goes, and which box is taken next. */
function Flag({ slot, text, tint, side }: { slot: number; text: string; tint: string; side: -1 | 1 }) {
  const ref = useRef<THREE.Group>(null);
  // always the short way on, never back round the ring
  const turn = useRef({ slot, at: slotAngle(slot) });
  if (turn.current.slot !== slot) {
    const d = (((slotAngle(slot) - turn.current.at) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    turn.current = { slot, at: turn.current.at + d };
  }
  const a = useSpring(turn.current.at + side * 0.24, 90, 15);
  useFrame(() => {
    const r = RACK_R + 0.1;
    ref.current!.position.set(r * Math.sin(a.current), 0.06, -r * Math.cos(a.current));
  });
  return (
    <group ref={ref}>
      <group rotation={[-TILT, 0, 0]}>
        <mesh material={material('steel')} position={[0, 0.3, 0]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 0.6, 10]} />
        </mesh>
        <Block mat="enamel" tint={tint} size={[0.52, 0.46, 0.05]} position={[0, 0.72, 0]} bevel={0.03} />
        <Engraving text={text} height={0.44} weight={700} color="#170e04" position={[0, 0.72, 0.03]} />
      </group>
    </group>
  );
}

function Rack({ sys, s, lost }: { sys: System; s: ExecState; lost: 'over' | 'under' | null }) {
  const { first, next, occupied } = bufferSlots(sys, s);
  return (
    <group position={[...RACK_AT]}>
      {/* a stand of turned beech with a lazy Susan on top */}
      <mesh material={material('beech', '#8f6a48')} position={[0, -1.14, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.95, 1.1, 0.16, 48]} />
      </mesh>
      <mesh material={material('beech', '#a77c54')} position={[0, -0.62, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.34, 1.1, 32]} />
      </mesh>
      <group rotation={[TILT, 0, 0]}>
        <mesh material={material('beech', '#a77c54')} position={[0, -0.05, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[RACK_R, RACK_R - 0.08, 0.14, 72]} />
        </mesh>
        <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <torusGeometry args={[RACK_R, 0.045, 12, 96]} />
        </mesh>
        {Array.from({ length: BUFFER }, (_, k) => (
          <group key={k}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.026, 0]} receiveShadow material={material('felt', occupied.has(k) ? '#8a6a34' : '#35505a')}>
              <ringGeometry args={[0.32, RACK_R - 0.1, 40, 1, Math.PI / 2 - slotAngle(k) - Math.PI / BUFFER + 0.05, (2 * Math.PI) / BUFFER - 0.1]} />
            </mesh>
            <group rotation={[0, -slotAngle(k) - Math.PI / BUFFER, 0]}>
              <Block mat="walnut" size={[0.06, 0.34, RACK_R - 0.42]} position={[0, 0.18, -(RACK_R + 0.32) / 2]} bevel={0.02} />
            </group>
            <Pop on={occupied.has(k)} position={slotAt(k)} rotation={[0, -slotAngle(k) * 0.12, 0]}>
              <MealBox scale={1.05} />
            </Pop>
          </group>
        ))}
        <mesh material={material('brass')} position={[0, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.16, 0.4, 28]} />
        </mesh>
        <Flag slot={next} text="放" tint="#e0a63c" side={-1} />
        <Flag slot={first} text="取" tint="#5aa5c8" side={1} />
      </group>
      {/* what a wrong number of tokens leads to: dinner on the floor, or a grab at nothing */}
      <Pop on={lost === 'over'} position={[-0.5, -1.24, 2.0]} rotation={[0.2, 0.5, 1.75]}>
        <MealBox scale={1.05} />
      </Pop>
      <Pop on={lost === 'over'} position={[-0.35, -1.23, 2.05]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.85, 0.95, 48]} />
          <meshBasicMaterial color={BAD_LIGHT} toneMapped={false} />
        </mesh>
      </Pop>
    </group>
  );
}

const PEG_NAME: Record<SemField, string> = { empty: '空位牌', full: '取餐牌', mutex: '钥匙' };
/** A semaphore you can count: as many tokens hang here as its value says. */
function PegBoard({ field, value, setting, blocked, live, tag, onSet }: { field: SemField; value: number; setting: boolean; blocked: boolean; live: boolean; tag: boolean; onSet: (v: number) => void }) {
  const at = PEGS[pegOf(field)];
  const n = setting ? SEM_MAX : field === 'mutex' ? Math.max(1, value) : Math.max(BUFFER, value);
  const width = Math.max(2.4, n * PEG_GAP + 0.34);
  return (
    <group position={[...at]} rotation={[-0.5, 0, 0]}>
      <Block mat="walnut" tint="#8f6444" size={[width, 1.36, 0.12]} bevel={0.05} />
      <Block mat="felt" tint={blocked ? '#6e2f26' : '#2c3b38'} size={[width - 0.16, 0.74, 0.04]} position={[0, -0.18, 0.06]} cast={false} />
      <Engraving text={PEG_NAME[field]} height={0.36} weight={700} color="#f0e2c2" position={[-width / 2 + 0.14, 0.44, 0.07]} align="left" />
      {Array.from({ length: n }, (_, k) => (
        <Peg key={k} x={(k - (n - 1) / 2) * PEG_GAP} on={k < value} field={field} live={live && setting} onPick={() => onSet(k + 1 === value ? k : k + 1)} />
      ))}
      {tag ? (
        <Label position={[width / 2 - 0.62, 0.44, 0.1]} size="sm" tone={value <= 0 ? 'coral' : 'default'}>
          <span className="mono">
            {field} = {value}
          </span>
        </Label>
      ) : null}
    </group>
  );
}
function Peg({ x, on, field, live, onPick }: { x: number; on: boolean; field: SemField; live: boolean; onPick: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[x, -0.18, 0.08]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('tick'), onPick())) : undefined}>
      <mesh visible={false}>
        <boxGeometry args={[PEG_GAP, 0.72, 0.2]} />
      </mesh>
      <mesh material={material('brass', hot ? '#ffe0a0' : undefined)} position={[0, 0.12, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.045, 0.16, 14]} />
      </mesh>
      <Pop on={on} position={[0, 0, 0.09]}>
        {field === 'mutex' ? <group position={[0, 0.12, 0]}><Key scale={0.72} /></group> : <Token kind={field} />}
      </Pop>
    </group>
  );
}

const SHORT = { deadlock: '死锁', violation: '出错了', small: '没用满', ok: '一切正常' } as const;

/** Act two: a rack with three places between someone who brings and someone who takes. */
export function Hall({ b, here, live, act, run, closing, loaves }: {
  b: O06State;
  /** Bread from the kitchen: what the race for it left behind. */
  loaves: number;
  /** This is the act being played: only then do people talk. */
  here: boolean;
  live: boolean;
  act: (a: O06Action) => void;
  run: { readonly sys: System; readonly schedule: readonly number[]; readonly states: readonly ExecState[]; readonly push: (p: number) => void } | null;
  closing: boolean;
}) {
  const setting = b.round === 1 && !run;
  const checked = setting && b.checked === cfgKey(b.cfg);
  const mine = useMemo(() => {
    const sys = b.round === 0 ? SYS0 : pcSystem(b.cfg);
    const v = checked ? verdictOf(b.cfg) : null;
    const schedule = b.round === 0 ? b.schedule : !v ? [] : v.kind === 'small' ? soloFill(b.cfg) : v.witness;
    return { sys, schedule, states: replay(sys, schedule).states };
  }, [b.round, b.cfg, b.schedule, checked]);
  const { sys, schedule, states } = run ?? mine;
  const secs = (k: number) => lasts(rackErrand(sys, states[k], schedule[k])) + 0.04;
  const sound = (k: number) => {
    const ins = sys.programs[schedule[k]].code[states[k].pcs[schedule[k]]];
    if (!closing) sfx(ins.op === 'store' ? 'press' : ins.op === 'P' || ins.op === 'V' ? 'tick' : 'hover', { gain: 0.45 });
  };
  const { shown, clock } = usePlayback(schedule, sys, secs, sound, setting ? 6 : 2.4);
  const s = states[Math.min(shown, states.length - 1)];
  const moving = shown < schedule.length ? schedule[shown] : null;
  const errand = useMemo(() => (moving === null ? null : rackErrand(sys, s, moving)), [sys, s, moving]);
  const settled = moving === null;
  const verdict = checked && settled ? verdictOf(b.cfg) : null;
  const lost = s.violation === null ? null : s.vars.count > BUFFER ? ('over' as const) : s.vars.count < 0 ? ('under' as const) : null;
  const { count } = s.vars;
  const board: ChalkLine[] = verdict
    ? [{ text: SHORT[verdict.kind], size: 0.6, color: verdict.ok ? OK_LIGHT : BAD_LIGHT }, { text: verdict.ok ? `查了 ${verdict.states} 种` : lost === 'over' ? '放多了' : lost === 'under' ? '取空了' : verdict.kind === 'deadlock' ? '谁也动不了' : verdict.kind === 'small' ? '白占地方' : '数错了', color: '#c9c4ae' }]
    : setting && settled
      ? [{ text: '牌数对吗？', size: 0.48 }, { text: '先猜再查', color: '#c9c4ae' }]
      : [{ text: `架上 ${Math.max(0, count)} 份`, size: 0.56 }, { text: `最多 ${BUFFER} 份`, color: '#c9c4ae' }];

  return (
    <group>
      <Rack sys={sys} s={s} lost={lost} />
      <group position={[HALL - 3.6, 0, -2.3]}>
        <mesh material={material('beech', '#a77c54')} position={[0, 0.94, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.72, 0.7, 0.1, 44]} />
        </mesh>
        {[0.5, 2.6, 4.7].map((q) => (
          <mesh key={q} material={material('beech', '#8f6a48')} position={[0.44 * Math.sin(q), 0.45, 0.44 * Math.cos(q)]} rotation={[-0.14 * Math.cos(q), 0, 0.14 * Math.sin(q)]} castShadow>
            <cylinderGeometry args={[0.055, 0.045, 0.94, 14]} />
          </mesh>
        ))}
        {Array.from({ length: Math.min(2, loaves) }, (_, i) => (
          <group key={i} position={[-0.06 + i * 0.12, 0.98, -0.24 + i * 0.46]} rotation={[0, 0.2 - i * 0.45, 0]}>
            <Loaf scale={1.05} />
          </group>
        ))}
      </group>
      <Chalkboard position={[HALL, 4.75, -3.42]} width={2.3} height={1.5} lines={board} />
      {[0, 1].map((p) => {
        const who = RACK_WHO[p];
        const { code } = sys.programs[p];
        const done = isDone(sys, s, p);
        const blocked = s.violation === null && isBlocked(sys, s, p);
        const at = rackStation(sys, s, p);
        const last = shown > 0 && settled && schedule[shown - 1] === p;
        const keyed = holding(sys, s, p, 'mutex', 'mutex');
        const token = p === 0 ? (holding(sys, s, p, 'empty', 'full') ? (s.pcs[0] > code.findIndex((x) => x.op === 'store') ? 'full' : 'empty') : null) : holding(sys, s, p, 'full', 'empty') ? (s.pcs[1] > code.findIndex((x) => x.op === 'store') ? 'empty' : 'full') : null;
        const box = hasBox(sys, s, p) && !(p === 1 && lost === 'under');
        return (
          <group key={p}>
            <Person
              look={who.look}
              seed={p + 4}
              lefty={p === 0}
              home={at}
              face={at === RACK_HOMES[p] ? (p ? -0.3 : 0.3) : Math.abs(at[0] - HALL) < 2.5 && at[1] < 2 ? heading(at, [HALL, 2.6]) : p ? -0.12 : 0.12}
              errand={moving === p ? errand : null}
              clock={clock}
              mood={{ sad: (blocked && (!setting || checked)) || lost !== null ? 1 : 0, both: box ? 1 : 0, reach: keyed && !box ? 0.55 : 0 }}
              held={() => (keyed ? <Key scale={0.8} /> : null)}
              front={(loaded) => (
                <group>
                  {box || (loaded && p === 0) ? <MealBox scale={0.9} /> : null}
                  {token ? <group position={[0, box ? 0.25 : 0.34, box ? 0.33 : -0.16]}><Token kind={token} scale={0.95} /></group> : null}
                </group>
              )}
              live={live && (!setting || run !== null)}
              refusal={blocked ? whyRack(code[s.pcs[p]], s) : done ? '我的事做完了' : null}
              say={closing || !here || (setting && !checked) ? null : blocked && settled ? whyRack(code[s.pcs[p]], s) : last && lost === 'under' ? '架上什么也没有' : last && lost === 'over' ? '没地方放了' : null}
              tone={blocked || lost ? 'coral' : undefined}
              beckon={here && !setting && schedule.length === 0}
              hint={done ? undefined : plainRack(code[s.pcs[p]], p)}
              onPush={() => (run ? run.push(p) : act({ type: 'step', proc: p }))}
            />
            <StepList
              position={LISTS[p]}
              title={who.role}
              tint={who.look.coat}
              lines={code.map((x) => plainRack(x, p))}
              next={s.pcs[p]}
              blocked={blocked && (!setting || checked)}
              live={live}
              row={0.43}
              width={3.8}
              onPick={() => (setting ? undefined : run ? run.push(p) : act({ type: 'step', proc: p }))}
              onSwap={p === 0 && setting ? () => act({ type: 'setOrder', order: b.cfg.producerOrder === 'emptyFirst' ? 'mutexFirst' : 'emptyFirst' }) : undefined}
            />
          </group>
        );
      })}
      {SEM_FIELDS.map((f) => (
        <PegBoard key={f} field={f} value={s.vars[f]} setting={setting && !checked} tag={here} live={live} blocked={settled && (!setting || checked) && [0, 1].some((p) => isBlocked(sys, s, p) && sys.programs[p].code[s.pcs[p]].op === 'P' && (sys.programs[p].code[s.pcs[p]] as { v: string }).v === f)} onSet={(value) => act({ type: 'setSem', field: f, value })} />
      ))}
      {run || !here ? null : setting ? (
        <PushButton position={HALL_GO_AT} rotation={[0.5, 0, 0]} radius={0.5} color={verdict?.ok ? '#5fb27d' : '#e0a63c'} lit={verdict?.ok} disabled={!live || checked} onPress={() => act({ type: 'check' })}>
          <Engraving text="检查" height={0.42} weight={700} color="#1b1206" position={[0, 0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </PushButton>
      ) : (
        <PushButton position={HALL_GO_AT} rotation={[0.5, 0, 0]} radius={0.42} color="#c98a4a" disabled={!live || schedule.length === 0} onPress={() => act({ type: 'clear' })}>
          <Engraving text="重来" height={0.36} weight={700} color="#1b1206" position={[0, 0.34, 0]} rotation={[-Math.PI / 2, 0, 0]} />
        </PushButton>
      )}
    </group>
  );
}
