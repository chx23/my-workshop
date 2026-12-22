import * as THREE from 'three';
import { rng } from '../textures.ts';

/**
 * Shared, procedurally textured materials. Every instrument in every room draws from this small
 * cabinet, so a new scene compiles nothing new: a material is made once, kept, and reused.
 */
export type MaterialName =
  | 'brass' | 'steel' | 'blackSteel' | 'iron' | 'aluminium' | 'copper'
  | 'granite' | 'walnut' | 'beech' | 'ceramic' | 'enamel' | 'rubber' | 'felt' | 'glass' | 'paper' | 'plastic';

function canvas(size: number, draw: (c: CanvasRenderingContext2D, size: number) => void, repeat = 1, srgb = false): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  draw(el.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fine parallel scratches, as left by a finishing belt. */
function brushed(seed: number, low: number, high: number) {
  return canvas(512, (c, s) => {
    const r = rng(seed);
    c.fillStyle = `rgb(${(low + high) / 2},${(low + high) / 2},${(low + high) / 2})`;
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i += 1) {
      const v = low + r() * (high - low);
      c.strokeStyle = `rgba(${v},${v},${v},${0.18 + r() * 0.4})`;
      c.lineWidth = 0.4 + r() * 0.9;
      const y = r() * s, x = r() * s, len = s * (0.15 + r() * 0.8);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + len, y + (r() - 0.5) * 1.2);
      c.stroke();
    }
  });
}

/** Rough speckle for castings, rubber and felt. */
function grain(seed: number, low: number, high: number, repeat = 2) {
  return canvas(256, (c, s) => {
    const r = rng(seed);
    const img = c.createImageData(s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = low + r() * (high - low);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, repeat);
}

/** Black surface-plate granite: dense dark crystals with a few pale ones. */
function speckle(seed: number) {
  return canvas(1024, (c, s) => {
    const r = rng(seed);
    c.fillStyle = '#15161a';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 15000; i += 1) {
      const v = r();
      const g = v > 0.985 ? 120 + r() * 70 : 14 + r() * 40;
      c.fillStyle = `rgba(${g},${g * 1.01},${g * 1.06},${0.35 + r() * 0.5})`;
      c.beginPath();
      c.arc(r() * s, r() * s, 0.5 + r() * (v > 0.985 ? 1.3 : 2.4), 0, 7);
      c.fill();
    }
  }, 1, true);
}

/** Planks with slightly wavy growth lines and a few knots. */
function wood(seed: number, light: string, dark: string, planks: number) {
  return canvas(1024, (c, s) => {
    const r = rng(seed);
    const h = s / planks;
    for (let p = 0; p < planks; p += 1) {
      const shade = r() * 0.24;
      c.fillStyle = light;
      c.fillRect(0, p * h, s, h);
      c.fillStyle = `rgba(0,0,0,${shade})`;
      c.fillRect(0, p * h, s, h);
      c.save();
      c.beginPath();
      c.rect(0, p * h, s, h);
      c.clip();
      const phase = r() * 9;
      const knots = Array.from({ length: r() < 0.6 ? 1 : 0 }, () => [r() * s, p * h + (0.25 + r() * 0.5) * h] as const);
      for (let i = 0; i < 92; i += 1) {
        const y0 = p * h + (i / 92) * h;
        c.strokeStyle = dark;
        c.globalAlpha = 0.05 + r() * 0.2;
        c.lineWidth = 0.6 + r() * 1.7;
        c.beginPath();
        for (let x = 0; x <= s; x += 16) {
          let y = y0 + Math.sin(x * 0.006 + phase + i * 0.05) * 5 + Math.sin(x * 0.021 + i * 0.4) * 1.3;
          for (const [kx, ky] of knots) y += (y0 > ky ? 1 : -1) * 24 * Math.exp(-(((x - kx) / 58) ** 2) - ((y0 - ky) / 30) ** 2);
          if (x === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
      c.restore();
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(0, p * h, s, 1.6);
    }
  }, 1, true);
}

const cabinet = new Map<string, THREE.Material>();
const maps = new Map<string, THREE.Texture>();
function map(key: string, make: () => THREE.Texture) {
  let t = maps.get(key);
  if (!t) maps.set(key, (t = make()));
  return t;
}

const metal = (color: string, roughness: number, brush: boolean) =>
  new THREE.MeshStandardMaterial({
    color, metalness: 1, roughness, envMapIntensity: 1.15,
    ...(brush ? { roughnessMap: map('brushed', () => brushed(11, 120, 255)), bumpMap: map('brushed', () => brushed(11, 120, 255)), bumpScale: 0.18 } : {}),
  });
const coated = (color: string, roughness: number, clearcoat: number) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness, clearcoat, clearcoatRoughness: 0.18, envMapIntensity: 0.9 });

const makers: Record<MaterialName, (tint?: string) => THREE.Material> = {
  brass: (t) => metal(t ?? '#c9a364', 0.44, true),
  copper: (t) => metal(t ?? '#c0724a', 0.4, true),
  steel: (t) => metal(t ?? '#a9b2bd', 0.48, true),
  aluminium: (t) => metal(t ?? '#c9ced4', 0.56, true),
  blackSteel: (t) => metal(t ?? '#2a2f38', 0.62, true),
  iron: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#23272e', metalness: 0.55, roughness: 0.78, bumpMap: map('cast', () => grain(5, 90, 200)), bumpScale: 0.6 }),
  granite: (t) => new THREE.MeshPhysicalMaterial({ color: t ?? '#ffffff', map: map('granite', () => speckle(3)), roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 0.7 }),
  walnut: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#ffffff', map: map('walnut', () => wood(21, '#6a452c', '#1d0f07', 5)), roughness: 0.5, metalness: 0, envMapIntensity: 0.75 }),
  beech: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#ffffff', map: map('beech', () => wood(37, '#cfa374', '#7a4c25', 6)), roughness: 0.62, metalness: 0, envMapIntensity: 0.6 }),
  ceramic: (t) => coated(t ?? '#efe8da', 0.34, 0.7),
  enamel: (t) => coated(t ?? '#d9662b', 0.4, 0.85),
  plastic: (t) => coated(t ?? '#30353e', 0.5, 0.25),
  rubber: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#17191d', metalness: 0, roughness: 0.92 }),
  felt: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#24443a', metalness: 0, roughness: 1, bumpMap: map('felt', () => grain(9, 40, 255, 6)), bumpScale: 0.5, envMapIntensity: 0.25 }),
  paper: (t) => new THREE.MeshStandardMaterial({ color: t ?? '#efe7d3', metalness: 0, roughness: 0.94, envMapIntensity: 0.4 }),
  glass: (t) => new THREE.MeshPhysicalMaterial({ color: t ?? '#dbeaf0', metalness: 0, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 }),
};

/** One shared material per name and tint. Never dispose it, never mutate it. */
export function material(name: MaterialName, tint?: string): THREE.Material {
  const key = `${name}:${tint ?? ''}`;
  let m = cabinet.get(key);
  if (!m) cabinet.set(key, (m = makers[name](tint)));
  return m;
}
