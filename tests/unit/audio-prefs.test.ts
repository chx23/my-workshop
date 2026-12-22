import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from '../../src/platform/audio/prefs.ts';
import { installSound, setSoundPlace, sfx } from '../../src/platform/audio/sfx.ts';
import { fxFlags } from '../../src/platform/three/fxStore.ts';

describe('device preferences', () => {
  it('defaults to sound on and system motion', () => {
    expect(DEFAULT_PREFS).toEqual({ sound: true, motion: 'system', music: 54, effects: 72, guide: { welcome: false, home: false, world: false, level: false }, editor: false, opening: false });
    expect(parsePrefs('{"opening":true}').opening).toBe(true);
    expect(parsePrefs('{"opening":1}').opening).toBe(false);
    expect(parsePrefs('{"editor":true}').editor).toBe(true);
    expect(parsePrefs('{"editor":"yes"}').editor).toBe(false);
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
  });

  it('keeps valid fields and repairs invalid ones', () => {
    expect(parsePrefs('{"sound":false,"motion":"reduced"}')).toEqual({ ...DEFAULT_PREFS, sound: false, motion: 'reduced' });
    expect(parsePrefs('{"sound":"no","motion":"wild"}')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"sound":false}')).toEqual({ ...DEFAULT_PREFS, sound: false, motion: 'system' });
  });

  it('retains independent zero volumes and rejects bad ranges without losing mute', () => {
    expect(parsePrefs('{"sound":false,"music":0,"effects":100}')).toEqual({ ...DEFAULT_PREFS, sound: false, music: 0, effects: 100 });
    expect(parsePrefs('{"music":101,"effects":0}')).toEqual({ ...DEFAULT_PREFS, effects: 0 });
    expect(parsePrefs('{"music":-3,"effects":"50"}')).toEqual(DEFAULT_PREFS);
  });

  it('survives corrupt storage', () => {
    expect(parsePrefs('{not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('42')).toEqual(DEFAULT_PREFS);
  });
});

describe('sound facade without a browser', () => {
  it('is a silent no-op where there is no window or WebAudio', () => {
    expect(() => {
      installSound();
      setSoundPlace('cpu');
      sfx('success');
      sfx('pluck');
    }).not.toThrow();
  });
});

describe('effect ladder', () => {
  it('drops focus blur first, then reflections, then shadows, then full resolution', () => {
    const on = (level: number) => fxFlags(level, true, false, false);
    expect(on(4)).toEqual({ focusBlur: true, reflections: true, occlusion: true, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(3)).toEqual({ focusBlur: false, reflections: true, occlusion: true, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(2)).toEqual({ focusBlur: false, reflections: false, occlusion: true, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(1)).toEqual({ focusBlur: false, reflections: false, occlusion: false, shadows: true, liveShadows: false, fullDpr: true });
    expect(on(0)).toEqual({ focusBlur: false, reflections: false, occlusion: false, shadows: true, liveShadows: false, fullDpr: false });
  });

  it('never toggles shadow casting on the high tier (that would recompile every lit shader)', () => {
    for (let level = 0; level <= 4; level += 1) {
      for (const lite of [false, true]) for (const heavy of [false, true]) expect(fxFlags(level, true, lite, heavy).shadows).toBe(true);
    }
  });

  it('never enables effects on the low tier, and skips the costly ones for workspace or heavy scenes', () => {
    expect(fxFlags(4, false, false, false)).toEqual({ focusBlur: false, reflections: false, occlusion: false, shadows: false, liveShadows: false, fullDpr: false });
    expect(fxFlags(4, true, true, false)).toMatchObject({ reflections: false, occlusion: false });
    expect(fxFlags(4, true, false, true)).toMatchObject({ reflections: false, liveShadows: false });
  });
});

describe('first-run guide preference', () => {
  it('treats a save from before the guide existed as not yet seen, keeping its other choices', () => {
    expect(parsePrefs('{"sound":false,"motion":"reduced","music":10,"effects":20}')).toEqual({
      sound: false,
      motion: 'reduced',
      music: 10,
      effects: 20,
      guide: { welcome: false, home: false, world: false, level: false },
      editor: false, opening: false,
    });
  });

  it('reads each part on its own and only accepts true', () => {
    expect(parsePrefs('{"guide":{"welcome":true,"home":true,"world":"yes","level":1}}').guide).toEqual({ welcome: true, home: true, world: false, level: false });
    expect(parsePrefs('{"guide":"done"}').guide).toEqual(DEFAULT_PREFS.guide);
    expect(parsePrefs('{"guide":null}').guide).toEqual(DEFAULT_PREFS.guide);
  });
});
