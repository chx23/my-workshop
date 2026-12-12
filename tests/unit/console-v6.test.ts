import { it, expect } from 'vitest';
import { loadMaze } from '../../src/worlds/registry.ts';
import { advance, restore, start } from '../../src/platform/console/session.ts';
import { search } from '../../src/platform/console/search.ts';
it('traces the handout queue and both scoring regimes, replaying each path in Mini-C', async () => {
  const machine = await loadMaze();
  for (const strategy of ['bfs', 'greedy', 'astar'] as const) {
    const path = search(machine, 0, strategy).at(-1)!;
    expect(path.found).toBe(true);
    expect(path.active.path).toHaveLength(8);
    expect(path.active.path.reduce((f, d) => machine.move(f, d), machine.start()).cell).toBe(15);
    if (strategy === 'bfs') {
      expect(path.discovered).toEqual([0, 4, 8, 9, 5, 13, 1, 6, 12, 14, 2, 10, 3, 11, 7, 15]);
      expect(path.expanded).toHaveLength(14);
    }
    if (strategy === 'greedy') {
      expect(path.discovered).toEqual([0, 4, 8, 9, 5, 13, 12, 14, 10, 6, 11, 7, 15]);
      expect(path.expanded).toHaveLength(8);
    }
  }
});
it('restores the entire history of a long game, including writes outside the latest turn', async () => {
  const m = await loadMaze();
  let s = advance(m, start(m), 'up');
  for (let i = 0; i < 128; i++) s = advance(m, s, 'left');
  const { frame, ...log } = s;
  expect(restore(m, JSON.stringify(log)).frame.last).toEqual(frame.last);
  expect(frame.last[0xd2]?.before).toBe(5);
});
it('replays only logged inputs, including black, blocked and same-color writes', async () => {
  const m = await loadMaze();
  let s = start(m);
  for (const d of ['right', 'up', 0, 0] as const) s = advance(m, s, d);
  const { frame, ...log } = s;
  const restored = restore(m, JSON.stringify(log));
  expect(restored.frame.last).toEqual(frame.last);
  expect(restored.frame.writes.at(-1)).toMatchObject({ before: 0, after: 0, address: 0xf92 });
  expect(restored.steps).toBe(1);
  expect(() => restore(m, JSON.stringify({ ...log, inputs: [-1] }))).toThrow();
});
