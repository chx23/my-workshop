import { billOf, blockAt, SECTORS, type Drive, type Op, type Bill, BLOCKS } from './drive.ts';
import { build, find, findRange, INDEXES, mount, open, updateAll, type Cell, type File, type Plan } from './files.ts';
import { PEOPLE, type Person } from './people.ts';

/**
 * The commission: one morning at the registrar's office, always the same. After every request a
 * line goes into the log, which sits on a track of its own and cannot be moved. So the arm keeps
 * coming back there, and where the file lies matters.
 */
export const LOG_TRACK = 5;
export const BUCKETS = [30, 35, 37, 40, 41, 43, 45, 47, 50, 53] as const;
/** A window opens the file, asks for two people and closes it again. */
export const WINDOWS = 12, PER_WINDOW = 2;
export const RANGES: readonly (readonly [number, number])[] = [[1100, 1195], [1400, 1495], [1650, 1745]];
export const ASKED: readonly number[] = Array.from({ length: WINDOWS * PER_WINDOW }, (_, i) => PEOPLE[(i * 53 + 29) % PEOPLE.length].id);
export const RAISE = 2;

export type Task = 'single' | 'range' | 'batch';
export interface Report {
  readonly file: File;
  readonly ops: readonly Op[];
  /** For each request: what kind it was and where its operations end. */
  readonly marks: readonly { readonly task: Task; readonly until: number; readonly right: boolean }[];
  readonly bill: Bill;
  readonly spent: Readonly<Record<Task, number>>;
  readonly wrong: Readonly<Record<Task, number>>;
}

const raise = (p: Person): Person => ({ ...p, credits: p.credits + RAISE });
const same = (a: readonly Person[], b: readonly Person[]) => a.length === b.length && a.every((p, i) => p.id === b[i].id && p.name === b[i].name && p.credits === b[i].credits);

export function work(plan: Plan): Report {
  const file = build(plan);
  const drive: Drive<Cell> = mount(file);
  const marks: { task: Task; until: number; right: boolean }[] = [];
  let lines = 0;
  const log = () => drive.write(blockAt(LOG_TRACK, lines++ % SECTORS), { kind: 'log' }, 'log');
  const mark = (task: Task, right: boolean) => {
    log();
    marks.push({ task, until: drive.ops.length, right });
  };
  for (let w = 0; w < WINDOWS; w += 1) {
    const memory = open(drive, file);
    for (const id of ASKED.slice(w * PER_WINDOW, (w + 1) * PER_WINDOW)) {
      const got = find(drive, file, id, memory);
      mark('single', got !== null && same([got], PEOPLE.filter((p) => p.id === id)));
    }
  }
  for (const [lo, hi] of RANGES) mark('range', same(findRange(drive, file, lo, hi, open(drive, file)), PEOPLE.filter((p) => p.id >= lo && p.id <= hi)));
  updateAll(drive, file, raise);
  // the proof of the update is what now lies on the disk
  const now = drive.surface.flatMap((c) => (c && 'people' in c ? c.people : [])).sort((a, b) => a.id - b.id);
  mark('batch', same(now, PEOPLE.map(raise)));

  const spent = { single: 0, range: 0, batch: 0 }, wrong = { single: 0, range: 0, batch: 0 };
  let from = 0;
  for (const m of marks) {
    spent[m.task] += billOf(drive.ops.slice(from, m.until)).total;
    if (!m.right) wrong[m.task] += 1;
    from = m.until;
  }
  return { file, ops: drive.ops, marks, bill: billOf(drive.ops), spent, wrong };
}

/** Every plan a player can make. Also how the limit was found: see the unit test. */
export function* plans(): Generator<Plan> {
  for (let main = 0; main * SECTORS < BLOCKS; main += 1) {
    yield { org: 'sequence', main, index: 'partial', indexTrack: 0, buckets: 41 };
    for (const buckets of BUCKETS) yield { org: 'hash', main, index: 'partial', indexTrack: 0, buckets };
    for (const index of INDEXES) for (let indexTrack = 0; indexTrack * SECTORS < BLOCKS; indexTrack += 1) yield { org: 'index', main, index, indexTrack, buckets: 41 };
  }
}
