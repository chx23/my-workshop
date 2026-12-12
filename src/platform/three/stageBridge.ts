/**
 * Dependency-free bridge between the 3D Stage and the page-transition director, so Stage does not
 * import the shell / catalog (which would form an import cycle through the world registry).
 * The transition runtime fills these in at startup; with nothing installed every hook is inert.
 */
export type ArrivalKind = 'dive' | 'slide' | 'back' | 'pop';
type Vec3 = readonly [number, number, number];

export interface StageBridge {
  /** navId at the moment a Stage mounts. */
  currentNavId(): number;
  /** The Stage mounted with `navId` has rendered its first frames. */
  ready(navId: number): void;
  settled(navId: number): void;
  interrupt(): void;
  transfer(): { phase: 'idle' | 'out' | 'hold' | 'in'; kind: ArrivalKind; navId: number;
    at: Vec3 | null; origin: { readonly x: number; readonly y: number } | null };
  /** Arrival move owed to the Stage mounted with `navId` (returned once). */
  consumeArrival(navId: number): ArrivalKind | null;
  /** Subscribe to the leave beat: the current Stage plays its exit camera move. */
  onLeave(fn: (kind: ArrivalKind, at: Vec3 | null) => void): () => void;
  /** Whether autonomous / transition motion is reduced. */
  motionReduced(): boolean;
}

const inert: StageBridge = {
  currentNavId: () => 0,
  ready: () => undefined,
  settled: () => undefined,
  interrupt: () => undefined,
  transfer: () => ({ phase: 'idle', kind: 'dive', navId: 0, at: null, origin: null }),
  consumeArrival: () => null,
  onLeave: () => () => undefined,
  motionReduced: () => false,
};

export const stageBridge: StageBridge = { ...inert };

export function installStageBridge(impl: Partial<StageBridge>): void {
  Object.assign(stageBridge, impl);
}
