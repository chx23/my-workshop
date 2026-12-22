/**
 * The console stands in the middle of the hall, the seven applications in a half circle behind it,
 * every one turned to the visitor. Positions are counted in exhibits: 0 is the whole hall with the
 * console in its middle, 1…7 the applications from left to right, then the whole hall again.
 */
export const COUNT = 8;
/** From the middle of the half circle to an exhibit, and the angle between two of them. */
export const RADIUS = 24;
export const STEP = (25 * Math.PI) / 180;
/** The middle of the half circle lies this far behind the console, so the console hides none of the seven. */
export const BACK = -5;
/** The seven are turned towards this point in front of the console. */
const FACING = 12;

export interface Walk {
  /** Where the visitor is; between two whole numbers only while a hand pulls or lets go. */
  pos: number;
  v: number;
  /** The place it is coming to rest at. */
  goal: number;
  held: boolean;
}
export const createWalk = (at = 0): Walk => ({ pos: at, v: 0, goal: at, held: false });

export const wrap = (i: number): number => ((Math.round(i) % COUNT) + COUNT) % COUNT;
/** The exhibit the visitor stands at. */
export const inFront = (w: Walk): number => wrap(w.pos);

/** Signed distance of exhibit `i` from a position, the short way round: −4…4. */
export function offset(i: number, pos: number): number {
  const d = (((i - pos) % COUNT) + COUNT) % COUNT;
  return d > COUNT / 2 ? d - COUNT : d;
}

/** Where exhibit `i` stands and which way it faces. The console is the origin of the hall. */
export function placeOf(i: number): { x: number; z: number; yaw: number } {
  if (i === 0) return { x: 0, z: 0, yaw: 0 };
  const a = (i - COUNT / 2) * STEP;
  const x = RADIUS * Math.sin(a), z = BACK - RADIUS * Math.cos(a);
  return { x, z, yaw: Math.atan2(-x, FACING - z) };
}

/** Straight to an exhibit: the camera flies there, it does not walk past the ones between. */
export function goTo(w: Walk, i: number): void {
  w.pos = w.goal = wrap(i);
  w.v = 0;
  w.held = false;
}
/** One place left or right of where it is heading, so quick presses add up. */
export const goBy = (w: Walk, places: number): void => goTo(w, Math.round(w.goal) + places);

/** Let go with a speed (exhibits per second): it runs on, then clicks into the nearest place. */
export function release(w: Walk, speed: number): void {
  w.held = false;
  w.v = speed;
  const reach = Math.max(-2.4, Math.min(2.4, speed * 0.34));
  w.goal = Math.round(w.pos + reach);
}

const STIFF = 40;
const DAMP = 10.6;
/** Moves on after the hand has let go: gathers speed, passes its place by a hair and settles. */
export function advance(w: Walk, dt: number, still = false): boolean {
  if (w.held) return true;
  if (still) {
    goTo(w, w.goal);
    return false;
  }
  if (w.v === 0 && w.pos === w.goal) return false;
  const h = Math.min(dt, 0.05) / 3;
  for (let i = 0; i < 3; i += 1) {
    w.v += ((w.goal - w.pos) * STIFF - w.v * DAMP) * h;
    w.pos += w.v * h;
  }
  // keep the numbers small after many rounds
  if (Math.abs(w.goal - w.pos) < 5e-4 && Math.abs(w.v) < 4e-3) goTo(w, w.goal);
  return true;
}

/** Seconds the unattended hall rests at an exhibit before it moves on. The whole hall gets the longest look. */
export const dwell = (i: number): number => (i === 0 ? 16 : 8.5);
