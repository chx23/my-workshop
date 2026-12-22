/**
 * Lets the settings of the application 「剪掉棋树」 play each other and writes down every result.
 *
 *   node scripts/train/tree.arena.ts [games per pair = 200] [threads = 4]
 *
 * Every pair of games starts from the same six random beads, once with each side moving first.
 * Both sides may look at the same number of positions for each move. Nothing depends on the clock,
 * so any single game can be played again: tests/unit/tree.test.ts does that with a few of them.
 * Writes src/apps/tree/engine/arena.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ARENA_SEED, game, share } from '../../src/apps/tree/engine/arena.ts';
import { BUDGET } from '../../src/apps/tree/engine/methods.ts';
import { PAIR_IDS, playersOf, tally, type PairId } from '../../src/apps/tree/engine/rates.ts';

if (!isMainThread) {
  parentPort!.on('message', ({ id, index }: { id: PairId; index: number }) => {
    const [a, b] = playersOf(id);
    parentPort!.postMessage({ id, index, mark: '-=+'[game(a, b, index).result + 1] });
  });
} else {
  const games = Number(process.argv[2] ?? 200), threads = Math.min(4, Number(process.argv[3] ?? 4));
  const nets = JSON.parse(readFileSync(new URL('../../src/apps/tree/engine/nets.json', import.meta.url), 'utf8')) as { report: { sha256: string } };
  const marks = Object.fromEntries(PAIR_IDS.map((id) => [id, Array<string>(games).fill('?')])) as Record<PairId, string[]>;
  const todo = PAIR_IDS.flatMap((id) => Array.from({ length: games }, (_, index) => ({ id, index })));
  const started = Date.now();
  let open = todo.length;
  for (let t = 0; t < threads; t += 1) {
    const w = new Worker(new URL(import.meta.url), { workerData });
    const next = () => {
      const job = todo.shift();
      if (job) w.postMessage(job);
      else void w.terminate();
    };
    w.on('message', ({ id, index, mark }: { id: PairId; index: number; mark: string }) => {
      marks[id][index] = mark;
      open -= 1;
      if (!marks[id].includes('?')) {
        const s = share(tally(marks[id].join('')));
        console.log(id, `${(100 * s.rate).toFixed(1)}% [${(100 * s.low).toFixed(1)}, ${(100 * s.high).toFixed(1)}]`, `${Math.round((Date.now() - started) / 1000)}s`);
      }
      if (open === 0) writeFileSync(new URL('../../src/apps/tree/engine/arena.json', import.meta.url), `${JSON.stringify({ seed: ARENA_SEED, budget: BUDGET, nets: nets.report.sha256, pairs: Object.fromEntries(PAIR_IDS.map((id) => [id, marks[id].join('')])) })}\n`);
      next();
    });
    next();
  }
}
