import { create } from 'zustand';
import type { ValidationResult } from './storage.ts';

/**
 * What the player carries between chapters, and progress in the applications. It lives beside the
 * lesson save, never inside it: earlier versions reject a workspace that names a lesson they do not
 * know, so a separate key is what makes going back to an older build safe.
 */
export const JOURNEY_KEY = 'cs-workshop:journey:v1';

/** A small, self-describing keepsake. `kind` tells the next scene how to draw `data`. */
export interface Relic {
  readonly kind: string;
  readonly data: unknown;
  /** One line for the shelf, e.g. 「01001011，读作 75」. */
  readonly caption: string;
}

export interface AppRecord {
  readonly completedAt: string;
  readonly origin: 'user' | 'auto';
}

export interface Journey {
  readonly version: 1;
  readonly relics: Readonly<Record<string, Relic & { readonly at: string }>>;
  /** Finished acts per application, keyed `<app>:<act>`. */
  readonly acts: Readonly<Record<string, AppRecord>>;
  readonly drafts: Readonly<Record<string, unknown>>;
  /** Changes when the whole journey is replaced or cleared, so other open tabs let go of the old one. */
  readonly era?: number;
}

export const emptyJourney: Journey = { version: 1, relics: {}, acts: {}, drafts: {} };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isDate = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x));
const safeKey = (k: string) => /^[A-Za-z0-9:_-]{1,64}$/.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k);
const isNewer = (input: unknown) => isObject(input) && typeof input.version === 'number' && input.version > 1;

/** Keeps every readable entry and drops the rest: one damaged keepsake must not cost the others. */
export function parseJourney(input: unknown): ValidationResult<Journey> {
  if (isNewer(input)) return { ok: false, error: '旅程部分来自更新的版本，这里读不了。' };
  if (!isObject(input) || input.version !== 1 || [input.relics, input.acts, input.drafts].some((part) => part !== undefined && !isObject(part))) return { ok: false, error: '旅程部分已损坏。' };
  const entries = (part: unknown) => Object.entries(isObject(part) ? part : {}).filter(([k]) => safeKey(k));
  const relics: Record<string, Relic & { at: string }> = {};
  for (const [k, v] of entries(input.relics)) {
    if (isObject(v) && typeof v.kind === 'string' && typeof v.caption === 'string' && isDate(v.at)) relics[k] = { kind: v.kind, data: v.data ?? null, caption: v.caption, at: v.at };
  }
  const acts: Record<string, AppRecord> = {};
  for (const [k, v] of entries(input.acts)) {
    if (isObject(v) && isDate(v.completedAt) && (v.origin === 'user' || v.origin === 'auto')) acts[k] = { completedAt: v.completedAt, origin: v.origin };
  }
  const drafts = Object.fromEntries(entries(input.drafts));
  return { ok: true, value: { version: 1, relics, acts, drafts, ...(typeof input.era === 'number' ? { era: input.era } : {}) } };
}

export function readJourney(input: unknown): Journey {
  const read = parseJourney(input);
  return read.ok ? read.value : emptyJourney;
}

type Stored = { readonly is: 'none' } | { readonly is: 'ok'; readonly journey: Journey } | { readonly is: 'newer' | 'damaged'; readonly raw: string };

function look(from: Pick<Storage, 'getItem'> | null): Stored {
  let raw: string | null = null;
  try {
    raw = from?.getItem(JOURNEY_KEY) ?? null;
    if (!raw) return { is: 'none' };
    const input: unknown = JSON.parse(raw);
    const read = parseJourney(input);
    return read.ok ? { is: 'ok', journey: read.value } : { is: isNewer(input) ? 'newer' : 'damaged', raw };
  } catch {
    return raw ? { is: 'damaged', raw } : { is: 'none' };
  }
}

export function loadJourney(from: Pick<Storage, 'getItem'> | null): Journey {
  const found = look(from);
  return found.is === 'ok' ? found.journey : emptyJourney;
}

/**
 * What two tabs know, put together. Records and keepsakes only ever grow, and an act the player passed
 * beats one that was shown. Of the drafts, `mine` names those the disk does not have yet.
 */
export function mergeJourneys(stored: Journey, here: Journey, mine: Iterable<string> = []): Journey {
  const relics = { ...stored.relics };
  for (const [k, r] of Object.entries(here.relics)) if (!relics[k] || Date.parse(r.at) > Date.parse(relics[k].at)) relics[k] = r;
  const acts = { ...stored.acts };
  for (const [k, a] of Object.entries(here.acts)) if (!acts[k] || (acts[k].origin === 'auto' && a.origin === 'user')) acts[k] = a;
  const drafts = { ...stored.drafts };
  for (const k of mine) if (k in here.drafts) drafts[k] = here.drafts[k];
  return { ...stored, relics, acts, drafts };
}
const sameRecords = (a: Journey, b: Journey) => JSON.stringify([a.relics, a.acts]) === JSON.stringify([b.relics, b.acts]);

/**
 * `unsaved`: not everything reached the disk. `newer`: the disk holds a journey from a later version;
 * it is left alone and this visit is kept in memory.
 */
export type JourneyTrouble = 'unsaved' | 'newer';

