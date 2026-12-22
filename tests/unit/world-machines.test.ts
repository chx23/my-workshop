import { describe, expect, it } from 'vitest';
import { WORLD_BY_ID, WORLDS } from '../../src/platform/catalog.ts';
import { chaptersOf } from '../../src/platform/chapters.ts';
import { nodesFor, positionFor } from '../../src/platform/map/WorldMachines.tsx';

describe('physical world maps', () => {
  for (const world of WORLDS) for (const items of [WORLD_BY_ID[world.id].lessons, chaptersOf(world.id)]) {
    it(`${world.id} has a distinct socket for each of its ${items.length} nodes and no dangling tracks`, () => {
      const points = items.map((_, i) => positionFor(world.id, i, items.length));
      for (const [i, [x, , z]] of points.entries()) {
        for (const [px, , pz] of points.slice(i + 1)) {
          expect(Math.max(Math.abs(x - px), Math.abs(z - pz)), items[i].id).toBeGreaterThan(2);
        }
      }
      const tracks = nodesFor(world.id, items.length);
      expect(new Set(tracks.flat())).toEqual(new Set(items.map((_, i) => i)));
    });
  }
});
