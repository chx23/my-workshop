import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { TRAY } from './layout.ts';
import type { QuestionCard } from './words.ts';

/** Breaks a Chinese sentence into lines that fit, never leaving a stop at the head of a line or cutting a word. */
export function wrap(c: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text.match(/[A-Za-z0-9]+|./gsu) ?? []) {
    if (line && c.measureText(line + ch).width > width && !'，。？、：；”」'.includes(ch)) {
      lines.push(line);
      line = '';
    }
    line += ch;
  }
  return line ? [...lines, line] : lines;
}

const keyOn = '#e0a53a';

/** A stout key with its answer printed on it. */
export function KeyCap({ position, width, text, tone = 'idle', disabled = false, onPress, height = 0.52 }: { position: V3; width: number; text: string; tone?: 'idle' | 'picked' | 'right'; disabled?: boolean; onPress: () => void; height?: number }) {
  const cap = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled);
  const y = useSpring(tone === 'idle' ? (hot ? 0.04 : 0) : -0.07, 600, 30);
  useFrame(() => {
    cap.current!.position.y = y.current;
  });
  const fit = Math.min(height, (width - 0.2) / Math.max(0.5, [...text].reduce((s, ch) => s + (ch.charCodeAt(0) > 0x2e80 ? 0.76 : 0.46), 0)));
  return (
    <group position={[...position]}>
      <group
        ref={cap}
        {...handlers}
        userData={{ key: text }}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="plastic" tint={tone === 'right' ? '#3f8f6c' : tone === 'picked' ? keyOn : hot ? '#d8ccae' : '#b5a98e'} size={[width, 0.22, 0.74]} position={[0, 0.13, 0]} bevel={0.07} />
        <Engraving text={text} height={fit} color={tone === 'right' ? '#f2fff6' : '#231c10'} weight={700} position={[0, 0.247, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/** The back of the tray: a question to answer before running the board. */
function Card({ q, disabled, onGuess, onReveal, onAgain }: { q: QuestionCard; disabled: boolean; onGuess: (i: number) => void; onReveal: () => void; onAgain: () => void }) {
  const w = TRAY.width - 0.3;
  const kw = (w - 0.3) / q.options.length;
  const open = q.verdict && q.verdict.tone !== 'wait';
  return (
    <group>
      <Block mat="walnut" tint="#c9a077" size={[TRAY.width, 0.16, TRAY.depth]} position={[0, 0.02, 0]} bevel={0.03} />
      <Painting
        width={w}
        height={TRAY.depth - 0.3}
        px={110}
        lit
        position={[0, 0.106, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        text={q.question + (q.verdict ? q.verdict.head + q.verdict.body : '') + q.next}
        deps={[q.question, q.verdict?.head, q.verdict?.body]}
        draw={(c, cw, ch) => {
          // not shaded: the lamp would bleach the print
          c.fillStyle = '#b8ad92';
          c.fillRect(0, 0, cw, ch);
          c.strokeStyle = 'rgba(80,60,30,0.35)';
          c.lineWidth = 3;
          c.strokeRect(10, 10, cw - 20, ch - 20);
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          const put = (text: string, y: number, size: number, colour: string, weight = 600, room = cw - 64) => {
            c.font = uiFont(size, weight);
            c.fillStyle = colour;
            const lines = wrap(c, text, room);
            lines.forEach((l, i) => c.fillText(l, 32, y + i * size * 1.26));
            return y + lines.length * size * 1.26;
          };
          if (!open) {
            put(q.question, 46, 39, '#1b140a', 700);
            if (q.verdict) put(q.verdict.body, 138, 34, '#5a3d0c');
          } else {
            const y = put(q.verdict!.head, 44, 38, q.verdict!.tone === 'good' ? '#0f4d30' : q.verdict!.tone === 'bad' ? '#8a1f18' : '#5f3508', 700);
            const z = put(q.verdict!.body, y + 4, 34, '#1b140a');
            if (q.verdict!.tone !== 'bad') put(q.next, z + 8, 34, '#5a3d0c', 500, cw - 270);
          }
        }}
      />
      {open ? (
        <KeyCap position={[w / 2 - 1.02, 0.08, TRAY.depth / 2 - 0.62]} width={1.8} text="再猜一次" disabled={disabled} onPress={onAgain} height={0.46} />
      ) : q.verdict ? (
        <KeyCap position={[w / 2 - 1.02, 0.08, TRAY.depth / 2 - 0.62]} width={1.8} text="揭晓" tone={q.ready ? 'right' : 'idle'} disabled={disabled || !q.ready} onPress={onReveal} />
      ) : (
        q.options.map((o, i) => <KeyCap key={o} position={[(i - (q.options.length - 1) / 2) * kw, 0.08, TRAY.depth / 2 - 0.66]} width={kw - 0.16} text={o} disabled={disabled} onPress={() => onGuess(i)} />)
      )}
    </group>
  );
}

/**
 * The tray turns over like a sign: parts on one side, the question on the other. Its brass tab
 * always shows what is on the back.
 */
export function Desk({ position, away = false, question, disabled, front: face = '拿零件', onGuess, onReveal, onAgain, children }: {
  position: V3;
  /** Work is over: the tray is drawn back towards the player, out of the picture. */
  away?: boolean;
  /** What the key says that brings the front side back. */
  front?: string;
  question: QuestionCard | null;
  disabled: boolean;
  onGuess: (i: number) => void;
  onReveal: () => void;
  onAgain: () => void;
  /** The front side; `up` tells whether it can be touched. */
  children: (up: boolean) => ReactNode;
}) {
  const [side, setSide] = useState<'parts' | 'question'>('parts');
  // it turns over by itself once, when the machine first can answer the question
  const ready = Boolean(question?.ready && question.done);
  const was = useRef(ready);
  const settled = Boolean(question?.verdict && question.verdict.tone !== 'wait');
  useEffect(() => {
    if (ready && !was.current && !settled) setSide('question');
    was.current = ready;
  }, [ready, settled]);
  const board = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const drawn = useSpring(away ? 1 : 0, 30, 11);
  const [front, back] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const turn = useSpring(side === 'parts' ? 0 : 1, 46, 13);
  useFrame(() => {
    root.current!.position.z = position[2] + drawn.current * 9;
    root.current!.visible = drawn.current < 0.98;
    const k = turn.current;
    const a = k * Math.PI;
    board.current!.rotation.x = a;
    board.current!.position.y = 0.12 + Math.abs(Math.sin(a)) * (TRAY.depth / 2);
    front.current!.visible = Math.cos(a) > -0.05;
    back.current!.visible = Math.cos(a) < 0.05;
  });
  const flipped = useMemo<[number, number, number]>(() => [Math.PI, 0, 0], []);
  return (
    <group ref={root} position={[...position]}>
      <group ref={board}>
        <group ref={front} position={[0, -0.07, 0]}>{children(side === 'parts')}</group>
        <group ref={back} rotation={flipped}>
          {question ? <Card q={question} disabled={disabled || side === 'parts'} onGuess={onGuess} onReveal={onReveal} onAgain={onAgain} /> : null}
        </group>
      </group>
      {question ? <KeyCap position={[TRAY.width / 2 - 1.05, 0.02, TRAY.depth / 2 + 0.52]} width={1.9} text={side === 'parts' ? '先猜一猜' : face} disabled={disabled} onPress={() => setSide(side === 'parts' ? 'question' : 'parts')} height={0.46} /> : null}
    </group>
  );
}
