import * as THREE from 'three';
import { isDrawable, link, materialsOf, variant, type Drawable } from './programs.ts';

/**
 * Prepares a scene that is mounted but not yet shown, a few milliseconds a frame: shaders link on
 * the driver's own threads, textures are uploaded one by one, and the objects are then drawn for
 * the first time in growing handfuls (the first draw is what builds the GPU's pipelines).
 */
const BUDGET_MS = 5;
/** However much is left, the visitor does not wait longer than this. */
const LIMIT_MS = 720;
/** Texture memory handed over in one frame: more than this and the GPU, not the page, falls behind. */
const PIXELS_A_FRAME = 2_500_000;

function texturesOf(m: THREE.Material, into: Set<THREE.Texture>): void {
  const add = (v: unknown) => {
    const t = v as THREE.Texture | null;
    if (t?.isTexture && t.image && t.version > 0 && !t.isRenderTargetTexture && !(t as THREE.VideoTexture).isVideoTexture) into.add(t);
  };
  for (const v of Object.values(m)) add(v);
  const { uniforms } = m as THREE.ShaderMaterial;
  if (uniforms) for (const u of Object.values(uniforms)) add(u?.value);
}

export interface Warmup {
  /** One frame's share of the work, before the frame is drawn. True once everything has been drawn. */
  step(): boolean;
  /** Give back whatever is still held. */
  end(): void;
}

export function warmUp(root: THREE.Object3D, gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, screen: boolean): Warmup {
  const objects: { o: Drawable; mask: number; cull: boolean }[] = [];
  const shaders = new Map<string, Drawable>();
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    if (!isDrawable(o) || !o.material) return;
    objects.push({ o, mask: o.layers.mask, cull: o.frustumCulled });
    // out of every camera's sight until its turn comes
    o.layers.mask = 0;
    for (const m of materialsOf(o)) {
      const key = `${m.uuid}:${variant(o)}`;
      if (shaders.has(key)) continue;
      shaders.set(key, o);
      texturesOf(m, textures);
    }
  });
  const queue = [...shaders.values()];
  // whatever may need something new comes first, a few at a time
  const first = new Set<THREE.Object3D>(queue);
  objects.sort((a, b) => Number(first.has(b.o)) - Number(first.has(a.o)));
  const known = gl.info.programs?.length ?? 0;
  const uploads = [...textures];
  const started = performance.now();
  let linking = 0;
  let shown = 0;
  let seen = 0;
  let handful = 0;
  let last = 0;

  const compile = (batch: readonly Drawable[]) => {
    linking += 1;
    const done = () => {
      linking -= 1;
    };
    link(gl, batch, screen, scene, camera).then(done, done);
  };
  const settle = () => {
    for (; seen < shown; seen += 1) objects[seen].o.frustumCulled = objects[seen].cull;
  };
  const show = (n: number) => {
    for (const to = Math.min(objects.length, shown + n); shown < to; shown += 1) {
      const { o, mask } = objects[shown];
      o.layers.mask = mask;
      // drawn once wherever it stands, or turning the camera later would meet it cold
      o.frustumCulled = false;
    }
  };
  const end = () => {
    show(objects.length);
    settle();
  };
  return {
    step() {
      const now = performance.now();
      const quick = last > 0 && now - last < 21;
      last = now;
      settle();
      if (now - started > LIMIT_MS) {
        end();
        return true;
      }
      const left = () => performance.now() - now < BUDGET_MS;
      while (queue.length && left()) compile(queue.splice(0, 3));
      for (let px = 0; !queue.length && uploads.length && px < PIXELS_A_FRAME && left(); ) {
        const t = uploads.pop()!;
        const { width = 0, height = 0 } = t.image as { width?: number; height?: number };
        px += Math.max(60_000, width * height);
        gl.initTexture(t);
      }
      if (queue.length || uploads.length || linking > 0) return false;
      if (shown < objects.length) {
        // every shader is an old acquaintance: only the shapes are new, and those are quick
        if (!handful) handful = (gl.info.programs?.length ?? 0) > known ? 3 : 240;
        else if (quick) handful *= 2;
        show(handful);
        return false;
      }
      end();
      return true;
    },
    end,
  };
}
