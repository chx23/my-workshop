import { describe, expect, it } from 'vitest';
import { bitOfCube, CUBES, panCell, panSlot, trayCell } from '../../src/worlds/bits/scenes/bytelab/balanceMath.ts';
import { autoSolveD03, createD03State, gradeD03, reduceD03, serializeD03, type D03State } from '../../src/worlds/bits/levels/D03.runtime.ts';

describe('the balance', () => {
  it('has 2ⁿ cubes behind switch n', () => {
    const count = Array.from({ length: 8 }, () => 0);
    for (let i = 0; i < CUBES; i += 1) count[bitOfCube(i)] += 1;
    expect(count).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
  });
  it('puts exactly as many cubes in the pan as the byte says, each in its own place', () => {
    for (let pattern = 0; pattern < 256; pattern += 1) {
      const slots = Array.from({ length: CUBES }, (_, i) => panSlot(i, pattern)).filter((s) => s >= 0);
      expect(slots.sort((a, b) => a - b)).toEqual(Array.from({ length: pattern }, (_, i) => i));
    }
    expect(new Set(Array.from({ length: 255 }, (_, s) => panCell(s).join())).size).toBe(255);
  });
  it('never stacks two cubes of a tray in one place', () => {
    for (let bit = 0; bit < 8; bit += 1) {
      const own = Array.from({ length: CUBES }, (_, i) => i).filter((i) => bitOfCube(i) === bit);
      expect(new Set(own.map((i) => trayCell(i).join())).size).toBe(own.length);
    }
  });
});

describe('the byte that is carried away', () => {
  it('is free to set, saved, and never graded', () => {
    const solved = autoSolveD03(createD03State()).reduce<D03State>((s, a) => reduceD03(s, a.action), createD03State());
    expect(gradeD03(solved).passed).toBe(true);
    let s = solved;
    for (let bit = 0; bit < 8; bit += 1) {
      s = reduceD03(s, { type: 'toggleFree', bit });
      expect(gradeD03(s)).toEqual(gradeD03(solved));
    }
    expect(s.free).toBe(solved.free ^ 255);
    expect(createD03State(JSON.parse(JSON.stringify(serializeD03(s)))).free).toBe(s.free);
    // drafts written before this byte existed still open
    const { free: _, ...old } = serializeD03(solved) as Record<string, unknown>;
    expect(gradeD03(createD03State(old)).passed).toBe(true);
  });
});
