import type { ComponentLibrary, GateType, LogicLevelId } from '../engine/contracts.ts';
import { getLogicLevel } from './catalog.ts';
import { visibleChips } from './chips.ts';
import type { NodeKind } from './circuitRuntime.ts';
import { solutionScript } from './solutions.ts';

/** A part lying in the tray beside the board. */
export interface TrayPart {
  readonly id: string;
  readonly kind: NodeKind;
  readonly bits?: number;
  readonly value?: number;
  readonly componentKey?: string;
  /** Sealed by the player in an earlier lesson, or on this very board. */
  readonly own: boolean;
}

const cache = new Map<LogicLevelId, readonly TrayPart[]>();

/** The parts a lesson can be finished with. The full stock stays in the palette. */
function basics(levelId: LogicLevelId): readonly TrayPart[] {
  const hit = cache.get(levelId);
  if (hit) return hit;
  const parts = new Map<string, TrayPart>();
  const given = new Map(visibleChips(levelId).map((c) => [c.key, c.given]));
  if (levelId === 'S-LOGIC') {
    for (const g of getLogicLevel(levelId).allowed as readonly GateType[]) if (g !== 'ROM') parts.set(g, { id: g, kind: g, bits: g === 'SPLIT' || g === 'JOIN' ? 4 : g === 'RAM' ? undefined : 1, own: false });
  } else {
    for (const { action: a } of solutionScript(levelId).build().actions) {
      if (a.type !== 'addNode') continue;
      if (a.kind === 'COMPONENT' && !given.has(a.componentKey ?? '')) continue; // sealed during the lesson
      const id = [a.kind, a.componentKey, a.bits, a.kind === 'CONST' ? (a.value ?? 1) : ''].filter((x) => x !== undefined && x !== '').join('-');
      parts.set(id, { id, kind: a.kind, bits: a.bits, value: a.value, componentKey: a.componentKey, own: a.kind === 'COMPONENT' && given.get(a.componentKey ?? '') === false });
    }
  }
  const list = [...parts.values()];
  cache.set(levelId, list);
  return list;
}

/** What lies in the tray now: the lesson's parts, then every chip sealed on this board. */
export function trayParts(levelId: LogicLevelId, custom: ComponentLibrary): readonly TrayPart[] {
  return [...basics(levelId), ...Object.keys(custom).map((key): TrayPart => ({ id: key, kind: 'COMPONENT', componentKey: key, own: true }))];
}
