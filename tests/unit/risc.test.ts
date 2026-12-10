import { describe, expect, it } from 'vitest';
import { runAutoSolveSequence } from '../../src/platform/autoSolve.ts';
import { assemble, disassemble } from '../../src/worlds/cpu/engine/assembler.ts';
import {
  buildRiscAutoSolvePlan,
  createRiscAutoSolveSteps,
  RISC_GRADED_LEVEL_IDS,
} from '../../src/worlds/cpu/levels/riscAutoSolvePlan.ts';
import {
  decodeInstruction,
  encodeInstruction,
  formatInstruction,
  JCC_MODES,
  MEM_MAP,
  OPCODES,
  PALETTE_16,
  REG,
  SHIFT_MODES,
  toI16,
  toU16,
} from '../../src/worlds/cpu/engine/isa.ts';
import {
  getRiscLevel,
  gradeRiscLevel,
  parseRiscDraft,
  resolveRiscDraftOrigin,
  RISC_LEVELS,
} from '../../src/worlds/cpu/levels/riscLevels.ts';
import {
  createMachine,
  runMachine,
  stepInstruction,
  stepPhase,
  type MachineState,
} from '../../src/worlds/cpu/engine/machine.ts';

describe('CS-RISC-16 ISA constants & 32-bit encoding', () => {
  it('matches frozen memory map, register IDs, 24 opcodes, and 16-color palette', () => {
    expect(MEM_MAP.SIZE).toBe(4096);
    expect(MEM_MAP.CODE_START).toBe(0x000);
    expect(MEM_MAP.CODE_END).toBe(0x5ff);
    expect(MEM_MAP.DATA_START).toBe(0x600);
    expect(MEM_MAP.DATA_END).toBe(0x9ff);
    expect(MEM_MAP.STACK_START).toBe(0xa00);
    expect(MEM_MAP.STACK_END).toBe(0xdff);
    expect(MEM_MAP.STACK_INIT_SP).toBe(0xdff);
    expect(MEM_MAP.MMIO_OUT_NUM).toBe(0xe00);
    expect(MEM_MAP.MMIO_OUT_CHAR).toBe(0xe01);
    expect(MEM_MAP.MMIO_IN).toBe(0xe02);
    expect(MEM_MAP.FB_START).toBe(0xf00);
    expect(MEM_MAP.FB_END).toBe(0xfff);
    expect(PALETTE_16).toHaveLength(16);

    expect(Object.values(OPCODES)).toHaveLength(24);
    expect(new Set(Object.values(OPCODES)).size).toBe(24);
    expect(REG.R0).toBe(0);
    expect(REG.R7).toBe(7);
    expect(REG.SP).toBe(8);
    expect(REG.FP).toBe(9);
    expect(REG.PC).toBe(10);
  });

  it('encodes Format B (MOVI) and Format A bitfields per spec', () => {
    const movi = encodeInstruction({ opcode: OPCODES.MOVI, rd: REG.R5, imm16: 0xabcd });
    expect((movi >>> 26) & 0x3f).toBe(0x02);
    expect((movi >>> 22) & 0xf).toBe(5);
    expect((movi >>> 16) & 0x3f).toBe(0);
    expect(movi & 0xffff).toBe(0xabcd);
    const decMovi = decodeInstruction(movi);
    expect(decMovi.valid).toBe(true);
    expect(decMovi.format).toBe('B');
    expect(decMovi.rd).toBe(5);
    expect(decMovi.imm16).toBe(0xabcd);

    // STR Rs, [Rb + off]: rs1=Rb, rs2=Rs, imm12=s12(off)
    const str = encodeInstruction({
      opcode: OPCODES.STR,
      rs1: REG.FP,
      rs2: REG.R3,
      imm12: -4 & 0xfff,
    });
    expect((str >>> 26) & 0x3f).toBe(0x07);
    expect((str >>> 18) & 0xf).toBe(REG.FP);
    expect((str >>> 14) & 0xf).toBe(REG.R3);
    const decStr = decodeInstruction(str);
    expect(decStr.valid).toBe(true);
    expect(decStr.rs1).toBe(REG.FP);
    expect(decStr.rs2).toBe(REG.R3);
    expect(decStr.signedImm12).toBe(-4);
    expect(formatInstruction(decStr)).toBe('STR R3, [FP - 4]');
  });

  it('roundtrips all 31 mnemonics through assemble -> decode -> disassemble -> reassemble', () => {
    const allMnemonicsAsm = `
      .text 0x000
      start:
        NOP
        MOVI R0, 0x1234
        MOV R1, R0
        LD R2, [0x600]
        ST R2, [0x601]
        OUT R2
        LDR R3, [FP + 2]
        STR R3, [FP - 3]
        ADD R4, R1, R2
        SUB R5, R4, R3
        MUL R6, R5, R1
        DIV R7, R6, R2
        AND R0, R1, R2
        OR R0, R1, R2
        XOR R0, R1, R2
        NOT R0, R1
        SHL R1, R0, 3
        SHR R1, R0, 4
        SAR R1, R0, 2
        ROR R1, R0, 5
        CMP R1, R2
        JMP end
        JZ end
        JNZ end
        JL end
        JGE end
        PUSH R4
        POP R4
        CALL helper
      end:
        HLT
      helper:
        RET
    `;

    const first = assemble(allMnemonicsAsm);
    expect(first.ok).toBe(true);
    expect(first.instructions).toHaveLength(31);

    // OUT R2 (index 5) must encode identically to ST R2, [0xE00]
    const outWord = first.instructions[5].word;
    const expectedOutWord = encodeInstruction({
      opcode: OPCODES.ST,
      rs1: REG.R2,
      imm12: MEM_MAP.MMIO_OUT_NUM,
    });
    expect(outWord).toBe(expectedOutWord);

    // Disassemble and re-assemble must produce identical 32-bit words
    const words = first.instructions.map((i) => i.word);
    const disasmLines = disassemble(words);
    const second = assemble(disasmLines.join('\n'));
    expect(second.ok).toBe(true);
    expect(second.instructions.map((i) => i.word)).toEqual(words);
  });
});

