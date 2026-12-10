/**
 * Mini-C Recursive Descent Parser & AST Definitions (Stage 2 of 4-Stage Visual Compiler).
 * Strictly implements docs/specs/mini-c-spec.md Section 3 BNF & 10-level operator precedence:
 *   1. = (right-assoc)
 *   2. || (left-assoc, short-circuit)
 *   3. && (left-assoc, short-circuit)
 *   4. == !=
 *   5. < <= > >=
 *   6. + -
 *   7. * / %
 *   8. Unary prefix: - ! &
 *   9. Postfix: f(args...), arr[expr]
 *  10. Primary: INT_LIT, IDENT, ( Expr )
 * Every AST node carries a unique nodeId and exact Span.
 */

import {
  mergeSpans,
  type CompilerDiagnostic,
  type Span,
  type Token,
} from './lexer.ts';

export type BinaryOp =
  | '||'
  | '&&'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '+'
  | '-'
  | '*'
  | '/'
  | '%';

export type UnaryOp = '-' | '!' | '&';

export interface ProgramNode {
  readonly nodeId: string;
  readonly kind: 'Program';
  readonly declarations: readonly TopLevelDeclNode[];
  readonly span: Span;
}

export type TopLevelDeclNode = GlobalVarDeclNode | FnDeclNode;

export interface GlobalVarDeclNode {
  readonly nodeId: string;
  readonly kind: 'GlobalVarDecl';
  readonly name: string;
  readonly nameSpan: Span;
  readonly arraySize: number | null;
  readonly init: ExprNode | null;
  readonly span: Span;
}

export interface ParamNode {
  readonly nodeId: string;
  readonly kind: 'Param';
  readonly name: string;
  readonly nameSpan: Span;
  readonly byRef: boolean;
  readonly span: Span;
}

export interface FnDeclNode {
  readonly nodeId: string;
  readonly kind: 'FnDecl';
  readonly name: string;
  readonly nameSpan: Span;
  readonly params: readonly ParamNode[];
  readonly body: BlockStmtNode;
  readonly span: Span;
}

export type StmtNode =
  | BlockStmtNode
  | VarDeclStmtNode
  | IfStmtNode
  | WhileStmtNode
  | ReturnStmtNode
  | ExprStmtNode
  | EmptyStmtNode;

export interface BlockStmtNode {
  readonly nodeId: string;
  readonly kind: 'BlockStmt';
  readonly statements: readonly StmtNode[];
  readonly span: Span;
}

export interface VarDeclStmtNode {
  readonly nodeId: string;
  readonly kind: 'VarDeclStmt';
  readonly name: string;
  readonly nameSpan: Span;
  readonly arraySize: number | null;
  readonly init: ExprNode | null;
  readonly span: Span;
}

export interface IfStmtNode {
  readonly nodeId: string;
  readonly kind: 'IfStmt';
  readonly condition: ExprNode;
  readonly thenBranch: StmtNode;
  readonly elseBranch: StmtNode | null;
  readonly span: Span;
}

export interface WhileStmtNode {
  readonly nodeId: string;
  readonly kind: 'WhileStmt';
  readonly condition: ExprNode;
  readonly body: StmtNode;
  readonly span: Span;
}

export interface ReturnStmtNode {
  readonly nodeId: string;
  readonly kind: 'ReturnStmt';
  readonly value: ExprNode | null;
  readonly span: Span;
}

export interface ExprStmtNode {
  readonly nodeId: string;
  readonly kind: 'ExprStmt';
  readonly expr: ExprNode;
  readonly span: Span;
}

export interface EmptyStmtNode {
  readonly nodeId: string;
  readonly kind: 'EmptyStmt';
  readonly span: Span;
}

export type LValueNode = IdentExprNode | IndexExprNode;

export type ExprNode =
  | AssignExprNode
  | BinaryExprNode
  | UnaryExprNode
  | CallExprNode
  | IndexExprNode
  | IdentExprNode
  | IntLiteralNode;

export interface AssignExprNode {
  readonly nodeId: string;
  readonly kind: 'AssignExpr';
  readonly target: LValueNode;
  readonly value: ExprNode;
  readonly span: Span;
}

export interface BinaryExprNode {
  readonly nodeId: string;
  readonly kind: 'BinaryExpr';
  readonly op: BinaryOp;
  readonly left: ExprNode;
  readonly right: ExprNode;
  readonly span: Span;
}

