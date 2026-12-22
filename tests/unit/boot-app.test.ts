import { describe, expect, it } from 'vitest';
import { applyActions } from '../../src/platform/level/runLevel.ts';
import { assemble } from '../../src/worlds/cpu/engine/assembler.ts';
import { createMachine, runMachine } from '../../src/worlds/cpu/engine/machine.ts';
import { ADDRESS_CHOICES, runBoot } from '../../src/worlds/os/engine/boot.ts';
import { isRom, mostFrom, RIGHT, SECTORS, start, whatWentWrong } from '../../src/apps/boot/engine/load.ts';
import { DAYS, FIRST, lastRound, LIMIT_BEATS, PRESSES, rightSum, runPlan, SLICES, TEXT, USED, WAYS, type Plan } from '../../src/apps/boot/engine/plan.ts';
import { BEATS_EACH, BLOCK, BLOCK_WORDS, laneOf, SUM_TO } from '../../src/apps/boot/engine/race.ts';
import { answers, BY_SYSTEM, JOBS, lastSum, SWAP_REGS, SWAP_SOURCE, takeTurns } from '../../src/apps/boot/engine/swap.ts';
import { BUS, DISK_TARGET, DOING, EVERY_REGISTER, PC, runSystem, type Saved, type SystemRun } from '../../src/apps/boot/engine/system.ts';
import boot from '../../src/apps/boot/index.tsx';
import { culprit, enter, findings, outcome, reduce, restore, serialize, verdict, type BootAction, type BootState } from '../../src/apps/boot/model.ts';
import { PER_ROUND, trace } from '../../src/apps/boot/trace.ts';

const play = (...actions: BootAction[]) => actions.reduce(reduce, restore());
const T: BootAction = { type: 'tick' };
const without = (r: Saved) => SWAP_REGS.filter((x) => x !== r);
/** Registers a program holds when it stops, read from the last picture taken while it ran. */
const last = (run: SystemRun, job: number) => run.frames.filter((f) => f.doing === job).at(-1)!.regs;

describe('boot: the system on the course machine', () => {
  it('runs a program alone exactly as the course machine does, three beats an instruction', () => {
    JOBS.forEach((j, i) => {
      const m = createMachine(assemble(SWAP_SOURCE.split('.org')[i + 1].replace(/^ (\S+)/, '.org $1')));
      m.pc = m.regs[PC] = i ? 0x120 : 0x100;
      runMachine(m);
      const run = runSystem({ source: SWAP_SOURCE, jobs: [j], slice: Infinity, lists: [[]], limit: 2000, film: true });
      expect(run.end).toBe('done');
      expect(run.beats).toBe(m.cycle);
      expect(run.memory[0x600 + i]).toBe(m.memory[0x600 + i]);
      expect(Array.from(last(run, 0).slice(0, 8))).toEqual(Array.from(m.regs.slice(0, 8)));
    });
    expect(answers()).toEqual([55, 3 ** 9]);
  });

  it('gives the bus to one owner a beat, and never fetches while somebody else has it', () => {
    for (const run of [laneOf('dma').run, laneOf('poll').run, runPlan({ disk: 'dma', keys: 'irq', slice: 480, saves: USED }).run]) {
      for (let t = 1; t <= run.beats; t += 1) {
        expect([BUS.free, BUS.cpu, BUS.disk, BUS.keys]).toContain(run.bus[t]);
        if (run.waits[t]) expect(run.bus[t]).toBeGreaterThan(BUS.cpu);
      }
    }
  });
});

