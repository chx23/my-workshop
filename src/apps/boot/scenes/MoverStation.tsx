import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { PushButton, useHot } from '../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Slider } from '../../../platform/three/kit/handling.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { beatAt, BEATS_EACH, BLOCK_WORDS, doingAt, laneOf, roundsAt, SUM_TO, type Lane, type Mover } from '../engine/race.ts';
import { BUS } from '../engine/system.ts';
import { BEAT_CHOICES, RACE_BEATS, SECONDS } from '../model.ts';
import { chip, module, TOWER, windows } from './chips.ts';
import { Flow, HUE, Lamps, pave, Plate, portion, route, Signs, smooth, Way3, type StationProps } from './parts.tsx';

/** Two cards of the same make, flat on the board. Everything on them is measured from the card. */
const CARD = { w: 11.4, d: 8.7, y: 0.55 } as const;
const AT: Readonly<Record<Mover, V3>> = { poll: [-5.2, 0, -0.5], dma: [6.8, 0, -0.5] };
const HARD: V3 = [-3.9, CARD.y, 0.6], BRAIN: V3 = [-0.2, CARD.y, -2.2], MEM: V3 = [3.9, CARD.y, -0.9];
const LANE = 0.6;
const DIRECT = route([[HARD[0] + 1.3, LANE], [MEM[0], LANE], [MEM[0], MEM[2] + 0.4]], 0.4);
const UP = route([[HARD[0] + 1.3, LANE], [BRAIN[0] - 0.55, LANE], [BRAIN[0] - 0.55, -1.0]], 0.4);
const DOWN = route([[BRAIN[0] + 0.55, -1.0], [BRAIN[0] + 0.55, LANE], [MEM[0], LANE], [MEM[0], MEM[2] + 0.4]], 0.4);
const SMALL = 0.74;
const BAR = { w: 8.7, x: 1.05, z: 5.0 } as const;

function forgeCard(f: Forge) {
  const { w, d, y } = CARD;
  f.block('plastic', [w, 0.18, d], [0, y - 0.1, 0], { tint: '#142a4a', r: 0.05 });
  for (let i = 0; i < 36; i += 1) if (i !== 11) f.block('brass', [0.17, 0.2, 0.62], [-w / 2 + 1.4 + i * 0.245, y - 0.1, d / 2 + 0.16], { r: 0.01, tint: '#d8ad55' });
  for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) for (const z of [-d / 2 + 0.5, d / 2 - 0.5]) {
    f.rod('brass', 0.24, 0.6, [x, 0.3, z], { sides: 6 });
    f.turned('steel', [[0, 0.2], [0.18, 0.18], [0.28, 0.06], [0.28, 0]], [x, y, z]);
  }
  // the metal bracket at the outer end
  f.block('aluminium', [0.12, 1.5, d + 0.4], [-w / 2 - 0.08, 0.72, 0], { tint: '#aab3bd', r: 0.03 });
  chip(f, HARD[0], HARD[2], 2.3, 1.7, 0.5, 8);
  pave(f, DIRECT, 6, 0.15, y + 0.03);
  pave(f, route([[BRAIN[0] - 0.55, LANE], [BRAIN[0] - 0.55, -1.0]]), 4, 0.15, y + 0.03);
  pave(f, route([[BRAIN[0] + 0.55, LANE], [BRAIN[0] + 0.55, -1.0]]), 4, 0.15, y + 0.03);
  // processor: carrier, lid
  f.block('plastic', [3.3, 0.2, 2.5], [BRAIN[0], y + 0.1, BRAIN[2]], { tint: '#1d2a24', r: 0.04 });
  for (let i = 0; i < 12; i += 1) for (const s of [-1, 1]) f.block('brass', [0.13, 0.05, 0.2], [BRAIN[0] - 1.43 + i * 0.26, y + 0.21, BRAIN[2] + s * 1.12], { r: 0.01 });
  f.block('aluminium', [2.7, 0.3, 1.9], [BRAIN[0], y + 0.34, BRAIN[2]], { tint: '#c6ccd3', r: 0.1 });
  for (const x of [-4.9, -4.3, -3.7]) f.rod('plastic', 0.24, 0.62, [x, y + 0.3, -3.6], { tint: '#1c2836' });
  for (let i = 0; i < 7; i += 1) f.block('ceramic', [0.3, 0.16, 0.18], [-2.4 + i * 0.45, y + 0.08, -3.9], { tint: '#b58a58', r: 0.02 });
}

