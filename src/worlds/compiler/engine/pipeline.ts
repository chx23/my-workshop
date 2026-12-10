/**
 * Mini-C 4-Stage Compilation Pipeline & Bidirectional Source/Token/AST/Asm/Addr Lookups.
 * Strictly executes: Source -> Lexer -> Parser(AST) -> CodeGen(CS-RISC-16 ASM) -> CS-RISC Assembler.
 * Zero direct AST interpreter shortcuts!
 */

import { assemble, type AssembleResult } from '../../cpu/engine/assembler.ts';
import {
  generateRiscAssembly,
  type FunctionFrameLayout,
  type GlobalSymbolMeta,
  type SourceMapEntry,
} from './codegen.ts';
import { lexMiniC, type CompilerDiagnostic, type Span, type Token } from './lexer.ts';
import { parseMiniC, type AstNode, type ProgramNode } from './parser.ts';

export interface CompileResult {
  readonly ok: boolean;
  readonly tokens: readonly Token[];
  readonly ast: ProgramNode | null;
  readonly assembly: string;
  readonly sourceMap: readonly SourceMapEntry[];
  readonly assembled: AssembleResult | null;
  readonly diagnostics: readonly CompilerDiagnostic[];
  readonly globals: readonly GlobalSymbolMeta[];
  readonly functions: Readonly<Record<string, FunctionFrameLayout>>;
}

export function compileMiniC(source: string): CompileResult {
  // Stage 1: Lexer
  const lex = lexMiniC(source);
  if (!lex.ok) {
    return {
      ok: false,
      tokens: lex.tokens,
      ast: null,
      assembly: '',
      sourceMap: [],
      assembled: null,
      diagnostics: lex.diagnostics,
      globals: [],
      functions: {},
    };
  }

  // Stage 2: Recursive Descent Parser -> AST
  const parsed = parseMiniC(lex.tokens);
  if (!parsed.ok || !parsed.ast) {
    return {
      ok: false,
      tokens: lex.tokens,
      ast: null,
      assembly: '',
      sourceMap: [],
      assembled: null,
      diagnostics: parsed.diagnostics,
      globals: [],
      functions: {},
    };
  }

  // Stage 3: Semantic Analysis + CS-RISC-16 Code Generation
  const gen = generateRiscAssembly(parsed.ast);
  if (!gen.ok) {
    return {
      ok: false,
      tokens: lex.tokens,
      ast: parsed.ast,
      assembly: '',
      sourceMap: [],
      assembled: null,
      diagnostics: gen.diagnostics,
      globals: gen.globals,
      functions: gen.functions,
    };
  }

  // Stage 4: Real CS-RISC-16 Assembler
  const assembled = assemble(gen.assembly);
  if (!assembled.ok) {
    const asmDiags: CompilerDiagnostic[] = assembled.diagnostics.map((d) => ({
      stage: 'assembler',
      message: `汇编第 ${d.line} 行：${d.message}`,
    }));
    return {
      ok: false,
      tokens: lex.tokens,
      ast: parsed.ast,
      assembly: gen.assembly,
      sourceMap: gen.sourceMap,
      assembled,
      diagnostics: asmDiags,
      globals: gen.globals,
      functions: gen.functions,
    };
  }

  // Enrich sourceMap entries with exact code addresses from assembled.lineToAddr
  const enrichedSourceMap: SourceMapEntry[] = gen.sourceMap.map((entry) => {
    let minAddr = Number.POSITIVE_INFINITY;
    let maxAddr = -1;
    for (let line = entry.asmStartLine; line <= entry.asmEndLine; line += 1) {
      const addr = assembled.lineToAddr[line];
      if (addr !== undefined) {
        if (addr < minAddr) minAddr = addr;
        if (addr > maxAddr) maxAddr = addr;
      }
    }
    return {
      ...entry,
      addrStart: maxAddr >= 0 ? minAddr : -1,
      addrEnd: maxAddr >= 0 ? maxAddr : -1,
    };
  });

  return {
    ok: true,
    tokens: lex.tokens,
    ast: parsed.ast,
    assembly: gen.assembly,
    sourceMap: enrichedSourceMap,
    assembled,
    diagnostics: [],
    globals: gen.globals,
    functions: gen.functions,
  };
}

/**
 * Returns direct child AST nodes of any AST node in syntactic order.
 */
