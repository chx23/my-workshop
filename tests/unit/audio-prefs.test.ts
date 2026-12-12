import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from '../../src/platform/audio/prefs.ts';
import { installSound, setSoundPlace, sfx } from '../../src/platform/audio/sfx.ts';
import { fxFlags } from '../../src/platform/three/fxStore.ts';

describe('device preferences', () => {
  it('defaults to sound on and system motion', () => {
    expect(DEFAULT_PREFS).toEqual({ sound: true, motion: 'system', music: 54, effects: 72 });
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
    expect(on(4)).toEqual({ focusBlur: true, reflections: true, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(3)).toEqual({ focusBlur: false, reflections: true, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(2)).toEqual({ focusBlur: false, reflections: false, shadows: true, liveShadows: true, fullDpr: true });
    expect(on(1)).toEqual({ focusBlur: false, reflections: false, shadows: true, liveShadows: false, fullDpr: true });
    expect(on(0)).toEqual({ focusBlur: false, reflections: false, shadows: true, liveShadows: false, fullDpr: false });
  });

  it('never toggles shadow casting on the high tier (that would recompile every lit shader)', () => {
    for (let level = 0; level <= 4; level += 1) {
      for (const lite of [false, true]) for (const heavy of [false, true]) expect(fxFlags(level, true, lite, heavy).shadows).toBe(true);
    }
  });

  it('never enables effects on the low tier, and skips the costly ones for workspace or heavy scenes', () => {
    expect(fxFlags(4, false, false, false)).toEqual({ focusBlur: false, reflections: false, shadows: false, liveShadows: false, fullDpr: false });
    expect(fxFlags(4, true, true, false).reflections).toBe(false);
    expect(fxFlags(4, true, false, true)).toMatchObject({ reflections: false, liveShadows: false });
  });
});
