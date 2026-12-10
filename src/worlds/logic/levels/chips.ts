import type { ComponentLibrary, LogicLevelId } from '../engine/contracts.ts';
import { teachingLibrary } from './referenceCircuits.ts';

/**
 * Which ready-made chips a lesson may use.
 *
 * A chip is "yours" once the lesson that builds it is behind you (its `sourceLevel` is
 * earlier). A few lessons also hand out one given block so the lesson stays about its own
 * idea instead of re-wiring an earlier one (e.g. L10 gets an 8-bit adder to focus on flags).
 * Dependencies are always included so every chip stays expandable to real gates.
 */

const ORDER: readonly LogicLevelId[] = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12', 'L13', 'L14', 'S-LOGIC'];

export const GIVEN_CHIPS: Partial<Record<LogicLevelId, readonly string[]>> = {
  L07: ['teaching-mux8@1'],
  L10: ['teaching-adder8@1'],
  L11: ['teaching-increment8@1'],
  L12: ['teaching-predecode@1'],
  L13: ['teaching-datapath@1'],
};

let bank: ComponentLibrary | null = null;
function teaching(): ComponentLibrary {
  bank ??= teachingLibrary();
  return bank;
}

function rank(id: LogicLevelId | undefined): number {
  return id ? ORDER.indexOf(id) : -1;
}

export interface ChipEntry {
  readonly key: string;
  readonly name: string;
  readonly from: LogicLevelId | undefined;
  readonly given: boolean;
}

/** Chips shown in the palette (in lesson order). */
export function visibleChips(levelId: LogicLevelId): ChipEntry[] {
  const lib = teaching();
  const here = rank(levelId);
  const given = new Set(GIVEN_CHIPS[levelId] ?? []);
  return Object.entries(lib)
    .filter(([key, def]) => levelId === 'S-LOGIC' || given.has(key) || rank(def.sourceLevel) < here)
    .sort(([, a], [, b]) => rank(a.sourceLevel) - rank(b.sourceLevel))
    .map(([key, def]) => ({ key, name: def.name, from: def.sourceLevel, given: given.has(key) }));
}

const libraryCache = new Map<LogicLevelId, ComponentLibrary>();

/** Library used for validation, simulation and grading: visible chips plus their dependencies. */
export function levelLibrary(levelId: LogicLevelId): ComponentLibrary {
  const cached = libraryCache.get(levelId);
  if (cached) return cached;
  const lib = teaching();
  const out: ComponentLibrary = {};
  const visit = (key: string) => {
    if (out[key] || !lib[key]) return;
    out[key] = lib[key];
    lib[key].dependencies.forEach(visit);
  };
  visibleChips(levelId).forEach((c) => visit(c.key));
  libraryCache.set(levelId, out);
  return out;
}
