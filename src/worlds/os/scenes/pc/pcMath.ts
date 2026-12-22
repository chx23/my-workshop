import { ADDRESS_CHOICES, buildDisk, DISK_SECTORS, SECTOR_WORDS, type BootRun, type SectorKind } from '../../engine/boot.ts';
import { EVENT_TRANSITION, replayDrill, type DrillMove, type PState, type TransitionName } from '../../engine/process.ts';
import { O02_EVENTS, O02_PIDS } from '../../levels/O02.runtime.ts';

/** Bits a sector holds: one chip on a memory stick shows exactly these. */
export const CHIP_BITS = SECTOR_WORDS * 32;
/** The memory sticks, by the address their first cell answers to. The first choice is ROM. */
export const STICKS: readonly number[] = ADDRESS_CHOICES.slice(1);
export const CHIPS = 8;

const COPY = 0.52;
const POST = 1.5;

/** What has happened `t` seconds after the power button, for a run the engine has already finished. */
export interface BootMoment {
  /** The self test is over and the copying has begun. */
  readonly tested: boolean;
  /** Sectors that have fully arrived. */
  readonly landed: number;
  /** The one on its way: its index in `copies`, and how far it is. */
  readonly flying: { readonly index: number; readonly u: number } | null;
  readonly jumped: boolean;
  /** Characters the kernel has printed. */
  readonly printed: number;
  readonly over: boolean;
}

export function bootMoment(run: BootRun, t: number): BootMoment {
  const n = run.copies.length;
  const k = (t - POST) / COPY;
  const landed = Math.min(n, Math.max(0, Math.floor(k)));
  const jump = POST + n * COPY + 0.35;
  const printed = Math.min(run.output.length, Math.max(0, Math.floor((t - jump - 0.5) / 0.2)));
  return {
    tested: t >= POST,
    landed,
    flying: k > 0 && landed < n ? { index: landed, u: k - landed } : null,
    jumped: run.stage !== 'copy' && t >= jump,
    printed,
    over: t >= bootLength(run),
  };
}

export function bootLength(run: BootRun): number {
  return POST + run.copies.length * COPY + 0.35 + 0.5 + run.output.length * 0.2 + 0.4;
}

const DISK = buildDisk();

/** Which chip of which stick an address lives on, or null when it is outside the three sticks. */
export function chipAt(addr: number): { stick: number; chip: number } | null {
  const stick = STICKS.filter((a) => addr >= a).length - 1;
  if (stick < 0) return null;
  const chip = (addr - STICKS[stick]) / SECTOR_WORDS;
  return chip < CHIPS ? { stick, chip } : null;
}

/** One tone per dot of the three sticks: 0 empty, 1 and 2 a one of the kernel or of another file, 3 and 4 their zeros. */
export function memoryDots(copies: BootRun['copies'], landed: number): Uint8Array {
  const out = new Uint8Array(STICKS.length * CHIPS * CHIP_BITS);
  copies.slice(0, landed).forEach((c) => {
    const at = chipAt(c.addr);
    if (!at) return;
    const base = (at.stick * CHIPS + at.chip) * CHIP_BITS;
    DISK[c.sector].words.forEach((w, j) => {
      for (let b = 0; b < 32; b += 1) out[base + j * 32 + b] = ((w >>> (31 - b)) & 1 ? 1 : 3) + (c.kind === 'kernel' ? 0 : 1);
    });
  });
  return out;
}

/** Middle of a sector on the platter, clockwise from the back. */
export const sectorAngle = (i: number) => ((i + 0.5) / DISK_SECTORS) * Math.PI * 2;
/** The sector under a point of the platter. */
export function sectorUnder(x: number, z: number): number {
  const a = (Math.atan2(x, -z) + Math.PI * 2) % (Math.PI * 2);
  return Math.min(DISK_SECTORS - 1, Math.floor((a / (Math.PI * 2)) * DISK_SECTORS));
}
/** Two ends in either order. */
export function sectorRange(a: number, b: number): { startSector: number; sectorCount: number } {
  return { startSector: Math.min(a, b), sectorCount: Math.abs(a - b) + 1 };
}
export const sectorName = (i: number, kind: SectorKind) => (kind === 'kernel' ? `内核 ${DISK[i].label.slice(3, 4)}` : DISK[i].label.replace(/\..*/, '').slice(0, 2));

/** Every state the log has taken a process through, birth included. */
export function lifeOf(log: readonly DrillMove[], pid: string): PState[] {
  const out: PState[] = ['new'];
  for (const m of log) if (m.pid === pid) out.push(m.to);
  return out;
}

/** The transitions the player has already made: only those are drawn on the board. */
export function discovered(log: readonly DrillMove[]): ReadonlySet<TransitionName> {
  const { state } = replayDrill(O02_PIDS, O02_EVENTS, log);
  return new Set(O02_EVENTS.slice(0, state.next).map((e) => EVENT_TRANSITION[e.kind]));
}

/** Arrival is the moment a process comes to be; before it there is only a program on the disk. */
export function born(pid: string, next: number): boolean {
  return O02_EVENTS.findIndex((e) => e.kind === 'arrive' && e.pid === pid) <= next;
}
