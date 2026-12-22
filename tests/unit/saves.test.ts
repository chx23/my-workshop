import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enter, reduce, restore, serialize } from '../../src/apps/arm/model.ts';
import { MAX_POINTS, MAX_STROKES } from '../../src/apps/arm/engine/ink.ts';
import type { Journey } from '../../src/platform/journey.ts';

const KEY = 'cs-workshop:journey:v1';
const at = '2026-12-22T00:00:00.000Z';

/** One browser's disk, shared by its tabs, with a limit like the real one. */
function disk(limit = 5_000_000) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k: string, v: string) {
      let used = v.length;
      for (const [other, text] of data) if (other !== k) used += text.length;
      if (used > limit) throw new DOMException('full', 'QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  };
}
let local = disk();
const saved = (): Journey => JSON.parse(local.data.get(KEY)!);
/** A page of its own: the module starts again and reads the disk. */
async function tab() {
  vi.resetModules();
  const { useJourney } = await import('../../src/platform/journey.ts');
  return useJourney;
}
beforeEach(() => {
  local = disk();
  vi.stubGlobal('localStorage', local);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('journey on the disk', () => {
  it('an import is refused whole when its journey is damaged or from a later version', async () => {
    const { parseJourney } = await import('../../src/platform/journey.ts');
    for (const bad of [null, 3, [], {}, { version: 2 }, { version: '1' }, { version: 1, acts: [] }, { version: 1, drafts: 'x' }]) expect(parseJourney(bad).ok, JSON.stringify(bad)).toBe(false);
    expect(parseJourney({ version: 1 })).toEqual({ ok: true, value: { version: 1, relics: {}, acts: {}, drafts: {} } });
  });

  it('never writes over a journey from a later version, unless the player imports or clears', async () => {
    const later = JSON.stringify({ version: 2, everything: 'new' });
    local.data.set(KEY, later);
    const a = await tab();
    expect(a.getState().trouble).toBe('newer');
    a.getState().finishAct('arm', 'play', 'user');
    a.getState().saveDraft('arm', { v: 1 });
    expect(local.data.get(KEY)).toBe(later);
    expect(a.getState().journey.acts['arm:play'].origin).toBe('user');
    a.getState().replace({ version: 1, relics: {}, acts: {}, drafts: {} });
    expect(saved().version).toBe(1);
    expect(local.data.get(`${KEY}:kept`)).toBe(later);
  });

  it('sets a damaged save aside before starting a new one', async () => {
    local.data.set(KEY, '{broken');
    const a = await tab();
    a.getState().saveDraft('arm', { v: 1 });
    expect(saved().drafts).toEqual({ arm: { v: 1 } });
    expect(local.data.get(`${KEY}:kept`)).toBe('{broken');
  });

  it('two tabs add to one journey instead of writing over each other', async () => {
    const a = await tab(), b = await tab();
    a.getState().finishAct('arm', 'play', 'user');
    a.getState().keep('D01', { kind: 'byte', data: { pattern: 75 }, caption: 'x' });
    b.getState().saveDraft('disk', { v: 1 });
    b.getState().finishAct('arm', 'play', 'auto');
    b.getState().finishAct('disk', 'play', 'auto');
    a.getState().finishAct('disk', 'play', 'user');
    expect(saved().acts).toMatchObject({ 'arm:play': { origin: 'user' }, 'disk:play': { origin: 'user' } });
    expect(saved().relics.D01.caption).toBe('x');
    expect(saved().drafts).toEqual({ disk: { v: 1 } });
    b.getState().adopt();
    expect(b.getState().journey).toEqual(saved());
    expect(b.getState().epoch).toBe(0);
  });

  it('a tab that is still open cannot bring back what another one cleared', async () => {
    const a = await tab(), b = await tab();
    a.getState().finishAct('arm', 'play', 'user');
    b.getState().adopt();
    vi.useFakeTimers({ now: Date.now() + 5 });
    a.getState().replace({ version: 1, relics: {}, acts: {}, drafts: {} });
    vi.useRealTimers();
    b.getState().saveDraft('arm', { v: 1, old: true });
    expect(saved()).toMatchObject({ acts: {}, drafts: {} });
    expect(b.getState().epoch).toBe(1);
    // from here on the two are on the same journey again
    b.getState().finishAct('disk', 'play', 'user');
    expect(Object.keys(saved().acts)).toEqual(['disk:play']);
  });

  it('the largest drawing the arm accepts fits, and other progress is saved after it', async () => {
    const line = Array.from({ length: MAX_POINTS }, (_, i) => [0.111 + (i % 2) * 0.5, 0.123 + (i % 7) * 0.111] as const);
    let s = enter(restore(), 'play');
    for (let digit = 1; digit <= 8; digit += 1) for (let n = 0; n < MAX_STROKES; n += 1) s = reduce(s, { type: 'stroke', digit, points: line });
    const draft = serialize(s);
    expect(JSON.stringify(draft).length).toBeGreaterThan(400_000);
    const a = await tab();
    a.getState().saveDraft('arm', draft);
    a.getState().finishAct('disk', 'play', 'user');
    expect(a.getState().trouble).toBeNull();
    expect(saved().acts['disk:play'].origin).toBe('user');
    expect(restore(saved().drafts.arm).ink).toEqual(s.ink);
  });

  it('on a full disk records come before large drafts, the player is told, and all is saved once there is room', async () => {
    local = disk(3000);
    vi.stubGlobal('localStorage', local);
    const a = await tab();
    a.getState().saveDraft('disk', { v: 1 });
    a.getState().saveDraft('arm', { v: 1, ink: 'x'.repeat(4000) });
    expect(a.getState().trouble).toBe('unsaved');
    a.getState().finishAct('disk', 'play', 'user');
    expect(saved()).toMatchObject({ acts: { 'disk:play': { origin: 'user' } }, drafts: { disk: { v: 1 } } });
    expect(saved().drafts).not.toHaveProperty('arm');
    expect(a.getState().journey.drafts).toHaveProperty('arm');
    a.getState().saveDraft('arm', { v: 1, ink: 'x' });
    expect(a.getState().trouble).toBeNull();
    expect(Object.keys(saved().drafts).sort()).toEqual(['arm', 'disk']);
  });
});

describe('journey on the disk, when things go wrong', () => {
  const empty: Journey = { version: 1, relics: {}, acts: {}, drafts: {} };

  it('keeps an unreadable save in place when there is no room to set it aside', async () => {
    const broken = '{' + 'x'.repeat(1800);
    local = disk(3000);
    vi.stubGlobal('localStorage', local);
    local.data.set(KEY, broken);
    const a = await tab();
    a.getState().finishAct('arm', 'play', 'user');
    a.getState().replace(empty);
    expect(local.data.get(KEY)).toBe(broken);
    expect(a.getState().trouble).toBe('unsaved');
  });

  it('an import that found no room is not undone by the older journey, and is written once there is room', async () => {
    const a = await tab();
    a.getState().finishAct('arm', 'play', 'user');
    const room = local.setItem;
    local.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    a.getState().replace({ ...empty, acts: { 'sound:play': { completedAt: at, origin: 'user' } }, drafts: { sound: { v: 1 } } });
    expect(a.getState().trouble).toBe('unsaved');
    a.getState().adopt();
    expect(Object.keys(a.getState().journey.acts)).toEqual(['sound:play']);
    local.setItem = room;
    a.getState().saveDraft('disk', { v: 1 });
    expect(a.getState().trouble).toBeNull();
    expect(Object.keys(saved().acts)).toEqual(['sound:play']);
    expect(Object.keys(saved().drafts).sort()).toEqual(['disk', 'sound']);
  });

  it('a record that fell out when two tabs wrote at the same moment is put back, once', async () => {
    const a = await tab(), b = await tab();
    a.getState().saveDraft('arm', { v: 1 });
    const before = local.data.get(KEY)!;
    b.getState().finishAct('disk', 'play', 'user');
    b.getState().keep('D01', { kind: 'byte', data: { pattern: 1 }, caption: 'x' });
    // the first tab had read the disk just before, and writes what it read
    local.data.set(KEY, before);
    b.getState().adopt();
    expect(saved().acts['disk:play'].origin).toBe('user');
    expect(saved().relics.D01.caption).toBe('x');
    // both know everything now, and neither writes again
    const write = vi.spyOn(local, 'setItem');
    a.getState().adopt();
    b.getState().adopt();
    a.getState().adopt();
    expect(write).not.toHaveBeenCalled();
    expect(a.getState().journey).toEqual(b.getState().journey);
  });

  it('a tab with one unsaved draft does not put its old copy over what another tab saved', async () => {
    local = disk(3000);
    vi.stubGlobal('localStorage', local);
    const a = await tab(), b = await tab();
    a.getState().saveDraft('sound', { rate: 4000 });
    a.getState().saveDraft('arm', { ink: 'x'.repeat(4000) });
    expect(a.getState().trouble).toBe('unsaved');
    b.getState().adopt();
    b.getState().saveDraft('sound', { rate: 8000 });
    a.getState().saveDraft('arm', { ink: 'x' });
    expect(saved().drafts).toEqual({ sound: { rate: 8000 }, arm: { ink: 'x' } });
  });
});

describe('course save in two tabs', () => {
  it('keeps what each tab changed, and the better record of a lesson both passed', async () => {
    const { mergeWorkspaces } = await import('../../src/platform/store.ts');
    const { createDefaultWorkspace } = await import('../../src/platform/storage.ts');
    const done = (lessonId: string, origin: 'user' | 'auto', stars?: number) => ({ lessonId, origin, completedAt: at, hintsUsed: 0, ...(stars ? { stars } : {}) });
    const last = { ...createDefaultWorkspace(), completions: { D01: done('D01', 'user') }, drafts: { 'v3:D01': 1, 'auto:v3:D02': true } };
    const theirs = { ...last, quality: 'high' as const, completions: { ...last.completions, D02: done('D02', 'user', 3), D03: done('D03', 'user') }, drafts: { ...last.drafts, 'v3:D03': 'theirs' } };
    const mine = { ...last, unlockMode: 'demo' as const, completions: { ...last.completions, D02: done('D02', 'auto'), D04: done('D04', 'user') }, drafts: { 'v3:D01': 2 } };
    const both = mergeWorkspaces(theirs, last, mine);
    expect(Object.keys(both.completions).sort()).toEqual(['D01', 'D02', 'D03', 'D04']);
    expect(both.completions.D02).toMatchObject({ origin: 'user', stars: 3 });
    expect(both.drafts).toEqual({ 'v3:D01': 2, 'v3:D03': 'theirs' });
    expect(both).toMatchObject({ quality: 'high', unlockMode: 'demo' });
    // clearing here clears what was known here
    expect(mergeWorkspaces(last, last, createDefaultWorkspace())).toMatchObject({ completions: {}, drafts: {} });
  });
});

describe('the microphone', () => {
  it('closes at once when the player leaves while the recorder is still loading, and never records', async () => {
    vi.resetModules();
    const track = { stop: vi.fn() };
    let loaded = () => undefined as void;
    const source = vi.fn();
    vi.doMock('../../src/apps/sound/ui/player.ts', () => ({
      audioContext: () => ({ sampleRate: 48_000, audioWorklet: { addModule: () => new Promise<void>((done) => (loaded = done)) }, createMediaStreamSource: source }),
    }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) } });
    const { listen } = await import('../../src/apps/sound/ui/microphone.ts');
    const leave = new AbortController();
    const heard = listen(leave.signal);
    const refused = expect(heard).rejects.toThrow('录音停下了');
    await new Promise((r) => setTimeout(r, 0));
    expect(track.stop).not.toHaveBeenCalled();
    leave.abort();
    expect(track.stop).toHaveBeenCalled();
    loaded();
    await refused;
    expect(source).not.toHaveBeenCalled();
    vi.doUnmock('../../src/apps/sound/ui/player.ts');
  });
});
