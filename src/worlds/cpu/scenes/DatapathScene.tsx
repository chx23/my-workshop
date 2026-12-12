import { RegisterBank, RegisterLatch } from './RegisterBank.tsx';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, glowColor, InstancedCells, Label, Packet, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { sfx } from '../../../platform/audio/sfx.ts';
import { MEM_MAP, PALETTE_16, REG, REG_NAMES, formatHex12, toI16, type RegId } from '../engine/isa.ts';
import type { MachineState } from '../engine/machine.ts';
import type { RiscAction, RiscState } from '../levels/riscRuntime.ts';
import { usePassClock, useFollowFocus } from './fx.tsx';
import { damp, springStep } from './sceneMath.ts';
import { useFollowCamera } from '../ui/followCamera.ts';

/*
 * Layout (scene units, y up, camera looks toward -z). Deeper than wide so it frames well in
 * the portrait stage between the code dock and the task panel.
 *
 *                    LED wall 16×16 (upright, at the back)
 *                    memory carpet 64×64 words
 *   [PC]─addr─┘  [IR/decode] ─control─▶ [ALU] ─stack─┐
 *   R0 … R7 register towers ──alu──┘          [stack tower]
 */

const CPU = COLORS.world.cpu;
const MEM_CELL = 0.1;
const MEM_ORIGIN: V3 = [-3.15, 0, -9.8];
const REG_X0 = -4.4;
const REG_DX = 0.62;
const REG_Z = 1.6;
const ALU_POS: V3 = [1.6, 0.45, -1.3];
const PC_POS: V3 = [-4.6, 0.35, -1.4];
const IR_POS: V3 = [-2.6, 0.3, -1.4];
const STACK_POS: V3 = [3.6, 0, 1.3];

/** Per-level emphasis. `deep` packs many thin stack slots so a recursion several frames deep fits. */
export interface DatapathOptions {
  readonly stack?: 'normal' | 'deep';
  /** Offer the "follow the packet" camera (on by default when set). */
  readonly follow?: boolean;
  /** The level's default camera, restored when the follow camera is switched off. */
  readonly home?: { readonly position: V3; readonly target: V3 };
}

interface StackLayout {
  readonly slotH: number;
  readonly gap: number;
  readonly visible: number;
  readonly deep: boolean;
}

const STACK_LAYOUTS: Record<'normal' | 'deep', StackLayout> = {
  normal: { slotH: 0.56, gap: 0.06, visible: 8, deep: false },
  deep: { slotH: 0.24, gap: 0.04, visible: 24, deep: true },
};
const LED_CELL = 0.26;
const LED_ORIGIN: V3 = [-1.95, 0.45, -10.9];

const REGION_TINT = {
  code: COLORS.cyan,
  data: '#5aa9ff',
  stack: CPU,
  mmio: COLORS.violet,
} as const;

function regionOf(addr: number): keyof typeof REGION_TINT {
  if (addr <= MEM_MAP.CODE_END) return 'code';
  if (addr <= MEM_MAP.DATA_END) return 'data';
  if (addr <= MEM_MAP.STACK_END) return 'stack';
  return 'mmio';
}

export function memCellPosition(addr: number): V3 {
  const col = addr % 64;
  const row = Math.floor(addr / 64);
  return [MEM_ORIGIN[0] + col * MEM_CELL, 0.06, MEM_ORIGIN[2] + row * MEM_CELL];
}

function regPosition(reg: RegId): V3 {
  if (reg === REG.PC) return PC_POS;
  return [REG_X0 + reg * REG_DX, 0, REG_Z];
}

function towerHeight(value: number): number {
  const mag = Math.abs(toI16(value));
  return 0.18 + (Math.log2(1 + mag) / 15) * 2.6;
}

function stackSlotPosition(addr: number, sp: number, L: StackLayout = STACK_LAYOUTS.normal): V3 {
  // Slot 0xDFE sits on the floor; deeper pushes stack upward like plates.
  const depth = MEM_MAP.STACK_INIT_SP - 1 - addr;
  const firstVisible = Math.max(0, MEM_MAP.STACK_INIT_SP - 1 - sp - (L.visible - 1));
  return [STACK_POS[0], L.slotH / 2 + (depth - firstVisible) * (L.slotH + L.gap), STACK_POS[2]];
}

