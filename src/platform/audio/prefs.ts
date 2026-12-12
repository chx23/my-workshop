import { create } from 'zustand';

/** Browser preferences never travel with exported course work. */
export const PREFS_KEY = 'cs-workshop:prefs:v1';

export interface Prefs {
  readonly sound: boolean;
  readonly motion: 'system' | 'reduced';
  readonly music: number;
  readonly effects: number;
}

export const DEFAULT_PREFS: Prefs = { sound: true, motion: 'system', music: 54, effects: 72 };
const volume = (v: unknown, fallback: number) => typeof v === 'number' && v >= 0 && v <= 100 ? v : fallback;

export function parsePrefs(raw: string | null | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    return {
      sound: typeof v.sound === 'boolean' ? v.sound : DEFAULT_PREFS.sound,
      motion: v.motion === 'reduced' ? 'reduced' : 'system',
      music: volume(v.music, DEFAULT_PREFS.music),
      effects: volume(v.effects, DEFAULT_PREFS.effects),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function read(): Prefs {
  try {
    return parsePrefs(typeof localStorage === 'undefined' ? null : localStorage.getItem(PREFS_KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

interface PrefsStore extends Prefs {
  setSound(on: boolean): void;
  setMotion(m: Prefs['motion']): void;
  setVolume(bus: 'music' | 'effects', gain: number): void;
}

export const usePrefs = create<PrefsStore>((set, get) => {
  const update = (patch: Partial<Prefs>) => {
    set(patch);
    const { sound, motion, music, effects } = get();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ sound, motion, music, effects }));
    } catch {
      // Private mode or quota. The preference still applies for this visit.
    }
  };
  return {
    ...read(),
    setSound: (sound) => update({ sound }),
    setMotion: (motion) => update({ motion }),
    setVolume: (bus, gain) => update({ [bus]: volume(gain, get()[bus]) }),
  };
});
