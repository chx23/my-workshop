import { describe, expect, it } from 'vitest';
import { APP_BY_ID } from '../../src/platform/apps.ts';
import { CATALOG, LESSON_BY_ID } from '../../src/platform/catalog.ts';
import { chapterByStep, chapterProgress, chapterRecords, chapters, continueAt, earned } from '../../src/platform/chapters.ts';
import { isLessonUnlocked, WORLD_IDS, type CompletionRecord } from '../../src/platform/contracts.ts';
import { createDefaultWorkspace } from '../../src/platform/storage.ts';
import { JOURNEY_KEY, emptyJourney, loadJourney, readJourney, useJourney } from '../../src/platform/journey.ts';
import { appProgress, journeyChapters, LEGS, stopAfter, stopAfterApp } from '../../src/platform/journeys.ts';

const steps = CATALOG.filter((l) => l.kind !== 'sandbox');
const done = (id: string, origin: CompletionRecord['origin'] = 'user'): CompletionRecord => ({ lessonId: id, completedAt: '2026-12-01T00:00:00.000Z', origin, stars: 3 }) as unknown as CompletionRecord;
const records = (ids: readonly string[], origin: CompletionRecord['origin'] = 'user') => Object.fromEntries(ids.map((id) => [id, done(id, origin)]));
const workspace = (completions: Record<string, CompletionRecord>, unlockMode: 'guided' | 'demo' = 'guided') => ({ ...createDefaultWorkspace(), unlockMode, completions });

describe('chapters', () => {
  it('puts each of the 73 checkpoints in exactly one of 25 chapters', () => {
    const own = chapters.filter((c) => c.story);
    const all = own.flatMap((c) => c.stepIds);
    expect(own).toHaveLength(25);
    expect(all).toHaveLength(73);
    expect([...all].sort()).toEqual(steps.map((l) => l.id).sort());
    for (const c of own) for (const id of c.stepIds) expect(LESSON_BY_ID[id].world, id).toBe(c.world);
    for (const l of CATALOG) expect(chapterByStep[l.id].stepIds, l.id).toContain(l.id);
    expect(new Set(own.map((c) => c.world))).toEqual(new Set(WORLD_IDS));
  });

  it('hands every open question on to the next chapter of the journey', () => {
    expect(journeyChapters.map((c) => c.id).sort()).toEqual(chapters.filter((c) => c.story).map((c) => c.id).sort());
    for (const c of journeyChapters) for (const line of [c.story!.thread, c.story!.opens, c.story!.leaves, c.story!.relic]) expect(line.length, c.id).toBeGreaterThan(2);
    // following the way on from the first chapter visits every leg and then stops
    for (const leg of LEGS) {
      leg.chapters.slice(0, -1).forEach((id, i) => expect(stopAfter(id)?.route).toMatchObject({ lessonId: leg.chapters[i + 1] }));
      for (const id of leg.apps) expect(APP_BY_ID[id], id).toBeDefined();
    }
    expect(stopAfter('I01')?.route).toMatchObject({ lessonId: 'N01' });
    expect(stopAfter('N05')?.route).toMatchObject({ name: 'app', appId: 'arm' });
    expect(stopAfter('T04')?.route).toMatchObject({ name: 'app', appId: 'lock' });
    // an application is not a dead end: the leg goes on, then the next leg begins
    expect(stopAfter('D04')?.route).toMatchObject({ name: 'app', appId: 'sound' });
    for (const [i, leg] of LEGS.entries()) {
      const last = leg.apps.at(-1);
      if (last) expect(stopAfterApp(last)?.route ?? null).toEqual(LEGS[i + 1] ? expect.objectContaining({ lessonId: LEGS[i + 1].chapters[0] }) : null);
      leg.apps.slice(0, -1).forEach((id, k) => expect(stopAfterApp(id)?.route).toMatchObject({ appId: leg.apps[k + 1] }));
    }
  });

  it('never locks a checkpoint that the earlier order had opened', () => {
    const before = new Map<string, readonly string[]>();
    for (const l of steps) before.set(l.id, l.earlierPrerequisiteIds ?? l.prerequisiteIds);
    // in the earlier version every checkpoint waited for its neighbour of the same series, or for none
    for (const [id, ids] of before) {
      const [, series, n] = /^([A-Z]+)(\d+)$/.exec(id)!;
      for (const p of ids) if (p.startsWith(series) && /^\d+$/.test(p.slice(series.length))) expect(Number(p.slice(series.length)), id).toBe(Number(n) - 1);
      expect(isLessonUnlocked(LESSON_BY_ID[id], records(ids), 'guided'), id).toBe(true);
    }
    expect(steps.filter((l) => l.earlierPrerequisiteIds).map((l) => l.id).sort()).toEqual(['A05', 'C07', 'DS03', 'DS04']);
  });

  it('opens an old save at the first act that is still missing', () => {
    const c = chapterByStep.D01;
    expect(continueAt(c, workspace({}))).toBe('D01');
    expect(continueAt(c, workspace(records(['D01'])))).toBe('D02');
    // sparse progress made while everything was unlocked
    expect(continueAt(c, workspace(records(['D01', 'D03']), 'demo'))).toBe('D02');
    // everything seen, but the second act only as a demonstration
    expect(continueAt(c, workspace({ ...records(['D01', 'D03']), ...records(['D02'], 'auto') }))).toBe('D02');
  });

  it('counts a chapter as earned only when the player passed every act', () => {
    const c = chapterByStep.D01;
    const watched = workspace({ ...records(['D01', 'D02']), ...records(['D03'], 'auto') });
    expect(earned(watched.completions, c)).toBe(false);
    expect(chapterProgress(watched).completed).toBe(0);
    expect(chapterRecords(watched).D01.origin).toBe('auto');
    const own = workspace(records(['D01', 'D02', 'D03']));
    expect(chapterProgress(own)).toMatchObject({ completed: 1, total: 25 });
    expect(chapterRecords(own).D01.origin).toBe('user');
    expect(chapterRecords(workspace(records(['D01', 'D02']))).D01).toBeUndefined();
    expect(chapterProgress(workspace(records(steps.map((l) => l.id)))).completed).toBe(25);
  });
});

