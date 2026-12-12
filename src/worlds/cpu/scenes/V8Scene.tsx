import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { RegisterBank, RegisterLatch } from './RegisterBank.tsx';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { ResolvedQuality } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, FlowPath, glowColor, InstancedCells, Label, lerpColor, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { describeV8, formatV8, hex2, hex4, V8_MEM_SIZE, type V8State } from '../engine/v8.ts';

/*
 * The compact textbook machine. Camera looks toward -z.
 *
 *            memory 16×16 bytes (rows 0x00…0xF0, back to front)
 *   [PC]──address──┘        │ data
 *   [IR / decode] ─control─▶ [ALU]
 *   R0 … RF register pillars (front row)
 */

const CPU = COLORS.world.cpu;
export const V8_MEM_CELL = 0.36;
const MEM_X0 = -2.7;
const MEM_Z0 = -8.6;
const REG_X0 = -2.17;
const REG_DX = 0.62;
const REG_Z = 0.7;
const REG_DZ = 1.45;
export const V8_PC_POS: V3 = [-2.3, 0.35, -1.6];
export const V8_IR_POS: V3 = [-0.25, 0.3, -1.6];
export const V8_ALU_POS: V3 = [2.05, 0.45, -1.6];

export function v8MemPos(addr: number, y = 0.08): V3 {
  return [MEM_X0 + (addr & 0xf) * V8_MEM_CELL, y, MEM_Z0 + (addr >> 4) * V8_MEM_CELL];
}

export function cellHeight(v: number): number {
  return 0.05 + (v / 255) * 0.7;
}

/** Two rows of eight: R0–R7 in front of the bus, R8–RF behind them toward the camera. */
export function v8RegPos(r: number): V3 {
  return [REG_X0 + (r % 8) * REG_DX, 0, REG_Z + Math.floor(r / 8) * REG_DZ];
}

export function pillarHeight(v: number): number {
  return 0.14 + (v / 255) * 1.25;
}

function regTop(m: V8State | null, r: number): V3 {
  const p = v8RegPos(r);
  return [p[0], pillarHeight(m ? m.regs[r] : 0) + 0.1, p[2]];
}

/** A one-shot glowing packet that waits `delay` seconds after `trigger` changes, then flies `from` → `to`. */
export function DelayedPacket({ from, to, trigger, delay = 0, duration = 0.6, color = COLORS.gold, arc = 0.9 }: { from: V3; to: V3; trigger: unknown; delay?: number; duration?: number; color?: string; arc?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(99);
  useLayoutEffect(() => {
    t.current = -delay;
  }, [trigger, delay]);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    t.current += dt;
    const u = t.current / duration;
    if (stageBridge.motionReduced() || u < 0 || u > 1) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const lift = Math.sin(u * Math.PI) * (arc + Math.hypot(to[0] - from[0], to[2] - from[2]) * 0.12);
    m.position.set(from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u + lift, from[2] + (to[2] - from[2]) * u);
  });
  return (
    <mesh ref={ref} visible={false}>
      <sphereGeometry args={[0.13, 14, 14]} />
      <meshBasicMaterial color={glowColor(color, 3)} toneMapped={false} />
    </mesh>
  );
}

export interface V8ViewProps {
  readonly machine: V8State | null;
  /** Bumps on every executed instruction; one-shot animations key on it. */
  readonly tick: number;
  readonly quality: ResolvedQuality;
  /** Addresses holding program bytes (tinted cyan). */
  readonly codeAddrs?: readonly number[];
  /** Extra memory cells to label (e.g. the exam's answer cells). */
  readonly watchMem?: readonly number[];
  /** Override for the status line under the PC. */
  readonly status?: string;
  /** Optional 3D picking (V02): click a register pillar, a memory cell or the PC. */
  readonly onPickReg?: (r: number) => void;
  readonly onPickMem?: (addr: number) => void;
  readonly onPickPc?: () => void;
}

