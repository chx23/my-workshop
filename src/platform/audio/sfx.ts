import { SoundEngine, type SoundName, type VoiceOptions } from './engine.ts';
import { usePrefs } from './prefs.ts';

const engine = new SoundEngine(usePrefs.getState());
let customAt = -Infinity;
export function sfx(name: SoundName, opts?: VoiceOptions): void {
  if (!engine.started) return;
  if (name !== 'hover' && name !== 'swell') customAt = performance.now();
  engine.play(name, opts);
}

export function setSoundPlace(place: string) { engine.setPlace(place); }
export function setSoundDepth(depth: number) { engine.setDepth(depth); }
/** Holds the score back while the page plays something of its own. Whoever asks must also let go. */
export function hushScore(on: boolean) { engine.hush(on); }

let installed = false;
export function installSound(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  engine.setHidden(document.hidden);
  usePrefs.subscribe((prefs, prev) => {
    engine.setPrefs(prefs);
    if (prefs.sound && !prev.sound) engine.start();
  });
  document.addEventListener('visibilitychange', () => engine.setHidden(document.hidden));
  window.addEventListener('pointerdown', () => engine.start(), { capture: true, passive: true });
  window.addEventListener('keydown', () => engine.start(), { capture: true });
  // React and 3D handlers run first. A relay, a navigation sound or a dedicated action
  // always wins over the generic keycap, including pointer-generated click pairs.
  window.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('button, [role="button"], [role="tab"], a[href], input[type="checkbox"], select');
    if (!el || el.matches(':disabled,[data-silent],[aria-disabled=true]') || performance.now() - customAt < 46) return;
    const pan = e.detail ? (e.clientX / window.innerWidth - 0.5) * 1.2 : 0;
    engine.play(el.matches('.btn--primary') ? 'press' : 'tick', { pan });
  });
}