const CELLS = windows(4);
const dark = new THREE.Color('#0c1a22'), full = new THREE.Color(HUE.kernel).multiplyScalar(1.2);
const BEADS = Array.from({ length: SUM_TO }, (_, i): V3 => [(i - (SUM_TO - 1) / 2) * (BAR.w / SUM_TO), 0, 0]);
const LIGHTS = [
  { key: 'move', text: '在搬', color: new THREE.Color(HUE.cpu).multiplyScalar(1.5) },
  { key: 'calc', text: '在算', color: new THREE.Color(HUE.good).multiplyScalar(1.5) },
  { key: 'wait', text: '在等', color: new THREE.Color(HUE.bad).multiplyScalar(1.7) },
] as const;
const LIGHT_SPOTS = LIGHTS.map((_, i): V3 => [(i - 1) * 0.86, 0, 0]);
const unlit = new THREE.Color('#10151a');

/** Every beat of the run as one thin line: above what the processor did, below who had the bus. */
function Tape({ lane, beat, open, onStop, children }: { lane: Lane; beat: () => number; open: boolean; /** Stops both runs at a beat. */ onStop: ((beat: number) => void) | null; children: ReactNode }) {
  const root = useRef<THREE.Group>(null);
  const { handlers } = useHot(onStop !== null, 'ew-resize');
  const start = useBenchDrag(onStop !== null);
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!, plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    start(e, { plane, move: (p) => onStop!(Math.max(1, (g.worldToLocal(p.clone()).x / BAR.w + 0.5) * RACE_BEATS)), finish: () => undefined });
  };
  const cover = useRef<THREE.Mesh>(null), mark = useRef<THREE.Group>(null);
  const done = open;
  useFrame(() => {
    const k = Math.min(1, beat() / RACE_BEATS), hide = done ? 0 : 1 - k;
    cover.current!.visible = hide > 0.001;
    cover.current!.scale.x = Math.max(0.001, hide);
    cover.current!.position.x = BAR.w / 2 - (hide * BAR.w) / 2;
    mark.current!.position.x = (k - 0.5) * BAR.w;
  });
  return (
    <group position={[BAR.x, 0.75, BAR.z]} rotation={[-0.85, 0, 0]} ref={root}>
      <Block mat="blackSteel" size={[BAR.w + 2.4, 1.86, 0.1]} position={[-1.05, 0.28, -0.08]} bevel={0.04} />
      <group position={[0, 0.84, 0]}>{children}</group>
      <Painting
        lit
        width={BAR.w}
        height={1.02}
        px={120}
        deps={[lane]}
        draw={(c, w, h) => {
          c.fillStyle = '#0a1016';
          c.fillRect(0, 0, w, h);
          const col = w / RACE_BEATS;
          for (let t = 1; t <= lane.run.beats; t += 1) {
            const d = doingAt(lane, t), b = lane.run.bus[t];
            c.fillStyle = d === 'move' ? HUE.cpu : d === 'calc' ? '#46b98a' : d === 'wait' ? '#ff4a30' : '#1a232b';
            c.fillRect((t - 1) * col, 4, col + 0.5, h * 0.44);
            c.fillStyle = b === BUS.cpu ? '#a8743a' : b === BUS.disk ? '#5fd8ff' : '#141c24';
            c.fillRect((t - 1) * col, h * 0.54, col + 0.5, h * 0.42);
          }
          // a wait is one beat: widened, or nobody would find it
          c.fillStyle = '#ff4a30';
          for (let t = 1; t <= lane.run.beats; t += 1) if (lane.run.waits[t]) c.fillRect((t - 1) * col - 1.5, 0, 4.5, h * 0.5);
        }}
      />
      <Engraving glow text="CPU" height={0.42} weight={700} color="#ffd9a8" position={[-BAR.w / 2 - 1.05, 0.26, 0.01]} />
      <Engraving glow text="总线" height={0.42} weight={700} color="#bfeaff" position={[-BAR.w / 2 - 1.05, -0.26, 0.01]} />
      <mesh visible={false} position={[0, 0.3, 0.06]} {...handlers} onPointerDown={onStop ? down : undefined}>
        <planeGeometry args={[BAR.w + 0.5, 1.9]} />
      </mesh>
      <mesh ref={cover} position={[0, 0, 0.012]} raycast={() => undefined}>
        <planeGeometry args={[BAR.w, 1.04]} />
        <meshBasicMaterial color="#0a1016" toneMapped={false} />
      </mesh>
      <group ref={mark} position={[0, 0, 0.03]}>
        <Block mat="brass" size={[0.05, 1.3, 0.05]} bevel={0.01} cast={false} />
      </group>
    </group>
  );
}