/** Where a memory address lives in the scene (stack and framebuffer have their own props). */
function addrAnchor(addr: number, m: MachineState, L: StackLayout): V3 {
  if (addr >= MEM_MAP.FB_START) {
    const i = addr - MEM_MAP.FB_START;
    return [LED_ORIGIN[0] + (i % 16) * LED_CELL, LED_ORIGIN[1] + (15 - Math.floor(i / 16)) * LED_CELL, LED_ORIGIN[2]];
  }
  if (addr >= MEM_MAP.STACK_START && addr <= MEM_MAP.STACK_END && addr >= m.sp) return stackSlotPosition(addr, m.sp, L);
  return memCellPosition(addr);
}

function MemoryCarpet({ machine }: { machine: MachineState | null }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = new Array(MEM_MAP.SIZE);
    const hot = machine?.trace.lastAccessAddr ?? -1;
    for (let addr = 0; addr < MEM_MAP.SIZE; addr += 1) {
      const word = machine ? machine.memory[addr] : 0;
      const tint = REGION_TINT[regionOf(addr)];
      const isHot = addr === hot;
      const [x, , z] = memCellPosition(addr);
      const lift = isHot ? 0.5 : word !== 0 ? 0.12 : 0.03;
      out[addr] = {
        position: [x, lift / 2, z],
        scale: [1, lift / MEM_CELL, 1],
        color: isHot ? COLORS.gold : word !== 0 ? lerpColor(COLORS.bit0, tint, 0.85) : lerpColor('#0c0f26', tint, 0.16),
      };
    }
    return out;
  }, [machine]);
  return <InstancedCells cells={cells} size={MEM_CELL * 0.86} emissive={0.55} />;
}

/** Soft radial falloff used for the wall's halo and the light it spills on the floor. */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WALL_W = 16 * LED_CELL;
const WALL_C: V3 = [LED_ORIGIN[0] + 7.5 * LED_CELL, LED_ORIGIN[1] + 7.5 * LED_CELL, LED_ORIGIN[2]];

/**
 * The framebuffer as a real emissive panel: bezel, pixels, a glass cover, a halo behind it and the
 * light it throws on the floor, both tinted by the average lit colour and scaled by how much is lit.
 */
