import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { PushButton, ThrowLever, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { codeFont, Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { hex, isRom, mostFrom, PLACES_TO_PUT, SECTORS } from '../engine/load.ts';
import { SECONDS, type BootState } from '../model.ts';
import { blades, chip, fanFrame, module, plaza, TOWER, windows } from './chips.ts';
import { Flow, HUE, Lamps, pave, Plate, portion, route, rowsOf, smooth, Target, Way3, type StationProps } from './parts.tsx';

const DISK: V3 = [-7.7, 1.55, 0];
const TILT = 0.34;
const R = 3.7;
const ROM: V3 = [-1.5, 0, 1.5];
const CPU: V3 = [-0.6, 0, -6.4];
/** Where each address is on the board. */
const SPOTS: Readonly<Record<number, V3>> = { 0x000: ROM, 0x080: [4.7, 0, -1.4], 0x100: [8.6, 0, -1.4], 0x180: [12.5, 0, -1.4] };
const ROAD = 4.1;
const road = (x: number, z: number) => route([[-6.6, ROAD], [x, ROAD], [x, z]]);
const TO_CPU = route([[ROM[0] + 1.9, 1.5], [1.9, 1.5], [1.9, -3.3]]);
const wayTo = Object.fromEntries(PLACES_TO_PUT.map((a) => [a, road(SPOTS[a][0], isRom(a) ? 2.6 : -0.8)])) as Record<number, ReturnType<typeof route>>;

/* ---------------- disk ---------------- */

function forgeDrum(f: Forge) {
  f.turned('aluminium', [[R + 0.62, 0.34], [R + 0.7, 0.24], [R + 0.7, -4], [R + 0.3, -4], [R + 0.3, 0.2], [R + 0.38, 0.34]], [0, 0, 0], { tint: '#8d98a6', sides: 80 });
  f.rod('blackSteel', R + 0.32, 0.1, [0, -0.32, 0], { tint: '#1a1e24', sides: 72 });
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    f.block('aluminium', [0.2, 3.6, 0.22], [Math.sin(a) * (R + 0.76), -2.0, Math.cos(a) * (R + 0.76)], { rot: [0, a, 0], tint: '#6f7b8a', r: 0.04 });
  }
  for (let i = 0; i < 12; i += 1) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    f.rod('steel', 0.13, 0.1, [Math.sin(a) * (R + 0.5), 0.36, Math.cos(a) * (R + 0.5)], { sides: 6 });
  }
}
function forgeArm(f: Forge) {
  // pivot at the origin, head at the far end along +z
  f.turned('steel', [[0, 0.5], [0.42, 0.48], [0.5, 0.36], [0.5, -0.2], [0, -0.2]], [0, 0, 0]);
  f.rod('brass', 0.2, 0.08, [0, 0.52, 0]);
  const s = new THREE.Shape();
  s.moveTo(-0.42, 0).lineTo(-0.13, 3.55).lineTo(0.13, 3.55).lineTo(0.42, 0).closePath();
  const h = new THREE.Path();
  h.moveTo(-0.2, 0.7).lineTo(-0.08, 2.4).lineTo(0.08, 2.4).lineTo(0.2, 0.7).closePath();
  s.holes.push(h);
  f.cut('aluminium', s, 0.14, [0, 0.12, 0], { rot: [Math.PI / 2, 0, 0], tint: '#c3cad2', bevel: 0.03 });
  f.block('blackSteel', [0.34, 0.12, 0.44], [0, -0.05, 3.55], { r: 0.03 });
}
/** The magnetic side of the platter with its eight sectors. Sector 0 is at the front. */
function printPlatter() {
  const el = document.createElement('canvas');
  el.width = el.height = 1024;
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const ring = new THREE.CircleGeometry(R, 96);
  ring.rotateX(-Math.PI / 2);
  const print = new THREE.MeshStandardMaterial({ map, metalness: 0.75, roughness: 0.3, envMapIntensity: 1.1 });
  return { map, ring, print };
}
function paintPlatter(map: THREE.CanvasTexture, front: number) {
  const el = map.image as HTMLCanvasElement, c = el.getContext('2d')!, m = 512;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#9aa3ae';
  c.fillRect(0, 0, 1024, 1024);
  SECTORS.forEach((s, i) => {
    c.setTransform(1, 0, 0, 1, m, m);
    c.rotate(-i * (Math.PI / 4));
    // straight down is the front
    const kernel = s.kind === 'kernel', here = i === front;
    c.beginPath();
    c.arc(0, 0, 506, Math.PI / 2 - Math.PI / 8 + 0.012, Math.PI / 2 + Math.PI / 8 - 0.012);
    c.arc(0, 0, 200, Math.PI / 2 + Math.PI / 8 - 0.03, Math.PI / 2 - Math.PI / 8 + 0.03, true);
    c.closePath();
    c.fillStyle = here ? '#ffd58a' : kernel ? '#2f8f7a' : s.kind === 'boot' ? '#6a5f9c' : '#6e5a50';
    c.fill();
    c.strokeStyle = 'rgba(10,14,18,0.35)';
    c.lineWidth = 2;
    for (let r = 220; r < 330; r += 14) {
      c.beginPath();
      c.arc(0, 0, r, Math.PI / 2 - Math.PI / 8 + 0.03, Math.PI / 2 + Math.PI / 8 - 0.03);
      c.stroke();
    }
    c.fillStyle = here ? '#20160a' : '#f2f6f4';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = uiFont(66, 700);
    c.fillText(s.label.replace(' ', ''), 0, 424, 300);
  });
  map.needsUpdate = true;
}

