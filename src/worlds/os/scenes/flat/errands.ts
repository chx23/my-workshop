import type { ExecState, Instr, System } from '../../engine/interleave.ts';
import { ROOMMATES } from '../../levels/O05.runtime.ts';
import type { P2 } from '../parts.tsx';
import type { Pose } from './Doll.tsx';
import { AT_FRIDGE, AT_RACK, DOOR, FRIDGE_AT, HALL, HOMES, LANE, onRing, PASS, PEGS, RACK_HOMES, SEAT_R, seatAngle } from './layout.ts';

/**
 * One atomic step of a program, acted out: where the person walks, how long it takes and what the
 * body does. The state of the world changes when the errand is over, so cause comes before effect.
 */

export interface Leg {
  readonly to: P2;
  readonly secs: number;
  /** Heading at the end of the leg; while walking a person looks where they go. */
  readonly face?: number;
  readonly pose?: Partial<Pose>;
  /** Carries the thing being fetched on this leg. */
  readonly loaded?: boolean;
}
export type Errand = readonly Leg[];

export const lasts = (e: Errand): number => e.reduce((s, l) => s + l.secs, 0);
export const heading = (from: P2, to: P2): number => Math.atan2(to[0] - from[0], to[1] - from[1]);
const WALK = 5.4;
/** Walking takes as long as the way is, but never feels like waiting. */
export const walk = (from: P2, to: P2, extra: Partial<Leg> = {}): Leg => ({ to, secs: Math.max(0.12, Math.hypot(to[0] - from[0], to[1] - from[1]) / WALK), ...extra });
export const stay = (at: P2, secs: number, face: number, pose: Partial<Pose>, loaded = false): Leg => ({ to: at, secs, face, pose, loaded });

export interface Spot {
  x: number;
  z: number;
  /** null: look where you walk. */
  face: number | null;
  pose: Partial<Pose> | null;
  loaded: boolean;
}

/** Where a person is `t` seconds into an errand that starts at `from`. Writes into `out`. */
export function spotAt(e: Errand, from: P2, t: number, out: Spot): Spot {
  let [x, z] = from;
  let left = Math.max(0, t);
  for (const leg of e) {
    const k = leg.secs > 0 ? Math.min(1, left / leg.secs) : 1;
    out.x = x + (leg.to[0] - x) * k;
    out.z = z + (leg.to[1] - z) * k;
    out.face = leg.face ?? null;
    out.pose = leg.pose ?? null;
    out.loaded = leg.loaded ?? false;
    if (left < leg.secs) break;
    left -= leg.secs;
    [x, z] = leg.to;
  }
  return out;
}

/* ---------------- 买面包 ---------------- */

/** Where a roommate stands between steps: at home before and after, otherwise at the fridge or outside. */
export function breadStation(sys: System, s: ExecState, p: number): P2 {
  const { code } = sys.programs[p];
  const pc = s.pcs[p];
  if (pc === 0 || pc >= code.length) return HOMES[p];
  // after 离开家 and 购买面包 the person is out of the door
  const last = code[pc - 1];
  return last.op === 'noop' ? DOOR : AT_FRIDGE[p];
}
/** Carrying a loaf that is bought but not yet in the fridge. */
export const carriesLoaf = (sys: System, s: ExecState, p: number): boolean => sys.programs[p].code[s.pcs[p] - 1]?.text === '购买面包';

const out = (p: number): P2[] => (p === 0 ? [PASS, LANE, DOOR] : [LANE, DOOR]);
/** The shop is far away; nobody wants to watch the whole trip. */
const route = (from: P2, points: readonly P2[], extra: Partial<Leg> = {}): Leg[] =>
  points.map((q, i) => {
    const leg = walk(i ? points[i - 1] : from, q, extra);
    return { ...leg, secs: leg.secs * 0.55 };
  });

export type Touch = 'fridge' | 'note' | 'key' | 'none';
/** What the step needs a hand for: decides which door opens and where the arm goes. */
export function touches(ins: Instr): Touch {
  if (ins.op === 'acquire' || ins.op === 'release') return 'key';
  if (ins.op === 'add') return 'fridge';
  if (ins.op === 'jumpIf') return ins.cond.v === 'bread' ? 'fridge' : 'note';
  return ins.op === 'set' ? 'note' : 'none';
}

