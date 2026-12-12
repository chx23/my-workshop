import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { CANVAS_CODE, drawWithFonts } from '../../../platform/three/canvasText.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import { COLORS, ChipBlock, Label, lerpColor } from '../../../platform/three/primitives.tsx';
import { BLANK } from '../engine/turing.ts';
import { symbolText } from '../levels/tmTable.ts';
import { ETCH_AT, etchDip, etchGlow, passWave, saluteLift, saluteStart, solveArm } from './tapeArm.ts';

export const CELL = 1.0;
export const BAND_H = 0.94;
const BAND_D = 0.1;
const FACE_Z = BAND_D / 2;
const POCKET = 0.76;

/**
 * Shared, mutable timing state of the tape machine. Written by TapeScene on step / pass changes,
 * read every frame by the cells and the arm (so the choreography needs no React re-renders).
 */
export interface TapeClock {
  /** Clock time of the last single forward step (the etch choreography); -Infinity when none. */
  stepAt: number;
  /** Head and view centre before that step: the etch happens there before the glide. */
  from: number;
  fromCentre: number;
  /** Clock time the current pass show started; -Infinity when no show. */
  passAt: number;
  /** Reduced motion: hold a steady glow instead of the wave and salute. */
  passStatic: boolean;
  /** Number of cells on show (the wave length). */
  cells: number;
}

export function newTapeClock(): TapeClock {
  return { stepAt: -Infinity, from: 0, fromCentre: 0, passAt: -Infinity, passStatic: false, cells: 0 };
}

/** What the pass show lights the cells with (blank cells included). */
const PASS_LIGHT = new THREE.Color(COLORS.world.theory);

/** Colour a glyph is etched in: the symbol colour lifted so dim symbols stay readable on the dark band. */
function glyphTint(color: string, sym: string): string {
  return sym === BLANK ? lerpColor(color, COLORS.ink3, 0.5) : lerpColor(color, COLORS.ink, 0.22);
}

function drawGlyph(sym: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const font = `600 ${sym === BLANK ? 74 : 96}px ${CANVAS_CODE}`;
  const draw = () => {
    if (!g) return;
    g.clearRect(0, 0, 128, 128);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font;
    // a dark lip under the stroke reads as a groove cut into the band
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillText(symbolText(sym), 66, 70);
    g.fillStyle = '#ffffff';
    g.fillText(symbolText(sym), 64, 66);
  };
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  drawWithFonts([font], symbolText(sym), draw, t);
  return t;
}

export interface TapeKit {
  glyph(sym: string): THREE.Texture;
  dividerGeo: THREE.BufferGeometry;
  dividerMat: THREE.Material;
  pocketGeo: THREE.BufferGeometry;
  glyphGeo: THREE.BufferGeometry;
}

/** Geometries, the divider material and glyph textures shared by every cell; created once, disposed on unmount. */
export function useTapeKit(): TapeKit {
  const kit = useMemo(() => {
    const glyphs = new Map<string, THREE.CanvasTexture>();
    const glyph = (sym: string) => {
      let t = glyphs.get(sym);
      if (!t) {
        t = drawGlyph(sym);
        glyphs.set(sym, t);
      }
      return t;
    };
    for (const s of ['0', '1', '*', BLANK, 'X', 'Y']) glyph(s);
    return {
      glyphs,
      glyph,
      dividerGeo: new THREE.BoxGeometry(0.045, BAND_H * 0.9, 0.05),
      dividerMat: new THREE.MeshPhysicalMaterial({ color: '#9aa0d8', metalness: 0.9, roughness: 0.22, clearcoat: 1, emissive: new THREE.Color(COLORS.world.theory), emissiveIntensity: 0.12 }),
      pocketGeo: new THREE.BoxGeometry(POCKET, POCKET, 0.02),
      glyphGeo: new THREE.PlaneGeometry(0.62, 0.62),
    };
  }, []);
  useEffect(
    () => () => {
      kit.glyphs.forEach((t) => t.dispose());
      kit.dividerGeo.dispose();
      kit.dividerMat.dispose();
      kit.pocketGeo.dispose();
      kit.glyphGeo.dispose();
    },
    [kit]
  );
  return kit;
}