function Disk({ state, dispatch, live, clock }: StationProps) {
  const parts = useParts(printPlatter);
  const fixed = !live || state.busy !== null || state.moved > 0 || state.boot !== null;
  const spin = useRef<THREE.Group>(null), base = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null);
  const turn = useRef(-state.sector * (Math.PI / 4));
  const [held, setHeld] = useState<number | null>(null);
  // always the short way round
  const goal = -state.sector * (Math.PI / 4);
  turn.current += Math.atan2(Math.sin(goal - turn.current), Math.cos(goal - turn.current));
  const angle = useSpring(held ?? turn.current, held === null ? 90 : 600, held === null ? 15 : 44);
  const { hot, handlers } = useHot(!fixed, 'grab');
  const start = useBenchDrag(!fixed);
  useMemo(() => {
    paintPlatter(parts.map, state.sector);
    void document.fonts?.load(uiFont(66, 700), '引导记录内核照片作业音乐').then(() => paintPlatter(parts.map, state.sector));
  }, [parts, state.sector]);
  useFrame(() => {
    const moving = state.busy === 'moving' ? portion(clock, SECONDS.moving) : 0;
    spin.current!.rotation.y = angle.current;
    arm.current!.rotation.y = -0.86 + (moving > 0 && moving < 0.3 ? Math.sin(moving * 90) * 0.012 : 0);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = base.current!, local = (p: THREE.Vector3) => g.worldToLocal(p.clone());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    const first = local(e.point), pressed = Math.atan2(first.x, first.z);
    let last: number | null = null, raw = turn.current, moved = 0, sent = state.sector;
    start(e, {
      plane,
      move(p) {
        const q = local(p), a = Math.atan2(q.x, q.z);
        if (last !== null) {
          const d = Math.atan2(Math.sin(a - last), Math.cos(a - last));
          moved += Math.abs(d);
          raw += d;
          if (moved > 0.06) setHeld(raw);
          const next = ((Math.round(-raw / (Math.PI / 4)) % 8) + 8) % 8;
          if (moved > 0.06 && next !== sent) {
            sfx('tick', { gain: 0.7 });
            dispatch({ type: 'spin', sector: (sent = next) });
          }
        }
        last = a;
      },
      finish(commit) {
        setHeld(null);
        // a plain click brings that sector to the head
        if (commit && moved <= 0.06) dispatch({ type: 'spin', sector: ((Math.round((pressed - turn.current) / (Math.PI / 4)) % 8) + 8) % 8 });
      },
    });
  };
  return (
    <group position={[...DISK]} rotation={[TILT, 0, 0]}>
      <Forged name="boot-room-drum" make={forgeDrum} />
      <group ref={base}>
        <mesh visible={false} position={[0, 0.02, 0]} {...handlers} onPointerDown={fixed ? undefined : down}>
          <cylinderGeometry args={[R, R, 0.1, 40]} />
        </mesh>
        <group ref={spin}>
          <mesh geometry={parts.ring} material={parts.print} receiveShadow />
          <mesh material={material('steel')} position={[0, 0.1, 0]} castShadow>
            <cylinderGeometry args={[1.12, 1.2, 0.2, 56]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} material={material('blackSteel')} position={[Math.sin((i * Math.PI) / 3) * 0.78, 0.2, Math.cos((i * Math.PI) / 3) * 0.78]}>
              <cylinderGeometry args={[0.1, 0.1, 0.06, 6]} />
            </mesh>
          ))}
        </group>
      </group>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
        <ringGeometry args={[R + 0.02, R + 0.1, 80]} />
        <meshBasicMaterial color={hot || held !== null ? '#ffe3a3' : state.on ? '#ff8a4a' : '#3a2a20'} toneMapped={false} />
      </mesh>
      <group ref={arm} position={[2.95, 0.34, -0.2]}>
        <Forged name="boot-room-arm" make={forgeArm} />
      </group>
    </group>
  );
}