describe('boot: two programs, one processor', () => {
  it('leaves every register as if each had run alone, for every time slice', () => {
    const solo = JOBS.map((j) => last(runSystem({ source: SWAP_SOURCE, jobs: [j], slice: Infinity, lists: [[]], limit: 2000, film: true }), 0));
    for (let slice = 3; slice <= 240; slice += 3) {
      const { run, right } = takeTurns(SWAP_REGS, slice, 0);
      expect(right, `slice ${slice}`).toEqual([true, true]);
      expect(run.foreign, `slice ${slice}`).toBeNull();
      JOBS.forEach((_, j) => SWAP_REGS.forEach((r) => {
        if (r !== PC) expect(last(run, j)[r], `slice ${slice} ${j} R${r}`).toBe(solo[j][r]);
      }));
    }
  });

  it('goes wrong for every register that is used, and names the instruction', () => {
    for (const r of [PC, 1, 2, 3, 4] as const) {
      const s = takeTurns(without(r));
      expect(s.right.every(Boolean), `without ${r}`).toBe(false);
      expect(s.run.end, 'no error is ever reported').toBe('done');
      expect(s.run.foreign!.reg).toBe(r);
      expect(s.run.foreign!.got).not.toBe(s.run.foreign!.want);
      expect(culprit(s)!.text.length).toBeGreaterThan(10);
    }
    expect(culprit(takeTurns(without(1)))).toMatchObject({ job: 1, line: 'MUL R1, R1, R2' });
  });

  it('forgives a register nobody uses', () => {
    const s = takeTurns(without(5));
    expect(s.right).toEqual([true, true]);
    expect(s.run.foreign).toBeNull();
    expect(SWAP_SOURCE).not.toMatch(/R5/);
  });

  it('is the player’s turn when both programs are half way, each with values of its own', () => {
    const { run } = takeTurns(SWAP_REGS), c = run.changes[BY_SYSTEM];
    expect(c).toMatchObject({ from: 0, to: 1, cause: 'timer' });
    const now = run.frames.filter((f) => f.t <= c.t).at(-1)!.regs, then = run.frames.find((f) => f.t >= c.end && f.doing === 1)!.regs;
    for (const r of [1, 2, 3, 4]) expect(now[r]).not.toBe(then[r]);
  });
});

describe('boot: who moves the block', () => {
  const hand = laneOf('poll'), dma = laneOf('dma');
  it('leaves the same words in memory either way, and the same sum', () => {
    const words = (r: SystemRun) => Array.from(r.memory.slice(DISK_TARGET, DISK_TARGET + BLOCK_WORDS));
    expect(words(hand.run)).toEqual(BLOCK);
    expect(words(dma.run)).toEqual(BLOCK);
    expect([hand.sum, dma.sum]).toEqual([(SUM_TO * (SUM_TO + 1)) / 2, (SUM_TO * (SUM_TO + 1)) / 2]);
  });

  it('costs the processor what the beats say', () => {
    // nothing but the block before the sum begins
    const calc = Array.from(hand.run.at).findIndex((a, t) => t > 0 && a === hand.run.labels.calc);
    expect(hand.spent).toBe(calc - 1);
    expect(hand.waited).toBe(0);
    expect(dma.waited).toBe(Array.from(dma.run.waits).reduce((n, w) => n + w, 0));
    expect(dma.waited).toBeGreaterThan(0);
    expect(dma.spent).toBeLessThan(hand.spent / 8);
    expect(dma.total).toBeLessThan(hand.total);
    // eight instructions of three beats for a word, as the hint says
    expect(hand.run.words[5] - hand.run.words[4]).toBe(24);
    expect(8 * BEATS_EACH).toBe(24);
    expect([dma.carried, hand.carried]).toEqual([BLOCK_WORDS, 2 * BLOCK_WORDS]);
  });

  it('works on the sum while the controller moves words', () => {
    let both = 0;
    for (let t = 1; t < dma.landed; t += 1) if (dma.run.doing[t] === 0 && dma.run.at[t] >= dma.run.labels.calc && !dma.run.waits[t]) both += 1;
    expect(both).toBeGreaterThan(dma.landed / 2);
  });
});

