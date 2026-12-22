import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';

/** Radius of the ring that marks a full can. */
const RING = 0.66;

/** Tape wound up tightly, seen from above: thin rings, a little uneven. */
function coil() {
  const m = new THREE.ShaderMaterial({
    uniforms: { radius: { value: 1 }, over: { value: 0 } },
    vertexShader: 'varying vec2 vP; varying vec3 vN; void main(){ vP = position.xz; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float radius; uniform float over; varying vec2 vP; varying vec3 vN;
      void main(){ float r = length(vP) * radius, a = atan(vP.y, vP.x); float turn = r / 0.034 + a / 6.2831853; float line = smoothstep(0.0, 0.35, abs(fract(turn) - 0.5) * 2.0); float shine = 0.72 + 0.28 * pow(abs(cos(a - 0.7)), 6.0);
        vec3 paper = mix(vec3(0.60, 0.52, 0.36), vec3(0.72, 0.22, 0.15), over * smoothstep(${RING.toFixed(2)} - 0.01, ${RING.toFixed(2)} + 0.02, r)); vec3 c = paper * mix(0.36, 1.0, line) * shine * (vN.y > 0.5 ? 1.0 : 0.45);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return { m, g: new THREE.CylinderGeometry(1, 1, 0.2, 72) };
}

/** An open film can. The coil in it grows with the bytes: twice the tape, twice the area. */
export function Can({ position, bytes, limit }: { position: V3; bytes: number; limit: number }) {
  const { m, g } = useParts(coil);
  const fits = bytes <= limit, disc = useRef<THREE.Mesh>(null);
  const r = useSpring(RING * Math.sqrt(bytes / limit), 60, 13);
  useFrame(() => {
    disc.current!.scale.set(r.current, 1, r.current);
    m.uniforms.radius.value = r.current;
    m.uniforms.over.value = r.current > RING ? 1 : 0;
  });
  return (
    <group position={[...position]}>
      <mesh material={material('enamel', '#5f7074')} position={[0, 0.04, 0]} receiveShadow>
        <cylinderGeometry args={[RING + 0.13, RING + 0.13, 0.08, 64]} />
      </mesh>
      <mesh ref={disc} geometry={g} material={m} position={[0, 0.2, 0]} castShadow />
      <mesh material={material('blackSteel')} position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.1, 28]} />
      </mesh>
      <mesh position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[RING, 0.032, 10, 72]} />
        <meshBasicMaterial color={fits ? '#8fdc9b' : '#ffe2a0'} toneMapped={false} />
      </mesh>
    </group>
  );
}