function LedWall({ machine, passT, pixel, onPick }: { machine: MachineState | null; passT: RefObject<number>; pixel?: number; onPick?: (index: number) => void }) {
  const { cells, lit, tint } = useMemo(() => {
    const out: CellSpec[] = [];
    let n = 0;
    const sum = new THREE.Color(0, 0, 0);
    const c = new THREE.Color();
    for (let i = 0; i < MEM_MAP.FB_PIXELS; i += 1) {
      const v = machine ? machine.framebuffer[i] : 0;
      if (v !== 0) {
        n += 1;
        c.set(PALETTE_16[v]);
        sum.r += c.r;
        sum.g += c.g;
        sum.b += c.b;
      }
      out.push({
        position: [LED_ORIGIN[0] + (i % 16) * LED_CELL, LED_ORIGIN[1] + (15 - Math.floor(i / 16)) * LED_CELL, LED_ORIGIN[2]],
        scale: [1, 1, 0.25],
        color: v === 0 ? '#1b1f48' : PALETTE_16[v],
      });
    }
    const avg = n > 0 ? `#${sum.multiplyScalar(1 / n).getHexString()}` : COLORS.violet;
    return { cells: out, lit: n / MEM_MAP.FB_PIXELS, tint: avg };
  }, [machine]);
  const tex = useMemo(glowTexture, []);
  useEffect(() => () => tex.dispose(), [tex]);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const spill = useRef<THREE.MeshBasicMaterial>(null);
  const tintC = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    tintC.set(tint);
    const t = passT.current;
    const flare = t >= 0 && t < 2.4 && !stageBridge.motionReduced() ? Math.sin((t / 2.4) * Math.PI) * 0.45 : 0;
    const goal = 0.1 + Math.sqrt(lit) * 0.55 + flare;
    for (const m of [halo.current, spill.current]) {
      if (!m) continue;
      m.color.lerp(tintC, 1 - Math.exp(-4 * dt));
      m.opacity = damp(m.opacity, m === spill.current ? goal * 0.6 : goal, 4, dt);
    }
  });
  return (
    <group>
      <mesh position={[WALL_C[0], WALL_C[1], LED_ORIGIN[2] - 0.3]}>
        <planeGeometry args={[WALL_W * 1.45, WALL_W * 1.45]} />
        <meshBasicMaterial ref={halo} map={tex} color={COLORS.violet} transparent opacity={0.1} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh position={[WALL_C[0], 0.02, LED_ORIGIN[2] + 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[WALL_W * 1.2, 2.6]} />
        <meshBasicMaterial ref={spill} map={tex} color={COLORS.violet} transparent opacity={0.06} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <ChipBlock position={[WALL_C[0], WALL_C[1], LED_ORIGIN[2] - 0.12]} size={[WALL_W + 0.3, WALL_W + 0.3, 0.1]} color={COLORS.oxide} />
      <InstancedCells cells={cells} size={LED_CELL * 0.86} emissive={1.6} onPick={onPick} />
      {pixel !== undefined && (
        <mesh position={[cells[pixel].position[0], cells[pixel].position[1], LED_ORIGIN[2] + 0.08]} rotation={[0, 0, Math.PI / 4]}>
          <ringGeometry args={[LED_CELL * 0.56, LED_CELL * 0.74, 4]} />
          <meshBasicMaterial color={COLORS.gold} toneMapped={false} />
        </mesh>
      )}
      <mesh position={[WALL_C[0], WALL_C[1], LED_ORIGIN[2] + 0.06]}>
        <planeGeometry args={[WALL_W + 0.1, WALL_W + 0.1]} />
        <meshPhysicalMaterial color="#9fb0ff" transparent opacity={0.28} roughness={0.1} metalness={0} clearcoat={1} clearcoatRoughness={0.05} depthWrite={false} />
      </mesh>
      <Label position={[LED_ORIGIN[0] + 8 * LED_CELL, LED_ORIGIN[1] - 0.25, LED_ORIGIN[2] + 0.3]} tone="dim" size="sm">
        {pixel !== undefined ? formatHex12(MEM_MAP.FB_START + pixel) : onPick ? '点选像素，反查写入指令' : '显存 16×16'}
      </Label>
    </group>
  );
}

function RegisterFile({ machine, written, read }: { machine: MachineState | null; written: RegId | null; read: readonly RegId[] }) {
  const ids: RegId[] = [REG.R0, REG.R1, REG.R2, REG.R3, REG.R4, REG.R5, REG.R6, REG.R7];
  return (
    <group>
      <RegisterBank x={REG_X0} dx={REG_DX} z={REG_Z} />
      {ids.map((reg) => {
        const value = machine ? machine.regs[reg] : 0;
        const h = towerHeight(value);
        const [x, , z] = regPosition(reg);
        const isW = written === reg;
        const isR = read.includes(reg);
        const color = isW ? COLORS.gold : isR ? COLORS.cyan : lerpColor(COLORS.bit0, CPU, 0.35);
        return (
          <RegisterLatch key={reg} written={isW} trigger={machine?.trace}>
            <ChipBlock position={[x, h / 2, z]} size={[0.46, h, 0.46]} color={color} glow={isW ? 1 : isR ? 0.6 : 0.15} />
            <Label position={[x, h + 0.32 + (reg % 2) * 0.67, z]} tone={isW ? 'gold' : isR ? 'cyan' : 'default'} size="sm">
              {REG_NAMES[reg]} {toI16(value)}
            </Label>
          </RegisterLatch>
        );
      })}
      <Label position={[REG_X0 + 3.5 * REG_DX, 0.05, REG_Z + 0.75]} tone="dim" size="sm">
        通用寄存器
      </Label>
    </group>
  );
}

const DROP = 1.5;