interface JourneyStore {
  readonly journey: Journey;
  /** Grows when the whole journey was replaced: whatever was built from the old one must not be saved. */
  readonly epoch: number;
  /** Grows when another tab did that, the course included. */
  readonly foreign: number;
  readonly trouble: JourneyTrouble | null;
  keep(chapterId: string, relic: Relic): void;
  finishAct(app: string, act: string, origin: AppRecord['origin']): void;
  saveDraft(app: string, value: unknown): void;
  /** An import or a fresh start. */
  replace(next: Journey): void;
  /** Takes over what another tab has written. */
  adopt(): void;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function put(key: string, text: string): boolean {
  try {
    const to = storage();
    to?.setItem(key, text);
    return to !== null;
  } catch {
    return false;
  }
}

/**
 * Records and keepsakes are small and come first: when the disk is full, the largest drafts stay out.
 * Returns the drafts that did, or null if nothing could be written.
 */
function save(journey: Journey): readonly string[] | null {
  if (put(JOURNEY_KEY, JSON.stringify(journey))) return [];
  if (!storage()) return null;
  const size = (v: unknown) => JSON.stringify(v)?.length ?? 0;
  const drafts = Object.entries(journey.drafts).sort((a, b) => size(a[1]) - size(b[1]));
  const out: string[] = [];
  while (drafts.length) {
    out.push(drafts.pop()![0]);
    if (put(JOURNEY_KEY, JSON.stringify({ ...journey, drafts: Object.fromEntries(drafts) }))) return out;
  }
  return null;
}

export const useJourney = create<JourneyStore>((set, get) => {
  /** Drafts this tab knows and the disk does not. */
  const mine = new Set<string>();
  const eraOf = (j: Journey) => j.era ?? 0;
  const settle = (journey: Journey) => {
    const out = save(journey);
    if (out) mine.clear();
    for (const k of out ?? []) mine.add(k);
    set({ journey, trouble: out?.length === 0 ? null : 'unsaved' });
  };
  /** What cannot be read is moved to a place of its own. Without room for that it stays where it is. */
  const setAside = (found: Stored) => (found.is !== 'newer' && found.is !== 'damaged') || put(`${JOURNEY_KEY}:kept`, found.raw);
  /** Every change is made to what is on the disk now, which another tab may have written. */
  const write = (change: (j: Journey) => Journey) => {
    const found = look(storage());
    const here = get().journey;
    if (found.is === 'newer') return set({ journey: change(here), trouble: 'newer' });
    if (!setAside(found)) return set({ journey: change(here), trouble: 'unsaved' });
    // another tab has imported or cleared since: what was built from the old journey ends here
    if (found.is === 'ok' && eraOf(found.journey) > eraOf(here)) return get().adopt();
    // an import of this tab that found no room yet goes over the older one
    settle(change(found.is === 'ok' && eraOf(found.journey) === eraOf(here) ? mergeJourneys(found.journey, here, mine) : here));
  };
  const first = look(storage());
  return {
    journey: first.is === 'ok' ? first.journey : emptyJourney,
    epoch: 0,
    foreign: 0,
    trouble: first.is === 'newer' ? 'newer' : null,
    keep(chapterId, relic) {
      const prev = get().journey.relics[chapterId];
      if (prev && prev.kind === relic.kind && prev.caption === relic.caption && JSON.stringify(prev.data) === JSON.stringify(relic.data)) return;
      write((j) => ({ ...j, relics: { ...j.relics, [chapterId]: { ...relic, at: new Date().toISOString() } } }));
    },
    finishAct(app, act, origin) {
      const key = `${app}:${act}`;
      const settled = (j: Journey) => j.acts[key]?.origin === 'user' || (j.acts[key] && origin === 'auto');
      if (settled(get().journey)) return;
      write((j) => (settled(j) ? j : { ...j, acts: { ...j.acts, [key]: { completedAt: new Date().toISOString(), origin } } }));
    },
    saveDraft(app, value) {
      write((j) => ({ ...j, drafts: { ...j.drafts, [app]: value } }));
      // while nothing can be written the draft waits for the next save
      if (get().trouble) mine.add(app);
    },
    replace(next) {
      const found = look(storage());
      const era = Math.max(Date.now(), eraOf(get().journey) + 1, found.is === 'ok' ? eraOf(found.journey) + 1 : 0);
      const journey = { ...next, era };
      mine.clear();
      set({ epoch: get().epoch + 1 });
      if (setAside(found)) settle(journey);
      else set({ journey, trouble: 'unsaved' });
      if (get().trouble) for (const k of Object.keys(next.drafts)) mine.add(k);
    },
    adopt() {
      const found = look(storage());
      const here = get().journey;
      if (found.is === 'newer') set({ trouble: 'newer' });
      if (found.is !== 'ok' || eraOf(found.journey) < eraOf(here)) return;
      if (eraOf(found.journey) > eraOf(here)) {
        mine.clear();
        return set({ journey: found.journey, epoch: get().epoch + 1, foreign: get().foreign + 1, trouble: null });
      }
      const both = mergeJourneys(found.journey, here, mine);
      // two tabs wrote at the same moment and one record fell out: put it back
      if (!sameRecords(both, found.journey)) settle(both);
      else set({ journey: both });
    },
  };
});

/** Keeps the tabs of one browser on the same journey. */
export function startJourneySync(): () => void {
  const on = (e: StorageEvent) => e.key === JOURNEY_KEY && useJourney.getState().adopt();
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}
