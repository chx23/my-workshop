import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import * as THREE from 'three';
import type { StageSet } from './sets/types.ts';

/**
 * A studio lighting environment built from a handful of emissive panels and pre-filtered once
 * with PMREM: no HDR download, no regeneration when a room is entered again. Every standard / physical material
 * in every scene picks it up through `scene.environment`, which is what turns flat-shaded slabs
 * into metal, glass and silicon. Each room (sets/) lists its own panels.
 */
function buildEnvScene(env: StageSet['env']): THREE.Scene {
  const s = new THREE.Scene();
  s.background = new THREE.Color('#04050c');
  for (const p of env.panels) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.size[0], p.size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.power), side: THREE.DoubleSide })
    );
    m.position.set(...p.at);
    m.lookAt(...(p.look ?? ([0, 0, 0] as const)));
    s.add(m);
  }
  // horizon gradient dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: new THREE.Color(env.top) }, hor: { value: new THREE.Color(env.horizon) }, bot: { value: new THREE.Color(env.bottom) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(hor, top, smoothstep(0.0,0.7,h)) : mix(hor, bot, smoothstep(0.0,0.25,-h)); gl_FragColor = vec4(c,1.0); }',
    })
  );
  s.add(dome);
  return s;
}

/** Rooms are few and visited again and again: each is filtered once per renderer and kept with it. */
interface Filter {
  /** Making one links four shaders: it is kept for the next room. */
  readonly pmrem: THREE.PMREMGenerator;
  /** By content: many stations of one world describe the same room. */
  readonly rooms: Map<string, THREE.Texture>;
}
const filters = new WeakMap<THREE.WebGLRenderer, Filter>();
function environmentOf(gl: THREE.WebGLRenderer, env: StageSet['env']): THREE.Texture {
  let filter = filters.get(gl);
  if (!filter) filters.set(gl, (filter = { pmrem: new THREE.PMREMGenerator(gl), rooms: new Map() }));
  const { top, horizon, bottom, panels } = env;
  const key = JSON.stringify([top, horizon, bottom, panels]);
  let texture = filter.rooms.get(key);
  if (!texture) {
    const scene = buildEnvScene(env);
    filter.rooms.set(key, (texture = filter.pmrem.fromScene(scene, 0.04).texture));
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
  return texture;
}

export function StudioEnvironment({ env, scale = 1 }: { env: StageSet['env']; scale?: number }) {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    scene.environment = environmentOf(gl, env);
    scene.environmentIntensity = env.intensity * scale;
  }, [gl, scene, env, scale]);
  return null;
}
