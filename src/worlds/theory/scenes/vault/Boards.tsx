import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { Jewel, Press, Print } from '../kit.tsx';

/** One line above the bench that says what stands there now. */
export function Notice({ text, color, position = [-4.5, 6.75, -5.0], width = 8.9 }: { text: string; color: string; position?: V3; width?: number }) {
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[width, 0.74, 0.2]} position={[0, 0, -0.1]} bevel={0.06} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[width + 0.04, 0.05, 0.24]} position={[0, s * 0.37, -0.08]} cast={false} />
      ))}
      <Engraving key={text} glow text={text} height={0.44} color={color} position={[0, 0, 0.012]} />
    </group>
  );
}

/** Guess first, then look: a board of answers whose lamps only tell once the thing itself has been seen. */
export function AskBoard({ position, rotation, ask, options, value, right, note, noteColor = '#c9d6e8', live, onPick }: {
  position: V3;
  rotation?: V3;
  ask: string;
  options: readonly string[];
  value: number | null;
  /** The right one, or null while it is still to be seen. */
  right: number | null;
  note: string;
  noteColor?: string;
  live: boolean;
  onPick: (index: number) => void;
}) {
  const top = 0.46 + options.length * 0.68;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="iron" size={[5.5, top + 1.26, 0.24]} position={[0, top / 2 + 0.16, -0.16]} bevel={0.1} />
      <Block mat="brass" size={[5.56, 0.08, 0.3]} position={[0, top + 0.8, -0.14]} bevel={0.02} />
      <Engraving key={ask} text={ask} glow height={0.38} color="#ffe0a3" position={[0, top + 0.36, -0.02]} />
      {options.map((text, i) => {
        const on = value === i;
        const good = right !== null && i === right;
        return (
          <group key={text} position={[0, top - 0.36 - i * 0.68, on ? 0.08 : 0]}>
            <Press onPress={() => onPick(i)} disabled={!live} sound="relay">
              {(hot) => (
                <>
                  <Block mat="ceramic" tint={on ? '#e8d096' : hot ? '#d5dde6' : '#9aa5b3'} size={[4.7, 0.56, 0.1]} bevel={0.05} />
                  <Jewel position={[-2.02, 0, 0.06]} radius={0.12} color={right !== null ? (good ? '#43d17c' : '#ff6a4d') : '#ffb340'} on={right !== null ? good || on : on} />
                  <Print text={text} height={0.42} color="#131c26" position={[0.16, 0, 0.055]} />
                </>
              )}
            </Press>
          </group>
        );
      })}
      <Print text={note} height={0.36} glow color={noteColor} position={[0, -0.12, -0.02]} />
    </group>
  );
}
