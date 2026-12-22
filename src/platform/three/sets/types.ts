type Vec3 = readonly [number, number, number];

/** A glowing panel of the reflection room: size, colour, power, position, look-at. */
export interface EnvPanel {
  readonly size: readonly [number, number];
  readonly color: string;
  readonly power: number;
  readonly at: Vec3;
  readonly look?: Vec3;
}

/**
 * A physical room. The number and the type of lights never change between rooms (three.js compiles
 * every material against them), only their colour, strength and place do.
 */
export interface StageSet {
  readonly id: string;
  readonly background: string;
  readonly fog: readonly [near: number, far: number];
  readonly exposure?: number;
  readonly ambient: number;
  readonly sky: readonly [up: string, down: string, intensity: number];
  /** Key light. `span` is the half width of the area that casts shadows. */
  readonly sun: { readonly at: Vec3; readonly color: string; readonly intensity: number; readonly span: number; readonly look?: Vec3 };
  readonly lamp: { readonly at: Vec3; readonly color: string; readonly intensity: number; readonly distance: number };
  readonly env: { readonly top: string; readonly horizon: string; readonly bottom: string; readonly panels: readonly EnvPanel[]; readonly intensity: number };
  /** Stars and dust of the wafer backdrop. */
  readonly stars?: boolean;
  /** Bloom of this room, 1 by default. Sunlit paper blooms over the ink printed on it, so bright rooms want less. */
  readonly bloom?: number;
  /** Contact shading in corners, high tier only. */
  readonly occlusion?: { readonly radius: number; readonly intensity: number };
}
