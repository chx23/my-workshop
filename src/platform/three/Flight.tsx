import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { stageBridge } from './stageBridge.ts';

/**
 * The electrical contact spans the switch. It is part of the persistent canvas,
 * entirely clear in the middle. The vanishing point is the projected contact
 * on the departing hardware, or the origin of the keyboard / pointer action.
 */
function makeContact() {
  const lines = new THREE.BufferGeometry();
  const points: number[] = [];
  const fades: number[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12 + 0.019 * Math.sin(i * 45)) * Math.PI * 2;
    for (let pin = 0; pin < 3; pin++) {
      const x = 0.085 * Math.cos(angle + pin * 0.026);
      const y = 0.085 * Math.sin(angle + pin * 0.026);
      // Traces run from the outer socket into the centre. Their perspective
      // foreshortening and the propagation speed both come from camera space.
      for (const [z, r] of [[-.19, 1.1], [-.36, 1], [-.36, 1], [-.46, .85], [-.46, .85], [-1.31, .85]]) {
        points.push(r * x, r * y, z);
        fades.push(pin === 1 ? 1 : .55);
      }
    }
  }
  lines.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  lines.setAttribute('level', new THREE.Float32BufferAttribute(fades, 1));
  const surface = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    uniforms: {
      power: { value: 0 }, progress: { value: 0 }, focus: { value: new THREE.Vector2() },
      hue: { value: new THREE.Color() },
    },
    vertexShader: `
      uniform vec2 focus;
      attribute float level;
      varying float vLevel, vZ;
      void main(){
        vec4 p = projectionMatrix * vec4(position, 1.);
        p.xy += focus * p.w;
        gl_Position = p;
        vLevel = level;
        vZ = -position.z;
      }`,
    fragmentShader: `
      varying float vLevel, vZ;
      uniform float power, progress;
      uniform vec3 hue;
      void main(){
        float wave = exp(-57. * pow(abs(progress-vZ), 2.));
        float light = (.24 + 1.5*wave) * vLevel * power * (1.0-smoothstep(1.08, 1.31, vZ));
        gl_FragColor = vec4(mix(hue,vec3(1.,.92,.73),.42*wave),light);
        #include <colorspace_fragment>
      }`,
  });
  const contact = new THREE.LineSegments(lines, surface);
  contact.frustumCulled = false;
  contact.renderOrder = 10000;
  return contact;
}

/** Borrow just the outgoing frame from the GPU for a short optical dissolve.
 * No CPU readback, second canvas, duplicate simulation or input shield. Both
 * quality tiers share the very same post-compositor hook. */
function makeDissolve() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { image: { value: null as THREE.Texture | null }, amount: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
    // The copied framebuffer is already display encoded.
    fragmentShader: 'uniform sampler2D image; uniform float amount; varying vec2 vUv; void main(){gl_FragColor=vec4(texture2D(image,vUv).rgb,amount);}',
  });
  const plane = new THREE.PlaneGeometry(2, 2);
  scene.add(new THREE.Mesh(plane, material));
  let frame: THREE.FramebufferTexture | undefined;
  const size = new THREE.Vector2();
  return {
    borrow(gl: THREE.WebGLRenderer) {
      gl.getDrawingBufferSize(size);
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
        material.uniforms.image.value = frame;
      }
      gl.copyFramebufferToTexture(frame);
    },
    draw(gl: THREE.WebGLRenderer, strength: number) {
      if (!frame) return;
      const clear = gl.autoClear;
      gl.autoClear = false;
      material.uniforms.amount.value = strength;
      gl.render(scene, camera);
      gl.autoClear = clear;
    },
    dispose() {
      frame?.dispose();
      frame = undefined;
      material.dispose();
      plane.dispose();
    },
  };
}

export function Flight({ navId }: { navId: number }) {
  const { gl } = useThree();
  const [contact, dissolve, spot] = useMemo(() => [makeContact(), makeDissolve(), new THREE.Vector3()] as const, []);
  const crossing = useRef({ start: 0, borrowed: 0, from: -1, to: -1, arrived: 0 });
  useEffect(() => {
    const off = stageBridge.onLeave((kind, at) => {
      const c = crossing.current;
      c.start = performance.now();
      c.from = stageBridge.currentNavId();
      c.borrowed = 0;
      c.to = -1;
      const s = contact.material.uniforms;
      s.hue.value.set(kind === 'back' ? '#57e3f0' : '#f5c451');
      s.focus.value.set(0, 0);
      const origin = stageBridge.transfer().origin;
      if (origin && !at) {
        const rect = gl.domElement.getBoundingClientRect();
        s.focus.value.set(((origin.x - rect.left) / rect.width - 0.5) * 1.2, (0.5 - (origin.y - rect.top) / rect.height) * 1.2);
      }
    });
    return () => {
      off();
      contact.geometry.dispose();
      contact.material.dispose();
      dissolve.dispose();
    };
  }, [contact, dissolve, gl]);
  useFrame(({ camera }, dt) => {
    const transfer = stageBridge.transfer();
    const c = crossing.current;
    const active = transfer.phase !== 'idle' && !stageBridge.motionReduced() && performance.now() - c.start < 430;
    contact.visible = active && transfer.kind !== 'pop' && transfer.kind !== 'slide';
    if (!contact.visible) return;
    const u = contact.material.uniforms;
    const arriving = c.from !== navId;
    const k = 1 - Math.exp(-Math.min(dt, .065) * 15);
    if (!arriving && transfer.at) {
      spot.set(...transfer.at).project(camera);
      u.focus.value.set(THREE.MathUtils.clamp(spot.x, -.8, .8), THREE.MathUtils.clamp(spot.y, -.8, .8));
    } else if (arriving) u.focus.value.multiplyScalar(1 - k);
    const t = THREE.MathUtils.clamp((performance.now() - c.start) / 430, 0, 1);
    u.power.value = .58 * Math.sin(Math.PI * t);
    u.progress.value = transfer.kind === 'back' ? 1.34 - t * 1.19 : .15 + t * 1.19;
  });
  useLayoutEffect(() => addAfterEffect(() => {
    const c = crossing.current;
    const transfer = stageBridge.transfer();
    if (transfer.phase === 'idle' || stageBridge.motionReduced() || transfer.kind === 'pop' || document.hidden) return;
    const now = performance.now();
    if (c.from === navId) {
      if (now - c.start < 112 || c.borrowed) return;
      dissolve.borrow(gl);
      c.borrowed = now;
    } else if (c.borrowed) {
      if (c.to !== navId) {
        if (now - c.borrowed > 275) { c.borrowed = 0; return; }
        c.arrived = now;
        c.to = navId;
      }
      const t = (now - c.arrived) / 182;
      if (t >= 1) c.borrowed = 0;
      else dissolve.draw(gl, .94 * (1 - THREE.MathUtils.smoothstep(t, 0, 1)));
    }
  }), [dissolve, gl, navId]);
  return <primitive object={contact} />;
}
