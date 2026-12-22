/**
 * A small hard disk with honest times (slides Ch1 p26–28). Tracks and sectors are few enough to be
 * seen; how long things take is that of a desktop drive: 7200 turns a minute, 9 ms for the average
 * seek. The clock counts thirds of a microsecond, so a turn, a sector and a seek are whole numbers
 * and a sector that follows on is never missed by a rounding error.
 */
export const MS = 3000;
export const RPM = 7200;
/** One turn: 60 s ÷ 7200. */
export const TURN = (60_000 * MS) / RPM;
export const TRACKS = 16;
export const SECTORS = 10;
export const BLOCKS = TRACKS * SECTORS;
/** One sector passing under the head. */
export const PASS = TURN / SECTORS;
/** Getting the arm going and still again, and each track it crosses in between. */
export const SEEK_START = (28 * MS) / 10;
export const SEEK_TRACK = (12 * MS) / 10;

export const seekTime = (tracks: number): number => (tracks ? SEEK_START + SEEK_TRACK * Math.abs(tracks) : 0);
export const trackOf = (block: number): number => Math.floor(block / SECTORS);
export const sectorOf = (block: number): number => block % SECTORS;
/** Block number = track × sectors on a track + sector. */
export const blockAt = (track: number, sector: number): number => track * SECTORS + sector;
/** How far the platter has turned at a moment of the clock; the start of sector 0 passes the head at 0. */
export const phaseAt = (time: number): number => ((time % TURN) + TURN) % TURN;
export const waitFor = (sector: number, time: number): number => phaseAt(sector * PASS - time);
export const toMs = (units: number): number => units / MS;

/** What theory says about requests spread evenly over the disk. */
export const FORMULA = {
  /** (N² − 1) ÷ 3N, close to a third of the disk. */
  tracks: (TRACKS * TRACKS - 1) / (3 * TRACKS),
  /** One request in N finds the arm already there. */
  seek: SEEK_START * (1 - 1 / TRACKS) + SEEK_TRACK * ((TRACKS * TRACKS - 1) / (3 * TRACKS)),
  wait: TURN / 2,
  transfer: PASS,
} as const;

export type What = 'index' | 'data' | 'bucket' | 'overflow' | 'log' | 'other';
/** One block read or written, and where its time went. */
export interface Op {
  readonly kind: 'read' | 'write';
  readonly what: What;
  readonly block: number;
  readonly from: number;
  readonly start: number;
  readonly seek: number;
  readonly wait: number;
  readonly transfer: number;
}
export const endOf = (o: Op): number => o.start + o.seek + o.wait + o.transfer;

export function access(from: number, start: number, block: number, what: What, kind: Op['kind'] = 'read'): Op {
  if (!Number.isInteger(block) || block < 0 || block >= BLOCKS) throw new RangeError(`没有第 ${block} 块`);
  if (!Number.isInteger(start)) throw new RangeError('the clock counts whole steps');
  const seek = seekTime(trackOf(block) - from);
  return { kind, what, block, from, start, seek, wait: waitFor(sectorOf(block), start + seek), transfer: PASS };
}

/** The mechanism and its surface. Whoever wants to know what a block holds has to go there and read it. */
export class Drive<Cell> {
  track = 0;
  clock = 0;
  readonly ops: Op[] = [];
  readonly surface: (Cell | null)[];
  constructor(surface: (Cell | null)[]) {
    this.surface = surface;
  }

  private go(block: number, what: What, kind: Op['kind']): void {
    const op = access(this.track, this.clock, block, what, kind);
    this.ops.push(op);
    this.track = trackOf(block);
    this.clock = endOf(op);
  }
  read(block: number, what: What): Cell | null {
    this.go(block, what, 'read');
    return this.surface[block];
  }
  write(block: number, cell: Cell, what: What): void {
    this.go(block, what, 'write');
    this.surface[block] = cell;
  }
}

export interface Bill {
  readonly reads: number;
  readonly writes: number;
  readonly seek: number;
  readonly wait: number;
  readonly transfer: number;
  readonly total: number;
}
export function billOf(ops: readonly Op[]): Bill {
  const b = { reads: 0, writes: 0, seek: 0, wait: 0, transfer: 0, total: 0 };
  for (const o of ops) {
    b[o.kind === 'read' ? 'reads' : 'writes'] += 1;
    b.seek += o.seek;
    b.wait += o.wait;
    b.transfer += o.transfer;
    b.total += o.seek + o.wait + o.transfer;
  }
  return b;
}

/** A hundred requests from everywhere: the places come from a fixed linear congruential sequence. */
export function hundred(from: number, start: number): readonly Op[] {
  const ops: Op[] = [];
  let x = 20_261, track = from, clock = start;
  for (let i = 0; i < 100; i += 1) {
    x = (x * 16_807) % 2_147_483_647;
    const op = access(track, clock, Math.floor((x / 2_147_483_647) * BLOCKS), 'other');
    ops.push(op);
    track = trackOf(op.block);
    clock = endOf(op);
  }
  return ops;
}
