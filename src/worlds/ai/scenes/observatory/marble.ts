import * as THREE from 'three';
import { rng } from '../../../../platform/three/textures.ts';

/** Pale veined marble for the middle floor. One texture, one material per tint, kept for good. */
let veins: THREE.CanvasTexture | null = null;
function texture() {
  if (veins) return veins;
  const el = document.createElement('canvas');
  el.width = el.height = 1024;
  const c = el.getContext('2d')!;
  const r = rng(41);
  c.fillStyle = '#cfc8b9';
  c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i += 1) {
    c.fillStyle = `rgba(${150 + r() * 60},${150 + r() * 55},${150 + r() * 55},0.05)`;
    c.beginPath();
    c.ellipse(r() * 1024, r() * 1024, 40 + r() * 130, 20 + r() * 60, r() * 3, 0, 7);
    c.fill();
  }
  for (let i = 0; i < 26; i += 1) {
    let x = r() * 1024;
    let y = r() * 1024;
    let a = 0.6 + (r() - 0.5) * 0.9;
    const w = 0.6 + r() ** 3 * 5;
    c.strokeStyle = `rgba(74,78,86,${0.14 + r() * 0.34})`;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 46; k += 1) {
      a += (r() - 0.5) * 0.7;
      x += Math.cos(a) * 24;
      y += Math.sin(a) * 24;
      c.lineTo(x, y);
      c.lineWidth = w * (0.5 + r());
    }
    c.stroke();
  }
  veins = new THREE.CanvasTexture(el);
  veins.colorSpace = THREE.SRGBColorSpace;
  veins.wrapS = veins.wrapT = THREE.MirroredRepeatWrapping;
  veins.anisotropy = 8;
  return veins;
}

const kinds = new Map<string, THREE.MeshPhysicalMaterial>();
export function marble(tint = '#ffffff', side: THREE.Side = THREE.FrontSide): THREE.MeshPhysicalMaterial {
  const key = `${tint}${side}`;
  let m = kinds.get(key);
  if (!m) kinds.set(key, (m = new THREE.MeshPhysicalMaterial({ color: tint, map: texture(), roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.6, side })));
  return m;
}

/** A sawn slab whose veins keep their size whatever it measures. One tile of stone covers nine units. */
export function slab(w: number, h: number, d: number, shift = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i += 1) {
    const flat = Math.abs(n.getY(i)) > 0.5;
    const side = Math.abs(n.getX(i)) > 0.5;
    uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / 9 + shift, (flat ? p.getZ(i) : p.getY(i)) / 9 + shift * 0.37);
  }
  return g;
}
