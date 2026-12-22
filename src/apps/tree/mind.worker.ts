import { work, type Job } from './engine/exam.ts';
import type { Tree } from './engine/search.ts';

/** One question at a time. Whoever has no use for the answer any more ends the worker. */
export interface Asked { readonly id: number; readonly job: Job }
const port = self as unknown as { postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: MessageEvent<Asked>) => void) | null };

const buffers = (x: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> => {
  if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer);
  else if (Array.isArray(x)) for (const v of x) buffers(v, out);
  else if (x && typeof x === 'object') for (const v of Object.values(x as Tree)) buffers(v, out);
  return out;
};
port.onmessage = ({ data: { id, job } }) => {
  const from = performance.now();
  try {
    const answer = work(job);
    port.postMessage({ id, answer, ms: performance.now() - from }, [...buffers(answer)]);
  } catch (e) {
    port.postMessage({ id, failed: e instanceof Error ? e.message : String(e) }, []);
  }
};
