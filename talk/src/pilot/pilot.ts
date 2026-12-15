/*
 * Drives the real game inside the same-origin iframe the way a person would: it waits for the
 * game to settle, moves a visible cursor to a control, then clicks it or presses a key.
 * Every wait takes the beat's AbortSignal, so the speaker can always move on.
 */

export type PilotEvent =
  | { readonly type: 'cursor'; readonly x: number; readonly y: number; readonly press: boolean }
  | { readonly type: 'cursor-hide' }
  | { readonly type: 'key'; readonly label: string };

export class Aborted extends Error {
  constructor() {
    super('aborted');
  }
}

export const isAborted = (e: unknown) => e instanceof Aborted;

type Target = string | (() => Element | null | undefined);

const KEY_CODES: Record<string, string> = {
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Escape: 'Escape',
};

export class Pilot {
  private frame: HTMLIFrameElement | null = null;
  private readonly listeners = new Set<(e: PilotEvent) => void>();
  /** Slower or faster cursor travel; the walk-through check sets this low. */
  pace = 1;

  attach(frame: HTMLIFrameElement | null) {
    this.frame = frame;
  }

  on(fn: (e: PilotEvent) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private emit(e: PilotEvent) {
    for (const fn of this.listeners) fn(e);
  }

  get win(): Window | null {
    return this.frame?.contentWindow ?? null;
  }

  get doc(): Document | null {
    try {
      return this.frame?.contentDocument ?? null;
    } catch {
      return null;
    }
  }

  /** True once the game's app shell has rendered. */
  get alive(): boolean {
    return !!this.doc?.querySelector('.app');
  }

  get hash(): string {
    return this.win?.location.hash ?? '';
  }

  q<T extends Element = HTMLElement>(selector: string): T | null {
    return this.doc?.querySelector<T>(selector) ?? null;
  }

  /** First element matching the selector whose text contains `text`. */
  qText(selector: string, text: string): HTMLElement | null {
    const all = this.doc?.querySelectorAll<HTMLElement>(selector) ?? [];
    for (const el of all) if (el.textContent?.includes(text)) return el;
    return null;
  }

  text(selector: string): string {
    return this.q(selector)?.textContent?.trim() ?? '';
  }

  sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new Aborted());
      const t = window.setTimeout(done, ms * this.pace);
      function done() {
        signal.removeEventListener('abort', stop);
        resolve();
      }
      function stop() {
        window.clearTimeout(t);
        reject(new Aborted());
      }
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  /** Polls until `test` returns something truthy. Throws a readable error on timeout. */
  async waitFor<T>(test: () => T | null | undefined | false, signal: AbortSignal, what: string, timeout = 12000): Promise<T> {
    const start = performance.now();
    for (;;) {
      if (signal.aborted) throw new Aborted();
      let value: T | null | undefined | false = null;
      try {
        value = test();
      } catch {
        value = null;
      }
      if (value) return value;
      if (performance.now() - start > timeout) throw new Error('等待超时：' + what);
      await new Promise((r) => window.setTimeout(r, 60));
    }
  }

  ready(signal: AbortSignal) {
    return this.waitFor(() => this.alive, signal, '游戏启动', 30000);
  }

  /** The game marks `.app[data-transition]` while a scene change is in flight. */
  idle(signal: AbortSignal) {
    return this.waitFor(() => (this.q('.app')?.getAttribute('data-transition') ?? 'idle') === 'idle', signal, '游戏转场结束');
  }

  /** Jumps to a route without any cursor, then waits for the scene to settle. */
  async go(hash: string, signal: AbortSignal, settle = 450) {
    await this.ready(signal);
    if (this.hash !== hash) {
      this.win!.location.hash = hash;
      await this.waitFor(() => this.hash === hash, signal, '切换到 ' + hash);
    }
    await this.sleep(120, signal);
    await this.idle(signal);
    await this.sleep(settle, signal);
  }

  /** Where an element of the game sits on the speaker's screen (viewport pixels). */
  private screenPoint(el: Element) {
    const frame = this.frame!;
    const box = frame.getBoundingClientRect();
    const k = box.width / frame.offsetWidth;
    const r = el.getBoundingClientRect();
    return { x: box.left + (r.left + r.width / 2) * k, y: box.top + (r.top + r.height / 2) * k };
  }

  private resolve(target: Target): HTMLElement | null {
    const el = typeof target === 'string' ? this.q(target) : target();
    if (!el || !(el instanceof (this.win as unknown as typeof globalThis).HTMLElement)) return null;
    if ((el as HTMLButtonElement).disabled) return null;
    return el;
  }

  /** Visible cursor glides to the control, presses, then the control is clicked. */
  async click(target: Target, signal: AbortSignal, what: string, opts: { cursor?: boolean; timeout?: number } = {}) {
    const el = await this.waitFor(() => this.resolve(target), signal, what, opts.timeout);
    if (opts.cursor !== false) {
      el.scrollIntoView?.({ block: 'nearest' });
      const p = this.screenPoint(el);
      this.emit({ type: 'cursor', x: p.x, y: p.y, press: false });
      await this.sleep(700, signal);
      this.emit({ type: 'cursor', x: p.x, y: p.y, press: true });
      await this.sleep(170, signal);
    }
    el.click();
    await this.sleep(140, signal);
  }

  hideCursor() {
    this.emit({ type: 'cursor-hide' });
  }

  /** A key press as the game's window-level listeners see it, with an on-screen key cap. */
  async key(key: string, signal: AbortSignal, label = key) {
    await this.ready(signal);
    const win = this.win as unknown as typeof globalThis;
    const body = this.doc!.body;
    if (label) this.emit({ type: 'key', label });
    const init = { key, code: KEY_CODES[key] ?? key, bubbles: true, cancelable: true };
    body.dispatchEvent(new win.KeyboardEvent('keydown', init));
    await this.sleep(90, signal);
    body.dispatchEvent(new win.KeyboardEvent('keyup', init));
    await this.sleep(160, signal);
  }
}

export const pilot = new Pilot();
