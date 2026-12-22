import * as THREE from 'three';
import { Forged, lamp, washer, type Forge } from '../../../../platform/exhibits/forge.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting } from '../../../../platform/three/kit/Painting.tsx';
import { STEP } from './layout.ts';

/*
 * What lies about on a bench where somebody works. Everything here is scenery: it stands between
 * two places or along the edge of the mat, clear of the board, the tray and the keepsake.
 */

const LCD = new THREE.MeshStandardMaterial({ color: '#8d9a86', roughness: 0.35 });

function forgeMeter(f: Forge) {
  f.block('enamel', [2.2, 0.62, 3.9], [0, 0.34, 0], { tint: '#c08a1e', r: 0.2 });
  f.block('plastic', [1.86, 0.1, 3.5], [0, 0.64, 0], { tint: '#1f242a', r: 0.05 });
  f.block('plastic', [1.62, 0.05, 1.02], [0, 0.7, -1.08], { tint: '#3a4148' });
  f.block(LCD, [1.42, 0.04, 0.82], [0, 0.72, -1.08]);
  f.rod('plastic', 0.62, 0.12, [0, 0.72, 0.28], { tint: '#343b43' });
  f.rod('plastic', 0.42, 0.22, [0, 0.78, 0.28], { tint: '#14181c' });
  f.block('ceramic', [0.07, 0.03, 0.4], [0.13, 0.9, 0.09], { rot: [0, -0.6, 0] });
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    f.block('ceramic', [0.035, 0.02, 0.1], [Math.sin(a) * 0.74, 0.7, 0.28 + Math.cos(a) * 0.74], { rot: [0, a, 0] });
  }
  for (const [x, tint] of [[-0.55, '#a5342a'], [0, '#1a1d21'], [0.55, '#a5342a']] as const) f.rod('plastic', 0.17, 0.08, [x, 0.71, 1.42], { tint }).rod('brass', 0.08, 0.1, [x, 0.72, 1.42]);
  // two leads out of the sockets, over the edge and down to their probes
  for (const [x, tint, end] of [[-0.55, '#a5342a', -0.75], [0, '#20242a', 0.5]] as const) {
    f.rod('plastic', 0.12, 0.44, [x, 0.95, 1.42], { tint });
    f.tube('rubber', [[x, 1.16, 1.42], [x, 1.42, 1.9], [x + end * 0.4, 0.5, 2.7], [x + end * 1.6, 0.09, 2.5], [end * 2.1, 0.09, 1.1], [end * 2.2, 0.12, -0.6]], 0.06, { tint, steps: 48 });
    f.rod('plastic', 0.1, 1.15, [end * 2.2, 0.13, -1.15], { tint, rot: [Math.PI / 2, 0, 0], r2: 0.07 });
    f.rod('steel', 0.025, 0.5, [end * 2.2, 0.13, -1.95], { rot: [Math.PI / 2, 0, 0] });
  }
}

