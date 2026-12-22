import { describe, expect, it } from 'vitest';
import { fits } from '../../src/platform/relics.ts';
import { simulateCache, traceAccessesIn } from '../../src/worlds/cpu/engine/cache.ts';
import { assemble } from '../../src/worlds/cpu/engine/assembler.ts';
import { MEM_MAP, toI16 } from '../../src/worlds/cpu/engine/isa.ts';
import { createMachine, stepInstruction } from '../../src/worlds/cpu/engine/machine.ts';
import { decodeV8, stepV8 } from '../../src/worlds/cpu/engine/v8.ts';
import { beltPlace, chartWindow, forwardsAt, trayText, waitingFor } from '../../src/worlds/cpu/levels/beltView.ts';
import { lanesOf, lastBitOp } from '../../src/worlds/cpu/levels/bitMoves.ts';
import { heldBlocks, lineCell, PLATE_COLS } from '../../src/worlds/cpu/levels/cacheView.ts';
import { ownDrawing } from '../../src/worlds/cpu/levels/ownDrawing.ts';
import { beltSchedule, createR07State, gradeR07, ownRun, r07Schedule, reduceR07, serializeR07 } from '../../src/worlds/cpu/levels/r07Runtime.ts';
import { accessesOf, createR08State, gradeR08, R08_CONFIGS, rateText, reduceR08, replayOf, serializeR08 } from '../../src/worlds/cpu/levels/r08Runtime.ts';
import { getRiscLevel } from '../../src/worlds/cpu/levels/riscLevels.ts';
import { comparesOf, isOmitted, placedAt, rackRows, RISC_PLAY } from '../../src/worlds/cpu/levels/riscPlay.ts';
import { askAnswer, bootMachine, createRiscState, gradeRisc, publicCases, reduceRisc, runCorrect, serializeRiscDraft, type RiscState } from '../../src/worlds/cpu/levels/riscRuntime.ts';
import { arrayRelic, drawingRelic, towerRelic } from '../../src/worlds/cpu/levels/rooms.ts';
import { stackSlabs } from '../../src/worlds/cpu/levels/stackView.ts';
import { createV01State, reduceV01, wheelText } from '../../src/worlds/cpu/levels/v01Runtime.ts';
import { createV02State, gradeV02, reduceV02, STRAY_ADDR } from '../../src/worlds/cpu/levels/v02Runtime.ts';
import { BIT_PUZZLES, createV03State, inputOf, isSwept, maskEffect, reduceV03, runChoice, serializeV03, sweepMap } from '../../src/worlds/cpu/levels/v03Runtime.ts';
import { createV04State, fillBlanks, FREE_INPUT, gradeV04, OVERFLOW_INPUT, reduceV04, rollOf, serializeV04, slotsOf, V04_STARTER } from '../../src/worlds/cpu/levels/v04Runtime.ts';
import { fieldsOf, flowOf } from '../../src/worlds/cpu/levels/v8Meaning.ts';
import V04 from '../../src/worlds/cpu/levels/V04.level.tsx';
import { alongPath, dialAngle, dialSpan, marksPassed, nearestTurn } from '../../src/worlds/cpu/scenes/hall/motion.ts';

/** Cards that solve each lesson, in the order a hand would lay them. */
const CARDS: Readonly<Record<string, readonly number[]>> = { R01: [0, 1, 4, 5], R02: [0, 2, 4, 5], R03: [0, 1, 2, 4, 5, 6, 7], R04: [0, 3], R05: [0, 1, 2, 3, 4, 5, 6, 7, 8], R06: [0, 2, 3] };
const withCards = (id: string) => CARDS[id].reduce<RiscState>((s, card) => reduceRisc(s, { type: 'putCard', card }), createRiscState(id));
const run = (s: RiscState) => reduceRisc(s, { type: 'run' });

