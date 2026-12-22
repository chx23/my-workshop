import { describe, expect, it } from 'vitest';
import { fits } from '../../src/platform/relics.ts';
import { compileMiniC } from '../../src/worlds/compiler/engine/pipeline.ts';
import { buildC06TargetFramebuffer, getCompilerLevel } from '../../src/worlds/compiler/levels/compilerLevels.ts';
import { createCompilerState, reduceCompiler } from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { bracketed, crosscheck, working } from '../../src/worlds/compiler/levels/crosscheck.ts';
import { gapsOf, insertSnippet, insertWord, mainOf, removeWord, setParamMode } from '../../src/worlds/compiler/levels/galley.ts';
import { analyse, createGrammarState, currentSentence, findGap, findWitness, finishedGrammar, grammarDemo, gradeGrammar, partialTree, reduceGrammar, treeValue, turnWord } from '../../src/worlds/compiler/levels/grammarRuntime.ts';
import { pictureRelic, sorterRelic, syntaxTreeRelic } from '../../src/worlds/compiler/levels/relics.ts';
import { printedEitherWay, traceCalls } from '../../src/worlds/compiler/scenes/framePlan.ts';
import { HALF_BOARDS, MOLDS, layoutParseTree } from '../../src/worlds/compiler/scenes/grammarLayout.ts';
import { passport, reprint, tracePixels } from '../../src/worlds/compiler/scenes/pressPlan.ts';
import { traceSort } from '../../src/worlds/compiler/scenes/sortPlan.ts';
import { planTrack, rideTrack } from '../../src/worlds/compiler/scenes/trackPlan.ts';

const reference = (id: string) => getCompilerLevel(id).referenceSource;
const solved = (id: string) => createCompilerState(id, { source: reference(id) });
const main = (body: string) => `int main() {\n${body}\n}\n`;

describe('what the compiler rooms hand on', () => {
  it('takes every relic from the program the player wrote, and in the agreed shape', () => {
    const tree = syntaxTreeRelic(solved('C01'))!;
    const sorter = sorterRelic(solved('C03'))!;
    const picture = pictureRelic(solved('C06'))!;
    expect(fits('C01', tree.kind, tree.data)).toBe(true);
    expect(fits('C02', sorter.kind, sorter.data)).toBe(true);
    expect(fits('C04', picture.kind, picture.data)).toBe(true);
    expect(sorter.data).toEqual({ before: [9, 2, 7, 1, 5], after: [1, 2, 5, 7, 9] });
    expect((picture.data as { pixels: number[] }).pixels).toEqual([...buildC06TargetFramebuffer()]);
  });

  it('follows a change of the source instead of repeating the textbook answer', () => {
    const downward = createCompilerState('C03', { source: reference('C03').replace('arr[j] > key', 'arr[j] < key') });
    expect(sorterRelic(downward)?.data).toMatchObject({ after: [9, 7, 5, 2, 1] });
    const dot = createCompilerState('C06', { source: main('  pixel(3, 2, 9);\n  return 0;') });
    const drawn = pictureRelic(dot)!.data as { width: number; pixels: number[] };
    expect(drawn.pixels.flatMap((c, i) => (c ? [[i, c]] : []))).toEqual([[2 * drawn.width + 3, 9]]);
    expect(syntaxTreeRelic(undefined)).toBeNull();
  });
});