describe('boot: starting the machine by hand', () => {
  it('agrees with the operating-system world for every haul', () => {
    for (const to of ADDRESS_CHOICES) for (let first = 0; first < 8; first += 1) for (let count = 1; count <= mostFrom(first); count += 1) {
      const r = start({ first, count, to });
      expect(r).toEqual(runBoot({ startSector: first, sectorCount: count, loadAddr: to, entry: to }));
      const good = to === RIGHT.to && first === RIGHT.first && count >= RIGHT.count;
      expect(r.ok, `${first}+${count}@${to}`).toBe(good);
      const text = whatWentWrong({ first, count, to }, r);
      expect(text === null).toBe(good);
    }
    expect(SECTORS.filter((s) => s.kind === 'kernel')).toHaveLength(RIGHT.count);
  });

  it('calls the boot record what it is: not the kernel, but not "no program" either', () => {
    const say = (first: number) => whatWentWrong({ first, count: 4, to: RIGHT.to }, start({ first, count: 4, to: RIGHT.to }))!;
    expect(SECTORS[0].kind).toBe('boot');
    expect(say(0)).toContain('「引导记录」，不是内核的开头');
    expect(say(1)).toContain('不是程序');
    expect(say(3)).toContain('不是内核的开头');
    // one block too many does no harm, one too few does: what the lesson of the act says
    expect([4, 5, 6].map((count) => start({ ...RIGHT, count }).ok)).toEqual([true, true, true]);
    expect(start({ ...RIGHT, count: 3 }).ok).toBe(false);
  });

  it('is played with the reducer: dial, tower, lever, jump', () => {
    const ready = play({ type: 'power' }, T, { type: 'spin', sector: 2 }, { type: 'aim', to: 0x100 });
    const pull = (s: BootState, n: number) => Array.from({ length: n }).reduce<BootState>((x) => reduce(reduce(x, { type: 'pull' }), T), s);
    const good = reduce(reduce(pull(ready, 4), { type: 'jump' }), T);
    expect(good.boot!.output).toBe('OS OK');
    expect(verdict(good, 'play')).toMatchObject({ passed: true });
    const short = reduce(reduce(pull(ready, 3), { type: 'jump' }), T);
    expect(short.boot).toMatchObject({ ok: false, stage: 'kernel', output: 'O' });
    expect(verdict(short, 'play')).toBeNull();
    // the power button empties memory, and the head goes back to where it began
    const again = reduce(reduce(short, { type: 'power' }), T);
    expect(again).toMatchObject({ moved: 0, boot: null, sector: 2, to: 0x100 });
    // a chip that cannot be written stops the machine at once
    expect(pull(reduce(ready, { type: 'aim', to: 0 }), 1).boot).toMatchObject({ ok: false, stage: 'copy' });
    expect(isRom(0)).toBe(true);
    // nothing moves while something else is moving
    expect(reduce(reduce(ready, { type: 'pull' }), { type: 'pull' }).n).toBe(ready.n + 1);
  });
});

