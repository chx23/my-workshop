/**
 * The turntable every exhibit stands on. Positions are counted in exhibits, not degrees: 0 is the
 * console, 1 the exhibit to its right, and the numbers go on for ever in both directions so the
 * table can keep turning the same way.
 */
export const COUNT = 8;
export const STEP = (Math.PI * 2) / COUNT;
/** From the axis to the middle of an exhibit. */
export const RADIUS = 21;

export interface Table {
  pos: number;
  v: number;
  /** The exhibit it is coming to rest at. */
  goal: number;
  held: boolean;
}
export const createTable = (at = 0): Table => ({ pos: at, v: 0, goal: at, held: false });

export const wrap = (i: number): number => ((Math.round(i) % COUNT) + COUNT) % COUNT;
/** The exhibit in front of the visitor. */
export const inFront = (t: Table): number => wrap(t.pos);

/** Signed distance of exhibit `i` from the front, the short way round: −4…4. */
export function offset(i: number, pos: number): number {
  const d = (((i - pos) % COUNT) + COUNT) % COUNT;
  return d > COUNT / 2 ? d - COUNT : d;
}

/** Where exhibit `i` stands (relative to the front place) and which way it faces. */
export function placeOf(i: number, pos: number): { x: number; z: number; yaw: number } {
  const yaw = offset(i, pos) * STEP;
  return { x: RADIUS * Math.sin(yaw), z: RADIUS * (Math.cos(yaw) - 1), yaw };
}

/** Turn to an exhibit by the shorter way. */
export function turnTo(t: Table, i: number): void {
  t.goal = Math.round(t.pos + offset(i, t.pos));
  t.held = false;
}
/** One place left or right of where it is heading, so quick presses add up. */
export function turnBy(t: Table, places: number): void {
  t.goal += places;
  t.held = false;
}

/** Let go with a speed (exhibits per second): it runs on, then clicks into the nearest place. */
export function release(t: Table, speed: number): void {
  t.held = false;
  t.v = speed;
  const reach = Math.max(-2.4, Math.min(2.4, speed * 0.34));
  t.goal = Math.round(t.pos + reach);
}

const STIFF = 40;
const DAMP = 10.6;
/** Moves the table on. A heavy thing: it gathers speed, passes its place by a hair and settles. */
export function advance(t: Table, dt: number, still = false): boolean {
  if (t.held) return true;
  if (still) {
    t.pos = t.goal;
    t.v = 0;
    return false;
  }
  if (t.v === 0 && t.pos === t.goal) return false;
  const h = Math.min(dt, 0.05) / 3;
  for (let i = 0; i < 3; i += 1) {
    t.v += ((t.goal - t.pos) * STIFF - t.v * DAMP) * h;
    t.pos += t.v * h;
  }
  if (Math.abs(t.goal - t.pos) < 5e-4 && Math.abs(t.v) < 4e-3) {
    // keep the numbers small after many turns
    t.goal = wrap(t.goal);
    t.pos = t.goal;
    t.v = 0;
  }
  return true;
}

/** Seconds the unattended hall rests at an exhibit before it moves on. The console gets the longest look. */
export const dwell = (i: number): number => (i === 0 ? 16 : 8.5);
