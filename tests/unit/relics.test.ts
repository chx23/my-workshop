import { describe, expect, it } from 'vitest';
import { chapters } from '../../src/platform/chapters.ts';
import { emptyJourney, readJourney } from '../../src/platform/journey.ts';
import { journeyChapters } from '../../src/platform/journeys.ts';
import { COURSE_RLE_IMAGE, rleEncode } from '../../src/worlds/bits/engine/compression.ts';
import { MINI_GPT_VOCAB, generateSequence } from '../../src/worlds/ai/engine/miniTransformer.ts';
import { instructionLabel } from '../../src/worlds/logic/engine/architectureSpec.ts';
import { assembleSource, createProgramState, reduceProgram } from '../../src/worlds/logic/levels/programRuntime.ts';
import { ADD_ONE_MACHINE, rightStar, runTm, tapeFromString, tapeToString } from '../../src/worlds/theory/engine/turing.ts';
import { assemble } from '../../src/worlds/cpu/engine/assembler.ts';
import { PALETTE_16 } from '../../src/worlds/cpu/engine/isa.ts';
import { PIXEL_COLORS, RELICS, carriedAs, carriedInto, fits, type TreeNode } from '../../src/platform/relics.ts';

const at = '2026-12-22T00:00:00.000Z';

describe('keepsakes', () => {
  it('names one shape and one honest sample for every chapter', () => {
    expect(Object.keys(RELICS).sort()).toEqual(chapters.filter((c) => c.story).map((c) => c.id).sort());
    for (const [id, r] of Object.entries(RELICS)) {
      expect(fits(id, r.kind, r.sample.data), id).toBe(true);
      expect(fits(id, r.kind, {}), id).toBe(false);
      expect(fits(id, r.kind, null), id).toBe(false);
      expect(r.sample.caption.length, id).toBeGreaterThan(3);
      expect(r.sample.caption, id).not.toContain('·');
    }
    expect(new Set(Object.values(RELICS).map((r) => r.kind)).size).toBe(25);
  });

  it('carries the player’s own thing into the next chapter, and a marked sample otherwise', () => {
    expect(carriedInto(journeyChapters[0].id, emptyJourney)).toBeNull();
    for (const c of journeyChapters.slice(1)) expect(carriedInto(c.id, emptyJourney), c.id).toMatchObject({ own: false });
    const mine = readJourney({ version: 1, relics: { D01: { kind: 'byte', data: { pattern: 7 }, caption: '00000111', at } } });
    const carried = carriedInto('D04', mine);
    expect(carried).toMatchObject({ own: true, from: 'D01', caption: '00000111' });
    expect(carriedAs(carried, 'byte')).toEqual({ pattern: 7 });
    expect(carriedAs(carried, 'image')).toBeNull();
    // a damaged or foreign keepsake never reaches a scene
    for (const data of [{ pattern: 999 }, 'x', null, { other: 1 }]) {
      const bad = readJourney({ version: 1, relics: { D01: { kind: 'byte', data, caption: 'x', at } } });
      expect(carriedInto('D04', bad)).toMatchObject({ own: false, data: RELICS.D01.sample.data });
    }
    expect(carriedInto('D04', readJourney({ version: 1, relics: { D01: { kind: 'byte', data: 188, caption: 'x', at } } }))).toMatchObject({ own: true, data: { pattern: 188 } });
    expect(carriedInto('S-BITS', emptyJourney)).toBeNull();
  });

  it('paints a drawing in the colours of the machine that drew it', () => {
    expect(PIXEL_COLORS).toEqual(PALETTE_16);
  });

  it('shows samples that are true', () => {
    const s = <K extends keyof typeof RELICS>(k: K): (typeof RELICS)[K]['sample']['data'] => RELICS[k].sample.data;
    const value = (t: TreeNode): number => (t.kids.length ? (t.op === '+' ? value(t.kids[0]) + value(t.kids[1]) : value(t.kids[0]) * value(t.kids[1])) : Number(t.op));
    expect(value(s('C01').tree)).toBe(2 + 3 * 4);
    expect((s('L04').a - s('L04').b) & 15).toBe(s('L04').out);
    expect(s('R01').values.reduce((a, b) => a + b, 0)).toBe(s('R01').result);
    expect([...s('C02').before].sort((a, b) => a - b)).toEqual(s('C02').after);
    expect(s('T04').message ** s('T04').e % s('T04').n).toBe(s('T04').locked);
    s('FS01').buckets.forEach((b, i) => b.forEach((k) => expect(k % s('FS01').buckets.length).toBe(i)));
    const w = s('N01').weights;
    const on = (x: number) => (x > 0 ? 1 : 0);
    for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const h = [on(w[0] * x + w[1] * y + w[2]), on(w[3] * x + w[4] * y + w[5])];
      expect(on(w[6] * h[0] + w[7] * h[1] + w[8])).toBe(x ^ y);
    }
    const { parents, path } = s('I01');
    path.slice(1).forEach((n, i) => expect(parents[n]).toBe(path[i]));
  });

  it('checks samples against the engines that would have made them', () => {
    const picture = RELICS.D04.sample.data;
    expect(picture.pixels).toEqual(COURSE_RLE_IMAGE);
    expect(picture.packedBits).toBe(Math.min(...[2, 3, 4, 5, 6].map((k) => rleEncode(COURSE_RLE_IMAGE, k).totalBits)));
    const cpu = RELICS.L10.sample.data;
    const source = cpu.program.map(instructionLabel).join('\n');
    expect(assembleSource(source)).toMatchObject({ ok: true, words: cpu.program });
    const ran = reduceProgram(reduceProgram(createProgramState(), { type: 'edit', source }), { type: 'run' });
    expect(ran.machine).toMatchObject({ outputs: cpu.outputs, stop: 'halt' });
    expect(assemble(RELICS.R01.sample.data.source).ok).toBe(true);
    const { words, added } = RELICS.N05.sample.data;
    const ids = words.map((w) => MINI_GPT_VOCAB.indexOf(w));
    expect(generateSequence(ids.slice(0, -added), added, { temperature: 0 }).tokens).toEqual(words);
    const tm = runTm(ADD_ONE_MACHINE, tapeFromString('*1011*'), rightStar('*1011*'));
    expect(RELICS.T01.sample.data).toEqual({ cells: tapeToString(tm.final.tape), head: tm.final.head - tm.final.tape.left });
  });
});