export interface UnaryExprNode {
  readonly nodeId: string;
  readonly kind: 'UnaryExpr';
  readonly op: UnaryOp;
  readonly operand: ExprNode;
  readonly span: Span;
}

export interface CallExprNode {
  readonly nodeId: string;
  readonly kind: 'CallExpr';
  readonly callee: string;
  readonly calleeSpan: Span;
  readonly isBuiltin: boolean;
  readonly args: readonly ExprNode[];
  readonly span: Span;
}

export interface IndexExprNode {
  readonly nodeId: string;
  readonly kind: 'IndexExpr';
  readonly arrayName: string;
  readonly arraySpan: Span;
  readonly index: ExprNode;
  readonly span: Span;
}

export interface IdentExprNode {
  readonly nodeId: string;
  readonly kind: 'IdentExpr';
  readonly name: string;
  readonly span: Span;
}

export interface IntLiteralNode {
  readonly nodeId: string;
  readonly kind: 'IntLiteral';
  readonly value: number;
  readonly raw: string;
  readonly span: Span;
}

export type AstNode = ProgramNode | TopLevelDeclNode | ParamNode | StmtNode | ExprNode;

export interface ParseResult {
  readonly ok: boolean;
  readonly ast: ProgramNode | null;
  readonly diagnostics: readonly CompilerDiagnostic[];
}

const MAX_DIAGNOSTICS = 20;

class Parser {
  private readonly tokens: readonly Token[];
  private pos = 0;
  private nextId = 1;
  readonly diagnostics: CompilerDiagnostic[] = [];

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  private allocId(): string {
    return `ast_${this.nextId++}`;
  }

  private isAtEnd(): boolean {
    return this.pos >= this.tokens.length;
  }

  private peek(offset = 0): Token | null {
    const idx = this.pos + offset;
    return idx >= 0 && idx < this.tokens.length ? this.tokens[idx] : null;
  }

  private prev(): Token | null {
    return this.pos > 0 ? this.tokens[this.pos - 1] : null;
  }

  private advance(): Token | null {
    if (this.isAtEnd()) return null;
    const tok = this.tokens[this.pos];
    this.pos += 1;
    return tok;
  }

  private eofSpan(): Span {
    const last = this.tokens[this.tokens.length - 1];
    if (!last) {
      return { start: 0, end: 0, line: 1, col: 1 };
    }
    return {
      start: last.span.end,
      end: last.span.end,
      line: last.span.line,
      col: last.span.col + Math.max(1, last.value.length),
    };
  }

  private currentSpan(): Span {
    return this.peek()?.span ?? this.eofSpan();
  }

  private error(message: string, span?: Span): void {
    if (this.diagnostics.length >= MAX_DIAGNOSTICS) return;
    const s = span ?? this.currentSpan();
    this.diagnostics.push({
      stage: 'parser',
      message: `第 ${s.line} 行第 ${s.col} 列：${message}`,
      span: s,
    });
  }

  private check(kind: Token['kind'], value?: string): boolean {
    const tok = this.peek();
    if (!tok) return false;
    if (tok.kind !== kind) return false;
    if (value !== undefined && tok.value !== value) return false;
    return true;
  }

  private match(kind: Token['kind'], value?: string): Token | null {
    if (this.check(kind, value)) {
      return this.advance();
    }
    return null;
  }

  private expect(kind: Token['kind'], value: string | undefined, expectedDesc: string): Token | null {
    const tok = this.peek();
    if (tok && tok.kind === kind && (value === undefined || tok.value === value)) {
      return this.advance();
    }
    const actualDesc = tok ? `"${tok.value}"` : '文件末尾';
    this.error(`期望 ${expectedDesc}，实际遇到 ${actualDesc}`, tok?.span ?? this.eofSpan());
    return null;
  }

  private syncStatement(): void {
    while (!this.isAtEnd()) {
      const tok = this.peek()!;
      if (tok.kind === 'punct' && tok.value === ';') {
        this.advance();
        return;
      }
      if (tok.kind === 'punct' && tok.value === '}') {
        return;
      }
      if (
        tok.kind === 'keyword' &&
        (tok.value === 'int' || tok.value === 'if' || tok.value === 'while' || tok.value === 'return')
      ) {
        return;
      }
      this.advance();
    }
  }

  private syncTopLevel(): void {
    while (!this.isAtEnd()) {
      const tok = this.peek()!;
      if (tok.kind === 'keyword' && tok.value === 'int') {
        return;
      }
      if (tok.kind === 'punct' && (tok.value === ';' || tok.value === '}')) {
        this.advance();
        return;
      }
      this.advance();
    }
  }

