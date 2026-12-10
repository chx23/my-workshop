import { describe, expect, it } from 'vitest';
import { assemble } from '../../src/worlds/cpu/engine/assembler.ts';
import { mapAddress, simulateCache, traceDataAccesses, validateCacheConfig, type MemAccess } from '../../src/worlds/cpu/engine/cache.ts';
import { bubblesInEx, schedulePipeline, stageAt, traceInstructionStream } from '../../src/worlds/cpu/engine/pipeline.ts';
import {
  assembleV8,
  bootV8,
  createV8,
  decodeV8,
  decodeV8Float,
  describeV8,
  encodeV8,
  encodeV8Float,
  formatV8,
  rotateRight8,
  runV8,
  stepV8,
  stepV8Phase,
} from '../../src/worlds/cpu/engine/v8.ts';

describe('V8 textbook machine: encoding', () => {
  it('decodes the course examples (156C, 3345, 117A, 40AB, BBCF, C000)', () => {
    expect(formatV8(decodeV8(0x156c))).toBe('LOAD R5, [6C]');
    expect(describeV8(decodeV8(0x156c))).toBe('把地址 6C 里的内容装入 R5');
    expect(formatV8(decodeV8(0x3345))).toBe('STORE R3, [45]');
    expect(formatV8(decodeV8(0x117a))).toBe('LOAD R1, [7A]');
    expect(formatV8(decodeV8(0x40ab))).toBe('MOVE RA, RB');
    expect(formatV8(decodeV8(0xbbcf))).toBe('JUMP RB, CF');
    expect(decodeV8(0xc000).op).toBe('HALT');
  });

  it('encodes every operation and round-trips through the mnemonic assembler', () => {
    const words = [0x156c, 0x20a6, 0x3345, 0x40ab, 0x5056, 0x6123, 0x7abc, 0x8312, 0x9fff, 0xa403, 0xb08a, 0xbbcf, 0xc000];
    for (const w of words) {
      const text = formatV8(decodeV8(w));
      const prog = assembleV8(text);
      expect(prog.ok, text).toBe(true);
      expect((prog.bytes[0] << 8) | prog.bytes[1]).toBe(w);
    }
    expect(encodeV8({ op: 'MOVE', r: 0xa, s: 0xb })).toBe(0x40ab);
    expect(encodeV8({ op: 'ROT', r: 4, t: 3 })).toBe(0xa403);
    expect(encodeV8({ op: 'JUMP', r: 0xb, xy: 0xcf })).toBe(0xbbcf);
  });

  it('rejects op-codes 0/D/E/F and non-zero padding nibbles', () => {
    for (const w of [0x0123, 0xd123, 0xe000, 0xf000, 0x41ab, 0xa413, 0xc001]) expect(decodeV8(w).valid).toBe(false);
    const m = runV8(createV8({ memory: [0xd1, 0x23] }));
    expect(m.fault?.code).toBe('INVALID_INSTRUCTION');
  });

  it('rotates right like the exam (10110000 rotated 3 = 00010110) and wraps at 8', () => {
    expect(rotateRight8(0b10110000, 3)).toBe(0b00010110);
    expect(rotateRight8(0x5a, 8)).toBe(0x5a);
    expect(rotateRight8(0x12, 4)).toBe(0x21);
  });

  it('uses the course 8-bit float format with truncation', () => {
    expect(decodeV8Float(0x6a)).toBe(2.5); // 0 110 1010 = 2½
    expect(encodeV8Float(2.5)).toBe(0x6a);
    expect(encodeV8Float(-0.375)).toBe(0b1_011_1100);
    expect(encodeV8Float(2.625)).toBe(0x6a); // 10.101 needs 5 bits: the last one is truncated
  });
});

