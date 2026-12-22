import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { Rgb } from '../../engine/text.ts';
import { D04_SIZE_QUESTION, MISSING_INDEX, SPRITE_SIZE, developedRows, spritePixels, type D04State } from '../../levels/D04.runtime.ts';
import { LIT, LitPlate, Screws, corners } from './parts.tsx';

/** The print: an 8×8 picture in enamel pixels, and a sheet of photo paper that develops row by row. */
export const PRINT = 4.3;
const PIX = PRINT / SPRITE_SIZE;
const tile = blockGeometry(PIX - 0.04, PIX - 0.04, 0.2, 0.035);
const tileMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.7 });
export const rgbColor = (c: THREE.Color, p: Rgb) => c.setRGB(p.r / 255, p.g / 255, p.b / 255, THREE.SRGBColorSpace);

/** The player's own pixel, and the byte they brought: it is the grey of the very first pixel. */
export function printPixels(s: D04State, carried: number | null): Rgb[] {
  const px = spritePixels({ r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] }) as Rgb[];
  if (carried !== null) px[0] = { r: carried, g: carried, b: carried };
  return px;
}

export function PixelPrint({ pixels }: { pixels: readonly Rgb[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    pixels.forEach((p, i) => {
      mesh.setMatrixAt(i, m.makeTranslation(((i % SPRITE_SIZE) - 3.5) * PIX, (3.5 - Math.floor(i / SPRITE_SIZE)) * PIX, 0.02));
      mesh.setColorAt(i, rgbColor(c, p));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pixels]);
  return <instancedMesh ref={ref} args={[tile, tileMaterial, SPRITE_SIZE ** 2]} castShadow receiveShadow />;
}

const SHEET_H = PRINT * 0.75;

/** 640 × 480 on photo paper. It gets exactly as many rows as the ordered bytes can fill. */
function Sheet({ show, pixels, bytes, tick }: { show: boolean; pixels: readonly Rgb[]; bytes: number | null; tick: number }) {
  const root = useRef<THREE.Group>(null);
  const image = useRef<THREE.Mesh>(null);
  const edge = useRef<THREE.Mesh>(null);
  const rows = bytes === null ? 0 : developedRows(bytes);
  const shown = useRef(rows);
  const down = useSpring(show ? 1 : 0, 60, 13);
  const texture = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = el.height = SPRITE_SIZE;
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    const c = (texture.image as HTMLCanvasElement).getContext('2d')!;
    pixels.forEach((p, i) => {
      c.fillStyle = `rgb(${p.r},${p.g},${p.b})`;
      c.fillRect(i % SPRITE_SIZE, Math.floor(i / SPRITE_SIZE), 1, 1);
    });
    texture.needsUpdate = true;
  }, [pixels, texture]);
  // a new exposure starts on blank paper
  const seen = useRef(tick);
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    shown.current = 0;
    if (bytes) sfx('swell');
  }, [tick, bytes]);
  useFrame((_, dt) => {
    const g = root.current!;
    g.position.set(0, (1 - down.current) * 6.4, 0.34);
    g.visible = down.current > 0.02;
    shown.current = stageBridge.motionReduced() ? rows : Math.min(rows, shown.current + Math.min(dt, 0.05) * 210);
    const k = Math.max(0.0001, shown.current / D04_SIZE_QUESTION.height);
    image.current!.scale.y = k;
    image.current!.position.y = (SHEET_H * (1 - k)) / 2;
    texture.repeat.y = k;
    texture.offset.y = 1 - k;
    edge.current!.position.y = SHEET_H / 2 - SHEET_H * k;
    edge.current!.visible = shown.current > 0 && shown.current < D04_SIZE_QUESTION.height;
  });
  return (
    <group ref={root}>
      <Block mat="blackSteel" size={[PRINT + 0.34, SHEET_H + 0.34, 0.1]} position={[0, 0, -0.07]} bevel={0.03} />
      <Block mat="paper" tint="#a9a290" size={[PRINT + 0.12, SHEET_H + 0.12, 0.06]} bevel={0.01} />
      <mesh ref={image} position={[0, 0, 0.036]}>
        <planeGeometry args={[PRINT, SHEET_H]} />
        <meshStandardMaterial map={texture} roughness={0.35} metalness={0} />
      </mesh>
      <mesh ref={edge} position={[0, 0, 0.05]} material={LIT.amber}>
        <boxGeometry args={[PRINT + 0.12, 0.035, 0.03]} />
      </mesh>
      {[-1.5, 1.5].map((x) => (
        <Block key={x} mat="brass" size={[0.3, 0.36, 0.2]} position={[x, SHEET_H / 2 + 0.16, 0.02]} />
      ))}
    </group>
  );
}

const frame = blockGeometry(PIX + 0.1, PIX + 0.1, 0.1, 0.04);

export function Easel({ position, rotation, state, round, carried, away }: { position: V3; rotation: V3; state: D04State; round: number; carried: number | null; away: boolean }) {
  const pixels = useMemo(() => printPixels(state, carried), [state.rgb, carried]);
  const lift = useRef<THREE.Group>(null);
  const gone = useSpring(away ? 1 : 0, 26, 9);
  useFrame(() => {
    lift.current!.position.y = gone.current * 7;
    lift.current!.visible = gone.current < 0.97;
  });
  const q = D04_SIZE_QUESTION;
  const rows = state.developed === null ? null : developedRows(state.developed);
  const need = q.width * q.height * (q.bitsPerPixel / 8);
  const note =
    round === 3
      ? rows === null
        ? `${q.width} × ${q.height} 的相纸，等着显影`
        : state.developed! < need
          ? `只够显影 ${Math.floor(rows)} 行，一共 ${q.height} 行`
          : state.developed! > need
            ? `铺满了，还剩 ${state.developed! - need} 字节没用上`
            : `${q.height} 行全部显影，一个字节都不多`
      : carried === null
        ? '8 × 8 的小怪兽，还缺一个像素'
        : `第 1 格是你带来的字节：灰度 ${carried}`;
  return (
    <group position={[...position]} rotation={[...rotation]}>
      <Block mat="walnut" size={[PRINT + 0.7, PRINT + 0.7, 0.26]} position={[0, 0, -0.2]} bevel={0.07} />
      <Screws at={corners(PRINT + 0.7, PRINT + 0.7, -0.06, 0.14)} />
      <Block mat="blackSteel" size={[PRINT + 0.12, PRINT + 0.12, 0.1]} position={[0, 0, -0.09]} bevel={0.02} />
      <group ref={lift}>
        <PixelPrint pixels={pixels} />
        <Missing on={round === 2} />
      </group>
      <Sheet show={round === 3 && !away} pixels={pixels} bytes={state.developed} tick={round === 3 ? state.tick : -1} />
      <LitPlate position={[0, -PRINT / 2 - 0.62, 0.1]} width={PRINT + 0.5} height={0.36} lines={[{ text: note, size: 0.33 }]} />
    </group>
  );
}

/** A brass collar round the pixel that is still to be mixed. */
function Missing({ on }: { on: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const k = useSpring(on ? 1 : 0, 120, 14);
  useFrame(({ clock }) => {
    const beat = stageBridge.motionReduced() ? 0 : Math.sin(clock.elapsedTime * 3) * 0.02;
    ref.current!.scale.setScalar(1 + k.current * (0.14 + beat));
  });
  return <mesh ref={ref} geometry={frame} material={material('brass')} position={[((MISSING_INDEX % SPRITE_SIZE) - 3.5) * PIX, (3.5 - Math.floor(MISSING_INDEX / SPRITE_SIZE)) * PIX, 0]} castShadow />;
}