describe('journey save', () => {
  it('keeps the readable entries of a damaged save', () => {
    const at = '2026-12-22T00:00:00.000Z';
    const read = readJourney({
      version: 1,
      relics: { D01: { kind: 'byte', data: 75, caption: '01001011', at }, D04: { kind: 4, caption: 'x', at }, __proto__x: 3 },
      acts: { 'arm:play': { completedAt: at, origin: 'user' }, 'arm:build': { completedAt: 'soon', origin: 'user' }, 'arm:inspect': { completedAt: at, origin: 'someone' } },
      drafts: { arm: { v: 1 }, 'bad key!': 1 },
    });
    expect(Object.keys(read.relics)).toEqual(['D01']);
    expect(Object.keys(read.acts)).toEqual(['arm:play']);
    expect(read.drafts).toEqual({ arm: { v: 1 } });
    for (const junk of [null, 3, [], 'x', { version: 2 }, { version: 1, relics: [], acts: 7 }]) expect(readJourney(junk)).toEqual(emptyJourney);
    expect(loadJourney({ getItem: (k) => (k === JOURNEY_KEY ? '{broken' : null) })).toEqual(emptyJourney);
  });

  it('never replaces an act the player passed with a demonstration', () => {
    const { finishAct, replace } = useJourney.getState();
    replace(emptyJourney);
    finishAct('arm', 'play', 'auto');
    expect(useJourney.getState().journey.acts['arm:play'].origin).toBe('auto');
    finishAct('arm', 'play', 'user');
    finishAct('arm', 'play', 'auto');
    expect(useJourney.getState().journey.acts['arm:play'].origin).toBe('user');
    expect(appProgress(useJourney.getState().journey)).toEqual({ total: 7, completed: 0 });
    finishAct('arm', 'inspect', 'user');
    finishAct('arm', 'build', 'user');
    expect(appProgress(useJourney.getState().journey).completed).toBe(1);
    replace(emptyJourney);
  });
});