/** A stack plate with weight: it drops in from above and settles with one soft bounce. */
function WeightedSlot({ pos, children }: { pos: V3; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const y = useRef(pos[1] + DROP);
  const v = useRef(0);
  useFrame((_, dt) => {
    const grp = g.current;
    if (!grp) return;
    if (stageBridge.motionReduced()) {
      y.current = pos[1];
      v.current = 0;
    } else [y.current, v.current] = springStep(y.current, v.current, pos[1], 150, 13, dt);
    grp.position.y = y.current;
  });
  return (
    <group ref={g} position={[pos[0], pos[1] + DROP, pos[2]]}>
      {children}
    </group>
  );
}

const GHOSTS = 4;
const GHOST_LIFE = 0.6;

/**
 * Plates that leave the top when SP moves up lift out and fade. A fixed pool, mounted up front so
 * nothing compiles mid-level. A reset (machine gone) clears the tower without a show.
 */
function PopGhosts({ machine, layout: L }: { machine: MachineState | null; layout: StackLayout }) {
  const size: V3 = [1.1, L.slotH, 1.1];
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useRef<(THREE.MeshPhysicalMaterial | null)[]>([]);
  const live = useRef<{ pos: V3; t: number }[]>([]);
  const prev = useRef(machine);
  useEffect(() => {
    const before = prev.current;
    prev.current = machine;
    if (!machine || !before || machine.sp <= before.sp || stageBridge.motionReduced()) return;
    const fresh: { pos: V3; t: number }[] = [];
    for (let addr = before.sp; addr < machine.sp && fresh.length < GHOSTS; addr += 1) fresh.push({ pos: stackSlotPosition(addr, before.sp, L), t: 0 });
    live.current = [...fresh, ...live.current.filter((g) => g.t < GHOST_LIFE)].slice(0, GHOSTS);
  }, [machine, L]);
  useFrame((_, dt) => {
    for (let i = 0; i < GHOSTS; i += 1) {
      const m = meshes.current[i];
      const mat = mats.current[i];
      if (!m || !mat) continue;
      const g = live.current[i];
      if (!g || g.t >= GHOST_LIFE) {
        mat.opacity = 0;
        m.position.y = -5;
        continue;
      }
      g.t += dt;
      const u = Math.min(1, g.t / GHOST_LIFE);
      const ease = 1 - (1 - u) * (1 - u);
      m.position.set(g.pos[0], g.pos[1] + ease * 1.1, g.pos[2]);
      m.scale.setScalar(1 - 0.25 * ease);
      mat.opacity = 0.75 * (1 - u);
    }
  });
  return (
    <group>
      {Array.from({ length: GHOSTS }, (_, i) => (
        <mesh key={i} ref={(m) => (meshes.current[i] = m)} position={[0, -5, 0]}>
          <boxGeometry args={[size[0], size[1], size[2]]} />
          <meshPhysicalMaterial
            ref={(m) => (mats.current[i] = m)}
            color="#1a1f48"
            emissive={glowColor(CPU, 1)}
            emissiveIntensity={0.9}
            roughness={0.1}
            clearcoat={1}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function StackTower({ machine, layout: L }: { machine: MachineState | null; layout: StackLayout }) {
  const sp = machine?.sp ?? MEM_MAP.STACK_INIT_SP;
  const fp = machine?.fp ?? MEM_MAP.STACK_INIT_FP;
  const slots: number[] = [];
  for (let addr = MEM_MAP.STACK_INIT_SP - 1; addr >= sp; addr -= 1) slots.push(addr);
  const visible = slots.slice(-L.visible);
  const calls = machine?.callStackTrace ?? [];
  const returnAddrs = new Set(calls.map((c) => c.spAfterCall));
  // Frame k = the slots from its return address down to (not including) the next call's return address.
  const frameOf = (addr: number) => calls.filter((c) => c.spAfterCall >= addr).length;
  const hot = machine?.trace.lastAccessAddr ?? -1;
  const topY = visible.length > 0 ? stackSlotPosition(visible[visible.length - 1], sp, L)[1] + L.slotH : 0.2;

  return (
    <group>
      <ChipBlock position={[STACK_POS[0], -0.04, STACK_POS[2]]} size={[1.5, 0.08, 1.5]} color={COLORS.oxide2} />
      {visible.map((addr) => {
        const pos = stackSlotPosition(addr, sp, L);
        const isRa = returnAddrs.has(addr);
        const isFp = addr === fp;
        const frame = frameOf(addr);
        const band = L.deep && frame > 0 ? (frame % 2 === 1 ? CPU : lerpColor(CPU, COLORS.gold, 0.55)) : CPU;
        const color = addr === hot ? COLORS.gold : isRa ? COLORS.violet : isFp ? COLORS.cyan : band;
        const value = machine ? machine.memory[addr] & 0xffff : 0;
        const showLabel = !L.deep || isRa || addr === hot;
        return (
          <WeightedSlot key={addr} pos={pos}>
            <ChipBlock position={[0, 0, 0]} size={[1.1, L.slotH, 1.1]} color={color} glow={addr === hot ? 1 : 0.25} />
            {showLabel ? (
              <Label position={[0, 0, 0.62]} tone={isRa ? 'violet' : 'dim'} size="sm">
                {L.deep && isRa ? `第 ${frame} 层 返回 ${formatHex12(value)}` : `${formatHex12(addr)} ${isRa ? `返回地址 ${formatHex12(value)}` : toI16(value)}`}
                {isFp && !L.deep ? ' ← FP' : ''}
              </Label>
            ) : null}
          </WeightedSlot>
        );
      })}
      <PopGhosts machine={machine} layout={L} />
      <Label position={[STACK_POS[0], topY + 0.45, STACK_POS[2]]} tone="accent" size="md">
        SP {formatHex12(sp)}
        {L.deep ? `　${calls.length} 层调用` : ''}
      </Label>
      <Label position={[STACK_POS[0], -0.05, STACK_POS[2] + 1.05]} tone="dim" size="sm">
        栈（向下生长）
      </Label>
    </group>
  );
}

const BUS_PATHS: Record<string, V3[]> = {
  address: [
    [PC_POS[0], 0.08, PC_POS[2] - 0.5],
    [PC_POS[0], 0.08, -6.6],
    [MEM_ORIGIN[0] - 0.1, 0.08, -6.6],
  ],
  data: [
    [-0.6, 0.08, -3.3],
    [-0.6, 0.08, 0.5],
    [REG_X0 + 2.2, 0.08, 0.5],
    [REG_X0 + 2.2, 0.08, REG_Z - 0.35],
  ],
  control: [
    [IR_POS[0] + 0.8, 0.08, IR_POS[2]],
    [ALU_POS[0] - 0.85, 0.08, IR_POS[2]],
  ],
  alu: [
    [REG_X0 + 7 * REG_DX + 0.35, 0.08, REG_Z],
    [ALU_POS[0], 0.08, REG_Z],
    [ALU_POS[0], 0.08, ALU_POS[2] + 0.7],
  ],
  stack: [
    [ALU_POS[0] + 0.85, 0.08, ALU_POS[2]],
    [STACK_POS[0], 0.08, ALU_POS[2]],
    [STACK_POS[0], 0.08, STACK_POS[2] - 0.8],
  ],
  mmio: [
    [MEM_ORIGIN[0] + 6.5, 0.08, -7.5],
    [MEM_ORIGIN[0] + 6.5, 0.08, LED_ORIGIN[2]],
    [LED_ORIGIN[0] + 16 * LED_CELL + 0.2, 0.08, LED_ORIGIN[2]],
  ],
};

const BUS_COLORS: Record<string, string> = {
  address: COLORS.cyan,
  data: COLORS.gold,
  control: COLORS.violet,
  alu: CPU,
  stack: CPU,
  mmio: COLORS.violet,
};

const BUS_NAMES: Record<string, string> = {
  address: '地址总线',
  data: '数据总线',
  control: '控制',
  alu: 'ALU',
  stack: '栈',
  mmio: 'I/O',
};

/** Where the follow camera looks after a step: the moving packet, else the unit that just worked. */
function focusOf(m: MachineState | null, packet: { from: V3; to: V3 } | null, active: Set<string>): V3 | null {
  if (!m) return null;
  if (packet) return [packet.from[0] + (packet.to[0] - packet.from[0]) * 0.75, 0, packet.from[2] + (packet.to[2] - packet.from[2]) * 0.75];
  const w = m.trace.lastWrittenReg;
  if (w !== null) return regPosition(w);
  if (active.has('alu')) return ALU_POS;
  if (active.has('control')) return IR_POS;
  if (active.has('address')) return PC_POS;
  return null;
}

const FOLLOW_DISTANCE = 18;
const BUS_ORDER = ['address', 'control', 'data', 'alu', 'stack', 'mmio'];

export function DatapathScene({ state, dispatch, phase, autoPlaying, grade, options }: LevelViewProps<RiscState, RiscAction> & { options?: DatapathOptions }) {
  const m = state.machine;
  const layout = STACK_LAYOUTS[options?.stack ?? 'normal'];
  const passed = phase === 'result' && Boolean(grade?.passed);
  const passT = usePassClock(passed);
  const follow = useFollowCamera((s) => s.on);
  const canFollow = Boolean(options?.follow);
  // Switching the follow camera off (in the run panel) glides back to the level's default view.
  const wasFollowing = useRef(follow);
  useEffect(() => {
    if (wasFollowing.current && !follow && canFollow && options?.home) useStageCamera.getState().focus(options.home.position, options.home.target);
    wasFollowing.current = follow;
  }, [follow, canFollow, options?.home]);
  const canStep = phase === 'play' && !autoPlaying && state.assembled.ok && !m?.halted;
  // Pass show: every bus lights up in turn, then they all rest.
  const [showBuses, setShowBuses] = useState(0);
  useEffect(() => {
    if (!passed || stageBridge.motionReduced()) return;
    const ids = BUS_ORDER.map((_, i) => window.setTimeout(() => setShowBuses(i + 1), 250 + i * 220));
    ids.push(window.setTimeout(() => setShowBuses(0), 250 + BUS_ORDER.length * 220 + 1600));
    return () => {
      ids.forEach((id) => window.clearTimeout(id));
      setShowBuses(0);
    };
  }, [passed]);
  const active = new Set<string>(m?.trace.activeBuses ?? []);
  const touchesMmio = m?.trace.lastAccessAddr !== null && m?.trace.lastAccessAddr !== undefined && m.trace.lastAccessAddr >= MEM_MAP.MMIO_START;
  if (touchesMmio) active.add('mmio');
  for (let i = 0; i < showBuses; i += 1) active.add(BUS_ORDER[i]);

  // One-shot packet for the latest memory access: memory/stack/LED ⇄ register.
  let packet: { from: V3; to: V3; color: string } | null = null;
  if (m && m.trace.lastAccessAddr !== null && m.trace.lastAccessKind) {
    const at = addrAnchor(m.trace.lastAccessAddr, m, layout);
    const reg = m.trace.lastWrittenReg ?? m.trace.lastReadRegs[0] ?? null;
    const regAt: V3 = reg === null ? IR_POS : (() => {
      const p = regPosition(reg);
      return [p[0], towerHeight(m.regs[reg]) + 0.1, p[2]] as V3;
    })();
    packet = m.trace.lastAccessKind === 'read' ? { from: at, to: regAt, color: COLORS.cyan } : { from: regAt, to: at, color: COLORS.gold };
  }

  useFollowFocus(focusOf(m, packet, active), state.tick, canFollow && follow && phase === 'play', FOLLOW_DISTANCE);

  const out = m?.outNum ?? [];
  const machinePhase = m ? (m.halted ? (m.fault ? '故障停机' : '已停机') : m.phase) : '未运行';

  return (
    <group>
      <DieFloor size={40} color={CPU} />
      <MemoryCarpet machine={m} />
      <Label position={[MEM_ORIGIN[0] + 1.6, 0.1, MEM_ORIGIN[2] + 6.6]} tone="dim" size="sm">
        内存 4096 字：代码、数据、栈、I/O
      </Label>

      <ChipBlock
        position={PC_POS}
        size={[1.1, 0.7, 0.9]}
        color={active.has('address') ? COLORS.cyan : COLORS.oxide2}
        glow={active.has('address') ? 0.8 : 0.2}
        onClick={
          canStep
            ? (e) => {
                e.stopPropagation();
                sfx('tick', { gain: 0.5 });
                dispatch({ type: 'step', unit: 'instruction' });
              }
            : undefined
        }
      />
      <Label position={[PC_POS[0], PC_POS[1] + 0.75, PC_POS[2]]} tone="accent" size="md">
        PC {formatHex12(m?.pc ?? 0)}
      </Label>
      <ChipBlock position={IR_POS} size={[1.5, 0.6, 0.9]} color={active.has('control') ? COLORS.violet : COLORS.oxide2} glow={active.has('control') ? 0.8 : 0.2} />
      <Label position={[IR_POS[0], IR_POS[1] + 0.7, IR_POS[2]]} tone="violet" size="sm">
        {m?.decodedIr ? m.decodedIr.mnemonic : '译码'}
      </Label>

      <RegisterFile machine={m} written={m?.trace.lastWrittenReg ?? null} read={m?.trace.lastReadRegs ?? []} />

      <ChipBlock position={ALU_POS} size={[1.6, 0.9, 1.3]} color={active.has('alu') ? CPU : COLORS.oxide2} glow={active.has('alu') ? 1 : 0.2} />
      <Label position={[ALU_POS[0], ALU_POS[1] + 0.85, ALU_POS[2]]} tone={active.has('alu') ? 'accent' : 'dim'} size="sm">
        {m?.trace.aluOperation ?? 'ALU'}
      </Label>
      <Label position={[ALU_POS[0], 0.05, ALU_POS[2] + 0.95]} tone={m && (m.flags.V || m.flags.N) ? 'gold' : 'dim'} size="sm">
        {(['Z', 'N', 'C', 'V'] as const).map((f) => `${f}${m?.flags[f] ? 1 : 0}`).join(' ')}
      </Label>

      <StackTower machine={m} layout={layout} />
      <LedWall machine={m} passT={passT} pixel={state.pixel}
        onPick={state.levelId === 'R06' && !autoPlaying ? index => dispatch({ type: 'pixel', index }) : undefined} />

      {Object.entries(BUS_PATHS).map(([name, points]) => (
        <FlowPath key={name} points={points} color={BUS_COLORS[name]} active={active.has(name)} radius={0.045} speed={1.6} packets={active.has(name) ? 3 : 0} />
      ))}
      {Object.entries(BUS_PATHS).map(([name, points]) =>
        active.has(name) ? (
          <Label key={`l-${name}`} position={points[Math.floor(points.length / 2)]} tone="dim" size="sm">
            {BUS_NAMES[name]}
          </Label>
        ) : null,
      )}

      {packet ? <Packet from={packet.from} to={packet.to} trigger={state.tick} color={packet.color} duration={0.55} arc={1.2} /> : null}
      {m?.halted && !m.fault ? <PulseRing position={[0, 0.05, -6.6]} color={COLORS.green} radius={4} trigger={state.tick} /> : null}

      <Label position={[LED_ORIGIN[0] - 1.5, LED_ORIGIN[1] + 2.4, LED_ORIGIN[2]]} tone={out.length > 0 ? 'gold' : 'dim'} size="lg">
        OUT {out.length > 0 ? out.map((v) => toI16(v)).join('  ') : '—'}
      </Label>
      <Label position={[PC_POS[0], 0.05, PC_POS[2] + 0.95]} tone={m?.fault ? 'coral' : 'dim'} size="sm">
        {m?.fault ? m.fault.code : `${machinePhase}，第 ${m?.cycle ?? 0} 拍${canStep ? ' · 点 PC 走一条' : ''}`}
      </Label>
      {passed ? <PulseRing position={[STACK_POS[0], 0.05, STACK_POS[2]]} color={COLORS.green} radius={1.6} trigger={grade} /> : null}
    </group>
  );
}
