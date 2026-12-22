import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material, type MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { depths, partner, type BbKind, type BbLine } from '../../levels/bbEdit.ts';
import { LETTERS } from '../../levels/T02.runtime.ts';
import { Press, Print, Reel } from '../kit.tsx';

/** The program as a column of plates, and the four keys that are all the language has. */

export const KIND_TEXT: Readonly<Record<BbKind | 'end', { readonly word: string; readonly say: string; readonly mat: MaterialName; readonly tint?: string }>> = {
  incr: { word: 'incr', say: '加一', mat: 'copper' },
  decr: { word: 'decr', say: '减一', mat: 'steel' },
  clear: { word: 'clear', say: '清空', mat: 'iron', tint: '#8a929c' },
  while: { word: 'while', say: '没空就做', mat: 'brass' },
  end: { word: 'end', say: '绕回去', mat: 'brass' },
};

const W = 5.0;
const H = 5.35;
const INDENT = 0.42;
const tip = new THREE.ConeGeometry(0.1, 0.22, 4).rotateZ(-Math.PI / 2);

function Loop({ from, to, depth, row, hot }: { from: number; to: number; depth: number; row: number; hot: boolean }) {
  const x = depth * INDENT + 0.16;
  const h = (to - from) * row;
  const mat = material('brass', hot ? '#ffd587' : undefined);
  return (
    <group position={[x, -from * row, 0.1]}>
      <mesh material={mat} position={[-0.05, -h / 2, 0]}>
        <boxGeometry args={[0.05, h, 0.05]} />
      </mesh>
      <mesh material={mat} position={[0.04, -h, 0]}>
        <boxGeometry args={[0.2, 0.05, 0.05]} />
      </mesh>
      <mesh geometry={tip} material={mat} position={[0.08, 0, 0]} />
    </group>
  );
}

export function ProgramRack({ position, lines, pc, cursor, live, error, onSelect, onRename }: {
  position: V3;
  lines: readonly BbLine[];
  /** The plate about to be carried out; lines.length when the program is over. */
  pc: number | null;
  cursor: number;
  live: boolean;
  error: string | null;
  onSelect: (i: number) => void;
  onRename: (i: number) => void;
}) {
  const row = Math.min(0.5, (H - 0.5) / Math.max(1, lines.length));
  const squeeze = row / 0.5;
  const tight = squeeze < 0.9;
  const depth = depths(lines);
  const pointer = useRef<THREE.Group>(null);
  const at = useSpring(pc === null ? 0 : -pc * row, 170, 20);
  useFrame(() => {
    pointer.current!.position.y = at.current;
  });
  const mate = pc !== null && lines[pc] ? partner(lines, pc) : -1;
  return (
    <group position={[...position]} rotation={[-0.14, 0, 0]}>
      <Block mat="walnut" tint="#a07e62" size={[W + 0.5, H + 0.3, 0.16]} position={[0, H / 2, -0.1]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.12, H + 0.44, 0.26]} position={[s * (W / 2 + 0.24), H / 2, -0.04]} bevel={0.04} />
      ))}
      <Block mat="iron" size={[W + 1, 0.3, 1]} position={[0, -0.14, 0.04]} bevel={0.06} />
      <group position={[-W / 2 + 0.26, H - 0.3, 0]}>
        {/* the pointer rides down the rack and jumps back up with every loop */}
        <group ref={pointer}>
          <group visible={pc !== null && lines.length > 0}>
            <Block mat="copper" tint="#ff9a4d" size={[0.34, 0.14, 0.14]} position={[-0.42, 0, 0.14]} bevel={0.03} />
            <mesh geometry={tip} material={material('copper', '#ff9a4d')} position={[-0.18, 0, 0.14]} scale={1.3} />
          </group>
        </group>
        {lines.map((l, i) =>
          l.kind === 'while' ? <Loop key={`l${i}`} from={i} to={partner(lines, i)} depth={depth[i]} row={row} hot={i === pc || i === mate} /> : null
        )}
        {lines.map((l, i) => {
          const t = KIND_TEXT[l.kind];
          const x0 = depth[i] * INDENT + 0.34;
          const w = W - 0.5 - x0;
          const now = i === pc;
          const picked = i === cursor;
          return (
            <group key={i} position={[x0, -i * row, 0]} scale={[1, squeeze, 1]}>
              <Press onPress={() => onSelect(i)} disabled={!live} sound="tick">
                {(hot) => (
                  <group position={[0, 0, now || picked ? 0.12 : hot ? 0.07 : 0.02]}>
                    <Block mat="ceramic" tint={now ? '#ffe9b5' : picked ? '#f0ddb0' : hot ? '#e9ddc2' : '#c2b69c'} size={[w, 0.43, 0.06]} position={[w / 2, 0, 0]} bevel={0.03} />
                    <Block mat={t.mat} tint={t.tint} size={[0.1, 0.43, 0.09]} position={[0.05, 0, 0]} bevel={0.02} cast={false} />
                    <group position={[0.16, 0, 0.034]} scale={[tight ? 0.8 : 1, 1, 1]}>
                      <Print text={t.word} mono weight={700} height={tight ? 0.48 : 0.38} color="#1f1407" align="left" />
                    </group>
                    {/* a long program leaves no room for the gloss, and its reader no longer needs it */}
                    {tight ? null : <Print text={t.say} height={0.38} color="#7a5524" align="right" position={[w - 0.1, 0, 0.034]} />}
                  </group>
                )}
              </Press>
              {l.kind === 'end' ? null : (
                <Press onPress={() => onRename(i)} disabled={!live} sound="tick">
                  {(hot) => (
                    <group position={[l.kind === 'while' || l.kind === 'clear' ? 1.42 : 1.22, 0, now || picked ? 0.17 : 0.1]}>
                      <Block mat={hot ? 'copper' : 'blackSteel'} size={[0.4, 0.38, 0.08]} bevel={0.04} cast={false} />
                      <Print text={l.name.slice(0, 3)} mono weight={700} height={l.name.length > 1 ? 0.24 : tight ? 0.48 : 0.4} glow color="#ffe0a3" position={[0, 0, 0.045]} />
                    </group>
                  )}
                </Press>
              )}
            </group>
          );
        })}
        {live && !error ? (
          <group position={[0, -(cursor + 0.5) * row, 0.16]}>
            <Block mat="copper" tint="#ffb066" size={[W - 0.3, 0.035, 0.05]} position={[W / 2 - 0.2, 0, 0]} bevel={0.01} cast={false} />
          </group>
        ) : null}
        {lines.length === 0 ? <Engraving text={error ?? '还没有牌。按下面的键，打出第一块'} height={0.36} glow color={error ? '#ff9a7c' : '#c9b184'} position={[W / 2 - 0.26, -1.2, 0.02]} /> : null}
      </group>
    </group>
  );
}