describe('boot: a plan of one’s own', () => {
  const ok = (p: Plan) => Object.values(runPlan(p).checks).every(Boolean);
  const quick: Plan = { disk: 'dma', keys: 'irq', slice: 480, saves: USED }, frugal: Plan = { disk: 'dma', keys: 'poll', slice: 144, saves: USED };
  it('has more than one good answer', () => {
    expect(ok(quick)).toBe(true);
    expect(ok(frugal)).toBe(true);
    for (const p of [quick, frugal]) expect(verdict({ ...restore(), plan: p }, 'build')).toMatchObject({ passed: true });
    let sum = 0;
    for (let i = 0; i < DAYS; i += 1) sum += FIRST + i;
    expect(rightSum()).toBe(sum & 0xffff);
    expect(runPlan(quick).text).toBe(`${TEXT}\n`);
    expect(PRESSES).toHaveLength(TEXT.length + 1);
  });

  it('refuses every plan that pushes one thing to the end', () => {
    for (const p of [quick, frugal]) {
      for (const slice of [SLICES[0], SLICES.at(-1)!]) expect(ok({ ...p, slice }), `slice ${slice}`).toBe(false);
      expect(ok({ ...p, saves: [] })).toBe(false);
    }
    for (const saves of [USED, EVERY_REGISTER]) for (const slice of SLICES) for (const w of WAYS) expect(ok({ disk: w, keys: w, slice, saves }), `${w} ${slice}`).toBe(false);
  });

  it('lets a system keep every register, for a price and with less choice of time slice', () => {
    for (const p of [quick, frugal]) {
      const all = { ...p, saves: EVERY_REGISTER };
      expect(ok(all)).toBe(true);
      expect(runPlan(all).beats).toBeGreaterThan(runPlan(p).beats);
      const slices = (saves: Plan['saves']) => SLICES.filter((slice) => ok({ ...p, slice, saves }));
      expect(slices(EVERY_REGISTER).length).toBeLessThan(slices(USED).length);
    }
  });

  it('bears out what the third act teaches about keys: an interrupt leaves far more room for the time slice, asking works too', () => {
    const room = (keys: Plan['keys']) => Array.from({ length: 120 }, (_, i) => 24 + i * 12).filter((slice) => ok({ disk: 'dma', keys, slice, saves: EVERY_REGISTER })).length;
    expect(room('poll')).toBeGreaterThan(0);
    expect(room('irq')).toBeGreaterThan(3 * room('poll'));
    expect(room('dma')).toBe(0);
  });

  it('is shown with every register kept, as the lesson of the act asks for', () => {
    const s0 = boot.createInitialState(), s = applyActions(boot, s0, boot.autoSolve(s0, 'build'));
    expect(s.plan).toEqual({ disk: 'dma', keys: 'irq', slice: 480, saves: EVERY_REGISTER });
    expect(boot.autoSolve(s0, 'build').at(-1)!.caption).toContain(runPlan(s.plan).beats.toLocaleString('en-US'));
  });

  it('computes something wrong as soon as a register in use is left out', () => {
    for (const p of [quick, frugal]) for (const r of USED) {
      const run = runPlan({ ...p, saves: USED.filter((x) => x !== r) });
      expect(run.checks.sum, `without ${r}`).toBe(false);
      expect(run.run.foreign!.reg).toBe(r);
      expect(verdict({ ...restore(), plan: run.plan }, 'build')).toMatchObject({ passed: false, summary: expect.stringContaining(r === PC ? 'PC' : `R${r}`) });
    }
  });

  it('says what is wrong, and why', () => {
    const why = (p: Partial<Plan>) => findings(runPlan({ ...quick, ...p })).filter((c) => !c.passed).map((c) => c.id);
    expect(why({ keys: 'dma' })).toEqual(['keys', 'beats']);
    expect(why({ slice: 1440 })).toEqual(['keys']);
    expect(why({ slice: 48 })).toEqual(['beats']);
    expect(why({ saves: EVERY_REGISTER, slice: 192 })).toEqual(['beats']);
    expect(findings(runPlan({ ...quick, keys: 'dma' })).find((c) => c.id === 'keys')!.why).toContain('最后 4 个键');
    expect(LIMIT_BEATS).toBeGreaterThan(runPlan(quick).beats);
  });

  it('counts every beat of a run once', () => {
    const { run, overhead, routine, asking } = runPlan(quick);
    const own = Array.from(run.doing).filter((d, t) => t > 0 && d < DOING.save).length, idle = Array.from(run.doing).filter((d, t) => t > 0 && d === DOING.idle).length;
    expect(overhead + routine + own + idle).toBe(run.beats);
    expect(asking).toBeLessThan(own);
  });
});

