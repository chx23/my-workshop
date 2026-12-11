import { SoundEngine, type SoundName } from './engine.ts';
import { usePrefs } from './prefs.ts';

/**
 * The one sound entry point for the platform and the worlds. Safe to call anywhere, any time:
 * it is silent until the first user gesture, while muted, and where WebAudio is missing.
 */
const engine = new SoundEngine();

export function sfx(name: SoundName, opts?: { pitch?: number; gain?: number }): void {
  if (!engine.started) return;
  engine.play(name, opts);
}

/** Ambient key for the current place ('map' or a world id). */
export function setSoundPlace(place: string): void {
  engine.setPlace(place);
}

let installed = false;

/** Wires the gesture unlock, the mute preference and UI clicks. Idempotent. */
export function installSound(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  engine.setMuted(!usePrefs.getState().sound);
  usePrefs.subscribe((p) => engine.setMuted(!p.sound));
  const unlock = () => {
    if (!engine.started && engine.start()) engine.setMuted(!usePrefs.getState().sound);
    else if (engine.started) engine.start();
  };
  if (typeof document !== 'undefined') {
    engine.setHidden(document.hidden);
    document.addEventListener('visibilitychange', () => engine.setHidden(document.hidden));
  }
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true });
  // every control clicks: primary actions get a deeper confirm, everything else a light tick
  window.addEventListener(
    'click',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('button, [role="button"], [role="tab"], a[href], input[type="checkbox"], select');
      if (!el || (el as HTMLButtonElement).disabled) return;
      if (el.matches('[data-silent]')) return;
      sfx(el.matches('.btn--primary') ? 'press' : 'tick');
    },
    { capture: true }
  );
}