describe('Two-pass Assembler features & strict diagnostics', () => {
  it('supports case-insensitive opcodes/regs/directives, case-sensitive labels, comments, and .org/.data/.text/.word', () => {
    const src = `
      // C-style comment
      ; Semicolon comment
      .TEXT 0x000
      Main:
        movi r1, dataArr
        ldr r2, [r1]
        ldr r3, [r1 + 1]
        ldr r4, [r1 - 0]
        jmp main
      main:
        movi r5, 0b1010
        movi r6, -12
        hlt
      .DATA 0x610
      dataArr:
        .word 0x002A, -5, 0b1111, 'A'
    `;
    const res = assemble(src);
    expect(res.ok).toBe(true);
    expect(res.labels['Main']).toBe(0x000);
    expect(res.labels['main']).toBe(0x005);
    expect(res.labels['dataArr']).toBe(0x610);
    expect(res.dataWrites.map((d) => [d.addr, d.value])).toEqual([
      [0x610, 42],
      [0x611, toU16(-5)],
      [0x612, 15],
      [0x613, 65],
    ]);
  });

  it('reports exact line numbers for syntax, symbol, range, and section errors', () => {
    const badSrc = [
      'MOVI R0, 1',            // line 1 ok
      'FOOBAR R0, R1',         // line 2 unknown mnemonic
      'JMP MissingLabel',      // line 3 undefined label
      'SHL R0, R1, 16',        // line 4 shift out of range
      'LDR R0, [R1 + 2048]',   // line 5 signed offset out of range
      'dup:',                  // line 6
      'dup: NOP',              // line 7 duplicate label
      '.word 1, 2',            // line 8 .word in .text
    ].join('\n');

    const res = assemble(badSrc);
    expect(res.ok).toBe(false);
    const diagLines = res.diagnostics.map((d) => d.line);
    expect(diagLines).toContain(2);
    expect(diagLines).toContain(3);
    expect(diagLines).toContain(4);
    expect(diagLines).toContain(5);
    expect(diagLines).toContain(7);
    expect(diagLines).toContain(8);
  });
});

