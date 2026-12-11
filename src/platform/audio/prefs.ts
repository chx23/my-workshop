import { create } from 'zustand';

/**
 * Device-level preferences (sound, motion). Deliberately kept out of the workspace save: they
 * describe this browser, not the player's progress, so export / import / reset never touch them.
 */
export const PREFS_KEY = 'cs-workshop:prefs:v1';

export interface Prefs {
  readonly sound: boolean;
  /** `reduced` turns off transitions, the home swarm's morphing and idle loops even when the OS allows motion. */
  readonly motion: 'system' | 'reduced';
}

export const DEFAULT_PREFS: Prefs = { sound: true, motion: 'system' };

export function parsePrefs(raw: string | null | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    return {
      sound: typeof v.sound === 'boolean' ? v.sound : DEFAULT_PREFS.sound,
      motion: v.motion === 'reduced' ? 'reduced' : 'system',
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

function write(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // private mode / quota: the choice still holds for this visit
  }
}

interface PrefsStore extends Prefs {
  setSound(on: boolean): void;
  setMotion(m: Prefs['motion']): void;
}

export const usePrefs = create<PrefsStore>((set, get) => ({
  ...read(),
  setSound(sound) {
    set({ sound });
    write({ sound, motion: get().motion });
  },
  setMotion(motion) {
    set({ motion });
    write({ sound: get().sound, motion });
  },
}));
