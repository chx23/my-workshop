import { describe, expect, it } from 'vitest';
import { fits } from '../../src/platform/relics.ts';
import { COURSE_RLE_IMAGE, buildHuffman, makeLeaves, mergeTrees, rleCells, rleDecode, rleEncode, weightedPathLength } from '../../src/worlds/bits/engine/compression.ts';
import { RUN_LENGTH, STORAGE_LEVELS, averageAccessTime, humanScale, runAccesses } from '../../src/worlds/bits/engine/storage.ts';
import { pictureRelic } from '../../src/worlds/bits/levels/D06.level.tsx';
import { D04_SIZE_QUESTION, SPRITE_BITS, createD04State, developedRows, reduceD04, serializeD04 } from '../../src/worlds/bits/levels/D04.runtime.ts';
import { D05_PUZZLES, RLE_CHOICES, RLE_ROUND, bestRleBits, createD05State, optimalCost, packingBits, reduceD05, serializeD05 } from '../../src/worlds/bits/levels/D05.runtime.ts';
import { D06_CACHE, createD06State, gradeD06, reduceD06, serializeD06 } from '../../src/worlds/bits/levels/D06.runtime.ts';
import { forestFilms, packedFilm, rawFilm, sampleText, wasteOf } from '../../src/worlds/bits/scenes/darkroom/films.ts';
import { FLOOR, RULER, alongPath, floorAt, floorWidth, floorY, hangForest, momentAt, moved, queuePoint, rulerX, swapsBetween, tripDepth } from '../../src/worlds/bits/scenes/darkroom/geometry.ts';

const run = (percent: number) => runAccesses(percent, D06_CACHE.hitNs, D06_CACHE.missNs);

describe('one picture runs through the chapter', () => {
  it('the sprite that is printed is the picture that is packed', () => {
    expect(SPRITE_BITS).toEqual(COURSE_RLE_IMAGE);
  });

  it('the keepsake is the player’s own picture, packed with their own field width', () => {
    const acts = [undefined, { ...createD05State(), rleBits: 6 }, createD06State()];
    const relic = pictureRelic(acts)!;
    expect(fits('D04', relic.kind, relic.data)).toBe(true);
    expect(relic.data).toEqual({ size: 7, pixels: COURSE_RLE_IMAGE, rawBits: 49, packedBits: rleEncode(COURSE_RLE_IMAGE, 6).totalBits });
    // a picture full of changes gets longer, and the caption says so
    let noisy = createD06State();
    for (let i = 0; i < 49; i += 1) if ((i % 2 === 1) !== (noisy.pixels[i] === 1)) noisy = reduceD06(noisy, { type: 'paint', index: i });
    const worse = pictureRelic([undefined, undefined, reduceD06(noisy, { type: 'place', id: 'ram' })])!;
    expect((worse.data as { packedBits: number }).packedBits).toBe(49 * (1 + packingBits(createD05State())));
    expect(worse.caption).toContain('反而');
    expect(worse.caption).toContain('主存');
    expect(fits('D04', worse.kind, worse.data)).toBe(true);
    expect(pictureRelic([undefined, undefined, undefined])).toBeNull();
  });

  it('painting and moving the picture never changes the grade', () => {
    const before = createD06State();
    const after = reduceD06(reduceD06(before, { type: 'paint', index: 3 }), { type: 'place', id: 'hdd' });
    expect(gradeD06(after)).toEqual(gradeD06(before));
    expect(createD06State(serializeD06(after))).toMatchObject({ pixels: after.pixels, home: 'hdd' });
  });
});

