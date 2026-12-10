import { assemble } from '../../cpu/engine/assembler.ts';
import { createMachine, runMachine } from '../../cpu/engine/machine.ts';
import { REG } from '../../cpu/engine/isa.ts';

/**
 * Bootstrapping (课件 p39–42): at power-on RAM is empty, so the CPU starts at a fixed address in
 * ROM. The ROM bootloader copies the operating system from disk sectors into RAM, then jumps to
 * its entry. After the jump the kernel runs as real CS-RISC code on the cpu world's machine.
 */

export const ROM_START = 0x000;
export const ROM_END = 0x03f;
export const RAM_END = 0x5ff;
export const SECTOR_WORDS = 4;
export const DISK_SECTORS = 8;
export const KERNEL_LOAD = 0x100;
export const KERNEL_BANNER = 'OS OK';
/** Choices offered for the load address and jump target. */
export const ADDRESS_CHOICES: readonly number[] = [0x000, 0x080, 0x100, 0x180];

/** The kernel, linked to run at 0x100: it prints its banner through a subroutine, then halts. */
export const KERNEL_SOURCE = `.org 0x100
kernel:
  MOVI R0, 79     ; 'O'
  CALL putc
  MOVI R0, 83     ; 'S'
  CALL putc
  MOVI R0, 32     ; ' '
  CALL putc
  MOVI R0, 79     ; 'O'
  CALL putc
  MOVI R0, 75     ; 'K'
  CALL putc
  HLT
putc:
  ST R0, [0xE01]
  RET`;

const KERNEL = assemble(KERNEL_SOURCE);
if (!KERNEL.ok) throw new Error('kernel source does not assemble');
const KERNEL_WORDS = KERNEL.instructions.map((ins) => ins.word >>> 0);
export const KERNEL_SECTORS = Math.ceil(KERNEL_WORDS.length / SECTOR_WORDS);
export const KERNEL_FIRST_SECTOR = 2;

export type SectorKind = 'boot' | 'kernel' | 'file';

export interface Sector {
  readonly index: number;
  readonly kind: SectorKind;
  readonly label: string;
  readonly words: readonly number[];
}

/** 0xFFFFFFFF decodes to an undefined opcode, so running a data sector faults at once. */
const JUNK = 0xffffffff;

export function buildDisk(): Sector[] {
  const files = ['引导记录', '照片.jpg'];
  const tail = ['作业.doc', '音乐.mp3'];
  const out: Sector[] = [];
  for (let i = 0; i < DISK_SECTORS; i += 1) {
    const k = i - KERNEL_FIRST_SECTOR;
    if (k >= 0 && k < KERNEL_SECTORS) {
      const words = KERNEL_WORDS.slice(k * SECTOR_WORDS, (k + 1) * SECTOR_WORDS);
      while (words.length < SECTOR_WORDS) words.push(0);
      out.push({ index: i, kind: 'kernel', label: `内核 ${k + 1}/${KERNEL_SECTORS}`, words });
    } else {
      const label = i < KERNEL_FIRST_SECTOR ? files[i] : tail[(i - KERNEL_FIRST_SECTOR - KERNEL_SECTORS) % tail.length];
      out.push({ index: i, kind: i === 0 ? 'boot' : 'file', label, words: Array(SECTOR_WORDS).fill(JUNK) });
    }
  }
  return out;
}

export type Region = 'rom' | 'ram' | 'disk';

export const REGION_NAMES: Readonly<Record<Region, string>> = { rom: 'ROM 只读存储器', ram: 'RAM 主存', disk: '磁盘' };

/** What the machine looks like the instant power comes on. */
export function powerOn(): { pc: number; ramWordsInUse: number; firstFetchFrom: Region } {
  const m = createMachine([]);
  return { pc: m.pc, ramWordsInUse: 0, firstFetchFrom: regionOf(m.pc) };
}

export function regionOf(addr: number): Region {
  return addr >= ROM_START && addr <= ROM_END ? 'rom' : 'ram';
}

export interface BootConfig {
  readonly startSector: number;
  readonly sectorCount: number;
  readonly loadAddr: number;
  readonly entry: number;
}

export interface BootRun {
  /** True when the kernel ran and printed its banner. */
  readonly ok: boolean;
  /** Where it went wrong, if it did. */
  readonly stage: 'copy' | 'jump' | 'kernel' | 'done';
  readonly message: string;
  readonly copies: readonly { readonly sector: number; readonly addr: number; readonly kind: SectorKind }[];
  readonly output: string;
  readonly instructions: number;
}

export function validateBoot(cfg: BootConfig): string | null {
  if (!Number.isInteger(cfg.startSector) || cfg.startSector < 0 || cfg.startSector >= DISK_SECTORS) return '起始扇区超出磁盘范围';
  if (!Number.isInteger(cfg.sectorCount) || cfg.sectorCount < 1 || cfg.startSector + cfg.sectorCount > DISK_SECTORS) return '要读的扇区超出了磁盘末尾';
  if (cfg.loadAddr <= ROM_END) return 'ROM 是只读的，内核不能装到 0x000–0x03F';
  if (cfg.loadAddr + cfg.sectorCount * SECTOR_WORDS - 1 > RAM_END) return '装不下：超出了内存的代码区';
  return null;
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(3, '0')}`;

/** Copies sectors into RAM, jumps, and runs whatever is there on the CS-RISC machine. */
export function runBoot(cfg: BootConfig): BootRun {
  const empty = { copies: [], output: '', instructions: 0 };
  const problem = validateBoot(cfg);
  if (problem) return { ok: false, stage: 'copy', message: problem, ...empty };
  const disk = buildDisk();
  const ram = new Uint32Array(RAM_END + 1);
  const copies: BootRun['copies'][number][] = [];
  for (let k = 0; k < cfg.sectorCount; k += 1) {
    const sec = disk[cfg.startSector + k];
    const addr = cfg.loadAddr + k * SECTOR_WORDS;
    sec.words.forEach((w, j) => (ram[addr + j] = w));
    copies.push({ sector: sec.index, addr, kind: sec.kind });
  }
  if (cfg.entry <= ROM_END) return { ok: false, stage: 'jump', message: `跳回了 ROM ${hex(cfg.entry)}：引导程序又从头开始，内核永远不会运行`, copies, output: '', instructions: 0 };
  const m = createMachine(ram, { initialRegs: { [REG.PC]: cfg.entry } });
  runMachine(m, 400);
  const output = m.outChar;
  if (output === KERNEL_BANNER && m.halted && !m.fault) {
    return { ok: true, stage: 'done', message: `内核在 ${hex(cfg.entry)} 开始运行，打印出「${KERNEL_BANNER}」后停机`, copies, output, instructions: m.instructionCount };
  }
  const why = m.fault ? (m.fault.code === 'STEP_LIMIT_EXCEEDED' ? '跑进了空内存，一直在执行空指令' : `在 ${hex(m.fault.pc)} 出错：${m.fault.code === 'INVALID_OPCODE' ? '那里不是指令' : m.fault.message}`) : '没有打印出完整的欢迎语';
  return { ok: false, stage: 'kernel', message: `跳到 ${hex(cfg.entry)} 之后${why}${output ? `（只打印出「${output}」）` : ''}`, copies, output, instructions: m.instructionCount };
}

export const CORRECT_BOOT: BootConfig = { startSector: KERNEL_FIRST_SECTOR, sectorCount: KERNEL_SECTORS, loadAddr: KERNEL_LOAD, entry: KERNEL_LOAD };