export function breadErrand(sys: System, before: ExecState, p: number): Errand {
  const from = breadStation(sys, before, p);
  const ins = sys.programs[p].code[before.pcs[p]];
  const at = AT_FRIDGE[p];
  const look = heading(at, [FRIDGE_AT[0], FRIDGE_AT[2] + 1.2]);
  const there = from === HOMES[p] ? [walk(from, at)] : [];
  switch (ins.op) {
    case 'jumpIf':
      return [...there, stay(at, 0.75, look, ins.cond.v === 'bread' ? { lean: 0.9, reach: 0.35 } : { lean: 0.35 })];
    case 'set':
    case 'acquire':
    case 'release':
      return [...there, stay(at, 0.65, look, { reach: 1 })];
    case 'noop':
      return ins.text === '购买面包' ? [stay(DOOR, 0.7, 0, { reach: 0.7 }, true)] : route(from, out(p));
    case 'add': {
      const back = [...out(p)].reverse().slice(1);
      const home = [...back, at];
      const fetch = from === DOOR ? [] : [...route(from, out(p)), stay(DOOR, 0.3, 0, {}, true)];
      return [...fetch, ...route(DOOR, home, { loaded: true, pose: { reach: 0.45 } }), stay(at, 0.55, look, { reach: 0.6, lean: 0.6 }, true)];
    }
    default:
      return [stay(from, 0.4, look, {})];
  }
}

const other = (p: number) => ROOMMATES[1 - p];
/** A step in words. The panel shows the course's own notation beside it. */
export function plainStep(ins: Instr, p: number): string {
  if (ins.op === 'acquire') return '拿钥匙，锁上冰箱';
  if (ins.op === 'release') return '还钥匙';
  if (ins.op === 'noop') return ins.text === '离开家' ? '出门去商店' : '买一份面包';
  if (ins.op === 'add') return ins.text === '放进冰箱' ? '放进冰箱' : '买一份放进冰箱';
  if (ins.op === 'set') return `${ins.value ? '贴上' : '撕掉'}${ins.v === 'note' ? '便签' : '自己的便签'}`;
  if (ins.op !== 'jumpIf') return ins.text;
  if (ins.cond.v === 'bread') return '看冰箱里有没有';
  if (ins.cond.v === 'note') return '看有没有便签';
  return ins.text.startsWith('while') ? `等${other(p)}撕掉便签` : `看有没有${other(p)}的便签`;
}

/** What the person found or did, said after the step. */
export function toldStep(ins: Instr, before: ExecState, after: ExecState, p: number): string {
  if (ins.op === 'acquire') return '钥匙在我手里';
  if (ins.op === 'release') return '钥匙挂回去了';
  if (ins.op === 'noop') return ins.text === '离开家' ? '我去买面包' : '买到一份';
  if (ins.op === 'add') return after.vars.bread > 1 ? '怎么已经有一份了？' : '面包放好了';
  if (ins.op === 'set') return ins.value ? '便签贴好了' : '便签撕掉了';
  if (ins.op !== 'jumpIf') return ins.text;
  const jumped = after.pcs[p] !== before.pcs[p] + 1;
  if (ins.cond.v === 'bread') return jumped ? '有面包，不用买了' : '没有面包';
  if (ins.text.startsWith('while')) return jumped ? '便签还在，再等等' : '便签没了，轮到我';
  if (!jumped) return '没有便签';
  // 方案二 leaves the note before looking, so everyone meets their own
  return ins.cond.v === 'note' ? '有便签，那我不买了' : `${other(p)}去买了，我不买`;
}

/* ---------------- 取餐架 ---------------- */

/** Which peg board a semaphore hangs on: empty, full, mutex. */
export const pegOf = (v: string): number => (v === 'empty' ? 0 : v === 'full' ? 1 : 2);
/** Behind the board, so that the face stays visible. */
const atPeg = (v: string, p: number): P2 => {
  const peg = PEGS[pegOf(v)];
  return [peg[0] + (p ? 0.55 : -0.55), peg[2] - 1.45];
};
const indexOfOp = (sys: System, p: number, op: Instr['op']) => sys.programs[p].code.findIndex((x) => x.op === op);

export function rackStation(sys: System, s: ExecState, p: number): P2 {
  const { code } = sys.programs[p];
  const pc = s.pcs[p];
  if (pc === 0 || pc >= code.length) return RACK_HOMES[p];
  const done = code[pc - 1];
  if (done.op === 'P' || done.op === 'V') return atPeg(done.v, p);
  return done.op === 'load' || done.op === 'store' ? AT_RACK[p] : RACK_HOMES[p];
}