/** Horizontal alpha ramp so the band fades out at both ends (the tape goes on past the stage). */
function useEndFade(width: number): THREE.CanvasTexture {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 2;
    const g = c.getContext('2d');
    if (g) {
      const edge = Math.min(0.3, 1.1 / width);
      const grad = g.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0, '#000');
      grad.addColorStop(edge, '#fff');
      grad.addColorStop(1 - edge, '#fff');
      grad.addColorStop(1, '#000');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 2);
    }
    return new THREE.CanvasTexture(c);
  }, [width]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** The continuous glossy tape body and its edge rails. Static: the cells slide across it. */
export function TapeBand({ width }: { width: number }) {
  const fade = useEndFade(width);
  const { shadows } = useFxFlags();
  return (
    <group>
      <mesh receiveShadow={shadows}>
        <boxGeometry args={[width, BAND_H, BAND_D]} />
        <meshPhysicalMaterial color="#151a46" metalness={0.35} roughness={0.16} clearcoat={1} clearcoatRoughness={0.08} envMapIntensity={1.2} alphaMap={fade} transparent />
      </mesh>
      {[1, -1].map((side) => (
        <mesh key={side} position={[0, (side * (BAND_H + 0.05)) / 2, 0.01]}>
          <boxGeometry args={[width, 0.05, BAND_D + 0.02]} />
          <meshStandardMaterial color="#2a2f62" metalness={0.8} roughness={0.25} emissive={COLORS.world.theory} emissiveIntensity={0.35} alphaMap={fade} transparent />
        </mesh>
      ))}
    </group>
  );
}

/** One cell of the tape: a recessed pocket with the engraved symbol, and the divider on its right. */
export function TapeCell({
  p,
  sym,
  before,
  index,
  faded,
  clock,
  kit,
}: {
  p: number;
  sym: string;
  /** Symbol under the stylus before this step's write (only for the cell being etched). */
  before?: string;
  /** Position from the left among the cells on show (for the pass wave). */
  index: number;
  faded: boolean;
  clock: TapeClock;
  kit: TapeKit;
}) {
  const pocket = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#0b0e27', roughness: 0.38, metalness: 0.5, clearcoat: 0.6, emissive: new THREE.Color(), transparent: true }), []);
  const glyph = useMemo(() => new THREE.MeshBasicMaterial({ map: kit.glyph(sym), transparent: true, depthWrite: false, toneMapped: false }), [kit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      pocket.dispose();
      glyph.dispose();
    },
    [pocket, glyph]
  );
  const shown = useRef<string | null>(null);
  const base = useRef(new THREE.Color());
  const tint = useRef(new THREE.Color());
  const props = useRef({ sym, before, index, faded });
  props.current = { sym, before, index, faded };
  useFrame((st) => {
    const now = st.clock.elapsedTime;
    const cur = props.current;
    const since = now - clock.stepAt;
    const s = cur.before !== undefined && since < ETCH_AT ? cur.before : cur.sym;
    if (s !== shown.current) {
      shown.current = s;
      const c = symbolColor(s);
      base.current.set(c);
      tint.current.set(glyphTint(c, s));
      glyph.map = kit.glyph(s);
    }
    const etch = cur.before !== undefined ? etchGlow(since) : 0;
    const pass = clock.passStatic ? 0.3 : Number.isFinite(clock.passAt) ? passWave(now - clock.passAt, cur.index) : 0;
    const g = Math.max(etch, pass);
    const restGlow = s === BLANK ? 0.04 : 0.13;
    pocket.emissive.copy(base.current).lerp(PASS_LIGHT, pass * 0.4);
    pocket.emissiveIntensity = restGlow + g * 1.1;
    glyph.color.copy(tint.current).multiplyScalar(1.15 + g * 1.8);
    const op = cur.faded ? 0.28 : 1;
    pocket.opacity = op;
    glyph.opacity = op;
  });
  return (
    <group position={[p * CELL, 0, 0]}>
      <mesh geometry={kit.pocketGeo} material={pocket} position={[0, 0, FACE_Z + 0.002]} />
      <mesh geometry={kit.glyphGeo} material={glyph} position={[0, 0, FACE_Z + 0.016]} />
      <mesh geometry={kit.dividerGeo} material={kit.dividerMat} position={[CELL / 2, 0, FACE_Z + 0.012]} />
    </group>
  );
}

