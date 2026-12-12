import { useEffect, useMemo } from 'react';
import { installSound, setSoundPlace, sfx } from './platform/audio/sfx.ts';
import { usePrefs } from './platform/audio/prefs.ts';
import { useRoute } from './platform/router.ts';
import { LevelPage } from './platform/shell/LevelPage.tsx';
import { MapPage } from './platform/shell/MapPage.tsx';
import { TopBar } from './platform/shell/TopBar.tsx';
import { WorldPage } from './platform/shell/WorldPage.tsx';
import { startWorkspacePersistence, useWorkspace } from './platform/store.ts';
import { hasWebGL, resolveQuality } from './platform/three/quality.ts';
import { StageHost } from './platform/three/Surface.tsx';
import { Veil } from './platform/transition/Veil.tsx';
import { onTransitionBeat, setMotionOff, useTransitionState } from './platform/transition/runtime.ts';
import { ToastHost, installGlassLight } from './platform/ui/kit.tsx';
import './platform/shell/shell.css';

export function App() {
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
  setMotionOff(motion === 'reduced');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.name]);

  return (
    <div className="app" data-quality={quality} data-transition={transition} data-motion={motion}>
      <TopBar route={route} />
      <StageHost>
      {!webgl ? (
        <div className="nowebgl" role="alert">
          你的浏览器没有开启 WebGL，三维舞台无法显示。请换用最新版 Chrome、Edge 或 Safari，或在浏览器设置里开启硬件加速。
        </div>
      ) : route.name === 'map' ? (
        <MapPage quality={quality} />
      ) : route.name === 'world' ? (
        <WorldPage key={route.world} world={route.world} quality={quality} />
      ) : (
        <LevelPage key={route.lessonId} lessonId={route.lessonId} quality={quality} />
      )}
      </StageHost>
      <Veil />
      <ToastHost />
    </div>
  );
}
