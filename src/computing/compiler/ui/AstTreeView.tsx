import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AstNode, ProgramNode } from '../parser.ts';
import { getAstChildren } from '../pipeline.ts';

export interface AstTreeViewProps {
  readonly ast: ProgramNode | null;
  readonly selectedNodeId: string | null;
  readonly executingNodeId: string | null;
  readonly collapsedIds: ReadonlySet<string>;
  readonly onToggleCollapse: (nodeId: string) => void;
  readonly onSelectNode: (node: AstNode) => void;
}

export function formatAstNodeLabel(node: AstNode): { kind: string; detail: string } {
  switch (node.kind) {
    case 'Program':
      return { kind: 'Program', detail: `${node.declarations.length} 项声明` };
    case 'GlobalVarDecl':
      return {
        kind: 'GlobalVar',
        detail:
          node.arraySize !== null
            ? `int ${node.name}[${node.arraySize}]`
            : `int ${node.name}${node.init ? ' = ...' : ''}`,
      };
    case 'FnDecl':
      return {
        kind: 'FnDecl',
        detail: `int ${node.name}(${node.params
          .map((p) => `${p.byRef ? 'ref ' : ''}int ${p.name}`)
          .join(', ')})`,
      };
    case 'Param':
      return {
        kind: node.byRef ? 'RefParam' : 'Param',
        detail: `${node.byRef ? 'ref ' : ''}int ${node.name}`,
      };
    case 'BlockStmt':
      return { kind: 'Block', detail: `{ ${node.statements.length} 条语句 }` };
    case 'VarDeclStmt':
      return {
        kind: 'VarDecl',
        detail:
          node.arraySize !== null
            ? `int ${node.name}[${node.arraySize}]`
            : `int ${node.name}${node.init ? ' = ...' : ''}`,
      };
    case 'IfStmt':
      return { kind: 'IfStmt', detail: node.elseBranch ? 'if (...) else ...' : 'if (...)' };
    case 'WhileStmt':
      return { kind: 'WhileStmt', detail: 'while (...)' };
    case 'ReturnStmt':
      return { kind: 'ReturnStmt', detail: node.value ? 'return expr' : 'return' };
    case 'ExprStmt':
      return { kind: 'ExprStmt', detail: '' };
    case 'EmptyStmt':
      return { kind: 'EmptyStmt', detail: ';' };
    case 'AssignExpr':
      return {
        kind: 'Assign',
        detail:
          node.target.kind === 'IdentExpr'
            ? `${node.target.name} = ...`
            : `${node.target.arrayName}[...] = ...`,
      };
    case 'BinaryExpr':
      return { kind: 'BinaryExpr', detail: `(${node.op})` };
    case 'UnaryExpr':
      return {
        kind: 'UnaryExpr',
        detail: node.op === '&' ? '(& 取地址)' : `(${node.op})`,
      };
    case 'CallExpr':
      return {
        kind: node.isBuiltin ? 'BuiltinCall' : 'CallExpr',
        detail: `${node.callee}(${node.args.length} 参)`,
      };
    case 'IndexExpr':
      return { kind: 'IndexExpr', detail: `${node.arrayName}[...]` };
    case 'IdentExpr':
      return { kind: 'Ident', detail: node.name };
    case 'IntLiteral':
      return { kind: 'IntLit', detail: `${node.raw}` };
  }
}

interface AstBranchProps {
  readonly node: AstNode;
  readonly depth: number;
  readonly selectedNodeId: string | null;
  readonly executingNodeId: string | null;
  readonly collapsedIds: ReadonlySet<string>;
  readonly onToggleCollapse: (nodeId: string) => void;
  readonly onSelectNode: (node: AstNode) => void;
}

function AstBranch({
  node,
  depth,
  selectedNodeId,
  executingNodeId,
  collapsedIds,
  onToggleCollapse,
  onSelectNode,
}: AstBranchProps) {
  const children = getAstChildren(node);
  const hasChildren = children.length > 0;
  const isCollapsed = collapsedIds.has(node.nodeId);
  const isSelected = selectedNodeId === node.nodeId;
  const isExecuting = executingNodeId === node.nodeId;
  const { kind, detail } = formatAstNodeLabel(node);

  return (
    <div role="treeitem" aria-expanded={hasChildren ? !isCollapsed : undefined} aria-selected={isSelected}>
      <div className="mc-ast-node-row" style={{ paddingLeft: `${depth * 14}px` }}>
        {hasChildren ? (
          <button
            type="button"
            className="mc-ast-toggle"
            aria-label={isCollapsed ? `展开 ${kind}` : `折叠 ${kind}`}
            onClick={() => onToggleCollapse(node.nodeId)}
          >
            {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          </button>
        ) : (
          <span className="mc-ast-spacer" aria-hidden="true" />
        )}

        <button
          type="button"
          className="mc-ast-btn"
          data-node-id={node.nodeId}
          data-node-kind={node.kind}
          data-selected={isSelected}
          data-executing={isExecuting}
          onClick={() => onSelectNode(node)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
            <span className="mc-ast-kind">{kind}</span>
            {detail ? <span className="mc-ast-detail">{detail}</span> : null}
          </span>
          <span className="mc-ast-loc">
            L{node.span.line}:{node.span.col}
          </span>
        </button>
      </div>

      {hasChildren && !isCollapsed ? (
        <div role="group">
          {children.map((child) => (
            <AstBranch
              key={child.nodeId}
              node={child}
              depth={depth + 1}
              selectedNodeId={selectedNodeId}
              executingNodeId={executingNodeId}
              collapsedIds={collapsedIds}
              onToggleCollapse={onToggleCollapse}
              onSelectNode={onSelectNode}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AstTreeView({
  ast,
  selectedNodeId,
  executingNodeId,
  collapsedIds,
  onToggleCollapse,
  onSelectNode,
}: AstTreeViewProps) {
  if (!ast) {
    return (
      <div className="mc-ast-scroll">
        <p className="cw-card-desc" style={{ padding: '8px', fontSize: 'var(--text-xs)' }}>
          源码存在词法或语法错误，修复后即可实时展开解析树 AST。
        </p>
      </div>
    );
  }

  return (
    <div className="mc-ast-scroll" role="tree" aria-label="Mini-C 抽象语法树 AST">
      <AstBranch
        node={ast}
        depth={0}
        selectedNodeId={selectedNodeId}
        executingNodeId={executingNodeId}
        collapsedIds={collapsedIds}
        onToggleCollapse={onToggleCollapse}
        onSelectNode={onSelectNode}
      />
    </div>
  );
}