export function symbolColor(sym: string): string {
  switch (sym) {
    case '1':
      return COLORS.gold;
    case '0':
      return lerpColor(COLORS.bit0, COLORS.ink3, 0.35);
    case '*':
      return COLORS.cyan;
    case 'X':
      return COLORS.green;
    case 'Y':
      return COLORS.ink2;
    default:
      return lerpColor(COLORS.oxide2, COLORS.bit0, 0.4);
  }
}

/* ---------------- the read/write arm ---------------- */

const L1 = 0.85;
const L2 = 0.75;
const LS = 0.42;
/** Yaw of the arm's working plane, so its bends read from the front camera. */
const PSI = -0.75;
/** Stylus tip at rest, relative to the cell centre: just above the cell's top edge, in front of the band. */
export const TIP = [0, 0.6, 0.17] as const;
const IDLE = { y: -1.28, z: 0.95, stylus: Math.PI - 0.5 };
/** Shoulder position relative to the cell centre (follows from TIP, IDLE and PSI). */
export const SHOULDER = [TIP[0] - IDLE.z * Math.sin(PSI), TIP[1] - IDLE.y, TIP[2] - IDLE.z * Math.cos(PSI)] as const;
/** Height of the overhead rail the carriage runs on. */
export const RAIL_Y = SHOULDER[1] + 0.42;

/**
 * Mechanical read/write head: a carriage on the overhead rail, a two-segment arm and a stylus that
 * leans over the current cell. It dips to etch on each written step, leans into carriage moves and
 * lifts in a salute during the pass show. Click it to run one step (same action as the panel).
 */
