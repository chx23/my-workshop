import { formatInstruction, MEM_MAP, OPCODES, PALETTE_16 } from '../../cpu/engine/isa.ts';
import { cloneMachineState, createMachine, stepPhase, type MachineState } from '../../cpu/engine/machine.ts';
import {
  compileMiniC,
  findAstNodeById,
  findMostSpecificSourceMapForAddr,
  getAstChildren,
} from './pipeline.ts';

export const palette: readonly string[] = PALETTE_16;
const directions = ['left', 'down', 'right', 'up'] as const;
export type Direction = (typeof directions)[number];

// Homework 8 uses one-based (row, column), starting at the lower left. Each
// passage appears exactly once here. Mini-C stores right + 2 * up per cell.
const horizontal = [[2, 3], [2], [1, 3], [1, 2]];
const vertical = [[1, 2, 3, 4], [1, 2, 4], [2, 3, 4], []];
const openings = Array.from({ length: 16 }, (_, cell) => {
  const row = cell >> 2;
  const col = (cell % 4) + 1;
  return Number(horizontal[row].includes(col)) + 2 * Number(vertical[row].includes(col));
});

/** Neighbours in the assignment's discovery order. Collision testing during play runs on the CPU. */
export function neighbors(cell: number) {
  const list: { cell: number; d: Direction }[] = [];
  if (openings[cell - 1] & 1) list.push({ cell: cell - 1, d: 'left' });
  if (openings[cell - 4] & 2) list.push({ cell: cell - 4, d: 'down' });
  if (openings[cell] & 1) list.push({ cell: cell + 1, d: 'right' });
  if (openings[cell] & 2) list.push({ cell: cell + 4, d: 'up' });
  return list;
}

export const source = `int road[16];
int main() {
  // 1 opens right, 2 opens up, 3 opens both.
${openings.map((n, i) => '  road[' + i + '] = ' + n + ';').join('\n')}
  int i = 0;
  int x;
  int y;
  int j;
  while (i < 16) {
    x = 2 + (i % 4) * 4;
    y = 13 - (i / 4) * 4;
    pixel(x, y, 6);
    j = 1;
    while (j < 4) {
      if (road[i] % 2) pixel(x + j, y, 6);
      if (road[i] / 2) pixel(x, y - j, 6);
      j = j + 1;
    }
    i = i + 1;
  }
  pixel(14, 1, 3);
  int cell = in();
  while (1) {
    int key = in();
    int color = in();
    x = 2 + (cell % 4) * 4;
    y = 13 - (cell / 4) * 4;
    if (key != 0) {
      if (cell == 15) pixel(x, y, 3);
      else pixel(x, y, 6);
    }
    if (key == 1 && cell % 4 != 0 && road[cell - 1] % 2) cell = cell - 1;
    if (key == 2 && cell >= 4 && road[cell - 4] / 2) cell = cell - 4;
    if (key == 3 && road[cell] % 2) cell = cell + 1;
    if (key == 4 && road[cell] / 2) cell = cell + 4;
    x = 2 + (cell % 4) * 4;
    y = 13 - (cell / 4) * 4;
    pixel(x, y, color);
    out(cell);
  }
  return 0;
}`;

const compilation = compileMiniC(source);
if (!compilation.ok || !compilation.assembled) {
  throw Error('迷宫编译失败 · ' + compilation.diagnostics.map(d => d.message).join(' / '));
}

function location(pc: number) {
  const map = findMostSpecificSourceMapForAddr(compilation.sourceMap, pc);
  const node = map && findAstNodeById(compilation.ast, map.astNodeId);
  if (node?.kind !== 'CallExpr' || node.callee !== 'pixel') throw Error('写入指令未映射到 pixel · PC ' + pc);
  return {
    line: node.span.line,
    code: source.slice(node.span.start, node.span.end),
    ast: [node.callee, ...getAstChildren(node).map(n => source.slice(n.span.start, n.span.end))],
  };
}
const locations = new Map<number, ReturnType<typeof location>>();

function snapshot(s: MachineState) {
  return { phase: s.trace.phase, pc: s.pc, regs: Array.from(s.regs), ir: s.ir, summary: s.trace.summary };
}