/* ---------------- memory ---------------- */

const CELLS = windows();
const off = new THREE.Color('#07090c'), empty = new THREE.Color(HUE.empty), kernel = new THREE.Color(HUE.kernel).multiplyScalar(1.25), junk = new THREE.Color(HUE.junk).multiplyScalar(1.1), flash = new THREE.Color('#ffd08a').multiplyScalar(1.6);

function Tower({ address, state, dispatch, live, clock, order }: StationProps & { address: number; order: number }) {
  const chosen = state.to === address, free = live && !state.busy && !state.moved && !state.boot;
  const mine = chosen ? state.moved : 0;
  const { busy, on, first } = state;
  const paint = (i: number, c: THREE.Color) => {
    if (busy === 'waking') {
      // the sweep of the memory test: once from the ground up, module after module
      const at = portion(clock, SECONDS.waking) * 3.6 - 1.2 - order * 0.55 - i * 0.016;
      return void c.copy(at < 0 ? off : at < 0.14 ? flash : empty);
    }
    const word = SECTORS[first + Math.floor(i / 4)];
    c.copy(i < mine * 4 ? (word.kind === 'kernel' ? kernel : junk) : on ? empty : off);
  };
  return (
    <Target position={SPOTS[address]} size={[TOWER.w + 0.9, 6.4, 1.4]} active={free} onPress={() => (sfx('relay'), dispatch({ type: 'aim', to: address }))}>
      {(hot) => (
        <group rotation={[0, -0.13, 0]}>
          <Forged name="boot-room-module" make={(f) => module(f)} />
          <Lamps spots={CELLS} size={[0.42, 0.3, 0.06]} paint={paint} busy={busy === 'waking'} deps={[mine, on, first]} />
          <mesh position={[0, TOWER.base + TOWER.floors * TOWER.floor + 0.34, 0.12]} raycast={() => undefined}>
            <boxGeometry args={[TOWER.w - 0.1, 0.09, 0.12]} />
            <meshBasicMaterial color={hot || chosen ? '#ffd68c' : on || busy === 'waking' ? HUE.kernel : '#16211f'} toneMapped={false} />
          </mesh>
          <Plate text={hex(address)} position={[0, 0.46, 0.92]} width={2.2} height={0.62} on={chosen} />
        </group>
      )}
    </Target>
  );
}

