import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect } from 'react';
import * as THREE from 'three';

/**
 * A studio lighting environment built from a handful of emissive panels and pre-filtered once
 * with PMREM — no HDR download, no per-render regeneration. Every standard / physical material
 * in every scene picks it up through `scene.environment`, which is what turns flat-shaded slabs
 * into metal, glass and silicon.
 */
function buildEnvScene(): THREE.Scene {
  const s = new THREE.Scene();
  s.background = new THREE.Color('#04050c');
  const panel = (w: number, h: number, color: string, power: number, pos: [number, number, number], look: [number, number, number] = [0, 0, 0]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    s.add(m);
  };
  // horizon gradient dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.10,0.11,0.22); vec3 hor = vec3(0.16,0.12,0.30); vec3 bot = vec3(0.01,0.012,0.03); vec3 c = h > 0.0 ? mix(hor, top, smoothstep(0.0,0.7,h)) : mix(hor, bot, smoothstep(0.0,0.25,-h)); gl_FragColor = vec4(c,1.0); }',
    })
  );
  s.add(dome);
  panel(18, 18, '#ffffff', 2.2, [0, 16, 0]); // overhead softbox
  panel(5, 22, '#cfd6ff', 3.5, [17, 6, 4]); // key strip
  panel(3, 18, '#57e3f0', 2.4, [-17, 5, -2]); // cyan rim
  panel(16, 3, '#a285ff', 2.0, [0, 3, -18]); // violet back band
  panel(14, 1.2, '#f5c451', 1.6, [0, 1.2, 18]); // warm front kicker
  return s;
}

export function StudioEnvironment({ intensity = 0.55 }: { intensity?: number }) {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = buildEnvScene();
    const rt = pmrem.fromScene(envScene, 0.04);
    scene.environment = rt.texture;
    return () => {
      if (scene.environment === rt.texture) scene.environment = null;
      rt.dispose();
      pmrem.dispose();
      envScene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    };
  }, [gl, scene]);
  useEffect(() => {
    scene.environmentIntensity = intensity;
  }, [scene, intensity]);
  return null;
}
