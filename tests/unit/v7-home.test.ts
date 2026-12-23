import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chapterByStep } from '../../src/platform/chapters.ts';
import type { CompletionRecord } from '../../src/platform/contracts.ts';
import { changedBlocks, BLOCKS, CELL } from '../../src/platform/exhibits/horse.ts';
import { alphaBeta, childrenOf, leafValues, TWIGS } from '../../src/platform/exhibits/prune.ts';
import { ARM, armAngle, HUB, PIVOT, QUEUE, sweep, TRACKS, trackRadius, travel } from '../../src/platform/exhibits/seek.ts';
import { apply, errand, legal, SOLVED } from '../../src/platform/exhibits/slide.ts';
import { APPS } from '../../src/platform/apps.ts';
import { journeyChapters, LEGS } from '../../src/platform/journeys.ts';
import { lampOf, nextStation, reached, shelve } from '../../src/platform/map/progress.ts';
import { LINE, along, ground, LENGTH, STATION_BY_ID, STATIONS, TABLE, TERMINI } from '../../src/platform/map/route.ts';
import { fits, RELICS } from '../../src/platform/relics.ts';
import { Vector3 } from 'three';

const record = (lessonId: string, origin: 'user' | 'auto' = 'user') => ({ lessonId, origin, completedAt: '2026-12-02T00:00:00.000Z', hintsUsed: 0 }) as CompletionRecord;
const finish = (ids: readonly string[], origin: 'user' | 'auto' = 'user') => Object.fromEntries(ids.flatMap((id) => chapterByStep[id].stepIds).map((s) => [s, record(s, origin)]));

describe('what the exhibits do', () => {
  it('the arm only makes legal slides, solves the board and undoes it again', () => {
    for (const seed of [5, 6, 7]) {
      const { start, home, away } = errand(14, seed);
      let board = start;
      expect(board).not.toEqual(SOLVED);
      for (const s of home) {
        expect(legal(board, s)).toBe(true);
        board = apply(board, s);
      }
      expect(board).toEqual(SOLVED);
      for (const s of away) {
        expect(legal(board, s)).toBe(true);
        board = apply(board, s);
      }
      expect(board).toEqual(start);
    }
  });

  it('the search tree prunes without changing the answer', () => {
    const minimax = (id: number, leaf: (i: number) => number): number => {
      const kids = childrenOf(id).map((k) => minimax(k, leaf));
      return kids.length ? (TWIGS[id].level % 2 ? Math.min(...kids) : Math.max(...kids)) : leaf(id);
    };
    for (let seed = 1; seed < 40; seed += 1) {
      const leaf = leafValues(seed);
      const s = alphaBeta(leaf);
      expect(s.value).toBe(minimax(0, leaf));
      expect(s.order.length + s.cut.size).toBe(TWIGS.length);
      expect(s.order.some((id) => s.cut.has(id))).toBe(false);
      expect(s.line).toHaveLength(4);
      expect(leaf(s.line[3])).toBe(s.value);
    }
    expect(alphaBeta(leafValues(12)).cut.size).toBeGreaterThan(5);
  });

  it('the disk arm reaches every track, and sweeping crosses fewer of them', () => {
    for (let t = 0; t < TRACKS; t += 1) {
      const a = armAngle(trackRadius(t));
      const head = [PIVOT[0] + ARM * Math.cos(a) - HUB[0], PIVOT[1] + ARM * Math.sin(a) - HUB[1]];
      expect(Math.hypot(...head)).toBeCloseTo(trackRadius(t), 9);
    }
    const swept = sweep(QUEUE, 4);
    expect([...swept].sort((a, b) => a - b)).toEqual([...QUEUE].sort((a, b) => a - b));
    expect(travel(swept, 4)).toBeLessThan(travel(QUEUE, 4) / 2);
  });

  it('the projector marks exactly the blocks that differ', () => {
    const a = new Uint8ClampedArray(CELL.w * CELL.h * 4), b = new Uint8ClampedArray(a);
    expect(changedBlocks(a, b).some(Boolean)).toBe(false);
    for (let y = 20; y < 30; y += 1) for (let x = 30; x < 40; x += 1) b[(y * CELL.w + x) * 4] = 200;
    const marks = changedBlocks(a, b);
    expect(marks.flatMap((m, i) => (m ? [i] : []))).toEqual([2 * BLOCKS.cols + 3]);
  });
});