describe('V8 textbook machine: execution', () => {
  it('runs Homework 2 Q4 (20 A6 40 01 52 01 30 A0 C0 00): R0=A6, R1=A6, R2=4C, [A0]=A6', () => {
    const prog = assembleV8('00: 20A6 4001 5201 30A0 C000');
    expect(prog.ok).toBe(true);
    const m = runV8(bootV8(prog));
    expect(m.halted && !m.fault).toBe(true);
    expect([m.regs[0], m.regs[1], m.regs[2], m.mem[0xa0]]).toEqual([0xa6, 0xa6, 0x4c, 0xa6]);
    expect(m.steps).toBe(5);
    expect(m.pc).toBe(0x0a);
  });

  it('runs the textbook program at A0 that adds [6C] and [6D] into [6E]', () => {
    const prog = assembleV8('A0: 156C\nA2: 166D\nA4: 5056\nA6: 306E\nA8: C000');
    const m = runV8(bootV8(prog, { memory: { 0x6c: 0x05, 0x6d: 0x0c } }));
    expect(m.mem[0x6e]).toBe(0x11);
  });

  it('steps one phase at a time: fetch moves PC by 2 and loads IR', () => {
    let m = bootV8(assembleV8('10: 2342 C000'));
    m = stepV8Phase(m);
    expect(m.ir).toBe(0x2342);
    expect(m.pc).toBe(0x12);
    expect(m.trace.memAddrs).toEqual([0x10, 0x11]);
    m = stepV8Phase(m);
    expect(m.decoded?.op).toBe('LOADI');
    expect(m.regs[3]).toBe(0);
    m = stepV8Phase(m);
    expect(m.regs[3]).toBe(0x42);
    expect(m.lastEffect).toEqual({ kind: 'reg', index: 3, value: 0x42 });
    m = stepV8(m);
    expect(m.lastEffect).toEqual({ kind: 'halt' });
  });

  it('JUMP compares with R0 and reports taken / not taken', () => {
    const prog = assembleV8('00: 2005 2105 B108 C000\n08: 2207 C000');
    let m = bootV8(prog);
    m = stepV8(stepV8(stepV8(m)));
    expect(m.lastEffect).toEqual({ kind: 'jump', taken: true, target: 0x08 });
    m = runV8(m);
    expect(m.regs[2]).toBe(7);
    const notTaken = stepV8(stepV8(stepV8(bootV8(assembleV8('00: 2005 2106 B108 C000')))));
    expect(notTaken.lastEffect).toEqual({ kind: 'jump', taken: false, target: 0x06 });
  });

  it('runs the exam PickMax program (2024 quiz) with the published answers', () => {
    const src = `80: 11A0 12A1 23FF 9423 2301 5443 5514 2080
90: 8605 B698 31A2 C000
98: 32A2 C000`;
    const prog = assembleV8(src);
    expect(prog.ok).toBe(true);
    const cases: [number, number, number, number][] = [
      [0x43, 0x7a, 0x7a, 0xc9],
      [0x82, 0x94, 0x94, 0xee],
      [0xc5, 0x72, 0xc5, 0x53],
    ];
    for (const [x, y, out, r5] of cases) {
      const m = runV8(bootV8(prog, { memory: { 0xa0: x, 0xa1: y } }));
      expect(m.mem[0xa2]).toBe(out);
      expect(m.regs[5]).toBe(r5);
    }
  });

  it('stops infinite loops with a step-limit fault', () => {
    const m = runV8(bootV8(assembleV8('00: B000')), 50);
    expect(m.fault?.code).toBe('STEP_LIMIT');
  });

  it('assembler reports blanks, bad registers and double writes with line numbers', () => {
    const p = assembleV8('80: 11A0\n????\nLOAD RX, [10]\n80: 2000');
    expect(p.ok).toBe(false);
    expect(p.diagnostics.map((d) => d.line)).toEqual([2, 3, 4]);
    expect(assembleV8('LOAD R1, 5\nSTORE R1, [A0]\nHALT').bytes).toEqual({ 0: 0x21, 1: 0x05, 2: 0x31, 3: 0xa0, 4: 0xc0, 5: 0x00 });
  });
});

const PIPE_ALU = 'MOVI R1, 1\nADD R2, R1, R1\nHLT';
const PIPE_LOAD = 'MOVI R6, 0x600\nLDR R1, [R6 + 0]\nADD R2, R1, R1\nHLT';

