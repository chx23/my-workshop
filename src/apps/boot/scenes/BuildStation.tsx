import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { Knob, PushButton, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { KEY_NAMES, LIMIT_BEATS, PRESSES, runPlan, SLICES, WAY_NAME, WAYS, type PlanRun } from '../engine/plan.ts';
import { DOING, EVERY_REGISTER, type Saved, type Way } from '../engine/system.ts';
import { findings, regName, SECONDS, thousands } from '../model.ts';
import { chip } from './chips.ts';
import { HUE, Lamps, pave, Plate, portion, route, rowsOf, type StationProps } from './parts.tsx';

/** Colours of the three programs and of the work of changing between them. */
const HUES = ['#5fd8ff', '#6df0b4', '#ffc466', '#ff7d5c'] as const;
const ROWS = ['读硬盘', '算总数', '显示打字', '切换和中断'] as const;
const HEAD = { disk: -8.6, keys: -3.3 } as const;
const GAP = 1.55;
const KNOB: V3 = [1.55, 0, 3.1];
const DIP = { x: 7.9, z: 3.0, step: 0.76 } as const;

function forgeBench(f: Forge) {
  // the drive, lying on its side next to its controller
  f.block('aluminium', [4.3, 1.1, 2.7], [HEAD.disk, 0.6, -0.5], { tint: '#aeb6bf', r: 0.1 });
  f.rod('aluminium', 1.05, 0.1, [HEAD.disk - 0.7, 1.18, -0.5], { tint: '#c9cfd6' });
  f.rod('steel', 0.32, 0.14, [HEAD.disk - 0.7, 1.22, -0.5]);
  f.block('aluminium', [1.3, 0.08, 1.9], [HEAD.disk + 1.25, 1.17, -0.5], { tint: '#8f98a3', r: 0.04 });
  for (const x of [-1.9, 1.9]) for (const z of [-1.1, 1.1]) f.rod('steel', 0.14, 0.06, [HEAD.disk + x, 1.17, -0.5 + z], { sides: 6 });
  // the round purple socket of the keyboard
  f.block('steel', [2.6, 1.7, 1.6], [HEAD.keys, 0.86, -0.7], { tint: '#c0c6cd', r: 0.08 });
  f.rod('plastic', 0.62, 0.3, [HEAD.keys, 0.95, 0.14], { rot: [Math.PI / 2, 0, 0], tint: '#6d4fa3' });
  f.rod('rubber', 0.45, 0.32, [HEAD.keys, 0.95, 0.15], { rot: [Math.PI / 2, 0, 0] });
  for (const a of [0.5, 1.3, 2.1, 2.9, 4.1, 5.3]) f.rod('brass', 0.05, 0.36, [HEAD.keys + Math.cos(a) * 0.27, 0.95 + Math.sin(a) * 0.27, 0.15], { rot: [Math.PI / 2, 0, 0] });
  for (const x of [HEAD.disk, HEAD.keys]) {
    // the pins the jumper goes over
    f.block('plastic', [GAP * 3 - 0.1, 0.3, 1.1], [x, 0.16, 3.1], { tint: '#15181e', r: 0.04 });
    for (let i = 0; i < 3; i += 1) for (const s of [-1, 1]) f.block('brass', [0.15, 1.0, 0.15], [x + (i - 1) * GAP, 0.72, 3.1 + s * 0.28], { r: 0.02 });
    pave(f, route([[x, 1.1], [x, 2.5]]), 6);
  }
  // the crystal under the knob
  f.block('steel', [3.2, 0.5, 1.3], [KNOB[0], 0.26, 0.6], { tint: '#d3d8dd', r: 0.24 });
  pave(f, route([[KNOB[0], 1.3], [KNOB[0], 1.9]]), 4);
  // a red block of switches
  f.block('enamel', [EVERY_REGISTER.length * DIP.step + 0.5, 0.62, 2.1], [DIP.x, 0.32, DIP.z], { tint: '#a02a1f', r: 0.08 });
  for (let i = 0; i < EVERY_REGISTER.length; i += 1) f.block('plastic', [0.44, 0.04, 1.06], [DIP.x + (i - 4) * DIP.step, 0.64, DIP.z - 0.36], { tint: '#2a0d0a', r: 0.02 });
  for (let i = 0; i < EVERY_REGISTER.length; i += 1) for (const s of [-1, 1]) f.block('steel', [0.2, 0.06, 0.4], [DIP.x + (i - 4) * DIP.step, 0.06, DIP.z + s * 1.2], { tint: '#cfd3d8', r: 0.02 });
  chip(f, DIP.x, 0.3, 5.2, 1.5, 0.5, 14);
}

/** Three pairs of pins and one jumper. Pressing a pair moves the jumper there. */
function Jumper({ x, name, value, free, onChange }: { x: number; name: string; value: Way; free: boolean; onChange: (w: Way) => void }) {
  const cap = useRef<THREE.Group>(null);
  const at = useSpring((WAYS.indexOf(value) - 1) * GAP, 150, 19);
  useFrame(() => {
    const g = cap.current!, to = (WAYS.indexOf(value) - 1) * GAP;
    g.position.x = at.current;
    // off the pins, across, and on again
    g.position.y = 0.86 + Math.min(0.9, Math.abs(to - at.current) * 1.1);
  });
  return (
    <group position={[x, 0, 3.1]}>
      <Plate text={`${name}的字由谁搬`} position={[0, 0.3, 2.5]} width={4.2} height={0.46} />
      <group ref={cap}>
        <Block mat="plastic" tint="#2f6fd0" size={[0.62, 0.86, 1.02]} bevel={0.07} />
        <Block mat="plastic" tint="#5b93e6" size={[0.4, 0.1, 0.7]} position={[0, 0.44, 0]} bevel={0.04} />
      </group>
      {WAYS.map((w, i) => (
        <group key={w}>
          <mesh visible={false} position={[(i - 1) * GAP, 0.7, 0]} onClick={free ? (e) => (e.stopPropagation(), e.delta <= 6 && (sfx('relay'), onChange(w))) : undefined}>
            <boxGeometry args={[GAP * 0.96, 1.4, 1.3]} />
          </mesh>
          <Plate text={WAY_NAME[w]} position={[(i - 1) * GAP, 0.36, 1.35]} width={1.36} height={0.5} on={w === value} onPress={free ? () => (sfx('relay'), onChange(w)) : undefined} />
        </group>
      ))}
    </group>
  );
}

function Switch({ reg, on, free, onPress }: { reg: Saved; on: boolean; free: boolean; onPress: () => void }) {
  const i = EVERY_REGISTER.indexOf(reg), knob = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(free);
  const z = useSpring(on ? -0.27 : 0.27, 520, 34);
  useFrame(() => void (knob.current!.position.z = z.current - 0.36));
  return (
    <group position={[DIP.x + (i - 4) * DIP.step, 0, DIP.z]}>
      <mesh visible={false} position={[0, 0.75, 0]} {...handlers} onClick={free ? (e) => (e.stopPropagation(), e.delta <= 6 && (sfx('relay', { pitch: 1.3, gain: 0.7 }), onPress())) : undefined}>
        <boxGeometry args={[DIP.step * 0.98, 0.5, 2.1]} />
      </mesh>
      <group ref={knob} position={[0, 0.7, 0]}>
        <Block mat="ceramic" tint={on ? '#ffd68c' : hot ? '#ffffff' : '#d9d3c4'} size={[0.38, 0.22, 0.46]} bevel={0.05} />
      </group>
      <Engraving glow text={regName(reg)} height={0.5} weight={700} color={on ? '#ffe2a8' : '#f1c7be'} position={[0, 0.65, 0.62]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

const KEYS = PRESSES.map((_, i): V3 => [0.75 + (i - (PRESSES.length - 1) / 2) * 1.62, 0.35, -4.5]);
/** Per key: when it was pressed, when it appeared on the screen, or that it never did. */
function fates(r: PlanRun): readonly { readonly pressed: number; readonly shown: number }[] {
  const kept = r.run.keys.filter((k) => k.lost === null);
  return PRESSES.map((p, i) => {
    const k = r.run.keys[i];
    if (!k || k.lost) return { pressed: p.at, shown: Infinity };
    const s = r.run.shown[kept.indexOf(k)];
    return { pressed: p.at, shown: s && s.code === k.code ? s.t : Infinity };
  });
}
function Keyboard({ r, beat, trying }: { r: PlanRun | null; beat: () => number; trying: boolean }) {
  const list = useMemo(() => (r ? fates(r) : null), [r]);
  const caps = useRef<THREE.Group>(null);
  const [idle, wait, good, bad] = useMemo(() => ['#233038', '#ffb640', '#35d98f', '#ff4527'].map((c, i) => new THREE.Color(c).multiplyScalar(1)), []);
  useFrame(() => {
    const b = trying ? beat() : -1;
    caps.current!.children.forEach((g, i) => {
      const p = list && b >= 0 ? b - list[i].pressed : -1;
      g.position.y = p >= 0 && p < 90 ? -0.14 * Math.sin((p / 90) * Math.PI) : 0;
    });
  });
  return (
    <group>
      <Block mat="ceramic" tint="#a59c87" size={[20.6, 0.5, 2.3]} position={[0.75, 0.5, -4.5]} bevel={0.14} />
      <group ref={caps}>
        {KEYS.map((at, i) => (
          <group key={i}>
            <group position={[at[0], 1.02, at[2]]} rotation={[0.12, 0, 0]}>
              <Block mat="plastic" tint="#c9c1ad" size={[1.42, 0.62, 1.5]} bevel={0.16} />
              <Engraving glow text={KEY_NAMES[i]} height={0.92} weight={700} color="#0d0b09" position={[0, 0.316, -0.02]} rotation={[-Math.PI / 2, 0, 0]} />
            </group>
          </group>
        ))}
      </group>
      <group position={[0, 0.42, 1.2]}>
        <Lamps
          spots={KEYS}
          size={[1.2, 0.14, 0.2]}
          busy={trying}
          deps={[list]}
          paint={(i, c) => {
            if (!list) return void c.copy(idle);
            const b = trying ? beat() : Infinity, k = list[i];
            c.copy(b < k.pressed ? idle : Number.isFinite(k.shown) && b >= k.shown ? good : trying && b < k.pressed + 1500 ? wait : bad);
          }}
        />
      </group>
    </group>
  );
}

const rowOf = (d: number) => (d < 3 ? d : d === DOING.idle ? -1 : 3);
const WALL = { w: 14.2, h: 5.2, px: 96, left: 2.5, top: 0.35, row: 0.52 } as const;
/** Who had the processor at every beat, against the limit, and what the four checks say. */
function Wall({ r, beat, trying }: { r: PlanRun | null; beat: () => number; trying: boolean }) {
  const cover = useRef<THREE.Mesh>(null);
  const span = r ? Math.max(r.beats, LIMIT_BEATS * 1.08) : LIMIT_BEATS * 1.08;
  const long = WALL.w - WALL.left - 0.4;
  useFrame(() => {
    const k = trying ? Math.min(1, beat() / span) : 1;
    cover.current!.visible = k < 1;
    cover.current!.scale.x = Math.max(0.001, 1 - k);
    cover.current!.position.x = WALL.w / 2 - 0.4 - ((1 - k) * long) / 2;
  });
  const all = r && !trying ? findings(r) : null, failed = all?.find((c) => !c.passed);
  return (
    <group position={[0.4, 4.9, -7.2]} rotation={[-0.3, 0, 0]}>
      <Block mat="aluminium" tint="#5b6673" size={[WALL.w + 0.3, WALL.h + 0.3, 0.2]} position={[0, 0, -0.12]} bevel={0.06} />
      <Painting
        lit
        width={WALL.w}
        height={WALL.h}
        px={WALL.px}
        text={`${ROWS.join('')}${all?.map((c) => c.label + c.detail).join('') ?? ''}${failed?.why ?? ''}定好以后试跑一遍上限拍`}
        deps={[r, trying]}
        draw={(c, w, h) => {
          const u = WALL.px, row = (i: number) => (WALL.top + i * WALL.row) * u, x0 = WALL.left * u, col = (long * u) / span;
          c.fillStyle = '#0a1016';
          c.fillRect(0, 0, w, h);
          c.textBaseline = 'middle';
          ROWS.forEach((name, i) => {
            c.fillStyle = '#121b23';
            c.fillRect(x0, row(i) + 5, long * u, WALL.row * u - 10);
            c.font = uiFont(0.38 * u, 700);
            c.fillStyle = HUES[i];
            c.textAlign = 'right';
            c.fillText(name, x0 - 14, row(i) + (WALL.row * u) / 2);
          });
          if (r) for (let t = 1; t <= r.beats; t += 1) {
            const i = rowOf(r.run.doing[t]);
            if (i < 0) continue;
            c.fillStyle = HUES[i];
            c.fillRect(x0 + (t - 1) * col, row(i) + 5, Math.max(col, 0.9), WALL.row * u - 10);
          }
          const limit = x0 + LIMIT_BEATS * col;
          c.fillStyle = '#ff4a30';
          c.fillRect(limit, row(0), 4, WALL.row * 4 * u);
          c.font = uiFont(0.36 * u, 700);
          c.fillStyle = '#ff9b84';
          c.textAlign = 'right';
          c.fillText(`上限 ${thousands(LIMIT_BEATS)} 拍`, Math.min(w - 20, limit + 6), row(4) + 0.26 * u);
          c.textAlign = 'left';
          if (!all) {
            c.font = uiFont(0.46 * u, 600);
            c.fillStyle = '#dfe9ee';
            c.fillText(trying ? '三件事轮流用一颗 CPU' : '定好以后，试跑一遍', 0.4 * u, row(4) + 1.2 * u);
            return;
          }
          all.forEach((f, i) => {
            c.font = uiFont(0.4 * u, 700);
            c.fillStyle = f.passed ? HUE.good : '#ff9b84';
            c.fillText(`${f.passed ? '✓' : '✗'} ${f.label}：${f.detail}`, (0.4 + (i % 2) * 6.9) * u, row(4) + (0.8 + Math.floor(i / 2) * 0.58) * u, 6.6 * u);
          });
          c.fillStyle = '#ffe1d6';
          c.font = uiFont(0.42 * u, 600);
          const why = failed ? `${failed.why}。` : '三件事都做完了。这样安排行得通。';
          if (!failed) c.fillStyle = '#dfe9ee';
          rowsOf(why, why.length > 33 ? Math.min(31, why.length / 2 + 3) : 33).slice(0, 2).forEach((t, i) => c.fillText(t, 0.4 * u, row(4) + (2.0 + i * 0.54) * u, w - 0.6 * u));
        }}
      />
      <mesh ref={cover} position={[0, WALL.h / 2 - WALL.top - WALL.row * 2, 0.015]} raycast={() => undefined}>
        <planeGeometry args={[long, WALL.row * 4 - 0.02]} />
        <meshBasicMaterial color="#121b23" toneMapped={false} />
      </mesh>
    </group>
  );
}

export function BuildStation({ state, dispatch, live, clock }: StationProps) {
  const { plan, busy, trial } = state, free = live && !busy, trying = busy === 'trying';
  const r = trying || trial ? runPlan(plan) : null;
  const beat = () => portion(clock, SECONDS.trying) * (r?.beats ?? 0);
  const slice = SLICES.findIndex((x) => x === plan.slice);
  return (
    <group>
      <Forged name="boot-room-plan-bench" make={forgeBench} />
      <Wall r={r} beat={beat} trying={trying} />
      <Keyboard r={r} beat={beat} trying={trying} />
      <Jumper x={HEAD.disk} name="硬盘" value={plan.disk} free={free} onChange={(disk) => dispatch({ type: 'plan', patch: { disk } })} />
      <Jumper x={HEAD.keys} name="键盘" value={plan.keys} free={free} onChange={(keys) => dispatch({ type: 'plan', patch: { keys } })} />
      <Knob position={KNOB} radius={0.78} reach={1.5} value={slice / (SLICES.length - 1)} steps={SLICES.length} disabled={!free} onChange={(v) => dispatch({ type: 'plan', patch: { slice: SLICES[Math.round(v * (SLICES.length - 1))] } })} />
      <Plate text={`时间片 ${thousands(plan.slice)} 拍`} position={[KNOB[0], 0.36, 5.05]} width={3.5} height={0.5} />
      {EVERY_REGISTER.map((reg) => (
        <Switch key={reg} reg={reg} on={plan.saves.includes(reg)} free={free} onPress={() => dispatch({ type: 'keep', reg })} />
      ))}
      <Plate text="切换时存哪些寄存器" position={[DIP.x, 0.36, 4.75]} width={4.6} height={0.5} />
      <PushButton position={[3.2, 0, 7.0]} radius={0.66} color={HUE.amber} lit={free && !trial} disabled={!free} onPress={() => dispatch({ type: 'trial' })} />
      <Plate text="试跑一遍" position={[0.7, 0.42, 7.1]} width={2.4} height={0.5} />
    </group>
  );
}
