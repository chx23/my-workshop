/**
 * Self-play for the two networks of the four-in-a-row app (src/apps/tree).
 *
 *   node scripts/train/tree.selfplay.ts <generation> <games> <folder> [threads=4]
 *
 * The machine plays both sides with the very search the browser uses. Generation 0 knows nothing
 * but wins and losses; later ones judge with the value network of the generation before, read from
 * src/apps/tree/engine/nets.json. Every move of every game becomes one record of 51 bytes:
 * the beads of the side to move and of the other (4 × int32), how the game ended for the side to
 * move (int8), the best score of the search (int16) and the score of each rod (16 × int16).
 * After every move a random one is tried on the side and that position is recorded too, with 2 in
 * place of the unknown result: a search mostly meets positions after a weak move, and the policy
 * has to know the answer to those as well.
 * Game number i of generation g depends on g and i alone, so threads do not change the data.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { Grid } from '../../src/apps/tree/engine/board.ts';
import { randomOf } from '../../src/apps/tree/engine/random.ts';
import { isWin, think, UNIT, WIN, type Method } from '../../src/apps/tree/engine/search.ts';

export const SEED = 20261222;
const RECORD = 51, NONE = -32768;

function play(generation: number, index: number, out: Buffer[]) {
  const r = randomOf(SEED + generation * 1_000_003 + index * 7919);
  const method: Method = { cut: true, judge: generation ? 'net' : 'none', guide: false, width: 16 };
  const depth = generation ? 2 : 3;
  const g = new Grid(), moves: number[] = [];
  const open = Math.floor(r() * 13), kept: Buffer[] = [], asides: Buffer[] = [];
  let winner = -1;
  const free = () => Array.from({ length: 16 }, (_, k) => k).filter((k) => g.tall[k] < 4);
  /** Every move of this position, searched on its own. */
  const study = (line: readonly number[]) => {
    const can = free(), me = g.count & 1;
    const scores = can.map((k) => (g.completes(me, k + 16 * g.tall[k]) ? WIN - 1 : 0 - think([...line, k], method, { depth, budget: Infinity }).score));
    const top = Math.max(...scores), b = Buffer.alloc(RECORD);
    [g.lo[me], g.hi[me], g.lo[me ^ 1], g.hi[me ^ 1]].forEach((v, i) => b.writeInt32LE(v, 4 * i));
    b.writeInt8(2, 16);
    b.writeInt16LE(top, 17);
    for (let k = 0; k < 16; k += 1) b.writeInt16LE(can.includes(k) ? scores[can.indexOf(k)] : NONE, 19 + 2 * k);
    return { can, scores, top, b };
  };
  while (moves.length < 64) {
    const all = free();
    let rod = all[Math.floor(r() * all.length)];
    if (moves.length >= open) {
      const { can, scores, top, b } = study(moves);
      kept.push(b);
      if (g.count < 63 && !g.play(rod) && !isWin(top)) asides.push(study([...moves, rod]).b);
      if (g.count > moves.length) g.undo(rod);
      // mostly good moves, now and then a surprising one: games that are all alike teach little
      if (r() > 0.06) {
        const heat = 0.09 * UNIT;
        const share = scores.map((s) => Math.exp((Math.max(s, top - 2000) - top) / heat));
        let left = r() * share.reduce((a, c) => a + c, 0);
        rod = can[share.findIndex((s) => (left -= s) <= 0)] ?? can[scores.indexOf(top)];
        if (isWin(top)) rod = can[scores.indexOf(top)];
      }
    }
    const side = g.count & 1;
    moves.push(rod);
    if (g.play(rod)) {
      winner = side;
      break;
    }
  }
  const first = moves.length - kept.length;
  kept.forEach((b, i) => {
    const side = (first + i) & 1;
    b.writeInt8(winner < 0 ? 0 : winner === side ? 1 : -1, 16);
  });
  out.push(...kept, ...asides);
}

if (isMainThread) {
  const [generation, games, folder, threads = '4'] = process.argv.slice(2);
  const n = Number(games), t = Number(threads), started = Date.now();
  const parts = await Promise.all(
    Array.from({ length: t }, (_, k) => new Promise<{ index: number; data: Uint8Array }[]>((done, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { generation: Number(generation), from: k, step: t, n } });
      w.once('message', done).once('error', fail);
    }))
  );
  const all = Buffer.concat(parts.flat().sort((a, b) => a.index - b.index).map((p) => p.data));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `gen${generation}.bin`), all);
  console.log(JSON.stringify({ generation: Number(generation), games: n, positions: all.length / RECORD, seconds: Math.round((Date.now() - started) / 1000), sha256: createHash('sha256').update(all).digest('hex') }));
} else {
  const { generation, from, step, n } = workerData as { generation: number; from: number; step: number; n: number };
  const out: { index: number; data: Uint8Array }[] = [];
  for (let index = from; index < n; index += step) {
    const kept: Buffer[] = [];
    play(generation, index, kept);
    out.push({ index, data: Buffer.concat(kept) });
  }
  parentPort!.postMessage(out);
}