function forgeIron(f: Forge) {
  f.block('enamel', [2.5, 1.5, 2.2], [0, 0.78, -0.9], { tint: '#2d4c5b', r: 0.12 });
  f.block('blackSteel', [2.24, 1.2, 0.08], [0, 0.8, 0.22]);
  f.block('plastic', [1.06, 0.46, 0.06], [-0.42, 1.06, 0.27], { tint: '#160707' });
  f.rod('plastic', 0.25, 0.2, [0.66, 0.98, 0.34], { tint: '#20252b', rot: [Math.PI / 2, 0, 0] });
  f.block('ceramic', [0.04, 0.2, 0.03], [0.66, 1.06, 0.45]);
  f.rod('brass', 0.12, 0.1, [-0.7, 0.52, 0.3], { rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 6; i += 1) f.block('rubber', [0.06, 0.02, 1.3], [-0.6 + i * 0.24, 1.54, -1], { tint: '#0e1215' });
  // the stand: a tray with a damp sponge and a sprung sleeve the iron rests in
  f.block('iron', [2.5, 0.16, 2], [0.1, 0.08, 1.7]);
  f.block('felt', [0.95, 0.16, 1.5], [-0.5, 0.2, 1.7], { tint: '#b99a3c', r: 0.06 });
  const tilt = 0.86;
  for (let i = 0; i < 9; i += 1) {
    const t = i * 0.17;
    f.ring('steel', 0.24 + i * 0.012, 0.03, [0.74, 0.5 + t * Math.cos(tilt), 1.5 + t * Math.sin(tilt)], { rot: [tilt, 0, 0] });
  }
  const along = (d: number): [number, number, number] => [0.74, 0.5 + d * Math.cos(tilt), 1.5 + d * Math.sin(tilt)];
  f.rod('steel', 0.09, 1.5, along(0.7), { rot: [tilt, 0, 0] });
  f.rod('brass', 0.17, 0.12, along(1.55), { rot: [tilt, 0, 0] });
  f.rod('plastic', 0.2, 1.5, along(2.3), { rot: [tilt, 0, 0], tint: '#2b5f86', r2: 0.15 });
  f.rod('rubber', 0.215, 0.5, along(1.95), { rot: [tilt, 0, 0], tint: '#15191d' });
  f.tube('rubber', [along(3.05), [0.8, 2.75, 4.2], [1.3, 0.5, 4.3], [1.55, 0.09, 2.8], [1.5, 0.09, 0.9], [0.9, 0.4, 0.4], [0.2, 0.52, 0.3]], 0.065, { tint: '#15191d', steps: 64 });
}

function forgeSpool(f: Forge) {
  for (const y of [0.05, 0.95]) f.cut('plastic', washer(0.78, 0.2), 0.09, [0, y, 0], { rot: [-Math.PI / 2, 0, 0], tint: '#26536b' });
  f.rod('plastic', 0.3, 0.9, [0, 0.5, 0], { tint: '#26536b' });
  for (let i = 0; i < 11; i += 1) f.ring('steel', 0.6, 0.042, [0, 0.16 + i * 0.075, 0], { tint: '#c3c9cd' });
  f.tube('steel', [[0.6, 0.85, 0.1], [0.72, 1.02, 0.7], [0.5, 0.5, 1.3], [0.9, 0.06, 1.75], [0.3, 0.05, 2.15]], 0.035, { tint: '#c3c9cd', steps: 32 });
}

function forgeTools(f: Forge) {
  // a screwdriver and a pair of tweezers, handles towards the player
  f.rod('enamel', 0.17, 1.25, [0, 0.18, 0.9], { sides: 6, tint: '#a5342a', rot: [Math.PI / 2, 0, 0], r2: 0.14 });
  f.rod('blackSteel', 0.12, 0.12, [0, 0.18, 0.24], { rot: [Math.PI / 2, 0, 0] });
  f.rod('steel', 0.05, 1.5, [0, 0.18, -0.55], { rot: [Math.PI / 2, 0, 0] });
  f.block('steel', [0.11, 0.03, 0.16], [0, 0.18, -1.34]);
  for (const s of [-1, 1]) f.block('steel', [0.09, 0.04, 2.1], [0.55 + s * 0.09, 0.06, 0.1], { rot: [0, s * 0.055, 0], r: 0.01 });
}

const BANDS = [['#7a4a24', '#1a1614', '#a5342a'], ['#c9a227', '#6b3a86', '#7a4a24'], ['#a5342a', '#a5342a', '#1a1614'], ['#2f6f8f', '#8a8f94', '#c9a227']] as const;
/** Loose parts that never found their drawer. */
function forgeLoose(f: Forge) {
  BANDS.forEach((bands, i) => {
    const [x, z, turn] = [[-0.1, -2.1, 0.5], [0.25, -1.3, -0.7], [-0.2, -0.4, 1.2], [0.15, 0.55, 0.2]][i];
    const put = (d: number, y = 0.12): [number, number, number] => [x + d * Math.sin(turn), y, z + d * Math.cos(turn)];
    const rot: [number, number, number] = [Math.PI / 2, 0, -turn];
    f.rod('ceramic', 0.105, 0.52, put(0), { rot, tint: '#c8ad82' });
    bands.forEach((tint, k) => f.rod('enamel', 0.109, 0.055, put(-0.13 + k * 0.12), { rot, tint }));
    f.rod('steel', 0.018, 1.25, put(0), { rot });
  });
  f.rod('enamel', 0.19, 0.5, [0.1, 0.2, 1.45], { rot: [Math.PI / 2, 0, 0.5], tint: '#24476b' });
  f.rod('aluminium', 0.17, 0.02, [0.1 - Math.sin(0.5) * -0.26, 0.2, 1.45 + Math.cos(0.5) * 0.26], { rot: [Math.PI / 2, 0, 0.5] });
}

const SHEET = [3.1, 4.1] as const;
/** The page left open: the symbols of the gates and a sketch of a wave, in pencil. */
function Notebook() {
  return (
    <group>
      <Forged name="lab-notebook" make={(f) => {
        f.block('paper', [SHEET[0], 0.2, SHEET[1]], [0, 0.11, 0], { tint: '#cfc7b2', r: 0.03 });
        f.block('enamel', [SHEET[0] + 0.12, 0.05, SHEET[1] + 0.1], [0, 0.025, 0], { tint: '#283a4c' });
        for (let i = 0; i < 15; i += 1) f.add('steel', new THREE.TorusGeometry(0.13, 0.022, 6, 16), { at: [-1.4 + i * 0.2, 0.15, -SHEET[1] / 2], rot: [0, Math.PI / 2, 0] });
        f.rod('enamel', 0.085, 2.7, [0.75, 0.3, 0.7], { sides: 6, rot: [Math.PI / 2, 0, 0.42], tint: '#c79a2c' });
        f.rod('beech', 0.085, 0.3, [0.75 + Math.sin(0.42) * 1.49, 0.3, 0.7 - Math.cos(0.42) * 1.49], { rot: [-Math.PI / 2, 0, -0.42], r2: 0.01 });
      }} />
      <Painting
        width={SHEET[0] - 0.1}
        height={SHEET[1] - 0.3}
        px={90}
        position={[0, 0.215, 0.05]}
        rotation={[-Math.PI / 2, 0, 0]}
        deps={[]}
        draw={(c, w, h) => {
          c.fillStyle = '#cdc5af';
          c.fillRect(0, 0, w, h);
          c.strokeStyle = 'rgba(60,90,120,0.22)';
          c.lineWidth = 1;
          for (let y = 20; y < h; y += 18) c.strokeRect(-2, y, w + 4, 0);
          for (let x = 14; x < w; x += 18) c.strokeRect(x, -2, 0, h + 4);
          c.strokeStyle = '#3a3b42';
          c.lineWidth = 3.2;
          c.lineCap = c.lineJoin = 'round';
          const line = (...p: number[]) => {
            c.beginPath();
            for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
            c.stroke();
          };
          const gate = (x: number, y: number, round: boolean, bubble: boolean) => {
            c.beginPath();
            c.moveTo(x, y);
            if (round) c.lineTo(x + 26, y), c.arc(x + 26, y + 24, 24, -Math.PI / 2, Math.PI / 2), c.lineTo(x, y + 48);
            else c.quadraticCurveTo(x + 38, y, x + 56, y + 24), c.quadraticCurveTo(x + 38, y + 48, x, y + 48), c.quadraticCurveTo(x + 14, y + 24, x, y);
            if (round) c.closePath();
            c.stroke();
            const out = x + (round ? 50 : 56);
            if (bubble) c.beginPath(), c.arc(out + 6, y + 24, 6, 0, 7), c.stroke();
            line(out + (bubble ? 12 : 0), y + 24, out + 34, y + 24);
            line(x - 22, y + 13, x + (round ? 0 : 6), y + 13);
            line(x - 22, y + 35, x + (round ? 0 : 6), y + 35);
          };
          gate(40, 34, true, true);
          gate(166, 34, false, false);
          gate(40, 118, true, false);
          gate(166, 118, false, true);
          line(18, 236, 60, 236, 60, 206, 112, 206, 112, 236, 170, 236, 170, 206, 214, 206, 214, 236, 252, 236);
          line(18, 288, 72, 288, 72, 258, 182, 258, 182, 288, 252, 288);
        }}
      />
    </group>
  );
}

const Meter = () => (
  <group>
    <Forged name="lab-meter" make={forgeMeter} />
    <Engraving text="5.00" mono glow height={0.72} color="#1d241c" weight={700} position={[0.05, 0.75, -1.07]} rotation={[-Math.PI / 2, 0, 0]} />
  </group>
);
const Iron = () => (
  <group>
    <Forged name="lab-iron" make={forgeIron} />
    <mesh material={lamp('#ff5a3a', 1.5)} position={[-0.16, 0.52, 0.29]} raycast={() => undefined}><sphereGeometry args={[0.06, 12, 8]} /></mesh>
    <Engraving text="350" mono glow height={0.5} color="#ff6a45" weight={700} position={[-0.42, 1.06, 0.31]} />
  </group>
);

/** One kind of thing in every gap between two places, and small things along the edge of each mat. */
export function Dressing({ stops }: { stops: number }) {
  return (
    <group>
      {Array.from({ length: stops }, (_, i) => (
        <group key={i} position={[i * STEP, 0, 0]}>
          <group position={[-9.7, 0, i % 2 ? -5.6 : i ? -4.4 : -6.6]} rotation={[0, i % 2 ? 0.32 : 0.24, 0]}>{i % 2 ? <Iron /> : <Meter />}</group>
          {i % 2 ? (
            <group position={[-9.5, 0, 6]} rotation={[0, 0.5, 0]}><Forged name="lab-spool" make={forgeSpool} /></group>
          ) : i ? (
            <group position={[-9.5, 0, 6.6]} rotation={[0, 0.2, 0]}><Notebook /></group>
          ) : null}
          <group position={[-6.95, 0.1, -2.6]}><Forged name="lab-loose" make={forgeLoose} /></group>
          <group position={[-7, 0.1, 3.4]} rotation={[0, 0.08, 0]}><Forged name="lab-tools" make={forgeTools} /></group>
        </group>
      ))}
    </group>
  );
}