export function rackErrand(sys: System, before: ExecState, p: number): Errand {
  const from = rackStation(sys, before, p);
  const ins = sys.programs[p].code[before.pcs[p]];
  if (ins.op === 'P' || ins.op === 'V') {
    const at = atPeg(ins.v, p);
    return [walk(from, at), stay(at, 0.45, p ? -0.15 : 0.15, { reach: 0.55, lean: 0.3 })];
  }
  const at = AT_RACK[p];
  const face = heading(at, [HALL, -0.4]);
  if (ins.op === 'load') return [walk(from, at), stay(at, 0.4, face, { lean: 0.5 })];
  if (ins.op === 'store') return [walk(from, at), stay(at, 0.5, face, { both: 1, lean: 0.35 })];
  if (ins.op === 'add') return [walk(from, RACK_HOMES[p]), stay(RACK_HOMES[p], p ? 0.7 : 0.2, p ? -0.3 : 0.3, p ? { eat: 1 } : {})];
  return [stay(from, 0.18, p ? -0.3 : 0.3, {})];
}

/** Inside the stretch of code between a P and the V that gives the thing back. */
export function holding(sys: System, s: ExecState, p: number, taken: string, given: string): boolean {
  const { code } = sys.programs[p];
  const from = code.findIndex((x) => x.op === 'P' && x.v === taken);
  const to = code.findIndex((x) => x.op === 'V' && x.v === given);
  return s.pcs[p] > from && s.pcs[p] <= to;
}
/** The courier arrives with a box and keeps it until it stands on the rack; the other one the reverse. */
export function hasBox(sys: System, s: ExecState, p: number): boolean {
  const store = indexOfOp(sys, p, 'store');
  const pc = s.pcs[p];
  if (p === 0) return pc <= store;
  return pc > store && pc <= indexOfOp(sys, p, 'add');
}

export function plainRack(ins: Instr, p: number): string {
  if (ins.op === 'P') return ins.v === 'mutex' ? '拿货架的钥匙' : ins.v === 'empty' ? '领一张空位牌' : '领一张取餐牌';
  if (ins.op === 'V') return ins.v === 'mutex' ? '还钥匙' : ins.v === 'empty' ? '挂回空位牌' : '挂出取餐牌';
  if (ins.op === 'load') return '数一数架上几份';
  if (ins.op === 'store') return p ? '取走一份，改数' : '放上一份，改数';
  if (ins.op === 'add') return p ? '吃掉' : '去拿下一份';
  return p ? '没吃饱就再来' : '还有就接着送';
}
export function whyRack(ins: Instr, s: ExecState): string {
  if (ins.op !== 'P') return '现在走不了';
  if (ins.v === 'mutex') return s.vars.mutex <= 0 ? '钥匙不在，等人还回来' : '等钥匙';
  return ins.v === 'empty' ? '没有空位牌了，等人取走一份' : '没有取餐牌，等人送来一份';
}

/* ---------------- 餐桌 ---------------- */

/** Diners keep their chairs. With a waiter they stand back until they have a place. */
export function tableSpot(sys: System, s: ExecState, p: number): P2 {
  const first = sys.programs[p].code[0];
  const standing = first.op === 'P' && (s.pcs[p] === 0 || s.pcs[p] >= sys.programs[p].code.length);
  return onRing(seatAngle(p), SEAT_R + (standing ? 0.75 : 0));
}
export const tableFace = (p: number): number => seatAngle(p) + Math.PI;

export function tableErrand(sys: System, before: ExecState, p: number): Errand {
  const at = onRing(seatAngle(p), SEAT_R);
  const ins = sys.programs[p].code[before.pcs[p]];
  if (ins.op === 'noop') return [stay(at, 1.0, tableFace(p), { eat: 1 })];
  return [stay(at, 0.5, tableFace(p), { reach: 0.62, lean: 0.55 })];
}
const forkNo = (ins: Instr) => ('v' in ins ? ins.v.replace('fork', '') : '');
export function plainTable(ins: Instr): string {
  if (ins.op === 'acquire') return `拿 ${forkNo(ins)} 号叉子`;
  if (ins.op === 'release') return `放下 ${forkNo(ins)} 号叉子`;
  if (ins.op === 'noop') return '吃饭';
  return ins.op === 'P' ? '请服务员给个座位' : '离开座位';
}
export const whyTable = (ins: Instr): string => (ins.op === 'P' ? '座位给完了，等人离开' : `等 ${forkNo(ins)} 号叉子`);