function MemoryGrid({ m, code, hot, hotKind, pcCells, onPick }: { m: V8State | null; code: Set<number>; hot: Set<number>; hotKind: 'read' | 'write' | null; pcCells: Set<number>; onPick?: (addr: number) => void }) {
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let a = 0; a < V8_MEM_SIZE; a += 1) {
      const v = m ? m.mem[a] : 0;
      const h = cellHeight(v);
      const [x, , z] = v8MemPos(a);
      const tint = code.has(a) ? COLORS.cyan : COLORS.violet;
      let color = v === 0 ? lerpColor('#0c0f26', tint, 0.14) : lerpColor(COLORS.bit0, tint, 0.8);
      if (pcCells.has(a)) color = lerpColor(color, COLORS.ink, 0.45);
      if (hot.has(a)) color = hotKind === 'write' ? COLORS.gold : COLORS.cyan;
      out.push({ position: [x, h / 2, z], scale: [1, h / (V8_MEM_CELL * 0.84), 1], color });
    }
    return out;
  }, [m, code, hot, hotKind, pcCells]);
  return <InstancedCells cells={cells} size={V8_MEM_CELL * 0.84} emissive={0.6} onPick={onPick} />;
}

export function V8MachineView({ machine: m, tick, quality, codeAddrs, watchMem, status, onPickReg, onPickMem, onPickPc }: V8ViewProps) {
  const code = useMemo(() => new Set(codeAddrs ?? []), [codeAddrs]);
  const t = m?.trace;
  const hot = useMemo(() => new Set(t?.memAddrs ?? []), [t]);
  const pcCells = useMemo(() => (m && !m.halted ? new Set([m.pc, (m.pc + 1) & 0xff]) : new Set<number>()), [m]);
  const d = m?.decoded ?? null;
  const writeReg = t?.writeReg ?? null;
  const readRegs = t?.readRegs ?? [];
  const isFetch = t?.phase === 'FETCH';
  const memAccess = t && t.phase === 'EXECUTE' && t.memAddrs.length > 0;
  const aluActive = d && ['ADD', 'ADDF', 'OR', 'AND', 'XOR', 'ROT'].includes(d.op) && t?.phase === 'EXECUTE';

  // Effect packet for the instruction that just executed.
  let effect: { from: V3; to: V3; color: string } | null = null;
  if (m && t?.phase === 'EXECUTE' && d) {
    const ir: V3 = [V8_IR_POS[0], 0.7, V8_IR_POS[2]];
    if (d.op === 'LOAD') effect = { from: v8MemPos(d.xy, 0.5), to: regTop(m, d.r), color: COLORS.cyan };
    else if (d.op === 'LOADI') effect = { from: ir, to: regTop(m, d.r), color: COLORS.cyan };
    else if (d.op === 'STORE') effect = { from: regTop(m, d.r), to: v8MemPos(d.xy, 0.6), color: COLORS.gold };
    else if (d.op === 'MOVE') effect = { from: regTop(m, d.s), to: regTop(m, d.t), color: COLORS.gold };
    else if (d.op === 'JUMP') effect = { from: ir, to: [V8_PC_POS[0], 0.8, V8_PC_POS[2]], color: COLORS.violet };
    else if (writeReg !== null) effect = { from: [V8_ALU_POS[0], 0.9, V8_ALU_POS[2]], to: regTop(m, writeReg), color: CPU };
  }
  const fetchFrom: V3 = m?.irAddr !== null && m?.irAddr !== undefined ? v8MemPos(m.irAddr, 0.5) : v8MemPos(0, 0.5);

  const watch = (watchMem ?? []).filter((a) => !hot.has(a));
  const statusText = status ?? (m ? (m.fault ? m.fault.message : m.halted ? `已停机，共 ${m.steps} 条指令` : t?.summary ?? '') : '按「执行」开始');

  return (
    <group>
      <DieFloor size={36} color={CPU} />
      <MemoryGrid m={m} code={code} hot={hot} hotKind={t?.memKind ?? null} pcCells={pcCells} onPick={onPickMem} />
      <Label position={[MEM_X0 + 7.5 * V8_MEM_CELL, 0.05, MEM_Z0 - 0.55]} tone="dim" size="sm">
        内存 256 字节：地址 00（左上）到 FF（右下），每行 16 个
      </Label>
      {[...hot].slice(0, 2).map((a) => (
        <Label key={`h${a}`} position={v8MemPos(a, cellHeight(m?.mem[a] ?? 0) + 0.32)} tone={t?.memKind === 'write' ? 'gold' : 'cyan'} size="sm">
          [{hex2(a)}] {hex2(m?.mem[a] ?? 0)}
        </Label>
      ))}
      {watch.length > 0 ? (
        <Label position={v8MemPos(watch[0], cellHeight(m?.mem[watch[0]] ?? 0) + 0.34)} tone="dim" size="sm">
          {watch.map((a) => `[${hex2(a)}] ${hex2(m?.mem[a] ?? 0)}`).join('　')}
        </Label>
      ) : null}

      <ChipBlock position={V8_PC_POS} size={[1.1, 0.7, 0.9]} color={isFetch || d?.op === 'JUMP' ? COLORS.cyan : COLORS.oxide2} glow={isFetch ? 0.8 : 0.2} onClick={onPickPc ? (e) => (e.stopPropagation(), onPickPc()) : undefined} />
      <Label position={[V8_PC_POS[0], V8_PC_POS[1] + 0.75, V8_PC_POS[2]]} tone="accent" size="md">
        PC {hex2(m?.pc ?? 0)}
      </Label>
      <ChipBlock position={V8_IR_POS} size={[1.9, 0.6, 0.9]} color={t?.phase === 'DECODE' || isFetch ? COLORS.violet : COLORS.oxide2} glow={t?.phase === 'DECODE' ? 0.9 : 0.25} />
      <Label position={[V8_IR_POS[0], V8_IR_POS[1] + 0.7, V8_IR_POS[2]]} tone="violet" size="md">
        IR {m && m.irAddr !== null ? hex4(m.ir) : '----'}
      </Label>
      {d ? (
        <Label position={[V8_IR_POS[0], 0.05, V8_IR_POS[2] + 0.75]} tone="dim" size="sm">
          {d.valid ? `${formatV8(d)}　${describeV8(d)}` : describeV8(d)}
        </Label>
      ) : null}

      <ChipBlock position={V8_ALU_POS} size={[1.3, 0.9, 1.1]} color={aluActive ? CPU : COLORS.oxide2} glow={aluActive ? 1 : 0.2} />
      <Label position={[V8_ALU_POS[0], V8_ALU_POS[1] + 0.85, V8_ALU_POS[2]]} tone={aluActive ? 'accent' : 'dim'} size="sm">
        {aluActive && d ? d.op : 'ALU'}
      </Label>

      <RegisterBank x={REG_X0} dx={REG_DX} z={REG_Z} />
      <RegisterBank x={REG_X0} dx={REG_DX} z={REG_Z + REG_DZ} />
      {Array.from({ length: 16 }, (_, r) => {
        const v = m ? m.regs[r] : 0;
        const h = pillarHeight(v);
        const [x, , z] = v8RegPos(r);
        const isW = writeReg === r && t?.phase === 'EXECUTE';
        const isR = readRegs.includes(r);
        return (
          <RegisterLatch key={r} written={isW} trigger={tick}>
            <ChipBlock
              position={[x, h / 2, z]}
              size={[0.44, h, 0.44]}
              color={isW ? COLORS.gold : isR ? COLORS.cyan : lerpColor(COLORS.bit0, CPU, 0.35)}
              glow={isW ? 1 : isR ? 0.6 : 0.12}
              onClick={onPickReg ? (e) => (e.stopPropagation(), onPickReg(r)) : undefined}
            />
            <Label position={[x, h + 0.3 + (r % 2) * 0.55, z]} tone={isW ? 'gold' : isR ? 'cyan' : v !== 0 ? 'default' : 'dim'} size="sm">
              R{r.toString(16).toUpperCase()} {hex2(v)}
            </Label>
          </RegisterLatch>
        );
      })}
      <Label position={[REG_X0 + 3.5 * REG_DX, 0.05, REG_Z + REG_DZ + 0.75]} tone="dim" size="sm">
        16 个寄存器，每个 1 字节
      </Label>

      <FlowPath points={[[V8_PC_POS[0], 0.08, V8_PC_POS[2] - 0.5], [V8_PC_POS[0], 0.08, MEM_Z0 + 16 * V8_MEM_CELL - 0.1]]} color={COLORS.cyan} active={Boolean(isFetch)} radius={0.04} packets={quality === 'low' ? 1 : 3} />
      <FlowPath points={[[1.05, 0.08, MEM_Z0 + 16 * V8_MEM_CELL - 0.1], [1.05, 0.08, -0.6], [-0.4, 0.08, -0.6], [-0.4, 0.08, REG_Z - 0.35]]} color={COLORS.gold} active={Boolean(memAccess || isFetch)} radius={0.04} packets={quality === 'low' ? 1 : 3} />
      <FlowPath points={[[V8_IR_POS[0] + 0.95, 0.08, V8_IR_POS[2]], [V8_ALU_POS[0] - 0.7, 0.08, V8_IR_POS[2]]]} color={COLORS.violet} active={t?.phase === 'DECODE' || Boolean(aluActive)} radius={0.04} packets={quality === 'low' ? 1 : 2} />

      {m && m.irAddr !== null ? <DelayedPacket from={fetchFrom} to={[V8_IR_POS[0], 0.7, V8_IR_POS[2]]} trigger={tick} duration={0.5} color={COLORS.cyan} /> : null}
      {effect ? <DelayedPacket from={effect.from} to={effect.to} trigger={tick} delay={t?.phase === 'EXECUTE' ? 0.45 : 0} duration={0.6} color={effect.color} /> : null}
      {m?.halted && !m.fault ? <PulseRing position={[0, 0.05, -5.9]} color={COLORS.green} radius={3.5} trigger={tick} /> : null}

      <Label position={[0, 0.05, REG_Z + REG_DZ + 1.25]} tone={m?.fault ? 'coral' : 'dim'} size="sm">
        {statusText}
      </Label>
    </group>
  );
}

