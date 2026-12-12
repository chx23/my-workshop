import { Suspense, lazy, useEffect, useMemo, useSyncExternalStore } from 'react';
import { installSound, setSoundPlace, sfx } from './platform/audio/sfx.ts';
import { GUIDE_KEYS, usePrefs } from './platform/audio/prefs.ts';
import { useRoute } from './platform/router.ts';
import { LevelPage } from './platform/shell/LevelPage.tsx';
import { MapPage } from './platform/shell/MapPage.tsx';
import { TopBar } from './platform/shell/TopBar.tsx';
import { WorldPage } from './platform/shell/WorldPage.tsx';
import { startWorkspacePersistence, useWorkspace } from './platform/store.ts';
import { hasWebGL, resolveQuality, prefersReducedMotion } from './platform/three/quality.ts';
import { StageHost } from './platform/three/Surface.tsx';
import { TravelStatus } from './platform/transition/TravelStatus.tsx';
import { onTransitionBeat, setMotionOff, useTransitionState } from './platform/transition/runtime.ts';
import { ToastHost, installGlassLight } from './platform/ui/kit.tsx';
import './platform/shell/shell.css';

// Only players who have not finished the first-run guide download it.
const GuideHost = lazy(() => import('./platform/guide/Guide.tsx').then((m) => ({ default: m.GuideHost })));

function listenMotion(listener: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

export function App() {
  const systemReduced = useSyncExternalStore(listenMotion, prefersReducedMotion);
  const route = useRoute();
  const qualityMode = useWorkspace((s) => s.ws.quality);
  const quality = useMemo(() => resolveQuality(qualityMode), [qualityMode]);
  const webgl = useMemo(() => hasWebGL(), []);
  const transition = useTransitionState((s) => s.phase);

  useEffect(() => startWorkspacePersistence(), []);
  useEffect(() => installGlassLight(), []);
  useEffect(() => {
    installSound();
    return onTransitionBeat((phase, kind) => {
      if (phase === 'out') sfx('whoosh', { gain: kind === 'back' ? 0.7 : 1 });
      else if (phase === 'in' && kind !== 'pop') sfx('arrive');
    });
  }, []);
  const place = route.name === 'map' ? 'map' : route.world;
  useEffect(() => setSoundPlace(place), [place]);
  const motion = usePrefs((s) => s.motion);
  const guidePending = usePrefs((s) => GUIDE_KEYS.some((k) => !s.guide[k]));
  setMotionOff(motion === 'reduced');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.name]);

  return (
    <div className="app" data-quality={quality} data-transition={transition} data-motion={systemReduced ? 'reduced' : motion}>
      <TopBar route={route} />
      <StageHost>
        {!webgl ? (
          <div className="nowebgl" role="alert">
            你的浏览器没有开启 WebGL，三维舞台无法显示。请换用最新版 Chrome、Edge 或 Safari，或在浏览器设置里开启硬件加速。
          </div>
        ) : route.name === 'map' ? (
          <MapPage view={route.view} quality={quality} />
        ) : route.name === 'world' ? (
          <WorldPage key={route.world} world={route.world} quality={quality} />
        ) : (
          <LevelPage key={route.lessonId} lessonId={route.lessonId} quality={quality} />
        )}
      </StageHost>
      <TravelStatus />
      <ToastHost />
      {webgl && guidePending ? (
        <Suspense fallback={null}>
          <GuideHost route={route} />
        </Suspense>
      ) : null}
    </div>
  );
}
