import type { PipeRow } from '../engine/pipeline.ts';

/** Pure reading of a pipeline schedule for the conveyor scene. */

export const STAGE_NAMES = ['取指', '译码', '运算', '访存', '写回'] as const;
/** One enamel colour per instruction, shared by trays, chart and panel. */
export const TRAY_TINTS = ['#e9b25c', '#7fb8ad', '#d98b6a', '#a9b871', '#8aa9cf', '#c99bb5', '#d8c27a', '#86b58f', '#c7a08a', '#9fb0b8'] as const;

/** Place on the belt, from the entrance, of an instruction that is not fetched yet at `cycle`. */
export function beltPlace(rows: readonly PipeRow[], i: number, cycle: number): number {
  const first = rows.findIndex((r) => r.fetch > cycle);
  return i - first;
}

export interface Forward {
  readonly loc: string;
  /** Stage the value is taken from during `cycle`. */
  readonly from: number;
}
/** Values handed straight back to the arithmetic stage in `cycle`. */
export function forwardsAt(rows: readonly PipeRow[], cycle: number): Forward[] {
  const r = rows.find((x) => x.ex === cycle);
  if (!r) return [];
  return r.hazards.filter((h) => h.via !== 'regfile').map((h) => ({ loc: h.loc, from: Math.min(4, cycle - rows[h.producer].id + 1) }));
}

/** What the instruction held in decode is waiting for. */
export function waitingFor(rows: readonly PipeRow[], cycle: number): string | null {
  const r = rows.find((x) => cycle >= x.idStart && cycle < x.id);
  if (!r) return null;
  return [...r.hazards].sort((a, b) => b.stalls - a.stalls)[0]?.loc ?? null;
}

/** First row and first cycle of a chart window that keeps `cycle` in sight. */
export function chartWindow(rows: readonly PipeRow[], cycle: number, height: number): { row: number; cycle: number } {
  if (rows.length <= height) return { row: 0, cycle: 1 };
  let row = rows.findIndex((r) => r.wb >= cycle);
  if (row < 0) row = rows.length - 1;
  row = Math.max(0, Math.min(rows.length - height, row - 1));
  return { row, cycle: rows[row].fetch };
}

/** `LDR R1, [R6 + 0]` → two short lines for a tray. */
export function trayText(text: string): [string, string] {
  const clean = text.split(';')[0].trim().replace(/\s+/g, ' ').replace(/ \+ /g, '+').replace(/0x0*(?=[0-9A-F])/gi, '');
  const comma = clean.indexOf(',');
  const cut = comma < 0 ? clean.indexOf(' ') : comma;
  return cut < 0 ? [clean, ''] : [clean.slice(0, cut), clean.slice(cut + 1).trim()];
}
