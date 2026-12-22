import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { OUT_RATE } from '../engine/render.ts';
import { playing } from '../ui/player.ts';

const N = 512;

/** Where a steady picture begins: the last upward crossing of zero before `at`. */
export function trigger(data: ArrayLike<number>, at: number, span: number): number {
  const from = Math.max(1, Math.min(data.length - span - 1, at));
  for (let i = from; i > Math.max(1, from - span * 2); i -= 1) if (data[i - 1] <= 0 && data[i] > 0) return i;
  return from;
}

/**
 * A cathode-ray tube. The beam is drawn from the very samples that are sounding: a short row of
 * heights is uploaded each frame, and the shader measures the distance to the line through them.
 * Fast edges glow fainter, as on a real tube.
 */
export function Scope({ position, rotation, scale = 1, milliseconds = 8, active }: { position: V3; rotation?: V3; scale?: number; milliseconds?: number; active: boolean }) {
  const { row, texture, screen } = useMemo(() => {
    const row = new Float32Array(N);
    const texture = new THREE.DataTexture(row, N, 1, THREE.RedFormat, THREE.FloatType);
    texture.needsUpdate = true;
    const screen = new THREE.ShaderMaterial({
      uniforms: { row: { value: texture }, on: { value: 0 }, time: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D row; uniform float on; uniform float time; varying vec2 p;
        float at(int i){ return texelFetch(row, ivec2(clamp(i, 0, ${N - 1}), 0), 0).r * 0.78; }
        void main(){
          float r = length(p);
          vec2 g = abs(fract(p * 4.0 + 0.5) - 0.5) / fwidth(p * 4.0);
          float grid = (1.0 - min(1.0, min(g.x, g.y))) * 0.10;
          vec2 a = abs(p) / fwidth(p);
          grid += (1.0 - min(1.0, min(a.x, a.y))) * 0.12;
          float x = (p.x * 0.5 + 0.5) * ${N - 1}.0;
          int c = int(floor(x));
          float light = 0.0;
          float dx = 2.0 / ${N - 1}.0;
          for (int k = -7; k <= 7; k++) {
            vec2 s = vec2(float(c + k) * dx - 1.0, at(c + k)), e = vec2(s.x + dx, at(c + k + 1));
            vec2 d = e - s, q = p - s;
            float h = clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
            float l = length(q - d * h);
            light = max(light, (exp(-l * l * 5200.0) + exp(-l * l * 420.0) * 0.28) * mix(1.0, 0.55, smoothstep(0.02, 0.4, abs(d.y))));
          }
          float edge = 1.0 - smoothstep(0.93, 1.0, r);
          vec3 glass = vec3(0.012, 0.045, 0.036) * (1.25 - r * 0.7);
          vec3 green = vec3(0.32, 1.0, 0.62);
          float flicker = 0.94 + 0.06 * sin(time * 70.0);
          gl_FragColor = vec4((glass + green * grid * 0.5 + green * light * mix(0.5, 1.7, on) * flicker) * edge, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    return { row, texture, screen };
  }, []);
  useEffect(() => () => (texture.dispose(), screen.dispose()), [texture, screen]);
  useFrame(({ clock }) => {
    if (!active) return;
    const now = playing();
    screen.uniforms.time.value = clock.elapsedTime;
    screen.uniforms.on.value += ((now ? 1 : 0) - screen.uniforms.on.value) * 0.2;
    if (now) {
      const { data, gain } = now.clip, x = data[0];
      const span = (OUT_RATE * milliseconds) / 1000;
      const from = trigger(x, Math.floor(now.at * OUT_RATE), span);
      // held, not smoothed: a staircase must look like one
      for (let i = 0; i < N; i += 1) row[i] = Math.max(-1.2, Math.min(1.2, (x[from + Math.floor((i / N) * span)] ?? 0) / gain));
    } else for (let i = 0; i < N; i += 1) row[i] *= 0.7;
    texture.needsUpdate = true;
  });
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} scale={scale}>
      <Block mat="enamel" tint="#6f7f73" size={[3.0, 3.1, 1.7]} position={[0, 1.55, -0.9]} bevel={0.14} />
      <Block mat="aluminium" tint="#b9bdb6" size={[2.74, 2.84, 0.08]} position={[0, 1.55, -0.03]} bevel={0.06} cast={false} />
      <mesh material={material('blackSteel')} position={[0, 1.83, 0.04]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[1.18, 1.24, 0.18, 64]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 1.83, 0.13]}>
        <torusGeometry args={[1.09, 0.045, 12, 72]} />
      </mesh>
      <mesh material={screen} position={[0, 1.83, 0.145]} scale={1.05}>
        <circleGeometry args={[1, 64]} />
      </mesh>
      {[-1.08, -0.68, 0.68, 1.08].map((x, i) => (
        <group key={x} position={[x, 0.34, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh material={material('plastic', '#1b1e20')} position={[0, 0.1, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.17, 0.2, 24]} />
          </mesh>
          <mesh position={[0, 0.21, 0]} rotation={[0, 0.6 * i - 0.9, 0]}>
            <boxGeometry args={[0.025, 0.01, 0.24]} />
            <meshBasicMaterial color="#f3ead6" toneMapped={false} />
          </mesh>
        </group>
      ))}
      <Block mat="paper" tint="#d9ccb0" size={[0.98, 0.36, 0.05]} position={[0, 0.34, 0.03]} bevel={0.03} cast={false} />
      <Engraving text="示波器" height={0.34} weight={700} color="#1c140b" position={[0, 0.34, 0.06]} />
    </group>
  );
}
