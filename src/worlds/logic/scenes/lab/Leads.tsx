import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { buildLeads, fillPerLead, type Lead } from './boardPlan.ts';
import type { Travel } from './timing.ts';

/** 0 and 1 as the wire shows them; X is a wire nobody drives; bad leads to a wrong answer. */
export const LEVEL = { lo: 0, hi: 1, x: 2, bad: 3 } as const;

export interface WaveClock {
  /** Seconds since the last change on this board. */
  t: number;
}

/**
 * Every lead of one board in a single mesh. A new level travels along each lead from its source,
 * in the order and at the pace given by `travel`; the engine has already decided what arrives.
 */
export function Leads({ leads, levels, travel, wave, flat = false, anew = false }: { leads: readonly Lead[]; levels: readonly number[]; travel: Travel; wave: { readonly current: WaveClock }; flat?: boolean; anew?: boolean }) {
  const built = useMemo(() => {
    const b = buildLeads(leads, flat);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
    g.setAttribute('aAlong', new THREE.BufferAttribute(b.along, 1));
    for (const name of ['aWas', 'aNow', 'aStart']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(b.along.length), 1));
    g.setIndex(new THREE.BufferAttribute(b.index, 1));
    g.computeBoundingSphere();
    return { g, ranges: b.ranges };
  }, [leads, flat]);
  useEffect(() => () => built.g.dispose(), [built]);

  const shown = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const put = (name: string, values: readonly number[]) => {
      const attr = built.g.getAttribute(name) as THREE.BufferAttribute;
      fillPerLead(attr.array as Float32Array, built.ranges, values);
      attr.needsUpdate = true;
    };
    put('aWas', leads.map((l, i) => (anew ? (levels[i] === LEVEL.lo ? LEVEL.x : LEVEL.lo) : (shown.current.get(l.id) ?? LEVEL.x))));
    put('aNow', levels);
    put('aStart', leads.map((_, i) => travel.lead[i] ?? 0));
    shown.current = new Map(leads.map((l, i) => [l.id, levels[i]]));
  }, [built, leads, levels, travel, anew]);

  const { material, uniforms } = useMemo(() => {
    const u = {
      uTime: { value: 0 },
      uSince: { value: 99 },
      uSpeed: { value: 13 },
      uMotion: { value: 1 },
    };
    const m = new THREE.MeshStandardMaterial(flat ? { color: '#ffffff', metalness: 0.85, roughness: 0.38, envMapIntensity: 1 } : { color: '#ffffff', metalness: 0, roughness: 0.42, envMapIntensity: 0.7 });
    const [lo, hi, x, bad] = flat ? ['#a46a42', '#ffc46a', '#6d6a78', '#ff6b6b'] : ['#7f9bab', '#ffb547', '#b0a9c2', '#ff5f6d'];
    const vec = (c: string) => {
      const k = new THREE.Color(c);
      return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`;
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlong; attribute float aWas; attribute float aNow; attribute float aStart;\nvarying vec4 vLead;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLead = vec4(aAlong, aWas, aNow, aStart);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uSince; uniform float uSpeed; uniform float uMotion;
varying vec4 vLead;
vec3 leadTint(float s) { return s < 0.5 ? ${vec(lo)} : s < 1.5 ? ${vec(hi)} : s < 2.5 ? ${vec(x)} : ${vec(bad)}; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
float leadLate = uSince - vLead.w - vLead.x / uSpeed;
float leadState = floor((leadLate >= 0.0 ? vLead.z : vLead.y) + 0.5);
vec3 leadColor = leadTint(leadState);
// a lead nobody drives looks striped, like loose twisted wire
if (leadState > 1.5 && leadState < 2.5) leadColor *= 0.62 + 0.38 * step(0.5, fract(vLead.x * 3.4));
diffuseColor.rgb *= leadColor;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float leadBand = mix(0.4, pow(0.5 + 0.5 * sin(vLead.x * 4.2 - uTime * 5.0), 8.0), uMotion);
if (leadState > 0.5 && leadState < 1.5) totalEmissiveRadiance += leadColor * (0.55 + 0.75 * leadBand);
if (leadState > 2.5) totalEmissiveRadiance += leadColor * (0.5 + 0.7 * leadBand);
if (abs(vLead.y - vLead.z) > 0.5) totalEmissiveRadiance += vec3(1.0, 0.86, 0.6) * 2.6 * exp(-leadLate * leadLate * 700.0);`);
    };
    m.customProgramCacheKey = () => (flat ? 'logic-track-v7' : 'logic-lead-v7');
    return { material: m, uniforms: u };
  }, [flat]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, dt) => {
    const still = stageBridge.motionReduced();
    uniforms.uMotion.value = still ? 0 : 1;
    if (!still) uniforms.uTime.value += dt;
    uniforms.uSince.value = still ? 999 : wave.current.t;
    uniforms.uSpeed.value = travel.speed;
  });

  // Mounted with no leads too, so the shader is ready before the first wire lands.
  return <mesh geometry={built.g} material={material} castShadow={!flat} receiveShadow frustumCulled={false} />;
}