function Key({ kind, position, live, onPress }: { kind: BbKind; position: V3; live: boolean; onPress: () => void }) {
  const t = KIND_TEXT[kind];
  const cap = useRef<THREE.Group>(null);
  const pressed = useRef(9);
  useFrame((_, dt) => {
    pressed.current += dt;
    cap.current!.position.y = 0.3 - 0.14 * Math.max(0, 1 - pressed.current / 0.16);
  });
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[1.42, 0.2, 1.12]} position={[0, 0.06, 0]} bevel={0.05} />
      <group ref={cap}>
        <Press
          disabled={!live}
          sound="relay"
          onPress={() => {
            pressed.current = 0;
            onPress();
          }}
        >
          {(hot) => (
            <>
              <Block mat="ceramic" tint={hot ? '#f4e8cc' : '#cfc3a8'} size={[1.3, 0.26, 1.0]} bevel={0.08} />
              <Block mat={t.mat} tint={t.tint} size={[1.32, 0.08, 1.02]} position={[0, -0.12, 0]} bevel={0.03} />
              <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.135, 0]}>
                <Print text={t.word} mono weight={700} height={0.44} color="#1f1407" position={[0, 0.17, 0]} />
                <Print text={t.say} height={0.37} color="#7a4d18" position={[0, -0.24, 0]} />
              </group>
            </>
          )}
        </Press>
      </group>
    </group>
  );
}

const LETTER_OPTIONS = LETTERS.map((l) => ({ value: l, text: l }));

/** A typewriter with four keys. That is the whole language. */
export function FourKeys({ position, letter, live, canRemove, onLetter, onKey, onRemove }: { position: V3; letter: string; live: boolean; canRemove: boolean; onLetter: (l: string) => void; onKey: (k: BbKind) => void; onRemove: () => void }) {
  return (
    <group position={[...position]} rotation={[0.16, 0, 0]}>
      <Block mat="walnut" tint="#b08a68" size={[8.7, 0.36, 1.7]} position={[0, 0.02, 0.06]} bevel={0.1} />
      <group position={[-3.42, 0.62, 0]}>
        <Reel position={[0, 0, 0.1]} rotation={[-0.5, 0, 0]} options={LETTER_OPTIONS} value={letter} width={0.8} size={0.62} mono disabled={!live} onChange={onLetter} />
      </group>
      {(['incr', 'decr', 'clear', 'while'] as const).map((k, i) => (
        <Key key={k} kind={k} position={[-2.02 + i * 1.5, 0.22, 0.02]} live={live} onPress={() => onKey(k)} />
      ))}
      <group position={[3.78, 0.36, 0.05]}>
        <Press onPress={onRemove} disabled={!live || !canRemove} sound="toggle">
          {(hot) => (
            <>
              <Block mat={hot ? 'copper' : 'iron'} size={[0.86, 0.22, 0.8]} bevel={0.06} />
              <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.115, 0]}>
                <Print text="拆掉" height={0.4} glow color={canRemove ? '#ffdcb0' : '#7d7262'} />
              </group>
            </>
          )}
        </Press>
      </group>
    </group>
  );
}