  parseProgram(): ProgramNode {
    const declarations: TopLevelDeclNode[] = [];
    const startSpan = this.peek()?.span ?? { start: 0, end: 0, line: 1, col: 1 };

    while (!this.isAtEnd()) {
      const decl = this.parseTopLevelDecl();
      if (decl) {
        declarations.push(decl);
      } else {
        this.syncTopLevel();
      }
    }

    const lastDecl = declarations[declarations.length - 1];
    const endSpan = lastDecl?.span ?? this.prev()?.span ?? startSpan;
    return {
      nodeId: this.allocId(),
      kind: 'Program',
      declarations,
      span: mergeSpans(startSpan, endSpan),
    };
  }

  private parseTopLevelDecl(): TopLevelDeclNode | null {
    const intTok = this.match('keyword', 'int');
    if (!intTok) {
      const cur = this.peek();
      this.error(
        `顶层声明必须以关键字 "int" 开始，实际遇到 ${cur ? `"${cur.value}"` : '文件末尾'}`,
        cur?.span
      );
      this.advance();
      return null;
    }

    const nameTok = this.peek();
    if (!nameTok || nameTok.kind !== 'ident') {
      if (nameTok && nameTok.kind === 'builtin') {
        this.error(`不能使用内置函数名 "${nameTok.value}" 作为变量或函数名`, nameTok.span);
        this.advance();
      } else {
        this.error(
          `期望标识符作为变量或函数名，实际遇到 ${nameTok ? `"${nameTok.value}"` : '文件末尾'}`,
          nameTok?.span
        );
      }
      return null;
    }
    this.advance();

    // Function declaration: int IDENT '(' ParamList? ')' Block
    if (this.check('punct', '(')) {
      return this.parseFnDeclRest(intTok.span, nameTok);
    }

    // Global variable or array declaration
    return this.parseGlobalVarRest(intTok.span, nameTok);
  }

  private parseGlobalVarRest(startSpan: Span, nameTok: Token): GlobalVarDeclNode | null {
    let arraySize: number | null = null;
    let init: ExprNode | null = null;

    if (this.match('punct', '[')) {
      const sizeTok = this.expect('number', undefined, '数组长度整数字面量');
      if (!sizeTok || sizeTok.numericValue === undefined) {
        return null;
      }
      arraySize = sizeTok.numericValue;
      if (!this.expect('punct', ']', '"]"')) {
        return null;
      }
      if (this.check('operator', '=')) {
        this.error('Mini-C 数组声明不支持 "= ..." 初始化，请通过下标逐项赋值', this.peek()!.span);
        return null;
      }
    } else if (this.match('operator', '=')) {
      init = this.parseExpr();
      if (!init) return null;
    }

    const semi = this.expect('punct', ';', '分号 ";"');
    const endSpan = semi?.span ?? init?.span ?? this.prev()?.span ?? nameTok.span;
    return {
      nodeId: this.allocId(),
      kind: 'GlobalVarDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      arraySize,
      init,
      span: mergeSpans(startSpan, endSpan),
    };
  }

  private parseFnDeclRest(startSpan: Span, nameTok: Token): FnDeclNode | null {
    this.expect('punct', '(', '"("');
    const params: ParamNode[] = [];

    if (!this.check('punct', ')')) {
      while (!this.isAtEnd()) {
        const param = this.parseParam();
        if (!param) {
          // Skip to next comma or ')'
          while (!this.isAtEnd() && !this.check('punct', ',') && !this.check('punct', ')')) {
            this.advance();
          }
        } else {
          params.push(param);
        }
        if (!this.match('punct', ',')) {
          break;
        }
      }
    }

    this.expect('punct', ')', '")"');
    const body = this.parseBlock();
    if (!body) return null;

    return {
      nodeId: this.allocId(),
      kind: 'FnDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      params,
      body,
      span: mergeSpans(startSpan, body.span),
    };
  }