describe('hall motion', () => {
  it('follows a wire at even speed and stops at its ends', () => {
    const at = (t: number) => {
      let out: number[] = [];
      alongPath([[0, 0, 0], [3, 0, 0], [3, 1, 0]], t, { set: (...p) => (out = p) });
      return out;
    };
    expect(at(-1)).toEqual([0, 0, 0]);
    expect(at(0.5)).toEqual([2, 0, 0]);
    expect(at(0.75)).toEqual([3, 0, 0]);
    expect(at(0.875)).toEqual([3, 0.5, 0]);
    expect(at(2)).toEqual([3, 1, 0]);
  });

  it('turns a wheel the short way, through zero when that is nearer', () => {
    expect(nearestTurn(15, 0, 16)).toBe(16);
    expect(nearestTurn(0, 15, 16)).toBe(-1);
    expect(nearestTurn(-1, 3, 16)).toBe(3);
    expect(nearestTurn(33, 1, 16)).toBe(33);
  });

  it('counts passed marks and puts the seam of the ring at the bottom', () => {
    expect([0, 0.4, 0.5, 9].map((t) => marksPassed([0.4, 0.9], t))).toEqual([0, 1, 1, 2]);
    expect(dialAngle(0, 128)).toBe(0);
    expect(dialAngle(-128, 128)).toBe(-dialAngle(128, 128));
    // −59 − 114 runs past the seam at pip −32 of 64
    const [a, b] = dialSpan(-59, -173, 128, 64);
    expect(a).toBeLessThan(-32);
    expect(b).toBe(-15);
  });
});

describe('the byte machine by hand', () => {
  it('V01 wheels write one digit at a time into the same answer the keyboard writes', () => {
    let s = createV01State();
    expect(wheelText(s, 0)).toBe('0000');
    for (const [place, value] of [1, 5, 6, 12].entries()) s = reduceV01(s, { type: 'digit', index: 0, place, value });
    expect(s.answers[0]).toBe('156C');
    // the two reading questions have no wheels to turn
    expect(reduceV01(s, { type: 'digit', index: 6, place: 0, value: 1 }).answers).toEqual(s.answers);
  });

  it('names every digit of a code and says where its data comes from', () => {
    const cover = (w: number) => fieldsOf(w).flatMap((f) => Array.from({ length: f.to - f.from + 1 }, (_, i) => f.from + i));
    for (let w = 0; w < 0x10000; w += 37) expect(cover(w), w.toString(16)).toEqual([0, 1, 2, 3]);
    expect(fieldsOf(0x156c).map((f) => f.text)).toEqual(['装入内容', '放进 R5', '地址 6C 的内容']);
    expect(fieldsOf(0x41ab)[1].tone).toBe('bad');
    const s = createV02State();
    const flow = flowOf(s.machine);
    expect(flow.after.pc).toBe(stepV8(s.machine).pc);
    expect(flow.ins).toMatchObject({ op: decodeV8((s.machine.mem[s.machine.pc] << 8) | s.machine.mem[s.machine.pc + 1]).op });
  });

  it('V02 shows what happens when PC points at data, and never counts it', () => {
    const s0 = createV02State();
    const s1 = reduceV02(s0, { type: 'stray' });
    expect(s1.stray).not.toBeNull();
    expect(s1.stray!.irAddr).toBe(STRAY_ADDR);
    expect(s1.machine).toBe(s0.machine);
    expect(s1.attempts).toEqual([]);
    expect(gradeV02(s1).passed).toBe(gradeV02(s0).passed);
    expect(reduceV02(s1, { type: 'toggleText' }).stray).toBeNull();
  });

  it('V03 tells what each mask bit does, and a changed choice has to be tried again', () => {
    for (const op of ['AND', 'OR', 'XOR'] as const)
      for (const bit of [0, 1])
        for (const x of [0, 1]) {
          const out = runChoice({ op, mask: bit, rot: 0 }, x) & 1;
          const effect = maskEffect(op, bit);
          expect(out, `${x} ${op} ${bit}`).toBe({ keep: x, clear: 0, set: 1, flip: 1 - x }[effect]);
        }
    let s = reduceV03(createV03State(), { type: 'op', op: 'AND' });
    s = reduceV03(s, { type: 'mask', value: 0x0e });
    s = reduceV03(s, { type: 'sweep' });
    expect(isSwept(s, 0)).toBe(true);
    expect(sweepMap(0, s.choices[0]).filter(Boolean)).toHaveLength(128);
    s = reduceV03(s, { type: 'probe', x: 0x1a5 });
    expect(inputOf(s)).toBe(0xa5);
    s = reduceV03(s, { type: 'toggleBit', bit: 0 });
    expect(isSwept(s, 0)).toBe(false);
    expect(sweepMap(0, s.choices[0]).every(Boolean)).toBe(true);
    // a right answer comes back from the draft as already tried
    expect(isSwept(createV03State(serializeV03(s)), 0)).toBe(true);
    expect(BIT_PUZZLES).toHaveLength(6);
  });

  it('V04 wheels write into the listing and leave addresses and comments alone', () => {
    const s0 = createV04State();
    const blanks = slotsOf(s0).filter((k) => k.code?.includes('?'));
    expect(blanks.map((b) => b.addr)).toEqual([0x84, 0x86, 0x8a, 0x90, 0x92]);
    let s = s0;
    for (const [i, word] of ['23FF', '9423', '5443', '8605', 'B698'].entries())
      for (let place = 0; place < 4; place += 1) s = reduceV04(s, { type: 'poke', addr: blanks[i].addr, place, value: parseInt(word[place], 16) });
    expect(s.source.replace(/\s+/g, ' ')).toBe(fillBlanks(V04_STARTER, 5).replace(/\s+/g, ' '));
    expect(gradeV04(s).passed).toBe(true);

    // −59 against 114 crosses the seam; −126 against −108 does not
    const over = rollOf(reduceV04(reduceV04(s, { type: 'selectInputs', index: OVERFLOW_INPUT }), { type: 'run' }))!;
    expect(over).toMatchObject({ from: -59, by: -114, plain: -173, landed: 83, overflow: true });
    const plain = rollOf(reduceV04(reduceV04(s, { type: 'selectInputs', index: 1 }), { type: 'run' }))!;
    expect(plain).toMatchObject({ plain: -18, landed: -18, overflow: false });

    s = reduceV04(s, { type: 'free', x: 0x7f, y: 0x01 });
    expect(s.inputCase).toBe(FREE_INPUT);
    expect(createV04State(serializeV04(s))).toMatchObject({ inputCase: FREE_INPUT, free: { x: 0x7f, y: 1 } });
    const relic = V04.relic!([undefined, undefined, undefined, s])!;
    expect(fits('V01', relic.kind, relic.data)).toBe(true);
    expect(relic.data).toMatchObject({ cell: 0xa2, value: 0x7f });
    expect(V04.relic!([undefined, undefined, undefined, s0])).toBeNull();
  });
});