describe('boot: the app around it', () => {
  it('solves every act by its own script', async () => {
    for (const { id } of boot.acts) {
      const s0 = enter(boot.createInitialState(), id);
      const s = applyActions(boot, s0, boot.autoSolve(s0, id));
      expect(s.busy, id).toBeNull();
      expect(await boot.verdict(s, id), id).toMatchObject({ passed: true });
    }
  });

  it('keeps the work and survives a damaged draft', () => {
    for (const { id } of boot.acts) {
      const s0 = boot.createInitialState(), s = applyActions(boot, s0, boot.autoSolve(s0, id));
      const back = restore(JSON.parse(JSON.stringify(serialize(s))));
      expect(serialize(back)).toEqual(serialize(s));
      if (id !== 'build') expect(verdict(back, id)).toMatchObject({ passed: true });
    }
    for (const bad of [null, 3, { v: 2 }, { v: 1, sector: 99, to: 5, moved: 'x', guess: [], plan: { disk: 'x', slice: 7, saves: [1, 1, 'R'] }, tried: [77] }]) expect(() => boot.view(restore(bad), 'play')).not.toThrow();
    expect(enter(play({ type: 'power' }), 'inspect')).toMatchObject({ busy: null, on: false });
  });

  it('hands one real addition down', () => {
    const s0 = boot.createInitialState();
    for (const s of [s0, applyActions(boot, s0, boot.autoSolve(s0, 'play')), play({ type: 'power' }, T, { type: 'spin', sector: 5 }, { type: 'aim', to: 0x180 }, { type: 'pull' }, T, { type: 'pull' }, T)]) {
      const t = trace(s)!;
      expect(t.terms[0].value * t.terms[1].value + t.terms[2].value * t.terms[3].value).toBe(t.add.sum);
      expect(t.add.a + t.add.b).toBe(t.add.sum);
      expect(t.steps.at(-3)!.regs[7]).toBe(t.add.sum);
      if (s.moved) expect(t.add.sum).toBe(runBoot({ startSector: s.first, sectorCount: s.moved, loadAddr: s.to!, entry: s.to! }).copies.at(-1)!.addr);
      // only who moved something is told that he did
      expect(t.lead.startsWith(s.moved ? '你搬的' : '引导程序搬的')).toBe(true);
    }
    const all = runPlan({ disk: 'dma', keys: 'irq', slice: 480, saves: USED });
    expect(PER_ROUND * DAYS).toBe(720);
    expect(all.checks.sum).toBe(true);
  });

  it('takes the addition from the act the player is in', () => {
    const of = (s: BootState) => {
      const t = trace(s)!, [x1, w1, x2, w2] = t.terms.map((v) => v.value);
      expect(x1 * w1 + x2 * w2).toBe(t.add.sum);
      expect(t.steps.at(-3)!.regs[7]).toBe(t.add.sum);
      return t;
    };
    const s0 = restore(), done = (id: string) => applyActions(boot, enter(s0, id), boot.autoSolve(enter(s0, id), id));
    // the race: the address of the last word the processor carries itself
    const race = laneOf('poll').run, mover = of(enter(s0, 'inspect'));
    expect(mover.add.sum).toBe(DISK_TARGET + BLOCK_WORDS - 1);
    expect(race.memory[mover.add.sum]).toBe(BLOCK.at(-1));
    // by turns: what really stood in the registers, also when a register was left out
    const swap = enter({ ...done('inspect') }, 'inspect');
    expect(swap.probe).toBe('swap');
    for (const ran of ['none', ...SWAP_REGS] as const) {
      const s = { ...swap, ran }, r = takeTurns(ran === 'none' ? SWAP_REGS : without(ran)), t = of(s);
      expect(lastSum(r).total + lastSum(r).next).toBe(lastSum(r).sum);
      expect(t.add.sum).toBe(lastSum(r).sum);
      expect(t.add.sum).toBe(r.results[0]);
      expect(t.lead.includes('本来该是')).toBe(!r.right[0]);
    }
    // the plan: the last round of the long sum
    const build = of(done('build'));
    expect(build.add.sum).toBe(rightSum());
    expect(lastRound()).toEqual({ before: rightSum() - (FIRST + DAYS - 1), day: FIRST + DAYS - 1, after: rightSum() });
    expect(build.lead).toContain('也没有错');
    expect(of(enter(s0, 'build')).lead).not.toContain('也没有错');
  });

  it('says what is still missing when the register left out was one nobody uses', () => {
    let s = enter(restore(), 'inspect');
    for (const { action } of boot.autoSolve(s, 'inspect')) {
      s = reduce(s, action);
      if (action.type === 'guess' && action.patch.harm) break;
    }
    const leave = (x: BootState, reg: Saved) => reduce(reduce(reduce(x, { type: 'leave', reg }), { type: 'run' }), T);
    const idle = leave(s, 5);
    expect(idle.shown.swap).toBe(false);
    expect(outcome(idle)!.text).toContain('再漏存一个用到的试试');
    expect(outcome(leave(leave(s, 3), 5))!.text).not.toContain('再漏存');
  });
});
