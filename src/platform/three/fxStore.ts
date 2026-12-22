import { create } from 'zustand';

/**
 * High-tier effect ladder, shared by every Stage and kept across page changes so a machine that
 * struggled once does not re-climb on every page. Steps are dropped in order of cost per visible
 * gain and re-added when the frame rate has headroom again:
 *
 *   4  everything: polished reflective floor, focus blur on cinematic shots, live shadows, full DPR
 *   3  no focus blur
 *   2  no floor reflections
 *   1  shadows frozen (the shadow map stops re-rendering every frame), no contact shading
 *   0  pixel ratio held at 1.25
 *
 * Shadows themselves never switch on or off while a Stage is mounted: three.js keys every lit
 * shader on the number of shadow-casting lights, so toggling them recompiles the whole scene
 * (a visible stall). The ladder only freezes or thaws the shadow map, which is free.
 */
export const FX_MAX = 4;

interface FxState {
  level: number;
  /** Triangles in the current scene's first frames (heavy scenes skip shadows / reflections). */
  heavyScene: boolean;
  /** Tier of the mounted Stage (set by Stage; primitives read it). */
  high: boolean;
  /** Workspace layout: the stage is a thin strip beside a large 2D dock. */
  lite: boolean;
  setTier(high: boolean, lite: boolean): void;
  decline(): void;
  incline(): void;
  setHeavy(heavy: boolean): void;
}

export const useFx = create<FxState>((set, get) => ({
  level: FX_MAX,
  heavyScene: false,
  high: false,
  lite: false,
  setTier: (high, lite) => set({ high, lite }),
  decline: () => set({ level: Math.max(0, get().level - 1) }),
  incline: () => set({ level: Math.min(FX_MAX, get().level + 1) }),
  setHeavy: (heavyScene) => set({ heavyScene }),
}));

export interface FxFlags {
  readonly reflections: boolean;
  /** Shadow casting/receiving (fixed per tier for the Stage's lifetime). */
  readonly shadows: boolean;
  /** Re-render the shadow map every frame (off: frozen after the first frames). */
  readonly liveShadows: boolean;
  readonly focusBlur: boolean;
  /** Contact shading in rooms that ask for it. */
  readonly occlusion: boolean;
  readonly fullDpr: boolean;
}

export function fxFlags(level: number, high: boolean, lite: boolean, heavy: boolean): FxFlags {
  if (!high) return { reflections: false, shadows: false, liveShadows: false, focusBlur: false, occlusion: false, fullDpr: false };
  return {
    focusBlur: level >= 4,
    reflections: level >= 3 && !lite && !heavy,
    occlusion: level >= 2 && !lite,
    shadows: true,
    liveShadows: level >= 2 && !heavy,
    fullDpr: level >= 1,
  };
}

/** Effect switches for the mounted Stage. */
export function useFxFlags(): FxFlags {
  const level = useFx((s) => s.level);
  const heavy = useFx((s) => s.heavyScene);
  const high = useFx((s) => s.high);
  const lite = useFx((s) => s.lite);
  return fxFlags(level, high, lite, heavy);
}
