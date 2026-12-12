import { describe, expect, it } from 'vitest';
import { loadAdder, loadMaze, type Direction } from '../../src/worlds/registry.ts';

describe('Homework 8 on the console', () => {
  it('traces the real store, source expression and combinational address calculation', async () => {
    const [maze, gates] = await Promise.all([loadMaze(), loadAdder()]);
    const first = maze.start();
    expect(first.last[0]).toBeUndefined();
    const blocked = maze.move(first, 'right');
    expect(blocked).toMatchObject({ cell: 0, blocked: true });
    const next = maze.move(blocked, 'up');
    expect(next).toMatchObject({ cell: 4, x: 2, y: 9, blocked: false });
    expect(next.pixels[0x92]).toBe(5);
    expect(first.pixels[0x92]).toBe(6);
    const write = next.last[0x92]!;
    expect(write.address).toBe(0xf92);
    expect(write.asm).toMatch(/^STR R0, \[R1/);
    expect(write.phases.map(s => s.phase)).toEqual(['FETCH', 'DECODE', 'EXECUTE']);
    expect(write.phases[0].pc).toBe(write.pc + 1);
    expect(write.phases[2].regs.slice(0, 2)).toEqual([5, 0xf92]);
    expect(maze.source.split('\n')[write.line - 1]).toContain(write.code);
    expect(write.ast).toEqual(['pixel', 'x', 'y', 'color']);
    expect(write.add).toMatchObject({ a: 0x92, b: 0xf00, result: 0xf92 });
    for (const event of [...first.writes, ...next.writes]) {
      expect(gates.probe(event.add.a, event.add.b).sum).toBe(event.address);
    }
    const repeated = maze.move(next, 'paint');
    expect(repeated.writes).toHaveLength(1);
    expect(repeated.writes[0]).toMatchObject({ before: 5, after: 5 });
    expect(repeated.writes[0].cycle).toBeGreaterThan(write.cycle);
    expect(maze.move(repeated, 'paint', 0).pixels[0x92]).toBe(0);
    expect(maze.start(0, 4).pixels[0x92]).toBe(0);
  });

  it('draws and enforces the same passage in both directions on all 16 cells', async () => {
    const maze = await loadMaze();
    const order: Direction[] = ['left', 'down', 'right', 'up'];
    // Adjacency transcribed as cell IDs in the exercise traversal order.
    const adjacent = [
      [4], [2, 5], [1, 3, 6], [2, 7],
      [0, 8], [1, 6, 9], [5, 2, 10], [3, 11],
      [4, 9], [8, 5, 13], [6, 11, 14], [10, 7, 15],
      [13], [12, 9, 14], [13, 10], [11],
    ];
    for (const [cell, edges] of adjacent.entries()) {
      const frame = maze.start(5, cell);
      const list = maze.neighbors(cell);
      expect(list.map(v => v.cell)).toEqual(edges);
      for (const [k, d] of order.entries()) {
        const expected = list.find(v => v.d === d)?.cell;
        const next = maze.move(frame, d);
        expect(next.cell).toBe(expected ?? cell);
        expect(next.blocked).toBe(expected === undefined);
        const step = [-1, 16, 1, -16][k];
        const offset = frame.y * 16 + frame.x;
        expect(frame.pixels[offset + step] === 6).toBe(expected !== undefined);
        if (expected !== undefined) {
          expect(frame.pixels[offset + step * 2]).toBe(6);
          expect(frame.pixels[offset + step * 3]).toBe(6);
          expect(next.y * 16 + next.x).toBe(offset + step * 4);
        }
      }
    }
  });

  it('propagates carry between actual L04 gates, including the overflow bit', async () => {
    const { probe } = await loadAdder();
    const carry = probe(0xffff, 0, 1);
    expect(carry.sum).toBe(0);
    expect(carry.cout).toBe(1);
    expect(carry.stages.map(s => [s.cin, s.cout])).toEqual(Array.from({ length: 4 }, () => [1, 1]));
    expect(probe(0x00ff, 1).stages.map(s => s.cout)).toEqual([1, 1, 0, 0]);
  });
});
