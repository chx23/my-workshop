import type { LevelModule } from '../../../platform/contracts.ts';
import { toI16 } from '../engine/isa.ts';
import { DRAW_CAMERAS, DRAW_CLOSING, DRAW_KEEPSAKES, DRAW_SETS } from '../scenes/draw/layout.ts';
import { DrawRoom } from '../scenes/draw/DrawRoom.tsx';
import { PROGRAM_PITCH, programCamera, programClosing, programKeepsakes, wordSet } from '../scenes/word/layout.ts';
import { ArrayRoom, TowerRoom } from '../scenes/word/ProgramRoom.tsx';
import { ownDrawing } from './ownDrawing.ts';
import { rackRows } from './riscPlay.ts';
import { inputsFor, runOwn, type RiscAction, type RiscState } from './riscRuntime.ts';
import { RISC_LEVEL_BY_ID } from './riscLevels.ts';

type Room = Pick<LevelModule<RiscState, RiscAction>, 'stageKey' | 'set' | 'keepsakes' | 'closing' | 'relic' | 'Scene' | 'camera'>;

const ARRAY_KEEPSAKES = programKeepsakes(0, PROGRAM_PITCH * 2);
export const arrayRoom = (i: number): Room => ({
  stageKey: 'word-array',
  set: wordSet('machine-hall', i * PROGRAM_PITCH),
  keepsakes: ARRAY_KEEPSAKES,
  camera: programCamera(i * PROGRAM_PITCH),
  Scene: ArrayRoom,
  ...(i === 2 ? { closing: programClosing(i * PROGRAM_PITCH), relic: arrayRelic } : {}),
});

export function arrayRelic(acts: readonly unknown[]) {
  const s = acts[2] as RiscState | undefined;
  if (!s?.assembled.ok) return null;
  const m = runOwn(s);
  if (m.fault || !m.halted) return null;
  const n = Math.min(64, m.memory[0x600]);
  const values = Array.from({ length: n }, (_, i) => toI16(m.memory[0x601 + i]));
  if (n === 0) return null;
  const result = toI16(m.memory[0x620]);
  // the keepsake has room for one line: begin with the read through the pointer
  const lines = rackRows(s.levelId, s.source, s.assembled.lineToAddr).filter((r) => r.own && r.kind === 'code').map((r) => r.text);
  const source = lines.slice(Math.max(0, lines.findIndex((l) => /^LDR/i.test(l)))).join('\n') || s.source;
  return { kind: 'arrayProgram', data: { source, values, result }, caption: `你的程序走完 ${n} 个数，总和 ${result} 写进了 620` };
}

const TOWER_KEEPSAKES = programKeepsakes(0, PROGRAM_PITCH);
export const towerRoom = (i: number): Room => ({
  stageKey: 'word-tower',
  set: wordSet('machine-hall', i * PROGRAM_PITCH),
  keepsakes: TOWER_KEEPSAKES,
  camera: programCamera(i * PROGRAM_PITCH),
  Scene: TowerRoom,
  ...(i === 1 ? { closing: programClosing(i * PROGRAM_PITCH), relic: towerRelic } : {}),
});

export function towerRelic(acts: readonly unknown[]) {
  const s = acts[1] as RiscState | undefined;
  if (!s?.assembled.ok) return null;
  const m = runOwn(s);
  const n = toI16(inputsFor(RISC_LEVEL_BY_ID.R05, s.inputCase).inputs[0] ?? 0);
  if (m.fault || !m.halted || m.outNum.length === 0) return null;
  const [depth, result] = [m.stats.maxCallDepth, toI16(m.outNum[0])];
  return { kind: 'tower', data: { n, depth, result }, caption: `你的 fact(${n}) 最多叠了 ${depth} 层，拆完得到 ${result}` };
}

/** Shared by R06, R07 and R08, whose states differ, so the state type stays open. */
export const drawRoom = (i: number): Pick<LevelModule<any, any>, 'stageKey' | 'set' | 'keepsakes' | 'closing' | 'relic' | 'Scene' | 'camera'> => ({
  stageKey: 'word-drawing',
  set: DRAW_SETS[i],
  keepsakes: DRAW_KEEPSAKES,
  camera: DRAW_CAMERAS[i],
  Scene: DrawRoom,
  ...(i === 2 ? { closing: DRAW_CLOSING, relic: drawingRelic } : {}),
});

export function drawingRelic(acts: readonly unknown[]) {
  const own = ownDrawing(acts[0] as RiscState | undefined);
  if (!own.mine) return null;
  return { kind: 'drawing', data: { width: 16, height: 16, pixels: [...own.pixels] }, caption: `你的程序写进显存的画，16×16 个灯亮着 ${own.lit} 个` };
}