export function TapeArm({ color, state, tone, clock, onStep }: { color: string; state: string; tone: 'cyan' | 'green' | 'coral'; clock: TapeClock; onStep?: () => void }) {
  const { shadows } = useFxFlags();
  const lean = useRef<THREE.Group>(null);
  const shoulder = useRef<THREE.Group>(null);
  const elbow = useRef<THREE.Group>(null);
  const wrist = useRef<THREE.Group>(null);
  const pose = useRef({ y: IDLE.y, z: IDLE.z, stylus: IDLE.stylus, lean: 0, x: NaN });
  const [hover, setHover] = useState(false);
  const metal = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#c3c8ee', metalness: 0.92, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }), []);
  const dark = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#23285a', metalness: 0.7, roughness: 0.3, clearcoat: 1 }), []);
  const accent = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(color), toneMapped: false }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const tipColor = useRef(new THREE.Color(color));
  tipColor.current.set(color);
  useEffect(
    () => () => {
      metal.dispose();
      dark.dispose();
      accent.dispose();
      document.body.style.cursor = '';
    },
    [metal, dark, accent]
  );
  const hoverRef = useRef(hover);
  hoverRef.current = hover;

  useFrame((st, dt) => {
    const now = st.clock.elapsedTime;
    const dip = etchDip(now - clock.stepAt);
    const salute = !clock.passStatic && Number.isFinite(clock.passAt) ? saluteLift(now - clock.passAt - saluteStart(clock.cells)) : 0;
    const p = pose.current;
    const k = 1 - Math.exp(-dt * 16);
    p.y += (IDLE.y - dip * 0.1 + salute * 1.0 - p.y) * k;
    p.z += (IDLE.z - dip * 0.03 + salute * 0.35 - p.z) * k;
    // the salute raises the stylus and gives it a small wave at the top
    const wave = salute > 0.95 ? Math.sin((now - clock.passAt) * 11) * 0.22 : 0;
    p.stylus += (IDLE.stylus - salute * 1.9 + wave - p.stylus) * k;
    const solved = solveArm(p.y, p.z, L1, L2, LS, p.stylus);
    if (shoulder.current) shoulder.current.rotation.x = solved.shoulder;
    if (elbow.current) elbow.current.rotation.x = solved.elbow;
    if (wrist.current) wrist.current.rotation.x = solved.wrist;
    // lean into the carriage's motion (the carriage group holds this arm's root group)
    const g = lean.current;
    const carriage = g?.parent?.parent;
    if (g && carriage && dt > 0) {
      const x = carriage.position.x;
      const vel = Number.isNaN(p.x) ? 0 : (x - p.x) / dt;
      p.x = x;
      const target = Math.max(-0.3, Math.min(0.3, -vel * 0.05));
      p.lean = stageBridge.motionReduced() ? 0 : p.lean + (target - p.lean) * (1 - Math.exp(-dt * 8));
      g.rotation.z = p.lean;
    }
    const flash = Math.max(etchGlow(now - clock.stepAt), salute, hoverRef.current ? 0.35 : 0);
    accent.color.copy(tipColor.current).multiplyScalar(1.4 + flash * 2.2);
  });

  const clickable = Boolean(onStep);
  const events = clickable
    ? {
        onClick: (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          // the arm glides away from under the pointer: drop the hover hint until the pointer finds it again
          setHover(false);
          document.body.style.cursor = '';
          sfx('press');
          onStep?.();
        },
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = 'pointer';
          sfx('hover');
        },
        onPointerOut: () => {
          setHover(false);
          document.body.style.cursor = '';
        },
      }
    : {};

  return (
    <group {...events}>
      {/* carriage on the rail, with the state the machine is in */}
      <ChipBlock position={[SHOULDER[0], RAIL_Y - 0.12, SHOULDER[2]]} size={[0.72, 0.3, 0.46]} color={color} glow={hover ? 1 : 0.75} />
      <Label position={[SHOULDER[0] + 0.78, RAIL_Y - 0.12, SHOULDER[2]]} tone={tone} size="sm">
        <span className="mono">{state}</span>
      </Label>
      {hover ? (
        <Label position={[SHOULDER[0] + 1.0, RAIL_Y - 0.55, SHOULDER[2] + 0.3]} tone="dim" size="sm">
          点一下：走一步
        </Label>
      ) : null}
      {[-1, 1].map((side) => (
        <group key={side} position={[SHOULDER[0] + side * 0.25, RAIL_Y, SHOULDER[2] + 0.21]}>
          <mesh material={metal} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.1, 0.11, 0.14, 16]} />
          </mesh>
          <mesh material={dark} rotation-x={Math.PI / 2} position-z={0.08}>
            <cylinderGeometry args={[0.052, 0.052, 0.04, 6]} />
          </mesh>
        </group>
      ))}
      <group ref={lean} position={[SHOULDER[0], SHOULDER[1], SHOULDER[2]]}>
        <mesh material={dark} position={[0, 0.14, 0]} castShadow={shadows}>
          <cylinderGeometry args={[0.09, 0.13, 0.2, 16]} />
        </mesh>
        <group rotation={[0, PSI, 0]}>
          <group ref={shoulder}>
            <mesh material={dark}>
              <sphereGeometry args={[0.15, 20, 14]} />
            </mesh>
            <mesh material={metal} position={[0, L1 / 2, 0]} castShadow={shadows}>
              <cylinderGeometry args={[0.07, 0.09, L1, 16]} />
            </mesh>
            <mesh material={accent} position={[0, L1 / 2, 0.085]}>
              <boxGeometry args={[0.026, L1 * 0.62, 0.014]} />
            </mesh>
            <group ref={elbow} position={[0, L1, 0]}>
              <mesh material={dark}>
                <sphereGeometry args={[0.12, 18, 12]} />
              </mesh>
              <mesh material={metal} position={[0, L2 / 2, 0]} castShadow={shadows}>
                <cylinderGeometry args={[0.055, 0.07, L2, 16]} />
              </mesh>
              <group ref={wrist} position={[0, L2, 0]}>
                <mesh material={dark}>
                  <sphereGeometry args={[0.085, 16, 12]} />
                </mesh>
                <mesh material={metal} position={[0, LS * 0.36, 0]}>
                  <cylinderGeometry args={[0.028, 0.04, LS * 0.72, 12]} />
                </mesh>
                <mesh material={dark} position={[0, LS * 0.86, 0]}>
                  <coneGeometry args={[0.05, LS * 0.28, 12]} />
                </mesh>
                <mesh material={accent} position={[0, LS, 0]}>
                  <sphereGeometry args={[0.04, 12, 10]} />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
