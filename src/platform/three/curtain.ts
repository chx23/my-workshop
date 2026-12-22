import * as THREE from 'three';

/**
 * The last picture of the place being left. It covers the stage while the next place is built and
 * prepared behind it, so none of that work is ever seen as a stall. Meanwhile it comes apart into
 * larger and larger pixels, and these drop out one by one, starting where the visitor pressed.
 *
 *   ask() ─ next frame ─▶ taken (covering) ─ rise() ─▶ dissolving ─▶ gone
 */
const DISSOLVE_MS = 460;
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
    delete document.documentElement.dataset.stage;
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
    uniforms: {
      image: { value: null as THREE.Texture | null }, zoom: { value: 1 }, focus: { value: new THREE.Vector2(0.5, 0.5) },
      size: { value: new THREE.Vector2(1, 1) }, cell: { value: 32 }, coarse: { value: 0 }, gone: { value: 0 }, inward: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
    // The copied framebuffer is already display encoded.
    fragmentShader: `
      uniform sampler2D image; uniform vec2 focus, size; uniform float zoom, cell, coarse, gone, inward;
      varying vec2 vUv;
      vec3 at(vec2 uv){ return texture2D(image, focus + (uv - focus) / zoom).rgb; }
      float dice(vec2 c){ return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
      vec3 mosaic(vec2 px, float s){
        vec2 c = (floor(px / s) + .5) * s;
        vec3 sum = vec3(0.);
        // four taps: a thin bright line must not make its whole cell flicker
        for (int i = 0; i < 4; i++) sum += at((c + s * .25 * vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.)) / size);
        return sum * .25;
      }
      void main(){
        vec2 px = vUv * size;
        // cells double in size: 1/8, 1/4, 1/2 and at last the whole cell
        float level = clamp(coarse, 0., 1.) * 4.;
        float whole = floor(level), part = smoothstep(.35, .65, level - whole);
        vec3 a = whole < 1. ? at(vUv) : mosaic(px, cell * exp2(whole - 4.));
        vec3 b = whole > 3.5 ? a : mosaic(px, cell * exp2(whole - 3.));
        vec3 c = mix(a, b, part);
        vec2 id = floor(px / cell);
        vec2 far = max(focus, 1. - focus) * size;
        float d = length((id + .5) * cell - focus * size) / length(far);
        float turn = mix(d, 1. - d, inward) * .72 + dice(id) * .28;
        float left = 1. - smoothstep(turn * .8, turn * .8 + .2, gone);
        // each pixel lights up for a moment, then shrinks to nothing where it stands
        vec2 q = abs(fract(px / cell) - .5) * 2.;
        float shape = step(max(q.x, q.y), left);
        c += c * 1.6 * (1. - left) * left * 4.;
        gl_FragColor = vec4(c, shape);
      }`,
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
    after(gl: THREE.WebGLRenderer, push: number, focus: THREE.Vector2, back: boolean) {
      const now = performance.now();
      const u = material.uniforms;
      if (curtain.covering() && now - taken > LIFT_ANYWAY_MS) curtain.rise();
      if (taken) {
        const t = risen ? (now - risen) / DISSOLVE_MS : 0;
        if (t >= 1) taken = risen = 0;
        else {
          const age = now - taken;
          u.zoom.value = 1 + push * (1 - Math.exp(-age / 620));
          // one doubling every 90 ms, hurried along if the new place is ready early
          u.coarse.value = Math.min(1, age / 360 + t * 1.6);
          u.gone.value = t;
          u.inward.value = back ? 1 : 0;
          u.size.value.set(frame!.image.width, frame!.image.height);
          u.cell.value = Math.round(gl.getPixelRatio() * 30);
          u.focus.value.set(focus.x * 0.5 + 0.5, focus.y * 0.5 + 0.5);
          draw(gl);
        }
      }
      if (!wanted) return;
      // Leaving again before the last change has finished: what is on screen now is the new cover.
      take(gl);
      taken = now;
      risen = 0;
      // the words of the new page wait for the place they belong to
      document.documentElement.dataset.stage = 'covered';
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
