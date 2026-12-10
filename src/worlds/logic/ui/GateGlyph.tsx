import type { NodeType } from '../engine/contracts.ts';

/** Textbook gate outlines (ANSI shapes); everything else gets a compact text badge. */
export function GateGlyph({ type, size = 44 }: { type: NodeType; size?: number }) {
  const orShape = type === 'OR' || type === 'XOR' || type === 'XNOR';
  const gate = ['AND', 'NAND', 'OR', 'XOR', 'XNOR', 'NOT'].includes(type);
  if (!gate) {
    const text: Partial<Record<NodeType, string>> = { SPLIT: '拆', JOIN: '拼', CONST: '#', DFF: 'D', ROM: 'ROM', RAM: 'RAM', COMPONENT: '芯' };
    return (
      <span className="lg-glyph lg-glyph--text" aria-hidden>
        {text[type] ?? type}
      </span>
    );
  }
  return (
    <svg className="lg-glyph" width={size} height={size * 0.64} viewBox="0 0 100 64" aria-hidden>
      {type === 'NOT' ? (
        <>
          <path d="M22 10 L22 54 L66 32 Z" />
          <circle cx="72" cy="32" r="6" />
        </>
      ) : (
        <>
          <path d={orShape ? 'M22 8 Q42 32 22 56 Q64 56 80 32 Q64 8 22 8 Z' : 'M24 8 H48 A24 24 0 0 1 48 56 H24 Z'} />
          {type === 'XOR' || type === 'XNOR' ? <path d="M13 8 Q33 32 13 56" fill="none" /> : null}
          {type === 'NAND' || type === 'XNOR' ? <circle cx="85" cy="32" r="5" /> : null}
        </>
      )}
    </svg>
  );
}

export const GATE_LABEL: Partial<Record<NodeType, string>> = {
  NAND: '与非',
  NOT: '非',
  AND: '与',
  OR: '或',
  XOR: '异或',
  XNOR: '同或',
  CONST: '常量',
  SPLIT: '拆位',
  JOIN: '拼位',
  DFF: '触发器',
  ROM: 'ROM',
  RAM: 'RAM',
  INPUT: '输入',
  OUTPUT: '输出',
  COMPONENT: '芯片',
};
