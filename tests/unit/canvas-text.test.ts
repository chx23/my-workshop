import { afterEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_CODE, CANVAS_UI, drawWithFonts } from '../../src/platform/three/canvasText.ts';

const g = globalThis as { document?: unknown };
afterEach(() => {
  delete g.document;
});

describe('canvas text uses the bundled faces', () => {
  it('names the families the app actually bundles, Chinese included', () => {
    expect(CANVAS_UI).toMatch(/^"Space Grotesk Variable", "Noto Sans SC Variable"/);
    expect(CANVAS_CODE).toMatch(/^"JetBrains Mono Variable", "Noto Sans SC Variable"/);
  });

  it('draws once when the glyphs are ready', () => {
    g.document = { fonts: { check: () => true, load: vi.fn() } };
    const draw = vi.fn();
    const tex = { needsUpdate: false };
    drawWithFonts([`700 32px ${CANVAS_UI}`], '全加器', draw, tex);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(tex.needsUpdate).toBe(false);
  });

  it('draws again and re-uploads once a missing face has loaded', async () => {
    const load = vi.fn(() => Promise.resolve([]));
    g.document = { fonts: { check: () => false, load } };
    const draw = vi.fn();
    const tex = { needsUpdate: false };
    drawWithFonts([`700 32px ${CANVAS_UI}`], '全加器', draw, tex);
    expect(load).toHaveBeenCalledWith(`700 32px ${CANVAS_UI}`, '全加器');
    await new Promise((r) => setTimeout(r, 0));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(tex.needsUpdate).toBe(true);
  });

  it('loads only the faces that are not ready yet', () => {
    const load = vi.fn(() => Promise.resolve([]));
    g.document = { fonts: { check: (f: string) => f.startsWith('700'), load } };
    drawWithFonts([`700 32px ${CANVAS_UI}`, `500 32px ${CANVAS_UI}`], '全加器', vi.fn(), { needsUpdate: false });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(`500 32px ${CANVAS_UI}`, '全加器');
  });

  it('draws once and stops outside a browser', () => {
    const draw = vi.fn();
    drawWithFonts([`700 32px ${CANVAS_UI}`], 'A', draw, { needsUpdate: false });
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('keeps the first drawing when a face fails to load', async () => {
    g.document = { fonts: { check: () => false, load: () => Promise.reject(new Error('offline')) } };
    const draw = vi.fn();
    const tex = { needsUpdate: false };
    drawWithFonts([`700 32px ${CANVAS_CODE}`], 'R0', draw, tex);
    await new Promise((r) => setTimeout(r, 0));
    expect(draw).toHaveBeenCalledTimes(1);
    expect(tex.needsUpdate).toBe(false);
  });
});