describe('CS-RISC-16 Cycle-Accurate Machine: Flags, ALU, Shifts, MMIO, Faults & Stack ABI', () => {
  it('advances strictly FETCH -> DECODE -> EXECUTE per phase with accurate signal trace', () => {
    const prog = assemble(`
      MOVI R0, 7
      MOVI R1, 5
      ADD R2, R0, R1
      HLT
    `);
    expect(prog.ok).toBe(true);
    const m = createMachine(prog);
    expect(m.phase).toBe('FETCH');
    expect(m.cycle).toBe(0);

    // Phase 1: FETCH
    stepPhase(m);
    expect(m.lastPhase).toBe('FETCH');
    expect(m.phase).toBe('DECODE');
    expect(m.cycle).toBe(1);
    expect(m.instructionCount).toBe(0);
    expect(m.fetchedPc).toBe(0);
    expect(m.pc).toBe(1);
    expect(m.trace.activeBuses).toContain('address');
    expect(m.trace.activeBuses).toContain('data');

    // Phase 2: DECODE
    stepPhase(m);
    expect(m.lastPhase).toBe('DECODE');
    expect(m.phase).toBe('EXECUTE');
    expect(m.cycle).toBe(2);
    expect(m.decodedIr?.mnemonic).toBe('MOVI');

    // Phase 3: EXECUTE
    stepPhase(m);
    expect(m.lastPhase).toBe('EXECUTE');
    expect(m.phase).toBe('FETCH');
    expect(m.cycle).toBe(3);
    expect(m.instructionCount).toBe(1);
    expect(m.regs[REG.R0]).toBe(7);
    expect(m.trace.lastWrittenReg).toBe(REG.R0);

    // Complete remaining instructions
    stepInstruction(m); // MOVI R1, 5
    stepInstruction(m); // ADD R2, R0, R1
    expect(m.regs[REG.R2]).toBe(12);
    expect(m.trace.activeBuses).toContain('alu');
    stepInstruction(m); // HLT
    expect(m.halted).toBe(true);
    expect(m.fault).toBeNull();
  });

  it('computes exact Z, C, N, V flags on arithmetic & signed-overflow edge cases', () => {
    // 1. 0x7FFF + 1 -> 0x8000, V=1, C=0, N=1, Z=0
    const addOverflow = assemble(`
      MOVI R0, 0x7FFF
      MOVI R1, 1
      ADD R2, R0, R1
      HLT
    `);
    const m1 = runMachine(createMachine(addOverflow));
    expect(m1.regs[REG.R2]).toBe(0x8000);
    expect(m1.flags).toEqual({ Z: false, C: false, N: true, V: true });

    // 2. 0xFFFF + 1 -> 0x0000, C=1, V=0, Z=1, N=0
    const addCarry = assemble(`
      MOVI R0, 0xFFFF
      MOVI R1, 1
      ADD R2, R0, R1
      HLT
    `);
    const m2 = runMachine(createMachine(addCarry));
    expect(m2.regs[REG.R2]).toBe(0x0000);
    expect(m2.flags).toEqual({ Z: true, C: true, N: false, V: false });

    // 3. 0x8000 - 1 -> 0x7FFF, V=1, C=0, N=0, Z=0
    const subUnderflow = assemble(`
      MOVI R0, 0x8000
      MOVI R1, 1
      SUB R2, R0, R1
      HLT
    `);
    const m3 = runMachine(createMachine(subUnderflow));
    expect(m3.regs[REG.R2]).toBe(0x7fff);
    expect(m3.flags).toEqual({ Z: false, C: false, N: false, V: true });

    // 4. Signed comparison across overflow: CMP -32768 (0x8000), +32767 (0x7FFF) -> JL must be taken!
    const cmpOverflow = assemble(`
      MOVI R0, 0x8000
      MOVI R1, 0x7FFF
      CMP R0, R1
      JL is_less
      MOVI R2, 0
      JMP done
    is_less:
      MOVI R2, 1
    done:
      CMP R1, R0
      JGE is_ge
      MOVI R3, 0
      HLT
    is_ge:
      MOVI R3, 1
      HLT
    `);
    const m4 = runMachine(createMachine(cmpOverflow));
    expect(m4.regs[REG.R2]).toBe(1); // -32768 < +32767
    expect(m4.regs[REG.R3]).toBe(1); // +32767 >= -32768
  });

  it('distinguishes SAR sign extension vs SHR zero-fill, SHL, ROR, MUL, DIV, and bitwise ops', () => {
    const src = `
      MOVI R0, 0x8004
      SHR R1, R0, 2     ; 0x2001
      SAR R2, R0, 2     ; 0xE001 (sign extended!)
      MOVI R3, 0x1234
      ROR R4, R3, 4     ; 0x4123
      SHL R5, R3, 4     ; 0x2340
      MOVI R6, -7
      MOVI R7, 2
      DIV R6, R6, R7    ; -3 (trunc toward zero)
      MUL R7, R6, R7    ; -6
      NOT R0, R3        ; ~0x1234 = 0xEDCB
      HLT
    `;
    const m = runMachine(createMachine(assemble(src)));
    expect(m.fault).toBeNull();
    expect(m.regs[REG.R1]).toBe(0x2001);
    expect(m.regs[REG.R2]).toBe(0xe001);
    expect(m.regs[REG.R4]).toBe(0x4123);
    expect(m.regs[REG.R5]).toBe(0x2340);
    expect(toI16(m.regs[REG.R6])).toBe(-3);
    expect(toI16(m.regs[REG.R7])).toBe(-6);
    expect(m.regs[REG.R0]).toBe(0xedcb);
  });

  it('triggers all 6 structured runtime faults cleanly', () => {
    // 1. DIV_BY_ZERO
    const f1 = runMachine(createMachine(assemble('MOVI R0, 10\nMOVI R1, 0\nDIV R2, R0, R1\nHLT')));
    expect(f1.halted).toBe(true);
    expect(f1.fault?.code).toBe('DIV_BY_ZERO');

    // 2. STACK_OVERFLOW (recursive infinite CALL)
    const f2 = runMachine(createMachine(assemble('rec:\nCALL rec\nHLT')));
    expect(f2.halted).toBe(true);
    expect(f2.fault?.code).toBe('STACK_OVERFLOW');

    // 3. STACK_UNDERFLOW (POP on empty stack SP=0xDFF)
    const f3 = runMachine(createMachine(assemble('POP R0\nHLT')));
    expect(f3.halted).toBe(true);
    expect(f3.fault?.code).toBe('STACK_UNDERFLOW');

    // Also RET on empty stack
    const f3b = runMachine(createMachine(assemble('RET')));
    expect(f3b.halted).toBe(true);
    expect(f3b.fault?.code).toBe('STACK_UNDERFLOW');

    // 4. INVALID_OPCODE (raw invalid 32-bit word with op=0x1F)
    const invalidWord = (0x1f << 26) >>> 0;
    const f4 = runMachine(createMachine([invalidWord]));
    expect(f4.halted).toBe(true);
    expect(f4.fault?.code).toBe('INVALID_OPCODE');

    // 5. INVALID_PC (JMP into Data region 0x600)
    const f5 = runMachine(createMachine(assemble('JMP 0x600')));
    expect(f5.halted).toBe(true);
    expect(f5.fault?.code).toBe('INVALID_PC');

    // 6. STEP_LIMIT_EXCEEDED
    const f6 = runMachine(createMachine(assemble('spin:\nJMP spin')), 250);
    expect(f6.halted).toBe(true);
    expect(f6.fault?.code).toBe('STEP_LIMIT_EXCEEDED');
    expect(f6.instructionCount).toBe(250);
  });

  it('implements MMIO OutNum, OutChar, In queue, reserved region, and 16x16 Framebuffer', () => {
    const src = `
      LD R0, [0xE02]      ; 42
      LD R1, [0xE02]      ; 99
      LD R2, [0xE02]      ; empty -> 0
      OUT R0
      ST R1, [0xE00]
      LD R3, [0xE00]      ; read back last OutNum -> 99
      MOVI R4, 'O'
      ST R4, [0xE01]
      MOVI R4, 'K'
      ST R4, [0xE01]
      LD R5, [0xE01]      ; read back last OutChar -> 'K' (75)
      MOVI R6, 0x00AB     ; low 4 bits = 0xB (11)
      ST R6, [0xF23]      ; y=2, x=3 -> idx 35
      LD R7, [0xF23]      ; read back pixel -> 11
      ST R6, [0xE50]      ; reserved MMIO write ignored
      LD R0, [0xE50]      ; reserved MMIO read -> 0
      HLT
    `;
    const m = runMachine(createMachine(assemble(src), { inputs: [42, 99] }));
    expect(m.fault).toBeNull();
    expect(m.outNum).toEqual([42, 99]);
    expect(m.outChar).toBe('OK');
    expect(m.regs[REG.R2]).toBe(0);
    expect(m.regs[REG.R3]).toBe(99);
    expect(m.regs[REG.R5]).toBe('K'.charCodeAt(0));
    expect(m.regs[REG.R7]).toBe(0xb);
    expect(m.framebuffer[2 * 16 + 3]).toBe(0xb);
    expect(m.regs[REG.R0]).toBe(0);
  });

  it('reconstructs live CallFrameSnapshot chain during recursive factorial execution', () => {
    const r05 = getRiscLevel('R05');
    const prog = assemble(r05.referenceSource);
    expect(prog.ok).toBe(true);

    const factRetAddr = prog.labels['fact_ret'];
    expect(factRetAddr).toBeDefined();

    // Break at first hit of fact_ret (base case fact(0)) during fact(4)
    const m = createMachine(prog, { inputs: [4] });
    runMachine(m, 50000, { breakpoints: new Set([factRetAddr]) });

    expect(m.halted).toBe(false);
    expect(m.pausedAtBreakpoint).toBe(true);
    // Active frames: fact(0), fact(1), fact(2), fact(3), fact(4) => 5 nested frames
    expect(m.callFrames).toHaveLength(5);
    expect(m.callFrames.map((f) => f.functionName)).toEqual([
      'fact',
      'fact',
      'fact',
      'fact',
      'fact',
    ]);
    expect(m.callFrames.every((f) => f.hasFramePointer)).toBe(true);
    // Each frame's [FP + 2] arg must match 0, 1, 2, 3, 4 from innermost to outermost
    expect(m.callFrames.map((f) => f.args[0]?.value)).toEqual([0, 1, 2, 3, 4]);

    // Continue without breakpoints to finish fact(4) = 24
    runMachine(m, 50000);
    expect(m.halted).toBe(true);
    expect(m.fault).toBeNull();
    expect(m.outNum).toEqual([24]);
    expect(m.callFrames).toHaveLength(0);
    expect(m.sp).toBe(MEM_MAP.STACK_INIT_SP);
    expect(m.fp).toBe(MEM_MAP.STACK_INIT_FP);
  });
});