  private parseParam(): ParamNode | null {
    const refTok = this.match('keyword', 'ref');
    const intTok = this.expect('keyword', 'int', '参数类型 "int"');
    if (!intTok) return null;

    const nameTok = this.peek();
    if (!nameTok || nameTok.kind !== 'ident') {
      if (nameTok && nameTok.kind === 'builtin') {
        this.error(`不能使用内置函数名 "${nameTok.value}" 作为参数名`, nameTok.span);
        this.advance();
      } else {
        this.error(
          `期望参数名标识符，实际遇到 ${nameTok ? `"${nameTok.value}"` : '文件末尾'}`,
          nameTok?.span
        );
      }
      return null;
    }
    this.advance();

    const pStart = refTok ? refTok.span : intTok.span;
    return {
      nodeId: this.allocId(),
      kind: 'Param',
      name: nameTok.value,
      nameSpan: nameTok.span,
      byRef: Boolean(refTok),
      span: mergeSpans(pStart, nameTok.span),
    };
  }

  private parseBlock(): BlockStmtNode | null {
    const lbrace = this.expect('punct', '{', '代码块起始 "{"');
    if (!lbrace) return null;

    const statements: StmtNode[] = [];
    while (!this.isAtEnd() && !this.check('punct', '}')) {
      const stmt = this.parseStmt();
      if (stmt) {
        statements.push(stmt);
      } else {
        this.syncStatement();
      }
    }

    const rbrace = this.expect('punct', '}', '代码块结束 "}"');
    const endSpan = rbrace?.span ?? this.prev()?.span ?? lbrace.span;
    return {
      nodeId: this.allocId(),
      kind: 'BlockStmt',
      statements,
      span: mergeSpans(lbrace.span, endSpan),
    };
  }

  private parseStmt(): StmtNode | null {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.kind === 'punct' && tok.value === '{') {
      return this.parseBlock();
    }
    if (tok.kind === 'punct' && tok.value === ';') {
      this.advance();
      return {
        nodeId: this.allocId(),
        kind: 'EmptyStmt',
        span: tok.span,
      };
    }
    if (tok.kind === 'keyword' && tok.value === 'int') {
      return this.parseLocalVarDecl();
    }
    if (tok.kind === 'keyword' && tok.value === 'if') {
      return this.parseIfStmt();
    }
    if (tok.kind === 'keyword' && tok.value === 'while') {
      return this.parseWhileStmt();
    }
    if (tok.kind === 'keyword' && tok.value === 'return') {
      return this.parseReturnStmt();
    }

