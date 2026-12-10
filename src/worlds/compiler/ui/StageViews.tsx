import { useEffect, useMemo, useRef } from 'react';
import type { Token } from '../engine/lexer.ts';
import type { AstNode } from '../engine/parser.ts';
import { getAstChildren, type CompileResult } from '../engine/pipeline.ts';
import type { CompilerSelection, LinkedView } from '../levels/compilerRuntime.ts';
import { nodeCaption } from '../scenes/pipelineLayout.ts';

/** Scrolls the first element carrying `data-hot` into view whenever `key` changes. */
function useScrollHot(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[data-hot="primary"], [data-hot="exec"], [data-hot="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [key]);
  return ref;
}

const KIND_NAME: Record<Token['kind'], string> = {
  keyword: '关键字',
  builtin: '内置',
  ident: '标识符',
  number: '数字',
  operator: '运算符',
  punct: '标点',
};

/** Stage 1 output: tokens grouped by source line. */
export function TokenList({ tokens, view, onSelect }: { tokens: readonly Token[]; view: LinkedView; onSelect: (s: CompilerSelection) => void }) {
  const rows = useMemo(() => {
    const byLine = new Map<number, Token[]>();
    for (const t of tokens) {
      const list = byLine.get(t.span.line) ?? [];
      list.push(t);
      byLine.set(t.span.line, list);
    }
    return [...byLine.entries()];
  }, [tokens]);
  const ref = useScrollHot([...view.tokenIds].join(','));
  return (
    <div className="mc-list" ref={ref} data-testid="compiler-tokens">
      <p className="mc-legend">
        {(['keyword', 'ident', 'number', 'operator', 'builtin', 'punct'] as const).map((k) => (
          <span key={k} className={`mc-tok mc-tok--${k}`}>
            {KIND_NAME[k]}
          </span>
        ))}
      </p>
      {rows.map(([line, toks]) => (
        <div key={line} className="mc-tokrow" data-hot={toks.some((t) => view.tokenIds.has(t.id)) ? 'true' : undefined}>
          <button type="button" className="mc-ln mono" onClick={() => onSelect({ kind: 'line', line })}>
            {line}
          </button>
          <span className="mc-tokrow__toks">
            {toks.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`mc-tok mc-tok--${t.kind}`}
                data-hot={view.tokenIds.has(t.id) ? 'true' : undefined}
                title={`${KIND_NAME[t.kind]}，第 ${t.span.line} 行第 ${t.span.col} 列`}
                onClick={() => onSelect({ kind: 'line', line })}
              >
                {t.value}
              </button>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Stage 2 output: the whole syntax tree as an indented outline. */
export function AstOutline({ ast, view, execNodeId, onSelect }: { ast: CompileResult['ast']; view: LinkedView; execNodeId: string | null; onSelect: (s: CompilerSelection) => void }) {
  const rows = useMemo(() => {
    const out: { node: AstNode; depth: number }[] = [];
    const walk = (n: AstNode, depth: number) => {
      out.push({ node: n, depth });
      getAstChildren(n).forEach((c) => walk(c, depth + 1));
    };
    if (ast) walk(ast, 0);
    return out;
  }, [ast]);
  const ref = useScrollHot(`${view.primaryNodeId}:${execNodeId}`);
  if (!ast) return <p className="mc-empty">语法分析没有通过，先修好上面的错误。</p>;
  return (
    <div className="mc-list" ref={ref} data-testid="compiler-ast">
      {rows.map(({ node, depth }) => {
        const cap = nodeCaption(node);
        const hot = view.primaryNodeId === node.nodeId ? 'primary' : execNodeId === node.nodeId ? 'exec' : view.nodeIds.has(node.nodeId) ? 'true' : undefined;
        return (
          <button
            key={node.nodeId}
            type="button"
            className="mc-astrow"
            data-hot={hot}
            style={{ paddingLeft: 8 + Math.min(depth, 12) * 14 }}
            onClick={() => onSelect({ kind: 'node', nodeId: node.nodeId })}
          >
            <span className="mc-astrow__text mono">{cap.text}</span>
            <span className="mc-astrow__kind">{cap.kind}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Stage 3 output: the generated CS-RISC-16 assembly. */
export function AsmList({ assembly, view, execLine, onSelectLine }: { assembly: string; view: LinkedView; execLine: number | null; onSelectLine: (line: number) => void }) {
  const lines = useMemo(() => assembly.split('\n'), [assembly]);
  const hot = new Set(view.asmLines);
  const ref = useScrollHot(`${view.asmLines[0] ?? ''}:${execLine}`);
  if (!assembly) return <p className="mc-empty">还没有生成汇编：编译没有走到代码生成这一步。</p>;
  return (
    <div className="mc-list mc-asm mono" ref={ref} data-testid="compiler-asm">
      {lines.map((text, i) => {
        const line = i + 1;
        const comment = text.trim().startsWith(';') || text.trim() === '';
        return (
          <button
            key={line}
            type="button"
            className="mc-asmrow"
            data-comment={comment ? 'true' : undefined}
            data-hot={execLine === line ? 'exec' : hot.has(line) ? 'true' : undefined}
            onClick={() => onSelectLine(line)}
          >
            <span className="mc-ln">{line}</span>
            <span className="mc-asmrow__text">{text || ' '}</span>
          </button>
        );
      })}
    </div>
  );
}
