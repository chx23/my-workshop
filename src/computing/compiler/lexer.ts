/**
 * Mini-C Lexer (Stage 1 of 4-Stage Visual Compiler).
 * Strictly conforms to docs/specs/mini-c-spec.md Section 2:
 * - Keywords: int, ref, if, else, while, return
 * - Built-in identifiers: out, outc, in, pixel
 * - Operators: + - * / % == != < <= > >= && || ! = &
 * - Punctuation: ( ) { } [ ] , ;
 * - Integer literals: decimal & hexadecimal (0..65535)
 * - Comments: // line comments and /* block comments *\/
 * - Exact source Span { start, end, line, col } on every Token and diagnostic.
 */

export interface Span {
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly col: number;
}

export type TokenKind =
  | 'keyword'
  | 'builtin'
  | 'ident'
  | 'number'
  | 'operator'
  | 'punct';

export interface Token {
  readonly id: string;
  readonly kind: TokenKind;
  readonly value: string;
  readonly numericValue?: number;
  readonly span: Span;
}

export type DiagnosticStage = 'lexer' | 'parser' | 'semantic' | 'assembler';

export interface CompilerDiagnostic {
  readonly stage: DiagnosticStage;
  readonly message: string;
  readonly span?: Span;
}

export interface LexResult {
  readonly ok: boolean;
  readonly tokens: readonly Token[];
  readonly diagnostics: readonly CompilerDiagnostic[];
}

export const KEYWORDS = new Set<string>([
  'int',
  'ref',
  'if',
  'else',
  'while',
  'return',
]);

export const BUILTINS = new Set<string>(['out', 'outc', 'in', 'pixel']);

const TWO_CHAR_OPERATORS = new Set<string>(['==', '!=', '<=', '>=', '&&', '||']);

const ONE_CHAR_OPERATORS = new Set<string>([
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '!',
  '=',
  '&',
]);