describe('CS-RISC-16 Levels (R01..R06 + S-RISC) Independent Grader', () => {
  it('passes all 6 milestone reference assemblies (R01..R06) through real execution', () => {
    const milestoneIds = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06'] as const;
    expect(RISC_LEVELS.map((l) => l.id)).toEqual([...milestoneIds, 'S-RISC']);

    for (const id of milestoneIds) {
      const level = getRiscLevel(id);
      const res = gradeRiscLevel(id, level.referenceSource);
      expect(res.passed, `${id} reference failed: ${JSON.stringify(res)}`).toBe(true);
      expect(res.passedCount).toBe(res.totalCount);
      expect(res.totalCount).toBeGreaterThanOrEqual(3);
    }
  });

  it('runs S-RISC sandbox starter program cleanly with OutChar, OutNum, and Framebuffer output', () => {
    const sandbox = getRiscLevel('S-RISC');
    const grade = gradeRiscLevel('S-RISC', sandbox.starterSource);
    expect(grade.passed).toBe(true);

    const prog = assemble(sandbox.starterSource);
    const m = runMachine(createMachine(prog, { inputs: sandbox.defaultInputs }));
    expect(m.fault).toBeNull();
    expect(m.outChar).toBe('CS16!');
    expect(m.outNum).toEqual([1, 1, 2, 3, 5, 8]);
    // Top border pixel (0,0) written with color 1
    expect(m.framebuffer[0]).toBe(1);
    // Center pixel (8,8) untouched = 0
    expect(m.framebuffer[8 * 16 + 8]).toBe(0);
  });

  it('rejects unsolved starters, wrong shift/signed logic, non-recursive cheats, and infinite loops', () => {
    // 1. All starter scaffolds must fail grading
    for (const id of ['R01', 'R02', 'R03', 'R04', 'R05', 'R06'] as const) {
      const level = getRiscLevel(id);
      const res = gradeRiscLevel(id, level.starterSource);
      expect(res.passed, `${id} starter should NOT pass`).toBe(false);
    }

    // 2. R01 using SHR instead of SAR must fail on negative inputs
    const r01WrongShift = `
      LD R1, [0xE02]
      MOVI R2, 0x000F
      AND R0, R1, R2
      OUT R0
      SHR R0, R1, 2
      OUT R0
      ROR R0, R1, 4
      OUT R0
      HLT
    `;
    expect(gradeRiscLevel('R01', r01WrongShift).passed).toBe(false);

    // 3. R04 inline without CALL/RET must fail
    const r04NoCall = `
      LD R1, [0xE02]
      LD R2, [0xE02]
      LD R3, [0xE02]
      MUL R1, R1, R1
      MUL R2, R2, R2
      MUL R3, R3, R3
      ADD R0, R1, R2
      ADD R0, R0, R3
      OUT R0
      HLT
    `;
    expect(gradeRiscLevel('R04', r04NoCall).passed).toBe(false);

    // 4. R05 iterative factorial without recursion must fail depth check
    const r05Iterative = `
      LD R1, [0xE02]
      MOVI R0, 1
      MOVI R2, 1
    iter:
      MOVI R3, 1
      CMP R1, R3
      JL iter_done
      MUL R0, R0, R1
      SUB R1, R1, R2
      JMP iter
    iter_done:
      OUT R0
      HLT
    `;
    expect(gradeRiscLevel('R05', r05Iterative).passed).toBe(false);

    // 5. Infinite loop must fail cleanly with STEP_LIMIT_EXCEEDED
    const loopRes = gradeRiscLevel('R01', 'loop:\nJMP loop');
    expect(loopRes.passed).toBe(false);
    expect(loopRes.cases[0]?.detail).toContain('STEP_LIMIT_EXCEEDED');

    // 6. Syntax error fails with diagnostics
    const badRes = gradeRiscLevel('R01', 'INVALID_OP R0');
    expect(badRes.passed).toBe(false);
    expect(badRes.diagnostics.length).toBeGreaterThan(0);
  });

  it('exposes exact shift/jcc mode constants for Wave 2 compiler codegen', () => {
    expect(SHIFT_MODES).toEqual({ SHL: 0, SHR: 1, SAR: 2, ROR: 3 });
    expect(JCC_MODES).toEqual({ JZ: 0, JNZ: 1, JL: 2, JGE: 3 });
  });

  it('verifies SHIFT carry-out, MUL/DIV overflow flags, and non-ALU flag preservation', () => {
    // SHL carry out bit 15
    const mShl = runMachine(createMachine(assemble('MOVI R0, 0x8001\nSHL R1, R0, 1\nHLT')));
    expect(mShl.regs[REG.R1]).toBe(0x0002);
    expect(mShl.flags).toEqual({ Z: false, C: true, N: false, V: false });

    // SAR carry out bit (n-1)
    const mSar = runMachine(createMachine(assemble('MOVI R0, 0x8002\nSAR R1, R0, 2\nHLT')));
    expect(mSar.regs[REG.R1]).toBe(0xe000);
    expect(mSar.flags).toEqual({ Z: false, C: true, N: true, V: false });

    // ROR carry out bit (n-1)
    const mRor = runMachine(createMachine(assemble('MOVI R0, 0x8001\nROR R1, R0, 1\nHLT')));
    expect(mRor.regs[REG.R1]).toBe(0xc000);
    expect(mRor.flags).toEqual({ Z: false, C: true, N: true, V: false });

    // SHIFT by 0 clears C and preserves value
    const mShift0 = runMachine(createMachine(assemble('MOVI R0, 0xFFFF\nADD R0, R0, R0\nSHR R1, R0, 0\nHLT')));
    expect(mShift0.regs[REG.R1]).toBe(0xfffe);
    expect(mShift0.flags.C).toBe(false);
    expect(mShift0.flags.V).toBe(false);

    // MUL signed overflow (200 * 200 = 40000 > 32767, fits unsigned)
    const mMul = runMachine(createMachine(assemble('MOVI R0, 200\nMUL R1, R0, R0\nHLT')));
    expect(mMul.regs[REG.R1]).toBe(40000);
    expect(mMul.flags).toEqual({ Z: false, C: false, N: true, V: true });

    // DIV signed overflow (-32768 / -1 -> 0x8000, V=1, C=0)
    const mDiv = runMachine(createMachine(assemble('MOVI R0, -32768\nMOVI R1, -1\nDIV R2, R0, R1\nHLT')));
    expect(mDiv.regs[REG.R2]).toBe(0x8000);
    expect(mDiv.flags).toEqual({ Z: false, C: false, N: true, V: true });

    // Non-ALU instructions (MOVI, MOV, ST, LD, PUSH, POP, JMP) must preserve FLAGS
    const mPreserve = runMachine(
      createMachine(
        assemble(`
          MOVI R0, 0x7FFF
          MOVI R1, 1
          ADD R2, R0, R1     ; Z=0, C=0, N=1, V=1
          MOVI R3, 0
          MOV R4, R3
          ST R3, [0x600]
          LD R5, [0x600]
          PUSH R5
          POP R6
          JMP done
        done:
          HLT
        `)
      )
    );
    expect(mPreserve.flags).toEqual({ Z: false, C: false, N: true, V: true });
  });

  it('supports Wave 2 Mini-C calling convention with locals, 2 args, and ref-pointer writeback', () => {
    // Simulates:
    //   void add_to_ref(ref int target, int delta) { int tmp = *target + delta; *target = tmp; }
    //   int main() { int x = 10; add_to_ref(&x, 32); out(x); return x; }
    const abiProgram = `
      .text 0x000
        CALL main
        HLT

      main:
        PUSH FP
        MOV FP, SP
        MOVI R1, 1
        SUB SP, SP, R1       ; 1 local slot: x at [FP - 1]
        MOVI R0, 10
        STR R0, [FP - 1]     ; x = 10
        ; Push args right-to-left: delta=32 first, then &x = FP - 1
        MOVI R1, 32
        PUSH R1
        MOVI R2, 1
        SUB R1, FP, R2       ; R1 = &x (FP - 1)
        PUSH R1
        CALL add_to_ref
        MOVI R1, 2
        ADD SP, SP, R1       ; caller cleans 2 args
        LDR R0, [FP - 1]     ; reload mutated x
        OUT R0
        MOV SP, FP
        POP FP
        RET

      add_to_ref:
        PUSH FP
        MOV FP, SP
        MOVI R1, 1
        SUB SP, SP, R1       ; 1 local slot: tmp at [FP - 1]
        LDR R1, [FP + 2]     ; arg0 = &x
        LDR R2, [R1 + 0]     ; *target (10)
        LDR R3, [FP + 3]     ; arg1 = delta (32)
        ADD R0, R2, R3       ; 42
        STR R0, [FP - 1]     ; tmp = 42
      inspect_point:
        LDR R0, [FP - 1]
        LDR R1, [FP + 2]
        STR R0, [R1 + 0]     ; *target = 42
        MOV SP, FP
        POP FP
        RET
    `;

    const prog = assemble(abiProgram);
    expect(prog.ok).toBe(true);
    const m = createMachine(prog);

    // Stop inside add_to_ref at inspect_point to check both frames (add_to_ref & main)
    runMachine(m, 50000, { breakpoints: new Set([prog.labels['inspect_point']]) });
    expect(m.pausedAtBreakpoint).toBe(true);
    expect(m.callFrames).toHaveLength(2);
    expect(m.callFrames[0].functionName).toBe('add_to_ref');
    expect(m.callFrames[0].args.map((a) => a.value)).toEqual([m.callFrames[1].fp - 1, 32]);
    expect(m.callFrames[0].locals.map((l) => l.value)).toEqual([42]);
    expect(m.callFrames[1].functionName).toBe('main');
    expect(m.callFrames[1].locals[0]?.value).toBe(10);

    // Finish execution and check mutated x = 42
    runMachine(m, 50000);
    expect(m.halted).toBe(true);
    expect(m.fault).toBeNull();
    expect(m.outNum).toEqual([42]);
    expect(m.regs[REG.R0]).toBe(42);
    expect(m.sp).toBe(MEM_MAP.STACK_INIT_SP);
    expect(m.fp).toBe(MEM_MAP.STACK_INIT_FP);
  });

  it('persists demo reference provenance cleanly via parseRiscDraft across reloads', () => {
    const ref = getRiscLevel('R01').referenceSource;
    const demoDraft = JSON.parse(JSON.stringify({ source: ref, loadedFromDemo: true }));
    expect(parseRiscDraft(demoDraft)).toEqual({ source: ref, loadedFromDemo: true });

    const userDraft = JSON.parse(JSON.stringify({ source: 'HLT', loadedFromDemo: false }));
    expect(parseRiscDraft(userDraft)).toEqual({ source: 'HLT', loadedFromDemo: false });

    // Legacy plain-string draft compatibility
    expect(parseRiscDraft('NOP\nHLT')).toEqual({ source: 'NOP\nHLT', loadedFromDemo: false });

    // Empty / malformed drafts fall back cleanly
    expect(parseRiscDraft('')).toBeNull();
    expect(parseRiscDraft({ source: '   ', loadedFromDemo: true })).toBeNull();
    expect(parseRiscDraft(null)).toBeNull();
  });

  it('preserves solvedBy provenance (auto/demo/user) alongside legacy draft formats', () => {
    const ref = getRiscLevel('R04').referenceSource;

    const autoDraft = JSON.parse(
      JSON.stringify({ source: ref, loadedFromDemo: false, solvedBy: 'auto' })
    );
    const parsedAuto = parseRiscDraft(autoDraft);
    expect(parsedAuto).toEqual({ source: ref, loadedFromDemo: false, solvedBy: 'auto' });
    expect(resolveRiscDraftOrigin(parsedAuto!)).toBe('auto');

    const demoOnlySolvedBy = parseRiscDraft({ source: ref, solvedBy: 'demo' });
    expect(demoOnlySolvedBy).toEqual({ source: ref, loadedFromDemo: true, solvedBy: 'demo' });
    expect(resolveRiscDraftOrigin(demoOnlySolvedBy!)).toBe('demo');

    const legacyDemo = parseRiscDraft({ source: ref, loadedFromDemo: true });
    expect(legacyDemo).toEqual({ source: ref, loadedFromDemo: true });
    expect(resolveRiscDraftOrigin(legacyDemo!)).toBe('demo');

    const userDraft = parseRiscDraft({ source: 'HLT', loadedFromDemo: false, solvedBy: 'user' });
    expect(userDraft).toEqual({ source: 'HLT', loadedFromDemo: false, solvedBy: 'user' });
    expect(resolveRiscDraftOrigin(userDraft!)).toBe('user');

    // Invalid solvedBy values are safely ignored without breaking legacy fields
    const malformedOrigin = parseRiscDraft({ source: 'HLT', loadedFromDemo: true, solvedBy: 'hack' });
    expect(malformedOrigin).toEqual({ source: 'HLT', loadedFromDemo: true });
    expect(resolveRiscDraftOrigin(malformedOrigin!)).toBe('demo');
  });
});

