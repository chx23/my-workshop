import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, InstancedCells, Label, Packet, PulseRing, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { MEM_MAP, PALETTE_16, REG, REG_NAMES, formatHex12, toI16, type RegId } from '../engine/isa.ts';
import type { MachineState } from '../engine/machine.ts';
import type { RiscAction, RiscState } from '../levels/riscRuntime.ts';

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

function LedWall({ machine }: { machine: MachineState | null }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let i = 0; i < MEM_MAP.FB_PIXELS; i += 1) {
      const v = machine ? machine.framebuffer[i] : 0;
      out.push({
        position: [LED_ORIGIN[0] + (i % 16) * LED_CELL, LED_ORIGIN[1] + (15 - Math.floor(i / 16)) * LED_CELL, LED_ORIGIN[2]],
        scale: [1, 1, 0.25],
        color: v === 0 ? '#1b1f48' : PALETTE_16[v],
      });
    }
    return out;
  }, [machine]);
  return (
    <group>
      <ChipBlock position={[LED_ORIGIN[0] + 7.5 * LED_CELL, LED_ORIGIN[1] + 7.5 * LED_CELL, LED_ORIGIN[2] - 0.12]} size={[16 * LED_CELL + 0.3, 16 * LED_CELL + 0.3, 0.1]} color={COLORS.oxide} />
      <InstancedCells cells={cells} size={LED_CELL * 0.86} emissive={1.1} />
      <Label position={[LED_ORIGIN[0] + 8 * LED_CELL, LED_ORIGIN[1] - 0.25, LED_ORIGIN[2] + 0.3]} tone="dim" size="sm">
        显存 16×16
      </Label>
    </group>
  );
}

function RegisterFile({ machine, written, read }: { machine: MachineState | null; written: RegId | null; read: readonly RegId[] }) {
  const ids: RegId[] = [REG.R0, REG.R1, REG.R2, REG.R3, REG.R4, REG.R5, REG.R6, REG.R7];
  return (
    <group>
      {ids.map((reg) => {
        const value = machine ? machine.regs[reg] : 0;
        const h = towerHeight(value);
        const [x, , z] = regPosition(reg);
        const isW = written === reg;
        const isR = read.includes(reg);
        const color = isW ? COLORS.gold : isR ? COLORS.cyan : lerpColor(COLORS.bit0, CPU, 0.35);
        return (
          <group key={reg}>
            <ChipBlock position={[x, h / 2, z]} size={[0.46, h, 0.46]} color={color} glow={isW ? 1 : isR ? 0.6 : 0.15} />
            <Label position={[x, h + 0.32, z]} tone={isW ? 'gold' : isR ? 'cyan' : 'default'} size="sm">
              {REG_NAMES[reg]} {toI16(value)}
            </Label>
          </group>
        );
      })}
      <Label position={[REG_X0 + 3.5 * REG_DX, 0.05, REG_Z + 0.75]} tone="dim" size="sm">
        通用寄存器
      </Label>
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
          <group key={addr}>
            <ChipBlock position={pos} size={[1.1, L.slotH, 1.1]} color={color} glow={addr === hot ? 1 : 0.25} />
            {showLabel ? (
              <Label position={[pos[0], pos[1], pos[2] + 0.62]} tone={isRa ? 'violet' : 'dim'} size="sm">
                {L.deep && isRa ? `第 ${frame} 层 返回 ${formatHex12(value)}` : `${formatHex12(addr)} ${isRa ? `返回地址 ${formatHex12(value)}` : toI16(value)}`}
                {isFp && !L.deep ? ' ← FP' : ''}
              </Label>
            ) : null}
          </group>
        );
      })}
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

export function DatapathScene({ state, options }: LevelViewProps<RiscState, RiscAction> & { options?: DatapathOptions }) {
  const m = state.machine;
  const layout = STACK_LAYOUTS[options?.stack ?? 'normal'];
  const active = new Set<string>(m?.trace.activeBuses ?? []);
  const touchesMmio = m?.trace.lastAccessAddr !== null && m?.trace.lastAccessAddr !== undefined && m.trace.lastAccessAddr >= MEM_MAP.MMIO_START;
  if (touchesMmio) active.add('mmio');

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

  const out = m?.outNum ?? [];
  const phase = m ? (m.halted ? (m.fault ? '故障停机' : '已停机') : m.phase) : '未运行';

  return (
    <group>
      <DieFloor size={40} color={CPU} />
      <MemoryCarpet machine={m} />
      <Label position={[MEM_ORIGIN[0] + 1.6, 0.1, MEM_ORIGIN[2] + 6.6]} tone="dim" size="sm">
        内存 4096 字：代码、数据、栈、I/O
      </Label>

      <ChipBlock position={PC_POS} size={[1.1, 0.7, 0.9]} color={active.has('address') ? COLORS.cyan : COLORS.oxide2} glow={active.has('address') ? 0.8 : 0.2} />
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
      <LedWall machine={m} />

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
        {m?.fault ? m.fault.code : `${phase}，第 ${m?.cycle ?? 0} 拍`}
      </Label>
    </group>
  );
}
