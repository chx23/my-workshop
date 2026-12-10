/**
 * Warms the on-demand judge chunk (compiled evaluator + DigitalJS) while the player is still
 * building, so the first 「提交判题」 does not wait for the download. Idempotent.
 */
let started = false;

export function prefetchJudge(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const load = () => {
    void import('../engine/simulator.ts').catch(() => {
      started = false;
    });
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  if (idle) idle(load, { timeout: 4000 });
  else window.setTimeout(load, 1500);
}