describe('the railway', () => {
  it('stops at all twenty-five chapters in journey order, climbing leg by leg', () => {
    expect(STATIONS.map((s) => s.id)).toEqual(journeyChapters.map((c) => c.id));
    STATIONS.forEach((s, i) => {
      if (i) {
        expect(s.s).toBeGreaterThan(STATIONS[i - 1].s);
        expect(s.leg).toBeGreaterThanOrEqual(STATIONS[i - 1].leg);
      }
      expect(Math.abs(s.at.x)).toBeLessThan(TABLE.w / 2 - 0.8);
      expect(Math.abs(s.at.z)).toBeLessThan(TABLE.d / 2 - 0.8);
      expect(s.at.y, s.id).toBeGreaterThan(ground(s.at.x, s.at.z));
    });
    expect(STATIONS[24].at.y).toBeGreaterThan(STATIONS[0].at.y + 2);
  });
  it('keeps every station and machine clear of its neighbours', () => {
    const spots = [...STATIONS.map((s) => ({ id: s.id, x: s.at.x, z: s.at.z, r: 0.68 })), ...TERMINI.map((t) => ({ id: t.id, x: t.at[0], z: t.at[2], r: 1.3 }))];
    for (let i = 0; i < spots.length; i += 1)
      for (let j = i + 1; j < spots.length; j += 1) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z), `${spots[i].id} ${spots[j].id}`).toBeGreaterThan(spots[i].r + spots[j].r);
  });
  it('stands no machine in a platform or on the rails', () => {
    for (const { id, at: [x, , z] } of TERMINI) {
      for (const { id: stop, at } of STATIONS) {
        const dx = Math.max(at.x - 1.08 - x, 0, x - (at.x + 1.92)), dz = Math.max(at.z - 0.48 - z, 0, z - (at.z + 0.48));
        expect(Math.hypot(dx, dz), `${id} ${stop}`).toBeGreaterThan(1.3);
      }
      expect(Math.min(...LINE.map(({ p }) => Math.hypot(p.x - x, p.z - z))), id).toBeGreaterThan(1.55);
    }
  });
  it('ends each leg at the applications the journey names, the second at the console', () => {
    expect(TERMINI.map((t) => t.id).filter((id) => id !== 'console').sort()).toEqual(APPS.map((a) => a.id).sort());
    for (const t of TERMINI) {
      const leg = LEGS[STATION_BY_ID[t.from].leg];
      expect(t.id === 'console' ? leg.console : leg.apps.includes(t.id), t.id).toBe(true);
      expect(leg.chapters[leg.chapters.length - 1]).toBe(t.from);
    }
  });
  it('travels evenly from one end to the other', () => {
    const at = new Vector3(), way = new Vector3(), last = new Vector3();
    along(0, last, way);
    for (let s = 0.5; s <= LENGTH; s += 0.5) {
      along(s, at, way);
      expect(at.distanceTo(last)).toBeLessThanOrEqual(0.5001);
      expect(at.distanceTo(last)).toBeGreaterThan(0.4);
      expect(way.length()).toBeCloseTo(1, 6);
      last.copy(at);
    }
  });
});

describe('current and lamps', () => {
  it('lights gold for own work, violet for demonstrations, and part of a track for part of a chapter', () => {
    const own = finish(['D01']), seen = finish(['D04'], 'auto');
    expect(lampOf(chapterByStep.D01, own)).toBe('own');
    expect(lampOf(chapterByStep.D04, seen)).toBe('seen');
    expect(lampOf(chapterByStep.D01, { D01: own.D01, D02: own.D02 })).toBe('dark');
    expect(lampOf(chapterByStep.D01, { ...own, D03: record('D03', 'auto') })).toBe('seen');
    expect(reached(chapterByStep.D01, { D01: own.D01 })).toBeCloseTo(1 / 3);
  });
  it('sends the tram to the first unfinished station', () => {
    expect(nextStation({}).id).toBe('D01');
    expect(nextStation(finish(['D01', 'D04'])).id).toBe('L01');
    expect(nextStation(finish(journeyChapters.map((c) => c.id))).id).toBe('T04');
  });
});

describe('the shelf', () => {
  it('has a named place for every chapter, empty until something real is put there', () => {
    const empty = shelve({});
    expect(empty).toHaveLength(25);
    expect(empty.every((i) => i.data === null && i.name.length > 1)).toBe(true);
  });
  it('shows the saved content, never the sample, and refuses damaged records', () => {
    const at = '2026-12-02T00:00:00.000Z';
    const items = shelve({
      D01: { kind: 'byte', data: { pattern: 75 }, caption: '01001011，读作 75', at },
      D04: { kind: 'image', data: { size: 3 }, caption: '坏的', at },
      L01: { kind: 'byte', data: { pattern: 1 }, caption: '错的种类', at },
    });
    expect(items[0]).toMatchObject({ data: { pattern: 75 }, caption: '01001011，读作 75' });
    expect(items[1]).toMatchObject({ data: null, caption: '' });
    expect(items[2].data).toBeNull();
    // the first saves of version 7 kept a byte as a bare number
    expect(shelve({ D01: { kind: 'byte', data: 200, caption: '200', at } })[0].data).toEqual({ pattern: 200 });
  });
  it('accepts every kind the course can produce', () => {
    const at = '2026-12-02T00:00:00.000Z';
    const all = Object.fromEntries(Object.entries(RELICS).map(([id, r]) => [id, { kind: r.kind, data: r.sample.data, caption: r.sample.caption, at }]));
    for (const [id, r] of Object.entries(all)) expect(fits(id, r.kind, r.data), id).toBe(true);
    expect(shelve(all).filter((i) => i.data).length).toBe(25);
  });
});

describe('first picture', () => {
  it('keeps the seven models and the atlas out of the page that draws the console', () => {
    const page = readFileSync('src/platform/shell/MapPage.tsx', 'utf8');
    expect(page).toMatch(/lazy\(\(\) => import\('\.\.\/exhibits\/Hall\.tsx'\)\)/);
    expect(page).not.toMatch(/from '\.\.\/exhibits\/(Hall|models|Sound|Video|Boot|Disk|Arm|Tree|Lock)/);
    expect(page).not.toMatch(/from '\.\/AtlasPage/);
  });
});