function forgeRom(f: Forge) {
  f.block('plastic', [4.0, 0.34, 1.9], [0, 0.17, 0], { tint: '#22272f', r: 0.05 });
  chip(f, 0, 0, 3.5, 1.35, 0.62, 12);
}
function Rom({ state, dispatch, live, clock }: StationProps) {
  const chosen = state.to === 0, free = live && !state.busy && !state.moved && !state.boot;
  const lamps = useRef<THREE.MeshBasicMaterial>(null);
  const bad = state.boot?.stage === 'copy';
  useFrame(() => {
    const k = state.busy === 'waking' ? 0.5 + 0.5 * Math.abs(Math.sin(portion(clock, SECONDS.waking) * 26)) : 0.75;
    lamps.current!.color.set(bad ? HUE.bad : HUE.amber).multiplyScalar(k);
  });
  return (
    <Target position={ROM} size={[4.2, 1.2, 2.4]} active={free} onPress={() => (sfx('relay'), dispatch({ type: 'aim', to: 0 }))}>
      {(hot) => (
        <group>
          <Forged name="boot-room-rom" make={forgeRom} />
          {/* the paper label such chips carry */}
          <Painting
            position={[0, 0.775, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            width={3.0}
            height={1.12}
            px={150}
            text="引导程序"
            deps={[chosen, hot]}
            draw={(c, w, h) => {
              c.fillStyle = chosen ? '#ffd68c' : hot ? '#fff4d6' : '#e9e3d0';
              c.fillRect(0, 0, w, h);
              c.fillStyle = '#b5402c';
              c.fillRect(0, 0, w, 14);
              c.fillStyle = '#1a1d22';
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.font = uiFont(84, 700);
              c.fillText('引导程序', w / 2, h * 0.56);
            }}
          />
          <Plate text="0x000 只读" position={[0, 0.42, 1.42]} width={3.0} height={0.5} on={chosen} />
          <mesh position={[0, 0.8, -0.62]} raycast={() => undefined}>
            <boxGeometry args={[3.2, 0.07, 0.04]} />
            <meshBasicMaterial ref={lamps} toneMapped={false} />
          </mesh>
        </group>
      )}
    </Target>
  );
}

/* ---------------- processor ---------------- */

const FAN = 2.15;
function Processor({ state, clock }: StationProps) {
  const fan = useRef<THREE.Group>(null), speed = useRef(0), core = useRef<THREE.MeshBasicMaterial>(null);
  const { busy, on, boot } = state;
  useFrame((_, dt) => {
    const run = on || busy === 'waking';
    speed.current += ((run ? 9 : 0) - speed.current) * Math.min(1, dt * 0.9);
    if (!stageBridge.motionReduced()) fan.current!.rotation.z -= speed.current * dt;
    const k = busy === 'waking' ? smooth(portion(clock, SECONDS.waking) * 3) : on ? 1 : 0;
    core.current!.color.set(boot && !boot.ok ? HUE.bad : '#ff9a4c').multiplyScalar(0.06 + 1.35 * k);
  });
  const pc = busy === 'jumping' || boot ? hex(boot?.stage === 'copy' ? 0 : (state.to ?? 0)) : hex(0);
  return (
    <group position={[...CPU]}>
      <Forged name="boot-room-plaza" make={plaza} />
      <mesh position={[0, 0.72, 1.93]} raycast={() => undefined}>
        <boxGeometry args={[4.6, 0.12, 0.05]} />
        <meshBasicMaterial ref={core} toneMapped={false} />
      </mesh>
      <group position={[0, 3.55, 1.35]}>
        <Forged name="boot-room-fan-frame" make={(f) => fanFrame(f, FAN)} />
        <group ref={fan} position={[0, 0, 0.32]}>
          <Forged name="boot-room-blades" make={(f) => blades(f, FAN)} />
        </group>
      </group>
      <GlassDisplay position={[0, 1.0, 3.55]} rotation={[-0.42, 0, 0]} width={4.7} height={1.02} frame="aluminium" lines={[{ text: boot?.stage === 'copy' ? 'CPU 停下了' : on || busy === 'waking' ? `CPU 取指令：${pc}` : 'CPU 没有电', size: 0.62, color: boot && !boot.ok ? HUE.bad : '#ffb35c' }]} />
    </group>
  );
}

/* ---------------- screen ---------------- */

function forgeMonitor(f: Forge) {
  f.block('ceramic', [11.4, 8.0, 2.4], [0, 0, -1.3], { r: 0.5, tint: '#d9d1bd' });
  f.block('ceramic', [8.8, 6.2, 2.4], [0, 0, -3.2], { r: 0.6, tint: '#c9c0aa' });
  f.block('blackSteel', [10.1, 6.6, 0.2], [0, 0.34, -0.1], { r: 0.2 });
  for (let i = 0; i < 9; i += 1) f.block('blackSteel', [0.14, 0.44, 0.06], [-4.6 + i * 0.32, -3.45, -0.1], { r: 0.02 });
  f.block('enamel', [0.5, 0.2, 0.08], [4.6, -3.45, -0.08], { tint: '#7ed79a', r: 0.03 });
  f.rod('blackSteel', 1.1, 3, [0, -5, -1.4]);
}
type Row = readonly [text: string, color: string, size: number, code?: boolean];
function screenRows(s: BootState): readonly Row[] {
  const { busy, boot } = s;
  if (busy === 'waking') return [['通电', HUE.good, 84], ['CPU 从 0x000 取第一条指令', '#cfe6da', 58], ['检查内存', '#cfe6da', 58]];
  if (!s.on) return [];
  if (boot?.ok) return [[boot.output, HUE.good, 210, true], ['内核打出来的字', '#cfe6da', 58]];
  if (boot) return [[boot.output ? `${boot.output}` : '（没有任何字）', boot.output ? HUE.good : '#7d8b86', boot.output ? 150 : 60, Boolean(boot.output)], [boot.stage === 'copy' ? '搬运时停下' : '内核跑飞了', HUE.bad, 84], ...rowsOf(boot.message, 15).map((t): Row => [t, '#ffc2b2', 50])];
  if (busy === 'jumping') return [[`跳到 ${hex(s.to!)}`, HUE.amber, 96], ['等内核打字', '#cfe6da', 58]];
  return [['内存 1536 格', '#cfe6da', 58], [s.moved ? `已搬来 ${s.moved * 4} 个字` : '全是空的', s.moved ? HUE.kernel : HUE.amber, 104], ['引导程序：把内核搬进来', '#cfe6da', 54]];
}

function Monitor({ state }: { state: BootState }) {
  const rows = screenRows(state), key = rows.map((r) => r[0]).join('|');
  return (
    <group position={[1.5, 8.0, -14.2]} rotation={[0.05, -0.02, 0]}>
      <Forged name="boot-room-monitor" make={forgeMonitor} />
      <Painting
        lit
        width={9.5}
        height={6.0}
        px={105}
        position={[0, 0.34, 0.03]}
        text={key}
        deps={[key]}
        draw={(c, w, h) => {
          const g = c.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.62);
          g.addColorStop(0, rows.length ? '#0c231c' : '#0b0e10');
          g.addColorStop(1, '#030706');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(0,0,0,0.22)';
          for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          const tall = rows.reduce((s, r) => s + r[2] * 1.28, 0);
          let y = (h - tall) / 2;
          for (const [text, color, size, code] of rows) {
            c.font = code ? codeFont(size, 700) : uiFont(size, 600);
            c.fillStyle = color;
            c.shadowColor = color;
            c.shadowBlur = size * 0.16;
            c.fillText(text, w / 2, y + size * 0.64, w - 60);
            y += size * 1.28;
          }
        }}
      />
    </group>
  );
}

/* ---------------- crates ---------------- */

/** The four words of the block on their way: off the platter, along the road, up into the module. */
function Train({ state, clock }: StationProps) {
  const group = useRef<THREE.Group>(null);
  const { busy, to, moved, first } = state, going = busy === 'moving' && to !== null;
  const ways = useMemo(() => {
    if (to === null) return [];
    const [tx, , tz] = SPOTS[to], rom = isRom(to), turn = 0.13;
    return Array.from({ length: 4 }, (_, i) => {
      const [wx, wy, wz] = CELLS[Math.min(CELLS.length - 1, moved * 4 + i)];
      const end: V3 = rom ? [tx - 1.2 + i * 0.8, 1.5, tz] : [tx + wx * Math.cos(turn) - wz * Math.sin(turn), wy, tz + wx * Math.sin(turn) + wz * Math.cos(turn) + 0.12];
      return new Way3([[-7.3, 1.0, 2.7], [-6.4, 0.7, ROAD], ...wayTo[to].slice(1).map(([x, z]): V3 => [x, 0.42, z]), [tx, rom ? 1.1 : 0.9, rom ? tz + 1 : tz + 0.9], end]);
    });
  }, [to, moved]);
  useFrame(() => {
    const g = group.current!;
    g.visible = going;
    if (!going) return;
    const t = portion(clock, SECONDS.moving) * 1.18;
    g.children.forEach((c, i) => {
      const k = smooth((t - i * 0.06) / 0.94);
      ways[i].put(k, c.position);
      c.visible = k > 0.001;
      c.scale.setScalar(k > 0.93 ? 1 - (k - 0.93) * 6 : 1);
      c.rotation.y = k * 3;
    });
  });
  const color = SECTORS[Math.min(7, first + moved)].kind === 'kernel' ? HUE.kernel : HUE.junk;
  return (
    <group ref={group} visible={false}>
      {[0, 1, 2, 3].map((i) => (
        <group key={i}>
          <Block mat="blackSteel" size={[0.66, 0.66, 0.66]} bevel={0.08} />
          <mesh raycast={() => undefined}>
            <boxGeometry args={[0.7, 0.44, 0.7]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function forgeRoads(f: Forge) {
  for (const a of PLACES_TO_PUT) if (a) pave(f, wayTo[a]);
  pave(f, route([[ROM[0], ROAD - 0.7], [ROM[0], 2.6]]), 8);
  pave(f, TO_CPU, 6);
  // the controller of the disk at the head of the road
  chip(f, -7.9, 5.3, 3.0, 1.3, 0.5, 9);
}

export function PlayStation(props: StationProps) {
  const { state, dispatch, live, clock } = props;
  const { busy, on, to, moved, boot, first } = state;
  const free = live && !busy;
  const wake = () => (busy === 'waking' ? portion(clock, SECONDS.waking) : -1);
  return (
    <group>
      <Forged name="boot-room-roads" make={forgeRoads} />
      <Disk {...props} />
      <Rom {...props} />
      <Processor {...props} />
      {PLACES_TO_PUT.filter((a) => !isRom(a)).map((a, i) => (
        <Tower key={a} {...props} address={a} order={i} />
      ))}
      <Monitor state={state} />
      <Train {...props} />
      {PLACES_TO_PUT.map((a) => (
        <Flow key={a} points={wayTo[a]} color={HUE.kernel} power={() => (to !== a || !on ? 0 : busy === 'moving' ? 1.1 : 0.34)} head={() => (busy === 'moving' ? smooth(portion(clock, SECONDS.moving) * 1.15) * 24 : -99)} />
      ))}
      <Flow points={TO_CPU} width={1.1} color={HUE.amber} power={() => (wake() > 0.02 && wake() < 0.95 ? 1.2 : 0)} head={() => wake() * 18 - 1} />
      <Engraving text="硬盘控制器" height={0.5} weight={700} color="#cdd6df" position={[-7.9, 0.66, 5.3]} rotation={[-Math.PI / 2, 0, 0]} />

      <PushButton position={[8.8, 0, 6.5]} radius={0.68} color={on ? '#7ff0b2' : '#ffc466'} lit={!on} disabled={!free} onPress={() => dispatch({ type: 'power' })} />
      <Plate text={on ? '重新开机' : '电源'} position={[6.5, 0.45, 6.5]} width={2.3} height={0.5} />
      <ThrowLever position={[-1.4, 0, 6.6]} length={1.9} color="#ff8a4a" on={busy === 'moving'} disabled={!free || !on || to === null || boot !== null || (moved > 0 && moved >= mostFrom(first))} onThrow={() => dispatch({ type: 'pull' })} />
      <Plate text="搬一块" position={[-3.8, 0.45, 6.5]} width={1.8} height={0.5} />
      <PushButton position={[3.9, 0, 6.5]} radius={0.6} color="#5fd8ff" lit={on && moved > 0 && !boot} disabled={!free || !moved || boot !== null} onPress={() => dispatch({ type: 'jump' })} />
      <Plate text="跳过去运行" position={[1.6, 0.45, 6.5]} width={2.7} height={0.5} />
    </group>
  );
}