describe('editing by moving type', () => {
  it('puts a bracket pair into a line and takes it out again', () => {
    const source = main('  int r = a + b * c;');
    const line = (s: string) => compileMiniC(s).tokens.filter((t) => t.span.line === 2);
    const opened = insertWord(source, line(source), 3, '(');
    const closed = insertWord(opened, line(opened), 7, ')');
    expect(closed).toContain('int r = (a + b) * c;');
    expect(removeWord(removeWord(closed, line(closed), 7), line(opened), 3)).toBe(source);
  });

  it('lets a statement in at every gap that can still be reached, with the indent of its neighbours', () => {
    const source = main('  int i = 0;\n  while (i < 3) {\n    i = i + 1;\n  }\n  return 0;');
    const gaps = gapsOf(source, mainOf(compileMiniC(source).ast));
    expect(gaps.map((g) => g.id)).toEqual(['main/0', 'main/1', 'main/2', 'main/1.body/0', 'main/1.body/1']);
    for (const g of gaps) expect(compileMiniC(insertSnippet(source, g, 'out(1);')).ok).toBe(true);
    expect(insertSnippet(source, gaps[4], 'out(i);')).toContain('    i = i + 1;\n    out(i);\n  }');
  });

  it('switches a parameter between copy and key in the header and at the call, and back', () => {
    const source = getCompilerLevel('C04').starterSource;
    const keyed = setParamMode(source, compileMiniC(source).ast, 'swap', 0, true);
    expect(keyed).toContain('ref int x');
    expect(keyed).toContain('swap(&a');
    expect(setParamMode(keyed, compileMiniC(keyed).ast, 'swap', 0, false)).toBe(source);
  });

  it('drops a guess as soon as the program or its input changes', () => {
    const guessed = reduceCompiler(solved('C02'), { type: 'guess', value: 4 });
    expect(guessed.guess).toBe(4);
    expect(reduceCompiler(guessed, { type: 'selectInputs', index: 1 }).guess).toBeNull();
    expect(reduceCompiler(guessed, { type: 'edit', source: main('  return 0;') }).guess).toBeNull();
  });
});

describe('the track of a program', () => {
  const ride = (source: string, inputs: readonly number[]) => {
    const compiled = compileMiniC(source);
    const track = planTrack(compiled, source);
    return { track, trip: rideTrack(compiled, inputs, track) };
  };

  it('goes round once per division step, and steps aside when a condition fails', () => {
    // 48 % 18 = 12, 18 % 12 = 6, 12 % 6 = 0
    const { track, trip } = ride(reference('C02'), [48, 18]);
    expect(trip.laps).toBe(3);
    expect(trip.endless).toBe(false);
    expect(track.lanes.filter((l) => l.kind === 'back')).toHaveLength(1);
    const swapped = track.stops.find((s) => s.text.includes('a = -a'))!;
    expect(trip.visits.some((v) => v.stop === swapped.id)).toBe(false);
    expect(ride(reference('C02'), [-48, 18]).trip.visits.some((v) => v.stop === swapped.id)).toBe(true);
  });

  it('only ever drives along a lane that is drawn', () => {
    const { track, trip } = ride(reference('C02'), [-1071, 462]);
    const lanes = new Set(track.lanes.map((l) => `${l.from}>${l.to}`));
    for (let i = 1; i < trip.visits.length; i += 1) expect(lanes).toContain(`${trip.visits[i - 1].stop}>${trip.visits[i].stop}`);
  });

  it('says so when the loop has no way out', () => {
    const { trip } = ride(main('  int b = 1;\n  while (b != 0) {\n    b = 1;\n  }\n  return 0;'), []);
    expect(trip.endless).toBe(true);
    expect(trip.laps).toBeGreaterThan(20);
  });
});

describe('blocks that are really moved', () => {
  const inputs = [5, 9, 2, 7, 1, 5];

  it('keeps every block through the sort, and counts one move for each pair out of order', () => {
    const run = traceSort(compileMiniC(reference('C03')), inputs);
    const inversions = run.before.reduce((n, a, i) => n + run.before.slice(i + 1).filter((b) => b < a).length, 0);
    expect(run.moves).toBe(inversions);
    expect(run.after).toEqual([...run.before].sort((a, b) => a - b));
    const last = run.moments[run.moments.length - 1];
    expect(last.lost).toEqual([]);
    expect(last.cells.map((id) => run.blocks.find((b) => b.id === id)!.value)).toEqual(run.after);
    expect(new Set(last.cells).size).toBe(run.size);
  });

  it('loses a block for good when the lifted one is put down in the wrong cell', () => {
    const wrong = reference('C03').replace('arr[j + 1] = key;', 'arr[j] = key;');
    expect(wrong).not.toBe(reference('C03'));
    const run = traceSort(compileMiniC(wrong), inputs);
    expect(run.moments.some((m) => m.lost.length > 0)).toBe(true);
    expect(run.after).not.toEqual([...run.before].sort((a, b) => a - b));
  });
});