describe('the printing machine', () => {
  it('stamps only when all four guesses are made, and takes the carried byte whole', () => {
    let s = reduceD04(createD04State(), { type: 'press' });
    expect(s.pressed).toBe(false);
    [1, 2, 2, 4].forEach((bytes, index) => (s = reduceD04(s, { type: 'setUtf8', index, bytes })));
    s = reduceD04(s, { type: 'press' });
    expect(s.pressed).toBe(true);
    expect(reduceD04(s, { type: 'loadByte', pattern: 0b10111100 }).asciiPattern).toBe(188);
    expect(reduceD04(s, { type: 'loadByte', pattern: 256 })).toBe(s);
    expect(createD04State(serializeD04(s)).pressed).toBe(true);
  });

  it('develops as many rows as the bytes can fill', () => {
    const { width, height, bitsPerPixel } = D04_SIZE_QUESTION;
    expect(developedRows((width * height * bitsPerPixel) / 8)).toBe(height);
    expect(developedRows(width * height)).toBe(height / 3);
    expect(developedRows(width * height * bitsPerPixel)).toBe(height);
    const blank = createD04State();
    expect(reduceD04(blank, { type: 'develop' })).toBe(blank);
    expect(reduceD04({ ...blank, size: '307 200' }, { type: 'develop' }).developed).toBe(307_200);
  });

  it('drafts from before these actions still open', () => {
    const { pressed: _p, developed: _d, ...old } = serializeD04(createD04State()) as Record<string, unknown>;
    expect(createD04State({ ...old, asciiPattern: 75 })).toMatchObject({ asciiPattern: 75, pressed: false, developed: null });
  });
});

describe('the sorting table', () => {
  it('winding needs a field width, and a new width unwinds the film', () => {
    let s = reduceD05(createD05State(), { type: 'selectRound', index: RLE_ROUND });
    expect(reduceD05(s, { type: 'wind' }).wound).toBe(false);
    s = reduceD05(reduceD05(s, { type: 'setRleBits', bits: 2 }), { type: 'wind' });
    expect(s).toMatchObject({ wound: true, tried: [2] });
    expect(createD05State(serializeD05(s))).toMatchObject({ wound: true, tried: [2] });
    expect(reduceD05(s, { type: 'setRleBits', bits: 3 })).toMatchObject({ wound: false, tried: [2] });
  });

  it('cells spell exactly the code, and the waste is counted by its cause', () => {
    for (const k of RLE_CHOICES) {
      const cells = rleCells(COURSE_RLE_IMAGE, k);
      expect(cells.length).toBe(rleEncode(COURSE_RLE_IMAGE, k).totalBits);
      expect(rleDecode(cells.map((c) => c.bit).join(''), k)).toEqual(COURSE_RLE_IMAGE);
    }
    expect(wasteOf(COURSE_RLE_IMAGE, 2).repeat).toBeGreaterThan(wasteOf(COURSE_RLE_IMAGE, 4).repeat);
    expect(wasteOf(COURSE_RLE_IMAGE, 6).idle).toBeGreaterThan(wasteOf(COURSE_RLE_IMAGE, 4).idle);
    expect(wasteOf(COURSE_RLE_IMAGE, 6).repeat).toBe(0);
    expect(rleEncode(COURSE_RLE_IMAGE, packingBits(createD05State())).totalBits).toBe(bestRleBits());
  });

  it('films are as long as what they carry, and a poor tree gives a longer one', () => {
    expect(rawFilm(COURSE_RLE_IMAGE, '').cells).toHaveLength(49);
    expect(packedFilm(COURSE_RLE_IMAGE, 4, '').cells).toHaveLength(30);
    for (const p of D05_PUZZLES) {
      const text = sampleText(p);
      const share = p.weights.reduce((n, w) => n + w.weight, 0) / [...text].length;
      const best = forestFilms(p, [buildHuffman(p.weights)], optimalCost(p))[1];
      expect(best.cells.length * share).toBe(optimalCost(p));
      expect(best.tone).toBe('good');
      const leaves = makeLeaves(p.weights);
      expect(forestFilms(p, leaves, optimalCost(p))[1].cells).toHaveLength(0);
      const chain = leaves.slice(1).reduce((t, l, i) => mergeTrees(t, l, 100 + i), leaves[0] as ReturnType<typeof mergeTrees> | (typeof leaves)[0]);
      const poor = forestFilms(p, [chain], optimalCost(p))[1];
      expect(poor.cells.length * share).toBe(weightedPathLength(chain));
      expect(poor.tone).toBe('bad');
    }
  });

  it('heavier groups hang lower and an arm leans to its heavier side', () => {
    const leaves = makeLeaves(D05_PUZZLES[0].weights);
    const y = hangForest(leaves).map((n) => n.y);
    expect([...y].sort((a, b) => a - b)).toEqual(y);
    const [root, left, right] = hangForest([mergeTrees(leaves[0], leaves[3], 9)]);
    expect(left).toMatchObject({ parent: root.id, bit: '0' });
    expect(right).toMatchObject({ parent: root.id, bit: '1' });
    expect(left.y).toBeLessThan(right.y);
    expect(left.x).toBeLessThan(right.x);
  });
});