export interface PixelWrite {
  cycle: number;
  x: number;
  y: number;
  address: number;
  before: number;
  after: number;
  pc: number;
  asm: string;
  line: number;
  code: string;
  /** CallExpr followed by the source text for its three arguments. */
  ast: string[];
  add: { a: number; b: number; result: number; pc: number };
  phases: ReturnType<typeof snapshot>[];
}

const cpu = Symbol('CS-RISC-16');
export interface MazeFrame {
  readonly [cpu]: MachineState;
  cell: number;
  x: number;
  y: number;
  blocked: boolean;
  color: number;
  pixels: Uint8Array;
  /** Writes this turn, including same-colour writes. */
  writes: PixelWrite[];
  /** Last known write at each pixel. Untouched cells have no event. */
  last: (PixelWrite | undefined)[];
}

/** Advance through a single OutNum handshake, then yield before the next input read.
 * Clone the previous CPU so inspecting older frames and React retries are side-effect free. */
function turn(state: MachineState, prev?: MazeFrame, action?: Direction | 'paint'): MazeFrame {
  const writes: PixelWrite[] = [];
  const last = prev ? prev.last.slice() : Array<PixelWrite | undefined>(256).fill(undefined);
  let add: PixelWrite['add'] | undefined;
  for (let budget = 50_000; budget > 0 && !state.halted; --budget) {
    const pc = state.pc;
    stepPhase(state);
    // Avoid allocating micro-traces for the thousands of unrelated instructions.
    const store = state.ir >>> 26 === OPCODES.STR;
    const fetch = store ? snapshot(state) : null;
    stepPhase(state);
    const d = state.decodedIr;
    if (!d || state.fault) break;
    const decode = store ? snapshot(state) : null;
    const a = state.regs[d.rs1], b = state.regs[d.rs2];
    const index = store ? ((a + d.signedImm12) & MEM_MAP.ADDR_MASK) - MEM_MAP.FB_START : -1;
    const before = state.framebuffer[index];
    stepPhase(state);
    if (d.opcode === OPCODES.ADD) add = { a, b, pc, result: state.regs[d.rd] };
    const { lastAccessAddr: address, lastAccessKind } = state.trace;
    if (lastAccessKind !== 'write' || address === null) continue;
    if (address === MEM_MAP.MMIO_OUT_NUM) {
      const cell = state.lastOutNum;
      const player = writes.at(-1);
      if (!player || state.inputCursor !== state.inputQueue.length) throw Error('迷宫 I/O 握手异常');
      return {
        [cpu]: state, cell, x: player.x, y: player.y, color: player.after,
        blocked: action !== 'paint' && prev?.cell === cell, pixels: state.framebuffer, writes, last,
      };
    }
    if (address < MEM_MAP.FB_START) continue;
    if (!fetch || !decode || !add || add.result !== address || index !== address - MEM_MAP.FB_START) {
      throw Error('迷宫地址计算与显存写入不一致');
    }
    if (!locations.has(pc)) locations.set(pc, location(pc));
    const event = {
      cycle: state.cycle, x: index % 16, y: index >> 4, address, before, after: state.framebuffer[index],
      pc, asm: formatInstruction(d), ...locations.get(pc)!, add, phases: [fetch, decode, snapshot(state)],
    };
    writes.push(event);
    last[index] = event;
  }
  throw Error(state.fault?.message ?? '迷宫未在 50000 条指令内完成一帧');
}

export function start(color = 5, cell = 0): MazeFrame {
  if (!Number.isInteger(cell) || cell < 0 || cell > 15) throw RangeError('迷宫起点应为 0–15 的整数');
  return turn(createMachine(compilation.assembled!, { inputs: [cell, 0, color] }));
}

export function move(frame: MazeFrame, action: Direction | 'paint', color = frame.color): MazeFrame {
  const state = cloneMachineState(frame[cpu]);
  state.inputQueue = [action === 'paint' ? 0 : directions.indexOf(action) + 1, color];
  state.inputCursor = 0;
  state.outNum = [];
  return turn(state, frame, action);
}