describe('copies, keys and frames', () => {
  const swap = (ref: boolean) => {
    const p = ref ? 'ref int' : 'int';
    const a = ref ? '&' : '';
    return `int swap(${p} x, ${p} y) {\n  int t = x;\n  x = y;\n  y = t;\n  return 0;\n}\n${main(`  int a = 3;\n  int b = 8;\n  swap(${a}a, ${a}b);\n  out(a);\n  out(b);\n  return 0;`)}`;
  };

  it('writes through a key into the frame of main, and leaves it alone when only a copy went in', () => {
    const run = (ref: boolean) => traceCalls(compileMiniC(swap(ref)), []);
    expect(run(true).outputs).toEqual([8, 3]);
    expect(run(false).outputs).toEqual([3, 8]);
    const through = run(true).moments.find((m) => m.through === 'x')!;
    expect(through.wrote).toBe(through.frames[0].cells.find((c) => c.name === 'a')!.addr);
    expect(run(false).moments.every((m) => m.through === null)).toBe(true);
    const bet = printedEitherWay(swap(false), compileMiniC(swap(false)), [])!;
    expect(bet.right).toBe('3 8');
    expect(bet.choices).toContain('8 3');
  });

  it('piles up one frame per call and takes them down again', () => {
    const fact = reference('C05');
    const run = traceCalls(compileMiniC(fact), [5]);
    expect(run.depth).toBe(5);
    expect(run.outputs).toEqual([120]);
    expect(run.moments[run.moments.length - 1].frames.length).toBeLessThanOrEqual(1);
    const bottomless = traceCalls(compileMiniC(fact.replace('fact(n - 1)', 'fact(n)')), [5]);
    expect(bottomless.endless).toBe(true);
    expect(bottomless.outputs).toEqual([]);
  });
});

describe('the press', () => {
  it('prints exactly what the program stores, and knows which instruction did it', () => {
    const compiled = compileMiniC(reference('C06'));
    const run = tracePixels(compiled);
    expect(run.pixels).toEqual([...buildC06TargetFramebuffer()]);
    expect(run.strokes.every((s) => compiled.assembled!.instructions.find((i) => i.addr === s.pc)?.formatted.startsWith('ST'))).toBe(true);
    const counts = passport(compiled, reference('C06'))!;
    expect(counts.instructions).toBe(compiled.assembled!.instructions.length);
    expect(counts.nodes).toBeGreaterThan(counts.lines);
  });

  it('sets the hand-made drawing again with one function, square for square', () => {
    const old = Array.from({ length: 256 }, (_, i) => (i * 7) % 5 === 0 ? 1 + (i % 15) : 0);
    const again = reprint(16, 16, old)!;
    expect(again.pixels).toEqual(old);
    expect(reprint(8, 8, old.slice(0, 64))!.pixels).toEqual(old.slice(0, 64));
    expect(reprint(40, 40, old)).toBeNull();
  });
});