describe('programs built from cards', () => {
  it.each(Object.keys(CARDS))('%s is solved by its cards, and taking them back restores the starter', (id) => {
    const s = withCards(id);
    expect(gradeRisc(s).passed).toBe(true);
    const own = rackRows(id, s.source, s.assembled.lineToAddr).filter((r) => r.own);
    expect(own.map((r) => r.text)).toEqual(CARDS[id].flatMap((i) => RISC_PLAY[id].cards[i].code));
    // the same card cannot be put twice
    expect(reduceRisc(s, { type: 'putCard', card: CARDS[id][0] })).toBe(s);
    const back = CARDS[id].reduce((x, card) => reduceRisc(x, { type: 'takeCard', card }), s);
    expect(back.source).toBe(getRiscLevel(id).starterSource);
    expect(RISC_PLAY[id].cards.every((c) => placedAt(id, back.source, c) === null)).toBe(true);
    // the player's question has one true option once the program has finished
    expect(askAnswer(run(s))).toBeGreaterThanOrEqual(0);
    expect(askAnswer(s)).toBe(-1);
    expect(serializeRiscDraft(reduceRisc(s, { type: 'cursor', line: 2 }))).toEqual(serializeRiscDraft(s));
  });

  it('breaks where the lifted plate was needed, and mends when it goes back', () => {
    const broken = (id: string) => run(reduceRisc(withCards(id), { type: 'omit' }));
    const r04 = broken('R04');
    // the return address was covered, so RET takes another word for it
    expect(r04.machine!.fault).toMatchObject({ code: 'INVALID_PC' });
    expect(broken('R05').machine!.fault).toMatchObject({ code: 'STACK_OVERFLOW' });
    for (const id of Object.keys(CARDS)) {
      const off = reduceRisc(withCards(id), { type: 'omit' });
      expect(isOmitted(off.source, RISC_PLAY[id].omit.code), id).toBe(true);
      expect(gradeRisc(off).passed, id).toBe(false);
      expect(gradeRisc(reduceRisc(off, { type: 'omit' })).passed, id).toBe(true);
    }
  });

  it('answers the question only once the program gives the right result for the numbers chosen', () => {
    const told = (s: RiscState, index = 0) => {
      const { ask } = RISC_PLAY[s.levelId];
      return ask.options[askAnswer(run(reduceRisc(s, { type: 'selectInputs', index })))] ?? null;
    };
    const edited = (s: RiscState, from: string, to: string) => reduceRisc(s, { type: 'edit', source: s.source.replaceAll(from, to) });
    for (const id of Object.keys(CARDS)) {
      const starter = createRiscState(id);
      expect(askAnswer(starter), id).toBe(-1);
      expect(runCorrect(starter), id).toBeNull();
      for (const [i, tc] of publicCases(getRiscLevel(id)).entries()) {
        const done = run(reduceRisc(starter, { type: 'selectInputs', index: i }));
        // fact(0) is the one input whose starter already prints the right number
        const right = id === 'R05' && tc.inputs?.[0] === 0;
        expect(runCorrect(done), `${id} ${tc.id}`).toBe(right);
        expect(askAnswer(done) >= 0, `${id} ${tc.id}`).toBe(right);
        expect(told(withCards(id), i), `${id} ${tc.id}`).not.toBeNull();
      }
      const broken = run(reduceRisc(withCards(id), { type: 'omit' }));
      expect(runCorrect(broken), id).toBe(false);
      expect(askAnswer(broken), id).toBe(-1);
    }

    expect([0, 1].map((i) => told(withCards('R02'), i))).toEqual(['不会', '会']);
    // the same comparison with its two registers the other way round
    const turned = edited(edited(withCards('R02'), 'CMP R0, R2', 'CMP R2, R0'), 'JGE skip', 'JL skip');
    expect(gradeRisc(turned).passed).toBe(true);
    expect([0, 1].map((i) => told(turned, i))).toEqual(['不会', '会']);
    expect(comparesOf(bootMachine(turned)!, 0, 2)[0]).toMatchObject({ a: 120, b: -10, swapped: true });

    expect(told(withCards('R03'))).toBe('最后一个数的后面');
    // counting with R7 leaves R1 where the starter put it, and the sum is still right
    const parked = edited(createRiscState('R03'), '  JMP sum_done\n', '  MOVI R4, 0\n  CMP R2, R4\n  JZ sum_done\n  LDR R5, [R7 + 0x601]\n  ADD R0, R0, R5\n  ADD R7, R7, R3\n  SUB R2, R2, R3\n  JMP sum_loop\n');
    expect(gradeRisc(parked).passed).toBe(true);
    expect(told(parked)).toBe('没动过');

    // fact(5) stands six deep; fact(0) once, and neither n nor 2n is 1
    expect([0, 1].map((i) => told(withCards('R05'), i))).toEqual(['n + 1 层', 'n + 1 层']);
    // stopping at 1 instead of 0 is right too, and saves one level
    const early = edited(edited(withCards('R05'), 'CMP R1, R2', 'CMP R2, R1'), 'JGE fact_rec', 'JL fact_rec');
    expect(gradeRisc(early).passed).toBe(true);
    expect(told(early)).toBe('n 层');
  });

  it('R02: lifting the jump out shows on the first set of numbers', () => {
    const off = run(reduceRisc(withCards('R02'), { type: 'omit' }));
    const { inputs } = publicCases(getRiscLevel('R02'))[0];
    const values = inputs!.slice(1).map(toI16);
    expect(off.machine!.outNum.map(toI16)).toEqual([values.at(-1)]);
    expect(Math.max(...values)).not.toBe(values.at(-1));
  });

  it('draws every lane of a shift from where the engine takes the bit', () => {
    for (const name of ['SHL', 'SHR', 'SAR', 'ROR'] as const)
      for (const by of [1, 4, 7]) {
        const m = createMachine(assemble(`MOVI R1, 0xA35\nSHL R1, R1, 4\n${name} R0, R1, ${by}\nHLT`), {});
        const op = lastBitOp(m, 3)!;
        expect(op).toMatchObject({ name, by, b: null });
        const out = lanesOf(op).reduce((n, l) => n | (l.from === null ? 0 : ((op.a >> l.from) & 1) << l.to), 0);
        expect(out, `${name} ${by}`).toBe(op.out);
      }
  });

  it('stacks one frame per call: argument, return address, saved FP', () => {
    const s = withCards('R05');
    const m = bootMachine(s)!;
    let tallest = stackSlabs(m);
    while (!m.halted) {
      stepInstruction(m);
      const now = stackSlabs(m);
      expect(now).toHaveLength(MEM_MAP.STACK_INIT_SP - m.sp);
      if (now.length > tallest.length) tallest = now;
    }
    const rets = tallest.filter((x) => x.role === 'ret');
    expect(rets.map((x) => x.frame)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(tallest.filter((x) => x.role === 'arg').map((x) => toI16(x.value))).toEqual([5, 4, 3, 2, 1, 0]);
    // only the first call comes from main; the rest return to the same place inside fact
    expect(new Set(rets.slice(1).map((x) => x.value)).size).toBe(1);
  });
});

describe('one drawing, three machines', () => {
  const drawn = withCards('R06');
  const own = ownDrawing(drawn);

  it('takes the picture from memory after a real run, or shows the marked example', () => {
    expect(own).toMatchObject({ mine: true, lit: 32 });
    expect(own.pixels).toEqual(Array.from(run(drawn).machine!.framebuffer));
    expect(ownDrawing(undefined)).toMatchObject({ mine: false, lit: 32 });
    expect(ownDrawing(createRiscState('R06')).mine).toBe(false);
  });

  it('R07 runs the same program through the pipeline without touching the question', () => {
    const s0 = createR07State();
    const s = reduceR07(s0, { type: 'load', own: own.program });
    const traced = ownRun(own.program)!;
    expect(beltSchedule(s).rows).toHaveLength(run(drawn).machine!.instructionCount);
    expect(traced.stores).toHaveLength(32);
    const fast = beltSchedule(reduceR07(s, { type: 'forwarding', on: true }));
    expect(fast.totalCycles).toBeLessThan(beltSchedule(s).totalCycles);
    expect(fast.totalCycles).toBe(fast.instructions + 4 + fast.stallCycles);
    expect(r07Schedule(s).totalCycles).toBe(r07Schedule(s0).totalCycles);
    expect(gradeR07(s)).toEqual(gradeR07(s0));
    expect(serializeR07(s)).toEqual(serializeR07(s0));
    // touching a tray puts the question back on the belt; a program that cannot run is not loaded
    expect(reduceR07(s, { type: 'move', from: 3, to: 5 }).own).toBeNull();
    expect(reduceR07(s0, { type: 'load', own: { source: 'JMP nowhere', inputs: [] } }).own).toBeNull();
  });

  it('R07 trays, waits and wires agree with the schedule', () => {
    const sched = r07Schedule(createR07State());
    expect(beltPlace(sched.rows, 0, 0)).toBe(0);
    expect(beltPlace(sched.rows, 5, 3)).toBe(sched.rows.filter((r, i) => i < 5 && r.fetch > 3).length);
    let waits = 0;
    for (let c = 1; c <= sched.totalCycles; c += 1) {
      if (waitingFor(sched.rows, c)) waits += 1;
      expect(forwardsAt(sched.rows, c)).toEqual([]);
    }
    expect(waits).toBe(sched.stallCycles);
    const wired = r07Schedule({ ...createR07State(), forwarding: true });
    const sent = Array.from({ length: wired.totalCycles }, (_, c) => forwardsAt(wired.rows, c + 1)).flat();
    expect(sent).toHaveLength(wired.rows.flatMap((r) => r.hazards.filter((h) => h.via !== 'regfile')).length);
    expect(sent.every((f) => f.from >= 3 && f.from <= 4)).toBe(true);
    expect(chartWindow(sched.rows, 20, 10)).toEqual({ row: 0, cycle: 1 });
    expect(trayText('LDR R1, [R6 + 0]')).toEqual(['LDR R1', '[R6+0]']);
    expect(trayText('JGE draw_done')).toEqual(['JGE', 'draw_done']);
    expect(trayText('HLT')).toEqual(['HLT', '']);
  });

  it('R08 reads the same 256 lamps in both orders; only the order changes the hit rate', () => {
    const s = reduceR08(createR08State({ order: 'row', config: 3 }), { type: 'load', own: own.pixels });
    const words = (order: 'row' | 'col') => accessesOf({ ...s, order }).map((a) => a.addr);
    expect(words('row')).toEqual(Array.from({ length: 256 }, (_, i) => MEM_MAP.FB_START + i));
    expect([...words('col')].sort((a, b) => a - b)).toEqual(words('row'));
    expect(replayOf(s).hitRate).toBe(0.875);
    expect(replayOf({ ...s, order: 'col' }).hitRate).toBe(0);
    expect(gradeR08(s)).toEqual(gradeR08(createR08State({ order: 'row', config: 3 })));
    expect(serializeR08(s)).toEqual({ order: 'row', config: 3 });
    // the engine reports the writes of the drawing itself too
    expect(traceAccessesIn(drawn.assembled, MEM_MAP.FB_START, MEM_MAP.FB_END, { inputs: own.program.inputs }).accesses.map((a) => a.kind)).toEqual(new Array(32).fill('write'));
  });

  it('R08 keeps the hit rate back until every read is done', () => {
    let s = createR08State({ order: 'row', config: 3 });
    expect(rateText(s)).toBe('还没读');
    s = reduceR08(s, { type: 'cursor', n: 63 });
    expect(rateText(s)).toBe('55 / 63');
    s = reduceR08(s, { type: 'step' });
    expect([rateText(s), rateText({ ...s, order: 'col' })]).toEqual(['87.5%', '0%']);
    // a changed cache has to be walked again; the player's own picture has 256 reads, not 64
    expect(rateText(reduceR08(s, { type: 'config', index: 2 }))).toBe('还没读');
    const mine = reduceR08(reduceR08(s, { type: 'load', own: own.pixels }), { type: 'cursor', n: 64 });
    expect(rateText(mine)).toBe('56 / 64');
    expect(rateText(reduceR08(mine, { type: 'cursor', n: 256 }))).toBe('87.5%');
  });

  it('R08 scores a guess against the next real read', () => {
    let s = createR08State({ order: 'row', config: 3 });
    s = reduceR08(s, { type: 'guess', hit: true });
    expect(s).toMatchObject({ cursor: 1, guess: { said: true, right: false }, score: [0, 1] });
    s = reduceR08(s, { type: 'guess', hit: true });
    expect(s).toMatchObject({ cursor: 2, guess: { right: true }, score: [1, 2] });
    expect(reduceR08(s, { type: 'step' }).guess).toBeNull();
  });

  it('R08 trays show exactly the blocks the cache holds, and the one just thrown out', () => {
    for (const [config, c] of R08_CONFIGS.entries())
      for (const order of ['row', 'col'] as const)
        for (const cursor of [0, 1, 9, 17, 40, 64]) {
          const { events, finalTags } = replayOf(createR08State({ order, config }), cursor);
          const held = heldBlocks(events, c);
          const inside = held.filter((h) => !h.leaving);
          expect(inside).toHaveLength(finalTags.filter((t) => t !== null).length);
          for (const h of inside) expect(h.start).toBe((finalTags[h.line]! * c.lines + h.line) * c.blockWords);
          expect(held.filter((h) => h.leaving)).toHaveLength(events.at(-1)?.evictedTag != null ? 1 : 0);
        }
    for (const c of R08_CONFIGS) {
      const cells = Array.from({ length: c.lines }, (_, i) => lineCell(i, c)).flatMap((k) => Array.from({ length: c.blockWords }, (_, w) => k.row * PLATE_COLS + k.col + w));
      expect([...cells].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    }
    expect(simulateCache([], R08_CONFIGS[0]).hitRate).toBe(0);
  });

  it('hands on keepsakes that hold what the player really made', () => {
    const drawing = drawingRelic([drawn, undefined, undefined])!;
    expect(fits('R06', drawing.kind, drawing.data)).toBe(true);
    expect(drawing.data.pixels).toEqual(own.pixels);
    expect(drawingRelic([undefined, undefined, undefined])).toBeNull();
    const array = arrayRelic([undefined, undefined, withCards('R03')])!;
    expect(fits('R01', array.kind, array.data)).toBe(true);
    expect(array.data.source.split('\n')[0]).toBe('LDR R5, [R1 + 0]');
    expect(array.data.values.reduce((a, b) => a + b, 0)).toBe(array.data.result);
    const tower = towerRelic([undefined, withCards('R05')])!;
    expect(fits('R04', tower.kind, tower.data)).toBe(true);
    expect(tower.data).toMatchObject({ n: 5, depth: 6, result: 120 });
    expect(towerRelic([undefined, reduceRisc(withCards('R05'), { type: 'omit' })])).toBeNull();
    for (const r of [drawing, array, tower]) expect(r.caption).not.toContain('·');
  });
});