const FIELD_NAMES: Record<string, readonly [string, string, string]> = {
  LOAD: ['R', 'X', 'Y'],
  LOADI: ['R', 'X', 'Y'],
  STORE: ['R', 'X', 'Y'],
  MOVE: ['0', 'R', 'S'],
  ADD: ['R', 'S', 'T'],
  ADDF: ['R', 'S', 'T'],
  OR: ['R', 'S', 'T'],
  AND: ['R', 'S', 'T'],
  XOR: ['R', 'S', 'T'],
  ROT: ['R', '0', 'X'],
  JUMP: ['R', 'X', 'Y'],
  HALT: ['0', '0', '0'],
  INVALID: ['?', '?', '?'],
};

/** An upright 16-bit instruction word: four hex digits, each a column of 4 bit cubes, with field names under them. */
export function InstructionBoard({ word, position, valid }: { word: number | null; position: V3; valid: boolean }) {
  const w = word ?? 0;
  const op = word === null ? 'INVALID' : (['INVALID', 'LOAD', 'LOADI', 'STORE', 'MOVE', 'ADD', 'ADDF', 'OR', 'AND', 'XOR', 'ROT', 'JUMP', 'HALT', 'INVALID', 'INVALID', 'INVALID'][(w >> 12) & 0xf] as string);
  const names = ['操作码', ...FIELD_NAMES[op]];
  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    for (let bit = 15; bit >= 0; bit -= 1) {
      const nibble = 3 - (bit >> 2);
      const x = position[0] + (15 - bit) * 0.34 + nibble * 0.3 - 2.9;
      const on = word !== null && ((w >> bit) & 1) === 1;
      const tint = nibble === 0 ? CPU : COLORS.cyan;
      out.push({ position: [x, position[1], position[2]], scale: [1, 1, 0.5], color: word === null ? '#151938' : on ? (valid ? tint : COLORS.coral) : COLORS.bit0 });
    }
    return out;
  }, [w, word, valid, position]);
  return (
    <group>
      <InstancedCells cells={cells} size={0.28} emissive={0.9} />
      {[0, 1, 2, 3].map((n) => {
        const x = position[0] + (n * 4 + 1.5) * 0.34 + n * 0.3 - 2.9;
        return (
          <group key={n}>
            <Label position={[x, position[1] + 0.48, position[2]]} tone={n === 0 ? 'accent' : 'cyan'} size="lg">
              {word === null ? '?' : ((w >> ((3 - n) * 4)) & 0xf).toString(16).toUpperCase()}
            </Label>
            <Label position={[x, position[1] - 0.42, position[2]]} tone="dim" size="sm">
              {names[n]}
            </Label>
          </group>
        );
      })}
    </group>
  );
}
