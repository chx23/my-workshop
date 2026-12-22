import { create } from 'zustand';

/** Browser preferences never travel with exported course work. */
export const PREFS_KEY = 'cs-workshop:prefs:v1';

/** Which parts of the first-run guide this browser has already been through. */
export type GuideKey = 'welcome' | 'home' | 'world' | 'level';
export type GuideSeen = Readonly<Record<GuideKey, boolean>>;
export const GUIDE_KEYS: readonly GuideKey[] = ['welcome', 'home', 'world', 'level'];
const GUIDE_NONE: GuideSeen = { welcome: false, home: false, world: false, level: false };

export interface Prefs {
  readonly sound: boolean;
  readonly motion: 'system' | 'reduced';
  readonly music: number;
  readonly effects: number;
  readonly guide: GuideSeen;
  /** Keep the code or circuit editor open beside the scene in lessons that can also be played without it. */
  readonly editor: boolean;
  /** The long opening of the front page has been seen. */
  readonly opening: boolean;
}

export const DEFAULT_PREFS: Prefs = { sound: true, motion: 'system', music: 54, effects: 72, guide: GUIDE_NONE, editor: false, opening: false };
const volume = (v: unknown, fallback: number) => typeof v === 'number' && v >= 0 && v <= 100 ? v : fallback;
function guideSeen(v: unknown): GuideSeen {
  if (!v || typeof v !== 'object') return GUIDE_NONE;
  const r = v as Partial<Record<GuideKey, unknown>>;
  return { welcome: r.welcome === true, home: r.home === true, world: r.world === true, level: r.level === true };
}

export function parsePrefs(raw: string | null | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    return {
      sound: typeof v.sound === 'boolean' ? v.sound : DEFAULT_PREFS.sound,
      motion: v.motion === 'reduced' ? 'reduced' : 'system',
      music: volume(v.music, DEFAULT_PREFS.music),
      effects: volume(v.effects, DEFAULT_PREFS.effects),
      guide: guideSeen(v.guide),
      editor: v.editor === true,
      opening: v.opening === true,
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
  setEditor(open: boolean): void;
  markOpening(): void;
  markGuide(key: GuideKey): void;
  /** Start the first-run guide over (settings menu). */
  replayGuide(): void;
}

export const usePrefs = create<PrefsStore>((set, get) => {
  const update = (patch: Partial<Prefs>) => {
    set(patch);
    const { sound, motion, music, effects, guide, editor, opening } = get();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ sound, motion, music, effects, guide, editor, opening }));
    } catch {
      // Private mode or quota. The preference still applies for this visit.
    }
  };
  return {
    ...read(),
    setSound: (sound) => update({ sound }),
    setMotion: (motion) => update({ motion }),
    setVolume: (bus, gain) => update({ [bus]: volume(gain, get()[bus]) }),
    setEditor: (editor) => update({ editor }),
    markOpening: () => update({ opening: true }),
    markGuide: (key) => {
      if (!get().guide[key]) update({ guide: { ...get().guide, [key]: true } });
    },
    replayGuide: () => update({ guide: GUIDE_NONE }),
  };
});