describe('the storage building', () => {
  it('a hundred accesses add up to the formula at every hit rate', () => {
    for (let h = 0; h <= 100; h += 1) {
      const r = run(h);
      expect(r.accesses).toHaveLength(RUN_LENGTH);
      expect(r.hits).toBe(h);
      expect(r.averageNs).toBeCloseTo(averageAccessTime(h / 100, D06_CACHE.hitNs, D06_CACHE.missNs), 9);
      r.accesses.forEach((a, i) => i && expect(a.startNs).toBe(r.accesses[i - 1].startNs + r.accesses[i - 1].ns));
    }
  });

  it('playback walks through the same run, one request at a time', () => {
    const r = run(95);
    expect(momentAt(r, 0)).toEqual({ done: 0, progress: 0 });
    const fifth = r.accesses[5];
    expect(momentAt(r, fifth.startNs + fifth.ns / 2)).toEqual({ done: 5, progress: 0.5 });
    expect(momentAt(r, r.totalNs)).toEqual({ done: RUN_LENGTH, progress: 0 });
    expect([tripDepth(0), tripDepth(0.5), tripDepth(1)]).toEqual([0, 1, 0]);
  });

  it('sending remembers each measured rate once', () => {
    let s = createD06State();
    for (const value of [20, 90, 20]) s = reduceD06(reduceD06(s, { type: 'setHitRate', value }), { type: 'send' });
    expect(s.runs).toEqual([90, 20]);
    expect(reduceD06(s, { type: 'time' }).timed).toBe(true);
  });

  it('a floor carried past others arrives by neighbour swaps', () => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    for (let from = 0; from < 5; from += 1)
      for (let to = 0; to < 5; to += 1) {
        const s = [...order];
        for (const i of swapsBetween(from, to)) [s[i], s[i + 1]] = [s[i + 1], s[i]];
        expect(s).toEqual(moved(order, from, to));
      }
    for (let i = 0; i < FLOOR.count; i += 1) expect(floorAt(floorY(i))).toBe(i);
    expect(floorAt(99)).toBe(0);
    expect(floorAt(-99)).toBe(FLOOR.count - 1);
  });

  it('floors widen with capacity and waits are read on a human scale', () => {
    const [first, last] = [STORAGE_LEVELS[0].capacityBytes, STORAGE_LEVELS[STORAGE_LEVELS.length - 1].capacityBytes];
    const widths = STORAGE_LEVELS.map((l) => floorWidth(l.capacityBytes, first, last));
    expect(widths[0]).toBe(FLOOR.min);
    expect(widths[4]).toBeCloseTo(FLOOR.max);
    expect([...widths].sort((a, b) => a - b)).toEqual(widths);
    expect(humanScale(STORAGE_LEVELS[0].latencyNs)).toBe('1 秒');
    expect(humanScale(STORAGE_LEVELS[4].latencyNs)).toMatch(/天$/);
    // every mark of the ruler is ten times the one before
    expect(rulerX(10) - rulerX(1)).toBeCloseTo(RULER.length / RULER.decades);
    for (const l of STORAGE_LEVELS) expect(Math.abs(rulerX(l.latencyNs))).toBeLessThan(RULER.length / 2);
  });

  it('the waiting line never puts two requests in one place', () => {
    const spots = new Set(Array.from({ length: RUN_LENGTH }, (_, i) => queuePoint(i).map((v) => v.toFixed(3)).join()));
    expect(spots.size).toBe(RUN_LENGTH);
    // the bend between two rails is walked, not jumped
    for (let i = 0; i < 99; i += 0.1) expect(Math.hypot(queuePoint(i + 0.1)[0] - queuePoint(i)[0], queuePoint(i + 0.1)[1] - queuePoint(i)[1])).toBeLessThan(0.06);
  });

  it('things ride along the rail from start to end', () => {
    const path = [[0, 0, 0], [0, 2, 0], [6, 2, 0]] as const;
    expect(alongPath(path, 0)).toEqual([0, 0, 0]);
    expect(alongPath(path, 1)).toEqual([6, 2, 0]);
    expect(alongPath(path, 0.5)).toEqual([2, 2, 0]);
    expect(alongPath([[1, 1, 1], [1, 1, 1]], 0.4)).toEqual([1, 1, 1]);
  });
});