export function getAstChildren(node: AstNode): readonly AstNode[] {
  switch (node.kind) {
    case 'Program':
      return node.declarations;
    case 'GlobalVarDecl':
      return node.init ? [node.init] : [];
    case 'FnDecl':
      return [...node.params, node.body];
    case 'Param':
      return [];
    case 'BlockStmt':
      return node.statements;
    case 'VarDeclStmt':
      return node.init ? [node.init] : [];
    case 'IfStmt':
      return node.elseBranch
        ? [node.condition, node.thenBranch, node.elseBranch]
        : [node.condition, node.thenBranch];
    case 'WhileStmt':
      return [node.condition, node.body];
    case 'ReturnStmt':
      return node.value ? [node.value] : [];
    case 'ExprStmt':
      return [node.expr];
    case 'EmptyStmt':
      return [];
    case 'AssignExpr':
      return [node.target, node.value];
    case 'BinaryExpr':
      return [node.left, node.right];
    case 'UnaryExpr':
      return [node.operand];
    case 'CallExpr':
      return node.args;
    case 'IndexExpr':
      return [node.index];
    case 'IdentExpr':
    case 'IntLiteral':
      return [];
  }
}

export function walkAst(node: AstNode, visit: (n: AstNode) => void): void {
  visit(node);
  for (const child of getAstChildren(node)) {
    walkAst(child, visit);
  }
}

export function findAstNodeById(ast: ProgramNode | null, nodeId: string): AstNode | null {
  if (!ast) return null;
  let found: AstNode | null = null;
  const search = (node: AstNode): void => {
    if (found) return;
    if (node.nodeId === nodeId) {
      found = node;
      return;
    }
    for (const child of getAstChildren(node)) {
      search(child);
      if (found) return;
    }
  };
  search(ast);
  return found;
}

export function spanContainsOffset(span: Span, offset: number): boolean {
  return offset >= span.start && offset < span.end;
}

export function findTokenAtOffset(tokens: readonly Token[], offset: number): Token | null {
  for (const tok of tokens) {
    if (spanContainsOffset(tok.span, offset)) {
      return tok;
    }
  }
  return null;
}

/**
 * Finds the deepest (narrowest) AST node whose source span covers the given source offset.
 */
export function findDeepestAstNodeAtOffset(
  ast: ProgramNode | null,
  offset: number
): AstNode | null {
  if (!ast) return null;
  let best: AstNode | null = null;
  let bestLen = Number.POSITIVE_INFINITY;

  walkAst(ast, (node) => {
    if (spanContainsOffset(node.span, offset)) {
      const len = node.span.end - node.span.start;
      if (len <= bestLen) {
        best = node;
        bestLen = len;
      }
    }
  });
  return best;
}

export function findSourceMapForAstNode(
  sourceMap: readonly SourceMapEntry[],
  astNodeId: string
): SourceMapEntry | null {
  for (const entry of sourceMap) {
    if (entry.astNodeId === astNodeId) {
      return entry;
    }
  }
  return null;
}

/**
 * Finds the narrowest SourceMapEntry covering a 1-based assembly line number.
 */
export function findMostSpecificSourceMapForAsmLine(
  sourceMap: readonly SourceMapEntry[],
  asmLine: number
): SourceMapEntry | null {
  let best: SourceMapEntry | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const entry of sourceMap) {
    if (asmLine >= entry.asmStartLine && asmLine <= entry.asmEndLine) {
      const span = entry.asmEndLine - entry.asmStartLine;
      if (span < bestSpan) {
        best = entry;
        bestSpan = span;
      }
    }
  }
  return best;
}

/**
 * Finds the narrowest SourceMapEntry covering a CS-RISC-16 code address (PC).
 */
export function findMostSpecificSourceMapForAddr(
  sourceMap: readonly SourceMapEntry[],
  addr: number
): SourceMapEntry | null {
  let best: SourceMapEntry | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const entry of sourceMap) {
    if (entry.addrStart >= 0 && addr >= entry.addrStart && addr <= entry.addrEnd) {
      const span = entry.addrEnd - entry.addrStart;
      if (span < bestSpan) {
        best = entry;
        bestSpan = span;
      }
    }
  }
  return best;
}

/**
 * Finds all tokens whose spans fall inside a given source span (e.g. an AST node's span).
 */
export function findTokensInSpan(tokens: readonly Token[], span: Span): readonly Token[] {
  return tokens.filter((tok) => tok.span.start >= span.start && tok.span.end <= span.end);
}