describe('five-stage pipeline model', () => {
  it('builds the dynamic stream from the real machine (loops unrolled as executed)', () => {
    const { stream, machine } = traceInstructionStream(assemble('MOVI R1, 3\nMOVI R2, 1\nloop:\nSUB R1, R1, R2\nJNZ loop\nHLT'));
    expect(machine.halted).toBe(true);
    expect(stream.map((s) => s.text.split(' ')[0])).toEqual(['MOVI', 'MOVI', 'SUB', 'JNZ', 'SUB', 'JNZ', 'SUB', 'JNZ', 'HLT']);
    expect(stream[3].taken).toBe(true);
    expect(stream[7].taken).toBe(false);
    expect(stream[3].reads).toEqual(['FLAGS']);
  });

  it('stall-only: an ALU result used right away costs 2 bubbles (split-cycle register file)', () => {
    const { stream } = traceInstructionStream(assemble(PIPE_ALU));
    const r = schedulePipeline(stream, { forwarding: false });
    expect(r.rows.map((x) => [x.fetch, x.idStart, x.id, x.wb])).toEqual([
      [1, 2, 2, 5],
      [2, 3, 5, 8],
      [3, 6, 6, 9],
    ]);
    expect(r.totalCycles).toBe(9);
    expect(r.idealCycles).toBe(7);
    expect(r.stallCycles).toBe(2);
    expect(r.rows[1].hazards[0]).toMatchObject({ producer: 0, loc: 'R1', stalls: 2, via: 'regfile' });
    expect(stageAt(r.rows[1], 4)).toBe('stall');
    expect(stageAt(r.rows[2], 4)).toBe('stall');
    expect(bubblesInEx(r)).toEqual([4, 5]);
  });

  it('forwarding removes ALU stalls but a load-use still waits one cycle', () => {
    const alu = schedulePipeline(traceInstructionStream(assemble(PIPE_ALU)).stream, { forwarding: true });
    expect(alu.totalCycles).toBe(7);
    expect(alu.rows[1].hazards[0].via).toBe('forward-ex');
    const ld = schedulePipeline(traceInstructionStream(assemble(PIPE_LOAD)).stream, { forwarding: true });
    expect(ld.rows.map((x) => x.stalls)).toEqual([0, 0, 1, 0]);
    expect(ld.rows[2].hazards[0]).toMatchObject({ loc: 'R1', via: 'forward-mem', stalls: 1 });
    expect(ld.totalCycles).toBe(9);
    expect(ld.cpi).toBeCloseTo(9 / 4);
    const ldStall = schedulePipeline(traceInstructionStream(assemble(PIPE_LOAD)).stream, { forwarding: false });
    expect(ldStall.totalCycles).toBe(12);
  });

  it('independent instructions never stall, and taken branches can cost a penalty', () => {
    const indep = schedulePipeline(traceInstructionStream(assemble('MOVI R1, 1\nMOVI R2, 2\nMOVI R3, 3\nHLT')).stream, { forwarding: false });
    expect(indep.totalCycles).toBe(8);
    const loop = traceInstructionStream(assemble('MOVI R1, 2\nMOVI R2, 1\nloop:\nSUB R1, R1, R2\nJNZ loop\nHLT')).stream;
    const free = schedulePipeline(loop, { forwarding: true, branchPenalty: 0 });
    const costly = schedulePipeline(loop, { forwarding: true, branchPenalty: 2 });
    expect(costly.totalCycles - free.totalCycles).toBe(2);
  });
});

describe('direct-mapped cache', () => {
  const seq = (addrs: number[]): MemAccess[] => addrs.map((addr) => ({ addr, kind: 'read', pc: 0 }));

  it('maps addresses into block / index / tag', () => {
    expect(mapAddress(0x613, { lines: 4, blockWords: 4 })).toEqual({ block: 0x184, index: 0, tag: 0x61, offset: 3 });
    expect(validateCacheConfig({ lines: 3, blockWords: 4 })).toMatch(/2 的幂/);
  });

  it('sequential words: one miss per block (spatial locality)', () => {
    const r = simulateCache(seq([0, 1, 2, 3, 4, 5, 6, 7]), { lines: 2, blockWords: 4 });
    expect(r.events.map((e) => e.hit)).toEqual([false, true, true, true, false, true, true, true]);
    expect(r.hitRate).toBe(0.75);
  });

  it('two blocks on the same line thrash each other (conflict misses)', () => {
    const r = simulateCache(seq([0, 8, 0, 8, 1]), { lines: 2, blockWords: 4 });
    expect(r.hits).toBe(0);
    expect(r.events[1].evictedTag).toBe(0);
    expect(simulateCache(seq([0, 8, 0, 8, 1]), { lines: 4, blockWords: 4 }).hits).toBe(3);
  });

  it('collects data accesses (not fetches, not MMIO) from a real program run', () => {
    const prog = assemble('MOVI R1, 0x600\nLDR R2, [R1 + 0]\nLDR R3, [R1 + 1]\nPUSH R2\nPOP R4\nOUT R4\nHLT');
    const { accesses, machine } = traceDataAccesses(prog);
    expect(machine.halted).toBe(true);
    expect(accesses).toEqual([
      { addr: 0x600, kind: 'read', pc: 1 },
      { addr: 0x601, kind: 'read', pc: 2 },
      { addr: 0xdfe, kind: 'write', pc: 3 },
      { addr: 0xdfe, kind: 'read', pc: 4 },
    ]);
  });
});