describe('the grammar bench', () => {
  const start = createGrammarState();
  const on = (...ids: string[]) => ids.reduce((s, id) => reduceGrammar(s, { type: 'set', id, on: true }), start);
  const loose = on('E2', 'E3', 'E4', 'E5', 'T2', 'T3');

  it('grows two trees with two results from one sentence when the rules let both sides grow', () => {
    const text = findWitness(loose.enabled)!;
    const { trees } = analyse(loose.enabled, text);
    expect(trees.length).toBeGreaterThan(1);
    const [a, b] = trees.map(treeValue);
    expect(a).not.toBe(b);
    // the two stand side by side without sharing a square
    const [left, right] = trees.slice(0, 2).map((t, i) => layoutParseTree(t, analyse(loose.enabled, text).tokens.length, HALF_BOARDS[i]).nodes.map((n) => n.position[0]));
    expect(Math.max(...left)).toBeLessThan(Math.min(...right));
  });

  it('finds no such sentence for the grammar of the course, which passes', () => {
    const good = on('E2', 'E3', 'T2', 'T3');
    expect(findWitness(good.enabled)).toBeNull();
    expect(gradeGrammar(good).passed).toBe(true);
    expect(gradeGrammar(loose).passed).toBe(false);
  });

  it('holds the one tree of the course rules against the compiler of C01: 12 − 3 + 2 is 7 here and 11 there', () => {
    const good = on('E2', 'E3', 'T2', 'T3');
    const against = (text: string) => {
      const { trees, tokens } = analyse(good.enabled, text);
      expect(trees).toHaveLength(1);
      return crosscheck(trees[0], tokens)!;
    };
    const gap = findGap(good.enabled)!;
    expect(gap).toBe('y = x − y + z');
    const { mine, compiler, verdict } = against(gap);
    expect(verdict).toBe('order');
    expect([bracketed(mine.tree), mine.value]).toEqual(['x − (y + z)', 7]);
    expect([bracketed(compiler.tree), compiler.value]).toEqual(['(x − y) + z', 11]);
    // the sums written out arrive at the very number the machine printed
    expect(working(compiler.tree, true)).toEqual({ value: 11, steps: ['12 − 3 = 9', '9 + 2 = 11'] });
    expect(working(mine.tree, false)).toEqual({ value: 7, steps: ['3 + 2 = 5', '12 − 5 = 7'] });
    expect(against('z = x × y + z').verdict).toBe('agree');
    // only what the machine cannot hold sets these two apart, not the order of the sums
    expect(against('x = y − z ÷ x')).toMatchObject({ verdict: 'whole', compiler: { value: 3 } });
    expect(against('y = x × x × x × x × y').verdict).toBe('narrow');
  });

  it('shows both results on the way through the demonstration, and leaves the grading as it was', () => {
    const script = grammarDemo(createGrammarState());
    let s = createGrammarState();
    const duels = script.flatMap((a) => {
      s = reduceGrammar(s, a.action);
      return s.tab === 'machine' && s.bet ? [{ sentence: currentSentence(s), caption: a.caption! }] : [];
    });
    expect(duels.map((d) => d.sentence)).toEqual(['y = x − y + z']);
    expect(duels[0].caption).toMatch(/得 7.*得 11/);
    expect(s.tab).toBe('diagram');
    expect(gradeGrammar(s).passed).toBe(true);
    // looking at the other machine changes nothing that is handed in
    expect(gradeGrammar(reduceGrammar(s, { type: 'tab', tab: 'machine' }))).toEqual(gradeGrammar(s));
  });

  it('ends the chapter on a sentence that grows a tree, the player’s own if it does', () => {
    const fixed = grammarDemo(createGrammarState()).reduce((s, a) => reduceGrammar(s, a.action), createGrammarState());
    const refused = reduceGrammar(fixed, { type: 'selectCase', index: 4 });
    expect(analyse(refused.enabled, currentSentence(refused)).accepted).toBe(false);
    expect(currentSentence(finishedGrammar(refused))).toBe('z = x × y + z');
    const own = reduceGrammar(fixed, { type: 'custom', text: 'y = x ÷ z' });
    expect(finishedGrammar(own)).toBe(own);
  });

  it('shows how far the tree gets before the rules run out', () => {
    const outcome = analyse(start.enabled, 'y = x + z');
    expect(outcome.accepted).toBe(false);
    expect(partialTree(start.enabled, outcome)!.end).toBe(outcome.failAt);
  });

  it('forgets the bet when the rules change, and turns one word of a sentence at a time', () => {
    const bet = reduceGrammar(loose, { type: 'bet', on: 'same' });
    expect(bet.bet).toBe('same');
    expect(reduceGrammar(bet, { type: 'set', id: 'E4', on: false }).bet).toBeNull();
    const turned = turnWord(['y', '=', 'x', '+', 'z'], 3).split(' ');
    expect(turned.filter((w, i) => w !== ['y', '=', 'x', '+', 'z'][i])).toHaveLength(1);
  });

  it('lays the moulds on the desk without overlap', () => {
    for (const a of MOLDS) for (const b of MOLDS) if (a !== b && a.at[2] === b.at[2]) expect(Math.abs(a.at[0] - b.at[0])).toBeGreaterThan((a.w + b.w) / 2);
  });
});