function Card({ way, state, dispatch, live, clock, active }: StationProps & { way: Mover }) {
  const lane = laneOf(way), { run } = lane, { busy, shown, beat: stopped } = state;
  const racing = busy === 'racing';
  // the reading on the display follows eight times a second, not every frame
  const [read, setRead] = useState(0);
  const beat = () => (racing ? beatAt(portion(clock, SECONDS.racing), RACE_BEATS) : shown.mover ? stopped : 0);
  useFrame(() => {
    if (!active) return;
    const next = racing ? Math.floor((clock.current < 0 ? 0 : clock.current) * 8) : 0;
    if (next !== read) setRead(next);
  }, -0.5);
  const crate = useRef<THREE.Group>(null), lid = useRef<THREE.MeshBasicMaterial>(null);
  const ways = useMemo(() => {
    const lift = (p: readonly (readonly [number, number])[]) => p.map(([x, z]): V3 => [x, CARD.y + 0.36, z]);
    return { direct: new Way3([...lift(DIRECT), [MEM[0], CARD.y + 1.4, MEM[2] + 0.4]]), up: new Way3([...lift(UP), [BRAIN[0], CARD.y + 0.9, BRAIN[2]]]), down: new Way3([[BRAIN[0], CARD.y + 0.9, BRAIN[2]], ...lift(DOWN), [MEM[0], CARD.y + 1.4, MEM[2] + 0.4]]) };
  }, []);
  useFrame(() => {
    const b = beat(), c = crate.current!;
    c.visible = false;
    const i = run.words.findIndex((l) => l + 2 > b);
    if (i >= 0 && b > 0) {
      const land = run.words[i];
      const [from, k] = way === 'dma' ? [land - 5, ways.direct] : b < land - 3 ? [land - 10, ways.up] : [land - 3, ways.down];
      const to = way === 'dma' ? land + 1 : b < land - 3 ? land - 3 : land + 2;
      if (b >= from) {
        c.visible = true;
        k.put(smooth((b - from) / (to - from)), c.position);
      }
    }
    lid.current!.color.copy(LIGHTS.find((l) => l.key === doingAt(lane, b))?.color ?? unlit);
  });
  const going = racing || (shown.mover && stopped < RACE_BEATS);
  const at = racing ? Math.round(beat()) : stopped;
  const text = !going && !shown.mover ? null : doingAt(lane, at);
  let spent = 0;
  if (going) for (let t = 1; t <= Math.min(at, run.beats); t += 1) spent += lane.moving[t];
  else spent = lane.spent;
  const who = run.bus[Math.min(at, run.beats)];
  const line = !racing && !shown.mover ? '还没有跑' : racing || !going ? `为这块数据花了 ${spent} 拍` : at > run.beats ? '已经做完了' : text === 'wait' ? '控制器用着总线，CPU 等' : who === BUS.disk ? '控制器用总线，CPU 照算' : who === BUS.cpu ? 'CPU 在用总线' : text === 'calc' ? 'CPU 在算，总线空着' : 'CPU 在动脑，总线空着';
  const paintCell = (i: number, c: THREE.Color) => void c.copy(i < BLOCK_WORDS && run.words[i] <= beat() ? full : dark);
  const rounds = useRef(0);
  if (!racing) rounds.current = beat() ? roundsAt(lane, beat()) : 0;
  const paintBead = (i: number, c: THREE.Color) => void c.set(i < rounds.current ? '#6df0b4' : '#16232b');
  const paintLight = (i: number, c: THREE.Color) => void c.copy(beat() > 0 && doingAt(lane, beat()) === LIGHTS[i].key ? LIGHTS[i].color : unlit);
  useFrame(() => {
    if (racing) rounds.current = roundsAt(lane, beat());
  }, -0.4);
  return (
    <group position={[...AT[way]]}>
      <Forged name="boot-room-race-card" make={forgeCard} />
      <group position={[MEM[0], CARD.y, MEM[2]]} scale={SMALL}>
        <Forged name="boot-room-half-module" make={(f) => module(f, 4)} />
        <Lamps spots={CELLS} size={[0.42, 0.3, 0.06]} paint={paintCell} busy={racing} deps={[stopped, shown.mover]} />
        <mesh position={[0, TOWER.base + 4 * TOWER.floor + 0.34, 0.12]} raycast={() => undefined}>
          <boxGeometry args={[TOWER.w - 0.1, 0.09, 0.12]} />
          <meshBasicMaterial color={HUE.kernel} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[BRAIN[0], CARD.y + 0.5, BRAIN[2] - 0.42]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
        <planeGeometry args={[2.2, 0.1]} />
        <meshBasicMaterial ref={lid} toneMapped={false} />
      </mesh>
      <Engraving text="CPU" height={0.74} weight={700} color="#1b2229" position={[BRAIN[0], CARD.y + 0.5, BRAIN[2] + 0.12]} rotation={[-Math.PI / 2, 0, 0]} />
      <Engraving glow text={'硬盘\n接口'} height={0.68} weight={700} color="#d8e2ec" position={[HARD[0] + 0.1, 0.65, HARD[2]]} rotation={[-Math.PI / 2, 0, 0]} />
      <Flow points={DIRECT} width={0.95} y={CARD.y + 0.09} color={HUE.dma} power={() => (beat() > 0 && run.bus[Math.min(run.beats, Math.round(beat()))] === BUS.disk ? 1.5 : 0)} />
      <Flow points={DOWN} width={0.62} y={CARD.y + 0.1} color={HUE.cpu} power={() => (beat() > 0 && beat() <= run.beats && run.bus[Math.round(beat())] === BUS.cpu ? 0.9 : 0)} />
      <group ref={crate} visible={false}>
        <Block mat="blackSteel" size={[0.44, 0.44, 0.44]} bevel={0.05} />
        <mesh raycast={() => undefined}>
          <boxGeometry args={[0.47, 0.28, 0.47]} />
          <meshBasicMaterial color={HUE.kernel} toneMapped={false} />
        </mesh>
      </group>
      {/* what the processor is busy with, on three lamps beside it */}
      <group position={[BRAIN[0], CARD.y + 0.3, -3.75]}>
        <Lamps spots={LIGHT_SPOTS} size={[0.66, 0.24, 0.24]} paint={paintLight} busy={racing} deps={[stopped, shown.mover]} />
        {LIGHTS.map((l, i) => (
          <Engraving key={l.key} glow text={l.text} height={0.4} weight={700} color="#dfe8ee" position={[LIGHT_SPOTS[i][0], 0.46, 0]} rotation={[-0.45, 0, 0]} />
        ))}
      </group>
      <Tape lane={lane} beat={beat} open={shown.mover && !racing} onStop={live && shown.mover && !busy ? (b) => dispatch({ type: 'beat', beat: b }) : null}>
        <Lamps spots={BEADS} size={[0.15, 0.32, 0.08]} paint={paintBead} busy={racing} deps={[stopped, shown.mover]} />
        <Engraving glow text="加法" height={0.42} weight={700} color="#a8f5d2" position={[-BAR.w / 2 - 1.05, 0, 0]} />
      </Tape>
      <GlassDisplay position={[0, 3.6, -5.6]} rotation={[-0.35, 0, 0]} width={9.8} height={2.0} frame="aluminium" lines={[{ text: way === 'poll' ? 'CPU 一个字一个字搬' : '交给 DMA 搬', size: 0.72, color: way === 'poll' ? '#ffc98a' : '#9be6ff' }, { text: line, size: 0.66, color: text === 'wait' && going && !racing ? '#ff8b6e' : '#e6f1ee' }]} />
    </group>
  );
}

