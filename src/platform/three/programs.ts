import * as THREE from 'three';

/**
 * Linking a shader takes the driver tens of milliseconds, hundreds the first time a computer ever
 * sees it. Everything here links on the driver's own threads, ahead of use, and holds on to the
 * result: a shader is otherwise thrown away with the last material using it, and leaving a room
 * frees its materials, so every return would link the same ones again.
 */
export type Drawable = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;
export const isDrawable = (o: THREE.Object3D): o is Drawable =>
  (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite;
export const materialsOf = (o: Drawable): THREE.Material[] => (Array.isArray(o.material) ? o.material : [o.material]);

/** What decides, besides the material itself, which shader an object gets. */
export function variant(o: Drawable): string {
  const i = o as THREE.InstancedMesh;
  const a = o.geometry.attributes;
  return [i.isInstancedMesh, i.instanceColor, a.color?.itemSize, a.tangent, a.uv, a.normal].map((v) => (typeof v === 'number' ? v : v ? 1 : 0)).join('');
}

const held = new WeakSet<object>();
/** Shaders three.js wrote itself are found again by their settings: one more user keeps them alive. */
function holdBuiltIn(gl: THREE.WebGLRenderer): void {
  for (const p of gl.info.programs ?? []) {
    // a hand-written shader is keyed by a number that dies with its material: see `stand`
    if (held.has(p) || /^\d/.test(p.cacheKey)) continue;
    held.add(p);
    (p as unknown as { usedTimes: number }).usedTimes += 1;
  }
}

const stands = new Set<string>();
const STANDS_MAX = 160;
/**
 * A stand-in that uses the same hand-written shader as `o` and is never disposed. It borrows every
 * setting from the real material but none of its textures.
 */
function stand(o: Drawable, m: THREE.Material, screen: boolean): Drawable | null {
  const s = m as THREE.ShaderMaterial;
  if (!s.isShaderMaterial || stands.size >= STANDS_MAX) return null;
  const key = [s.vertexShader, s.fragmentShader, JSON.stringify(s.defines ?? null), s.side, s.transparent, s.blending, variant(o), screen].join('\n');
  if (stands.has(key)) return null;
  stands.add(key);
  const uniforms = Object.fromEntries(Object.keys(s.uniforms).map((k) => [k, { value: null }]));
  const own = (value: unknown) => ({ value, writable: true });
  const material = Object.create(s, { uniforms: own(uniforms), _listeners: own({}), version: own(0) }) as THREE.ShaderMaterial;
  return Object.create(o, { material: own(material) }) as Drawable;
}

const offscreen = new THREE.WebGLRenderTarget(1, 1);
const nothing = new THREE.Scene();
const lens = new THREE.PerspectiveCamera();

/**
 * Links what these objects need without drawing them. The shader for the screen differs from the
 * one for an off-screen buffer. Resolves when all of them can be used without waiting.
 */
export function link(gl: THREE.WebGLRenderer, objects: readonly Drawable[], screen: boolean, scene: THREE.Scene = nothing, camera: THREE.Camera = lens): Promise<unknown> {
  const all = objects.flatMap((o) => [o, ...materialsOf(o).flatMap((m) => stand(o, m, screen) ?? [])]);
  // `compile` only ever walks what it is given
  const list = { traverse: (fn: (o: THREE.Object3D) => void) => all.forEach(fn), traverseVisible: () => undefined } as unknown as THREE.Object3D;
  const before = gl.getRenderTarget();
  gl.setRenderTarget(screen ? null : offscreen);
  const ready = gl.compileAsync(list, camera, scene);
  gl.setRenderTarget(before);
  holdBuiltIn(gl);
  return ready;
}

/** Every full-screen drawing a pass of the effect chain will make, found by looking through it. */
export function drawingsOf(pass: object): Drawable[] {
  const materials = new Set<THREE.Material>();
  let mesh: THREE.Mesh | undefined;
  const seen = new Set<unknown>();
  const look = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 5) return;
    seen.add(v);
    const is = v as Record<string, unknown>;
    if (is.isMaterial) {
      materials.add(v as THREE.Material);
      return;
    }
    if (is.isTexture || is.isWebGLRenderTarget || is.isWebGLRenderer || is.info || is.isCamera) return;
    if (is.isMesh) {
      mesh ??= v as THREE.Mesh;
      look((v as THREE.Mesh).material, depth + 1);
      return;
    }
    if (is.isObject3D) {
      // a pass keeps its one mesh in a scene of its own; the room itself is not its business
      const { children } = v as THREE.Object3D;
      if (children.length === 1) look(children[0], depth + 1);
      return;
    }
    for (const x of v instanceof Map ? v.values() : v instanceof Set ? v : Object.values(v)) look(x, depth + 1);
  };
  look(pass, 0);
  return mesh ? [...materials].map((m) => new THREE.Mesh(mesh!.geometry, m)) : [];
}