const PUNCTUATION = new Set<string>(['(', ')', '{', '}', '[', ']', ',', ';']);

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch: string): boolean {
  return (
    (ch >= '0' && ch <= '9') ||
    (ch >= 'a' && ch <= 'f') ||
    (ch >= 'A' && ch <= 'F')
  );
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentContinue(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

export function mergeSpans(a: Span, b: Span): Span {
  if (a.start <= b.start) {
    return {
      start: a.start,
      end: Math.max(a.end, b.end),
      line: a.line,
      col: a.col,
    };
  }
  return {
    start: b.start,
    end: Math.max(a.end, b.end),
    line: b.line,
    col: b.col,
  };
}

export function lexMiniC(source: string): LexResult {
  const tokens: Token[] = [];
  const diagnostics: CompilerDiagnostic[] = [];

  let i = 0;
  let line = 1;
  let col = 1;
  let nextTokId = 0;
  const len = source.length;

  const advance = (): string => {
    const ch = source[i];
    i += 1;
    if (ch === '\n') {
      line += 1;
      col = 1;
    } else if (ch === '\r') {
      if (i < len && source[i] === '\n') {
        i += 1;
      }
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
    return ch;
  };

  const pushToken = (
    kind: TokenKind,
    value: string,
    start: number,
    end: number,
    tokLine: number,
    tokCol: number,
    numericValue?: number
  ): void => {
    const id = `tok_${nextTokId++}`;
    const span: Span = { start, end, line: tokLine, col: tokCol };
    if (numericValue !== undefined) {
      tokens.push({ id, kind, value, numericValue, span });
    } else {
      tokens.push({ id, kind, value, span });
    }
  };

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v') {
      advance();
      continue;
    }

    // Single-line comment // ...
    if (ch === '/' && i + 1 < len && source[i + 1] === '/') {
      advance();
      advance();
      while (i < len && source[i] !== '\n' && source[i] !== '\r') {
        advance();
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && i + 1 < len && source[i + 1] === '*') {
      const startOffset = i;
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      let closed = false;
      while (i < len) {
        if (source[i] === '*' && i + 1 < len && source[i + 1] === '/') {
          advance();
          advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        diagnostics.push({
          stage: 'lexer',
          message: `第 ${startLine} 行第 ${startCol} 列：未闭合的块注释 /* ... */`,
          span: { start: startOffset, end: i, line: startLine, col: startCol },
        });
      }
      continue;
    }

    const startOffset = i;
    const startLine = line;
    const startCol = col;

    // Integer literals (decimal or 0x hex)
    if (isDigit(ch)) {
      if (ch === '0' && i + 1 < len && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        advance(); // '0'
        advance(); // 'x'
        const hexStart = i;
        while (i < len && isHexDigit(source[i])) {
          advance();
        }
        const raw = source.slice(startOffset, i);
        const span: Span = { start: startOffset, end: i, line: startLine, col: startCol };
        if (i === hexStart) {
          diagnostics.push({
            stage: 'lexer',
            message: `第 ${startLine} 行第 ${startCol} 列：无效的十六进制字面量 "${raw}"，缺少十六进制数字`,
            span,
          });
          continue;
        }
        if (i < len && isIdentContinue(source[i])) {
          while (i < len && isIdentContinue(source[i])) advance();
          const badRaw = source.slice(startOffset, i);
          diagnostics.push({
            stage: 'lexer',
            message: `第 ${startLine} 行第 ${startCol} 列：非法十六进制数字后缀 "${badRaw}"`,
            span: { start: startOffset, end: i, line: startLine, col: startCol },
          });
          continue;
        }
        const val = Number.parseInt(raw.slice(2), 16);
        if (!Number.isSafeInteger(val) || val < 0 || val > 65535) {
          diagnostics.push({
            stage: 'lexer',
            message: `第 ${startLine} 行第 ${startCol} 列：整数字面量 "${raw}" 超出 16 位范围 (0..65535)`,
            span,
          });
          continue;
        }
        pushToken('number', raw, startOffset, i, startLine, startCol, val);
        continue;
      }

      while (i < len && isDigit(source[i])) {
        advance();
      }
      if (i < len && isIdentStart(source[i])) {
        while (i < len && isIdentContinue(source[i])) advance();
        const badRaw = source.slice(startOffset, i);
        diagnostics.push({
          stage: 'lexer',
          message: `第 ${startLine} 行第 ${startCol} 列：无效的数字或标识符 "${badRaw}"`,
          span: { start: startOffset, end: i, line: startLine, col: startCol },
        });
        continue;
      }
      const raw = source.slice(startOffset, i);
      const val = Number.parseInt(raw, 10);
      const span: Span = { start: startOffset, end: i, line: startLine, col: startCol };
      if (!Number.isSafeInteger(val) || val < 0 || val > 65535) {
        diagnostics.push({
          stage: 'lexer',
          message: `第 ${startLine} 行第 ${startCol} 列：整数字面量 "${raw}" 超出 16 位范围 (0..65535)`,
          span,
        });
        continue;
      }
      pushToken('number', raw, startOffset, i, startLine, startCol, val);
      continue;
    }

    // Identifiers, keywords, built-in names
    if (isIdentStart(ch)) {
      while (i < len && isIdentContinue(source[i])) {
        advance();
      }
      const word = source.slice(startOffset, i);
      const kind: TokenKind = KEYWORDS.has(word)
        ? 'keyword'
        : BUILTINS.has(word)
          ? 'builtin'
          : 'ident';
      pushToken(kind, word, startOffset, i, startLine, startCol);
      continue;
    }

    // Two-character operators
    if (i + 1 < len) {
      const two = source.slice(i, i + 2);
      if (TWO_CHAR_OPERATORS.has(two)) {
        advance();
        advance();
        pushToken('operator', two, startOffset, i, startLine, startCol);
        continue;
      }
    }

    // One-character operators
    if (ONE_CHAR_OPERATORS.has(ch)) {
      advance();
      pushToken('operator', ch, startOffset, i, startLine, startCol);
      continue;
    }

    // Punctuation
    if (PUNCTUATION.has(ch)) {
      advance();
      pushToken('punct', ch, startOffset, i, startLine, startCol);
      continue;
    }

    // Unexpected character
    advance();
    diagnostics.push({
      stage: 'lexer',
      message: `第 ${startLine} 行第 ${startCol} 列：无法识别的字符 "${ch}"`,
      span: { start: startOffset, end: i, line: startLine, col: startCol },
    });
  }

  return {
    ok: diagnostics.length === 0,
    tokens,
    diagnostics,
  };
}