const STOPS = BEAT_CHOICES.length;
const spotOf = (beats: number) => {
  let i = 0;
  while (i < STOPS - 2 && BEAT_CHOICES[i + 1] < beats) i += 1;
  const [a, b] = [BEAT_CHOICES[i], BEAT_CHOICES[i + 1]];
  return Math.min(1, Math.max(0, (i + Math.log(beats / a) / Math.log(b / a)) / (STOPS - 1)));
};
/** A ruler of beats with a brass slide for the guess, and later a flag where the truth is. */
function Guess({ way, state, dispatch, live }: StationProps & { way: Mover }) {
  const mine = state.guess[way === 'dma' ? 'dma' : 'hand'], open = state.shown.mover, long = 6.6;
  const i = mine === null ? -1 : BEAT_CHOICES.findIndex((b) => b === mine);
  return (
    <group position={[AT[way][0] + (way === 'dma' ? -0.9 : 0), 0, 7.1]}>
      <Slider position={[0, 0.1, 0]} length={long} value={i < 0 ? 0 : i / (STOPS - 1)} steps={STOPS} disabled={!live || open || state.busy !== null} onChange={(v) => dispatch({ type: 'guess', patch: { [way === 'dma' ? 'dma' : 'hand']: BEAT_CHOICES[Math.round(v * (STOPS - 1))] } })}>
        {i >= 0 ? <Plate text={`猜 ${mine} 拍`} position={[0, 0.8, 0]} width={2.0} height={0.46} on /> : null}
      </Slider>
      {BEAT_CHOICES.map((b, k) => (
        <Engraving key={b} glow text={String(b)} height={0.46} weight={700} color="#f2e6c8" position={[(k / (STOPS - 1) - 0.5) * long, 0.12, 0.72]} rotation={[-1.0, 0, 0]} />
      ))}
      {mine === null ? <Plate text={`搬 ${BLOCK_WORDS} 个字，CPU 要花几拍？一条指令 ${BEATS_EACH} 拍`} position={[0.4, 0.72, -0.5]} width={8.6} height={0.46} /> : null}
      {open ? <Plate text={`实际 ${laneOf(way).spent} 拍`} position={[(spotOf(laneOf(way).spent) - 0.5) * long, 1.62, -0.35]} width={2.5} height={0.46} tint="#1d5a43" /> : null}
    </group>
  );
}

export function MoverStation(props: StationProps) {
  const { state, dispatch, live } = props;
  const { guess, shown, busy } = state, free = live && !busy;
  return (
    <group>
      <Card {...props} way="poll" />
      <Card {...props} way="dma" />
      <Signs {...props} />
      <Guess {...props} way="poll" />
      <Guess {...props} way="dma" />
      <PushButton position={[0.8, 0, 7.2]} radius={0.6} color={HUE.amber} lit={!shown.mover && guess.hand !== null && guess.dma !== null} disabled={!free || guess.hand === null || guess.dma === null} onPress={() => dispatch({ type: 'reveal' })} />
      <PushButton position={[11.0, 0, 7.1]} radius={0.46} color={HUE.bad} disabled={!free || !shown.mover} onPress={() => dispatch({ type: 'clash' })} />
      <Plate text="抢总线" position={[11.0, 0.3, 8.25]} width={1.6} height={0.44} />
    </group>
  );
}
