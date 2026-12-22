import { useThree } from '@react-three/fiber';
import { EffectComposerContext } from '@react-three/postprocessing';
import { N8AOPostPass } from 'n8ao/dist/N8AO.js';
import { useContext, useLayoutEffect, useState } from 'react';
import type { Camera, Scene } from 'three';

/**
 * One pass per renderer scene, never thrown away: the library's own dispose() leaves a render
 * target behind, and a new pass would compile its shaders again on every visit to a room.
 */
const passes = new WeakMap<Scene, { camera: Camera; pass: N8AOPostPass }>();
function passFor(scene: Scene, camera: Camera): N8AOPostPass {
  let known = passes.get(scene);
  if (known?.camera !== camera) passes.set(scene, (known = { camera, pass: new N8AOPostPass(scene, camera) }));
  return known.pass;
}

/** Contact shading for rooms. Its code (as large as a whole world's levels) loads with the first room. */
export function Occlusion({ radius, intensity, spare = false }: { radius: number; intensity: number; /** One of its own, for an effect chain beside the one on screen. */ spare?: boolean }) {
  const { scene, camera } = useThree();
  const [own] = useState(() => (spare ? new N8AOPostPass(scene, camera) : null));
  const pass = own ?? passFor(scene, camera);
  useLayoutEffect(() => {
    Object.assign(pass.configuration, { aoRadius: radius, intensity, distanceFalloff: 0.6, halfRes: true });
    pass.setQualityMode('Medium');
  }, [pass, radius, intensity]);
  const { composer } = useContext(EffectComposerContext);
  useLayoutEffect(
    () => () => {
      // Outside the rooms only the shaders are kept; the composer sizes the pass again when it is added.
      pass.setSize(2, 2);
      // The composer has now dropped the depth texture this pass asked for. Its multisampled buffers
      // must be rebuilt without it, or every later frame fails to resolve and the picture stands still.
      queueMicrotask(() => {
        composer?.inputBuffer.dispose();
        composer?.outputBuffer.dispose();
      });
    },
    [pass, composer]
  );
  return <primitive object={pass} dispose={null} />;
}