describe('CS-RISC-16 Smooth Auto-Solve Plans (R01..R06)', () => {
  it('builds contiguous narrated sections with human-readable 1x pacing budgets for all R01..R06', () => {
    expect(RISC_GRADED_LEVEL_IDS).toEqual(['R01', 'R02', 'R03', 'R04', 'R05', 'R06']);

    for (const id of RISC_GRADED_LEVEL_IDS) {
      const level = getRiscLevel(id);
      const plan = buildRiscAutoSolvePlan(id);

      expect(plan.levelId).toBe(id);
      expect(plan.sections.length).toBeGreaterThanOrEqual(3);
      expect(plan.referenceSource).toBe(level.referenceSource);

      // Sections must partition referenceSource contiguously with zero dropped or duplicated lines
      let expectedStart = 1;
      for (const section of plan.sections) {
        expect(section.label.trim().length).toBeGreaterThan(0);
        expect(section.lines.length).toBeGreaterThan(0);
        expect(section.startLine).toBe(expectedStart);
        expect(section.endLine).toBe(expectedStart + section.lines.length - 1);
        expect(section.streamDurationMs).toBeGreaterThan(0);
        expect(section.dwellMs).toBeGreaterThan(0);
        expect(section.durationMs).toBe(section.streamDurationMs + section.dwellMs);
        expectedStart = section.endLine + 1;
      }
      expect(plan.sections.flatMap((s) => s.lines).join('\n')).toBe(level.referenceSource);

      // Human-readable 1x teaching pacing (~8.5s–12.0s total; >= 7500ms floor)
      expect(plan.estimatedStreamMs).toBeGreaterThanOrEqual(4400);
      expect(plan.estimatedStreamMs).toBeLessThanOrEqual(6200);
      expect(plan.assembleDurationMs).toBe(900);
      expect(plan.preview.maxTicks).toBeGreaterThanOrEqual(12);
      expect(plan.preview.maxTicks).toBeLessThanOrEqual(16);
      expect(plan.preview.tickIntervalMs).toBeGreaterThanOrEqual(250);
      expect(plan.preview.tickIntervalMs).toBeLessThanOrEqual(320);
      expect(plan.preview.totalBudgetMs).toBeGreaterThanOrEqual(3200);
      expect(plan.preview.totalBudgetMs).toBeLessThanOrEqual(4500);
      expect(plan.estimatedTotalMs).toBeGreaterThanOrEqual(8500);
      expect(plan.estimatedTotalMs).toBeLessThanOrEqual(12000);
    }

    expect(buildRiscAutoSolvePlan('R04').preview.preferredTab).toBe('stack');
    expect(buildRiscAutoSolvePlan('R05').preview.preferredTab).toBe('stack');
    expect(buildRiscAutoSolvePlan('R06').preview.preferredTab).toBe('mmio');
  });

  it('streams exact reference assembly, animates live execution frames, and passes real gradeRiscLevel for all R01..R06', async () => {
    for (const id of RISC_GRADED_LEVEL_IDS) {
      const level = getRiscLevel(id);
      const plan = buildRiscAutoSolvePlan(id);

      const streamedActiveLines: number[] = [];
      let latestStreamedSource = '';
      let assembledReadyCount = 0;
      const machineFrames: MachineState[] = [];
      let readySource: string | null = null;
      let readyMachine: MachineState | null = null;

      const steps = createRiscAutoSolveSteps(
        plan,
        {
          onStreamCode: (src, activeLine) => {
            latestStreamedSource = src;
            streamedActiveLines.push(activeLine);
          },
          onAssembleReady: (src) => {
            assembledReadyCount += 1;
            latestStreamedSource = src;
          },
          onMachineFrame: (frame) => {
            machineFrames.push(frame);
          },
          onReadyToSubmit: (src, finalMachine) => {
            readySource = src;
            readyMachine = finalMachine;
          },
        },
        { timeScale: 0 }
      );

      expect(steps.length).toBe(plan.sections.length + 2);

      const controller = new AbortController();
      const startedLabels: string[] = [];
      const finished = await runAutoSolveSequence(
        steps,
        {
          onStepStart: (_idx, step) => startedLabels.push(step.label),
        },
        controller.signal,
        { getSpeed: () => 2 }
      );

      expect(finished).toBe(true);
      expect(startedLabels).toHaveLength(steps.length);
      expect(assembledReadyCount).toBe(1);
      expect(streamedActiveLines.length).toBe(plan.referenceLines.length);
      expect(streamedActiveLines[0]).toBe(1);
      expect(streamedActiveLines[streamedActiveLines.length - 1]).toBe(plan.referenceLines.length);
      expect(latestStreamedSource).toBe(level.referenceSource);
      expect(readySource).toBe(level.referenceSource);
      expect(readyMachine).not.toBeNull();
      expect(readyMachine!.halted).toBe(true);
      expect(readyMachine!.fault).toBeNull();
      expect(machineFrames.length).toBeGreaterThanOrEqual(12);

      // Track-specific live visual telemetry assertions
      if (id === 'R02') {
        expect(machineFrames.some((f) => f.flags.V)).toBe(true);
      }
      if (id === 'R04') {
        expect(machineFrames.some((f) => f.callFrames.length >= 1)).toBe(true);
      }
      if (id === 'R05') {
        expect(machineFrames.some((f) => f.callFrames.length >= 4)).toBe(true);
        expect(readyMachine!.stats.maxCallDepth).toBeGreaterThanOrEqual(5);
      }
      if (id === 'R06') {
        const pixelCounts = machineFrames.map((f) => {
          let count = 0;
          for (let i = 0; i < f.framebuffer.length; i += 1) {
            if (f.framebuffer[i] !== 0) count += 1;
          }
          return count;
        });
        // Framebuffer must draw progressively across intermediate animation frames up to all 32 X-pixels
        expect(pixelCounts.some((c) => c > 0 && c < 32)).toBe(true);
        expect(pixelCounts[pixelCounts.length - 1]).toBe(32);
      }

      // Final streamed assembly MUST pass the real independent grader
      const grade = gradeRiscLevel(id, readySource!);
      expect(grade.passed, `${id} auto-solve failed gradeRiscLevel: ${grade.summary}`).toBe(true);
      expect(grade.passedCount).toBe(grade.totalCount);
    }
  });

  it('honors live Pause/Resume and speed changes mid-step inside RISC Auto-Solve steps', async () => {
    const plan = buildRiscAutoSolvePlan('R01');
    const controller = new AbortController();

    let paused = false;
    const wakeRef: { current: (() => void) | null } = { current: null };
    let currentSpeed: 0.5 | 1 | 2 = 2;
    let framesSeen = 0;
    let assembledCount = 0;
    let readySource: string | null = null;

    const steps = createRiscAutoSolveSteps(
      plan,
      {
        onStreamCode: (_src, activeLine) => {
          if (activeLine === 3) {
            paused = true;
          }
        },
        onAssembleReady: () => {
          assembledCount += 1;
        },
        onMachineFrame: () => {
          framesSeen += 1;
        },
        onReadyToSubmit: (src) => {
          readySource = src;
        },
      },
      { timeScale: 0.015 }
    );

    const runPromise = runAutoSolveSequence(
      steps,
      {},
      controller.signal,
      {
        getSpeed: () => currentSpeed,
        isPaused: () => paused,
        waitWhilePaused: (sig) =>
          new Promise<void>((resolve) => {
            if (sig.aborted || !paused) {
              resolve();
              return;
            }
            const done = () => {
              wakeRef.current = null;
              sig.removeEventListener('abort', done);
              resolve();
            };
            wakeRef.current = done;
            sig.addEventListener('abort', done, { once: true });
          }),
      }
    );

    // Wait briefly so execution reaches the pause point on line 3
    await new Promise((r) => setTimeout(r, 80));
    expect(paused).toBe(true);
    expect(assembledCount).toBe(0);
    expect(framesSeen).toBe(0);

    // Resume at 2x speed and verify clean completion
    currentSpeed = 2;
    paused = false;
    wakeRef.current?.();

    const finished = await runPromise;
    expect(finished).toBe(true);
    expect(assembledCount).toBe(1);
    expect(framesSeen).toBeGreaterThanOrEqual(12);
    expect(readySource).toBe(plan.referenceSource);
  });

  it('aborts auto-solve cleanly mid-playback without assembling or firing onReadyToSubmit', async () => {
    const plan = buildRiscAutoSolvePlan('R06');
    const controller = new AbortController();
    let streamedCount = 0;
    let assembledCount = 0;
    let readyCount = 0;
    let cancelCount = 0;

    const steps = createRiscAutoSolveSteps(
      plan,
      {
        onStreamCode: () => {
          streamedCount += 1;
          if (streamedCount >= 2) {
            controller.abort();
          }
        },
        onAssembleReady: () => {
          assembledCount += 1;
        },
        onMachineFrame: () => {},
        onReadyToSubmit: () => {
          readyCount += 1;
        },
      },
      { timeScale: 0.02 }
    );

    const finished = await runAutoSolveSequence(
      steps,
      {
        onCancel: () => {
          cancelCount += 1;
        },
      },
      controller.signal,
      { getSpeed: () => 2 }
    );

    expect(finished).toBe(false);
    expect(cancelCount).toBe(1);
    expect(streamedCount).toBe(2);
    expect(assembledCount).toBe(0);
    expect(readyCount).toBe(0);
  });
});
