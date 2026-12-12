import { useFrame } from '@react-three/fiber';
import { stageBridge } from './stageBridge.ts';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { rng } from './textures.ts';

const NOISE = /* glsl */ `
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/**
 * Deep-field backdrop: a slow nebula band and pin-point stars painted on a sky sphere, so the
 * stage never sits on flat black. `gain` scales the nebula (kept close to the wafer colour on
 * the low tier).
 */
export function Nebula({ gain = 1 }: { gain?: number }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: { value: 0 }, uGain: { value: gain } },
        vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uGain; varying vec3 vDir;
          ${NOISE}
          void main() {
            vec3 d = normalize(vDir);
            float band = exp(-pow((d.y - 0.12 + 0.18 * sin(d.x * 1.7)) * 2.6, 2.0));
            float n = fbm(d * 2.4 + vec3(0.0, uTime * 0.006, uTime * 0.004));
            float w = fbm(d * 6.0 - vec3(uTime * 0.005));
            float cloud = smoothstep(0.38, 0.95, n * 0.75 + w * 0.45) * band;
            vec3 violet = vec3(0.32, 0.16, 0.85);
            vec3 cyan = vec3(0.10, 0.55, 0.70);
            vec3 col = mix(violet, cyan, smoothstep(0.4, 0.8, w)) * cloud * 0.055;
            // pin-point stars
            vec3 g = floor(d * 160.0);
            float s = hash3(g);
            float star = step(0.9975, s) * (0.5 + 0.5 * sin(uTime * (1.0 + s * 3.0) + s * 40.0));
            col += vec3(0.75, 0.8, 1.0) * star * 0.05;
            vec3 base = vec3(0.00212, 0.00243, 0.00802); // #070816
            gl_FragColor = vec4(base + col * uGain, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uGain.value = gain;
  useFrame((_, dt) => {
    if (!stageBridge.motionReduced()) mat.uniforms.uTime.value += dt;
  });
  return (
    <mesh material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[190, 48, 24]} />
    </mesh>
  );
}

/** Slowly drifting motes of light around the scene — the "air" of the micro-cosmos. */
export function Dust({ count = 360, spread = 26, height = 14 }: { count?: number; spread?: number; height?: number }) {
  const { geom, mat } = useMemo(() => {
    const r = rng(29);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      pos.set([(r() * 2 - 1) * spread, r() * height - 1, (r() * 2 - 1) * spread], i * 3);
      seed[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uHeight: { value: height }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime; uniform float uHeight; uniform float uPx; varying float vA; varying float vS;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.08 + aSeed * 0.12), uHeight) - 1.0;
          p.x += sin(uTime * 0.2 + aSeed * 30.0) * 0.6;
          p.z += cos(uTime * 0.17 + aSeed * 20.0) * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uPx * (1.0 + aSeed * 2.2) * (24.0 / -mv.z);
          vA = smoothstep(0.0, 1.5, p.y + 1.0) * smoothstep(uHeight, uHeight - 3.0, p.y) * (0.35 + 0.65 * sin(uTime * (0.6 + aSeed) + aSeed * 12.0) * 0.5 + 0.3);
          vS = aSeed;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vS;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          vec3 c = mix(vec3(0.55, 0.85, 1.0), vec3(1.0, 0.82, 0.45), step(0.82, vS));
          gl_FragColor = vec4(c * a * vA * 0.9, 1.0);
        }`,
    });
    return { geom: g, mat: m };
  }, [count, spread, height]);
  useEffect(() => () => { mat.dispose(); geom.dispose(); }, [mat, geom]);
  const ref = useRef<THREE.Points>(null);
  useFrame((state, dt) => {
    if (!stageBridge.motionReduced()) mat.uniforms.uTime.value += dt;
    mat.uniforms.uPx.value = state.gl.getPixelRatio();
  });
  return <points ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}
