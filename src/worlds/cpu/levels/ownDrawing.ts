import type { OwnProgram } from './r07Runtime.ts';
import { RISC_LEVEL_BY_ID } from './riscLevels.ts';
import { createRiscState, inputsFor, runOwn, type RiscState } from './riscRuntime.ts';

/** What act one hands to the pipeline and the cache: the program, and the picture it leaves in memory. */
export interface Drawing {
  readonly mine: boolean;
  readonly program: OwnProgram;
  readonly pixels: readonly number[];
  readonly lit: number;
}

function drawingOf(s: RiscState, mine: boolean): Drawing | null {
  if (!s.assembled.ok) return null;
  const m = runOwn(s);
  const pixels = Array.from(m.framebuffer);
  const lit = pixels.reduce((n, v) => n + (v ? 1 : 0), 0);
  if (m.fault || !m.halted || lit === 0) return null;
  return { mine, program: { source: s.source, inputs: inputsFor(RISC_LEVEL_BY_ID.R06, s.inputCase).inputs }, pixels, lit };
}

let example: Drawing | null = null;
/** The player's drawing, or the example when act one has not drawn anything yet. */
export function ownDrawing(act: RiscState | undefined): Drawing {
  const own = act ? drawingOf(act, true) : null;
  return own ?? (example ??= drawingOf(createRiscState('R06', { source: RISC_LEVEL_BY_ID.R06.referenceSource }), false)!);
}
