import * as THREE from 'three';

/**
 * The last picture of the place being left. It covers the stage while the next place is built and
 * prepared behind it, so none of that work is ever seen as a stall, then it dissolves.
 *
 *   ask() ─ next frame ─▶ taken (covering) ─ rise() ─▶ dissolving ─▶ gone
 */
const DISSOLVE_MS = 200;
/** A hidden or lost canvas draws no frame to take: the change of place must not wait for it. */
const GIVE_UP_MS = 90;

/** Whatever went wrong behind it, the stage is given back. */
const LIFT_ANYWAY_MS = 2500;

let wanted: (() => void) | null = null;
let giveUp = 0;
let taken = 0;
let risen = 0;
const waiting = new Set<() => void>();

export const curtain = {
  /** Take the next finished frame as the cover, then call back. A newer request replaces an older one. */
  ask(then: () => void): void {
    clearTimeout(giveUp);
    wanted = then;
    giveUp = window.setTimeout(() => {
      wanted = null;
      then();
    }, GIVE_UP_MS);
  },
  forget(): void {
    clearTimeout(giveUp);
    wanted = null;
  },
  /** The place behind it is still being prepared. */
  covering: (): boolean => taken > 0 && risen === 0,
  /** The new place is ready to be seen: whoever waits for that moment starts now. */
  rise(): void {
    if (!curtain.covering()) return;
    risen = performance.now();
    const fns = [...waiting];
    waiting.clear();
    fns.forEach((fn) => fn());
  },
  /** Run `fn` when the new place becomes visible; at once if nothing covers it. Returns a cancel. */
  whenRisen(fn: () => void): () => void {
    if (!curtain.covering()) {
      fn();
      return () => undefined;
    }
    waiting.add(fn);
    return () => waiting.delete(fn);
  },
};

/** The drawing half: called after every finished frame of the one renderer. */
export function makeCurtain() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { image: { value: null as THREE.Texture | null }, amount: { value: 1 }, zoom: { value: 1 }, focus: { value: new THREE.Vector2(0.5, 0.5) } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
    // The copied framebuffer is already display encoded.
    fragmentShader: 'uniform sampler2D image; uniform float amount, zoom; uniform vec2 focus; varying vec2 vUv; void main(){gl_FragColor=vec4(texture2D(image,focus+(vUv-focus)/zoom).rgb,amount);}',
  });
  const plane = new THREE.PlaneGeometry(2, 2);
  scene.add(new THREE.Mesh(plane, material));
  let frame: THREE.FramebufferTexture | undefined;
  const size = new THREE.Vector2();
  const take = (gl: THREE.WebGLRenderer) => {
    gl.getDrawingBufferSize(size);
    if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
      frame?.dispose();
      frame = new THREE.FramebufferTexture(size.x, size.y);
      frame.minFilter = frame.magFilter = THREE.LinearFilter;
      material.uniforms.image.value = frame;
    }
    gl.copyFramebufferToTexture(frame);
  };
  const draw = (gl: THREE.WebGLRenderer) => {
    const clear = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(null);
    gl.render(scene, camera);
    gl.autoClear = clear;
  };
  return {
    /** `push`: how strongly the picture keeps moving into `focus` (−1…1 on both axes) while it covers. */
    after(gl: THREE.WebGLRenderer, push: number, focus: THREE.Vector2) {
      const now = performance.now();
      const u = material.uniforms;
      if (curtain.covering() && now - taken > LIFT_ANYWAY_MS) curtain.rise();
      if (taken) {
        const t = risen ? (now - risen) / DISSOLVE_MS : 0;
        if (t >= 1) taken = risen = 0;
        else {
          u.zoom.value = 1 + push * (1 - Math.exp(-(now - taken) / 260));
          u.amount.value = 1 - THREE.MathUtils.smoothstep(t, 0, 1);
          u.focus.value.set(focus.x * 0.5 + 0.5, focus.y * 0.5 + 0.5);
          draw(gl);
        }
      }
      if (!wanted) return;
      // Leaving again before the last change has finished: what is on screen now is the new cover.
      take(gl);
      taken = now;
      risen = 0;
      const then = wanted;
      curtain.forget();
      then();
    },
    dispose() {
      frame?.dispose();
      material.dispose();
      plane.dispose();
      curtain.forget();
      curtain.rise();
      taken = risen = 0;
    },
  };
}