    const expr = this.parseExpr();
    if (!expr) return null;
    const semi = this.expect('punct', ';', '分号 ";"');
    const endSpan = semi?.span ?? expr.span;
    return {
      nodeId: this.allocId(),
      kind: 'ExprStmt',
      expr,
      span: mergeSpans(expr.span, endSpan),
    };
  }

  private parseLocalVarDecl(): VarDeclStmtNode | null {
    const intTok = this.advance()!; // 'int'
    const nameTok = this.peek();
    if (!nameTok || nameTok.kind !== 'ident') {
      if (nameTok && nameTok.kind === 'builtin') {
        this.error(`不能使用内置函数名 "${nameTok.value}" 作为局部变量名`, nameTok.span);
        this.advance();
      } else {
        this.error(
          `期望局部变量名标识符，实际遇到 ${nameTok ? `"${nameTok.value}"` : '文件末尾'}`,
          nameTok?.span
        );
      }
      return null;
    }
    this.advance();

    let arraySize: number | null = null;
    let init: ExprNode | null = null;

    if (this.match('punct', '[')) {
      const sizeTok = this.expect('number', undefined, '数组长度整数字面量');
      if (!sizeTok || sizeTok.numericValue === undefined) {
        return null;
      }
      arraySize = sizeTok.numericValue;
      if (!this.expect('punct', ']', '"]"')) {
        return null;
      }
      if (this.check('operator', '=')) {
        this.error('Mini-C 局部数组不支持 "= ..." 初始化，请通过下标逐项赋值', this.peek()!.span);
        return null;
      }
    } else if (this.match('operator', '=')) {
      init = this.parseExpr();
      if (!init) return null;
    }

    const semi = this.expect('punct', ';', '分号 ";"');
    const endSpan = semi?.span ?? init?.span ?? this.prev()?.span ?? nameTok.span;
    return {
      nodeId: this.allocId(),
      kind: 'VarDeclStmt',
      name: nameTok.value,
      nameSpan: nameTok.span,
      arraySize,
      init,
      span: mergeSpans(intTok.span, endSpan),
    };
  }

  private parseIfStmt(): IfStmtNode | null {
    const ifTok = this.advance()!; // 'if'
    if (!this.expect('punct', '(', 'if 条件前的 "("')) return null;
    const condition = this.parseExpr();
    if (!condition) return null;
    if (!this.expect('punct', ')', 'if 条件后的 ")"')) return null;
    const thenBranch = this.parseStmt();
    if (!thenBranch) return null;

    let elseBranch: StmtNode | null = null;
    if (this.match('keyword', 'else')) {
      elseBranch = this.parseStmt();
      if (!elseBranch) return null;
    }

    const endSpan = elseBranch ? elseBranch.span : thenBranch.span;
    return {
      nodeId: this.allocId(),
      kind: 'IfStmt',
      condition,
      thenBranch,
      elseBranch,
      span: mergeSpans(ifTok.span, endSpan),
    };
  }

  private parseWhileStmt(): WhileStmtNode | null {
    const whileTok = this.advance()!; // 'while'
    if (!this.expect('punct', '(', 'while 条件前的 "("')) return null;
    const condition = this.parseExpr();
    if (!condition) return null;
    if (!this.expect('punct', ')', 'while 条件后的 ")"')) return null;
    const body = this.parseStmt();
    if (!body) return null;

    return {
      nodeId: this.allocId(),
      kind: 'WhileStmt',
      condition,
      body,
      span: mergeSpans(whileTok.span, body.span),
    };
  }

  private parseReturnStmt(): ReturnStmtNode | null {
    const retTok = this.advance()!; // 'return'
    if (this.check('punct', ';')) {
      const semi = this.advance()!;
      return {
        nodeId: this.allocId(),
        kind: 'ReturnStmt',
        value: null,
        span: mergeSpans(retTok.span, semi.span),
      };
    }
    const value = this.parseExpr();
    if (!value) return null;
    const semi = this.expect('punct', ';', 'return 语句后的分号 ";"');
    const endSpan = semi?.span ?? value.span;
    return {
      nodeId: this.allocId(),
      kind: 'ReturnStmt',
      value,
      span: mergeSpans(retTok.span, endSpan),
    };
  }

  // Level 1: Assignment (=, right-associative)
  private parseExpr(): ExprNode | null {
    const left = this.parseLogicalOr();
    if (!left) return null;

    if (this.match('operator', '=')) {
      if (left.kind !== 'IdentExpr' && left.kind !== 'IndexExpr') {
        this.error('赋值运算符 "=" 左侧必须是变量或数组元素 (如 x 或 arr[i])', left.span);
        return null;
      }
      const value = this.parseExpr();
      if (!value) return null;
      return {
        nodeId: this.allocId(),
        kind: 'AssignExpr',
        target: left,
        value,
        span: mergeSpans(left.span, value.span),
      };
    }

    return left;
  }

  // Level 2: Logical OR (||)
  private parseLogicalOr(): ExprNode | null {
    let left = this.parseLogicalAnd();
    if (!left) return null;

    while (this.match('operator', '||')) {
      const right = this.parseLogicalAnd();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: '||',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 3: Logical AND (&&)
  private parseLogicalAnd(): ExprNode | null {
    let left = this.parseEquality();
    if (!left) return null;

    while (this.match('operator', '&&')) {
      const right = this.parseEquality();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: '&&',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 4: Equality (==, !=)
  private parseEquality(): ExprNode | null {
    let left = this.parseRelational();
    if (!left) return null;

    while (this.check('operator', '==') || this.check('operator', '!=')) {
      const opTok = this.advance()!;
      const right = this.parseRelational();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: opTok.value as '==' | '!=',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 5: Relational (<, <=, >, >=)
  private parseRelational(): ExprNode | null {
    let left = this.parseAdditive();
    if (!left) return null;

    while (
      this.check('operator', '<') ||
      this.check('operator', '<=') ||
      this.check('operator', '>') ||
      this.check('operator', '>=')
    ) {
      const opTok = this.advance()!;
      const right = this.parseAdditive();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: opTok.value as '<' | '<=' | '>' | '>=',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 6: Additive (+, -)
  private parseAdditive(): ExprNode | null {
    let left = this.parseMultiplicative();
    if (!left) return null;

    while (this.check('operator', '+') || this.check('operator', '-')) {
      const opTok = this.advance()!;
      const right = this.parseMultiplicative();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: opTok.value as '+' | '-',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 7: Multiplicative (*, /, %)
  private parseMultiplicative(): ExprNode | null {
    let left = this.parseUnary();
    if (!left) return null;

    while (
      this.check('operator', '*') ||
      this.check('operator', '/') ||
      this.check('operator', '%')
    ) {
      const opTok = this.advance()!;
      const right = this.parseUnary();
      if (!right) return null;
      left = {
        nodeId: this.allocId(),
        kind: 'BinaryExpr',
        op: opTok.value as '*' | '/' | '%',
        left,
        right,
        span: mergeSpans(left.span, right.span),
      };
    }
    return left;
  }

  // Level 8: Unary prefix (-, !, &)
  private parseUnary(): ExprNode | null {
    if (
      this.check('operator', '-') ||
      this.check('operator', '!') ||
      this.check('operator', '&')
    ) {
      const opTok = this.advance()!;
      const operand = this.parseUnary();
      if (!operand) return null;
      if (
        opTok.value === '&' &&
        operand.kind !== 'IdentExpr' &&
        operand.kind !== 'IndexExpr'
      ) {
        this.error('取地址运算符 "&" 只能作用于变量或数组元素 (如 &x 或 &arr[i])', operand.span);
        return null;
      }
      return {
        nodeId: this.allocId(),
        kind: 'UnaryExpr',
        op: opTok.value as UnaryOp,
        operand,
        span: mergeSpans(opTok.span, operand.span),
      };
    }

    return this.parsePostfix();
  }

  // Level 9 & 10: Postfix (Call, Index) & Primary
  private parsePostfix(): ExprNode | null {
    const tok = this.peek();
    if (!tok) {
      this.error('期望表达式，但已到达文件末尾');
      return null;
    }

    // Integer literal
    if (tok.kind === 'number') {
      this.advance();
      return {
        nodeId: this.allocId(),
        kind: 'IntLiteral',
        value: tok.numericValue ?? 0,
        raw: tok.value,
        span: tok.span,
      };
    }

    // Parenthesized expression: '(' Expr ')'
    if (tok.kind === 'punct' && tok.value === '(') {
      const lparen = this.advance()!;
      const inner = this.parseExpr();
      if (!inner) return null;
      const rparen = this.expect('punct', ')', '右括号 ")"');
      const fullSpan = mergeSpans(lparen.span, rparen?.span ?? inner.span);
      return { ...inner, span: fullSpan };
    }

    // Built-in function call
    if (tok.kind === 'builtin') {
      this.advance();
      if (!this.check('punct', '(')) {
        this.error(`内置函数 "${tok.value}" 必须以函数调用形式使用，例如 ${tok.value}(...)`, tok.span);
        return null;
      }
      return this.parseCallArgs(tok, true);
    }

    // Identifier -> CallExpr | IndexExpr | IdentExpr
    if (tok.kind === 'ident') {
      this.advance();
      if (this.check('punct', '(')) {
        return this.parseCallArgs(tok, false);
      }
      if (this.match('punct', '[')) {
        const index = this.parseExpr();
        if (!index) return null;
        const rbracket = this.expect('punct', ']', '数组下标结束 "]"');
        const endSpan = rbracket?.span ?? index.span;
        return {
          nodeId: this.allocId(),
          kind: 'IndexExpr',
          arrayName: tok.value,
          arraySpan: tok.span,
          index,
          span: mergeSpans(tok.span, endSpan),
        };
      }
      return {
        nodeId: this.allocId(),
        kind: 'IdentExpr',
        name: tok.value,
        span: tok.span,
      };
    }

    this.error(`期望表达式，实际遇到 "${tok.value}"`, tok.span);
    return null;
  }

  private parseCallArgs(calleeTok: Token, isBuiltin: boolean): CallExprNode | null {
    this.expect('punct', '(', '"("');
    const args: ExprNode[] = [];
    if (!this.check('punct', ')')) {
      while (!this.isAtEnd()) {
        const arg = this.parseExpr();
        if (!arg) return null;
        args.push(arg);
        if (!this.match('punct', ',')) {
          break;
        }
      }
    }
    const rparen = this.expect('punct', ')', '函数调用结束 ")"');
    const endSpan = rparen?.span ?? this.prev()?.span ?? calleeTok.span;
    return {
      nodeId: this.allocId(),
      kind: 'CallExpr',
      callee: calleeTok.value,
      calleeSpan: calleeTok.span,
      isBuiltin,
      args,
      span: mergeSpans(calleeTok.span, endSpan),
    };
  }
}

export function parseMiniC(tokens: readonly Token[]): ParseResult {
  const parser = new Parser(tokens);
  const ast = parser.parseProgram();
  return {
    ok: parser.diagnostics.length === 0,
    ast: parser.diagnostics.length === 0 ? ast : null,
    diagnostics: parser.diagnostics,
  };
}
