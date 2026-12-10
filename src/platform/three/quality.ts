import type { QualityMode, ResolvedQuality } from '../contracts.ts';

let webglCache: boolean | null = null;

export function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const canvas = document.createElement('canvas');
    webglCache = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    webglCache = false;
  }
  return webglCache;
}

function urlOverride(): ResolvedQuality | null {
  try {
    const q = new URLSearchParams(window.location.search).get('quality');
    return q === 'low' || q === 'high' ? q : null;
  } catch {
    return null;
  }
}

/** `auto` picks high on machines with ≥ 8 logical cores and a non-mobile UA, else low. */
export function resolveQuality(mode: QualityMode): ResolvedQuality {
  const forced = urlOverride();
  if (forced) return forced;
  if (mode !== 'auto') return mode;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
  const mobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return cores >= 8 && !mobile && !reduced ? 'high' : 'low';
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
