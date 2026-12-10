/**
 * Mini-C to CS-RISC-16 Semantic Analyzer & Code Generator (Stage 3 of 4-Stage Visual Compiler).
 * Strictly obeys docs/specs/cs-risc-isa.md Section 7 ABI & docs/specs/mini-c-spec.md Section 4:
 * - Entry at 0x000: global initializers -> CALL main -> HLT
 * - Globals starting at 0x600 (Data segment 0x600..0x9FF)
 * - Function prologue: PUSH FP / MOV FP, SP / SUB SP, SP, N
 * - Function epilogue: MOV SP, FP / POP FP / RET
 * - Params at [FP + 2 + idx], caller right-to-left PUSH and caller ADD SP cleanup
 * - Local scalars at [FP - off]; local arrays a[K] with base (FP - baseOffset), elem a[i] at (FP - baseOffset) + i
 * - Pass-by-value vs ref int + &var / &arr[i] indirect LDR/STR addressing
 * - Short-circuit && and ||, signed < <= > >=, % via DIV/MUL/SUB
 * - Built-ins: out(e), outc(e), in(), pixel(x, y, c) -> 0xF00 + (y & 15) * 16 + (x & 15)
 * - Exact sourceMap linking every AST node to assembly line range (enriched with PC addrs in pipeline.ts)
 */

import { formatHex12, MEM_MAP, parseRegister } from '../../cpu/engine/isa.ts';
import type { CompilerDiagnostic, Span } from './lexer.ts';
import type {
  AssignExprNode,
  AstNode,
  BinaryExprNode,
  BlockStmtNode,
  CallExprNode,
  ExprNode,
  FnDeclNode,
  GlobalVarDeclNode,
  IdentExprNode,
  IfStmtNode,
  IndexExprNode,
  ParamNode,
  ProgramNode,
  StmtNode,
  UnaryExprNode,
  VarDeclStmtNode,
  WhileStmtNode,
} from './parser.ts';

export interface SourceMapEntry {
  readonly astNodeId: string;
  readonly sourceSpan: Span;
  readonly asmStartLine: number;
  readonly asmEndLine: number;
  readonly addrStart: number;
  readonly addrEnd: number;
}

export interface GlobalSymbolMeta {
  readonly name: string;
  readonly addr: number;
  readonly isArray: boolean;
  readonly size: number;
}

export interface FrameSlotMeta {
  readonly name: string;
  readonly offsetFromFp: number; // +2+idx for params, -off for locals (baseOffset for arrays)
  readonly kind: 'param' | 'ref-param' | 'local' | 'local-array';
  readonly arraySize?: number;
}

export interface FunctionFrameLayout {
  readonly name: string;
  readonly params: readonly FrameSlotMeta[];
  readonly locals: readonly FrameSlotMeta[];
  readonly localSlotCount: number;
}

export interface CodegenResult {
  readonly ok: boolean;
  readonly assembly: string;
  readonly sourceMap: readonly SourceMapEntry[];
  readonly diagnostics: readonly CompilerDiagnostic[];
  readonly globals: readonly GlobalSymbolMeta[];
  readonly functions: Readonly<Record<string, FunctionFrameLayout>>;
}

interface GlobalScalarBinding {
  readonly kind: 'global-scalar';
  readonly name: string;
  readonly addr: number;
}

interface GlobalArrayBinding {
  readonly kind: 'global-array';
  readonly name: string;
  readonly addr: number;
  readonly arraySize: number;
}

type GlobalBinding = GlobalScalarBinding | GlobalArrayBinding;

interface ParamBinding {
  readonly kind: 'param-val' | 'param-ref';
  readonly name: string;
  readonly offsetFromFp: number; // 2 + idx
}

interface LocalScalarBinding {
  readonly kind: 'local-scalar';
  readonly name: string;
  readonly offset: number; // positive distance below FP: [FP - offset]
}

interface LocalArrayBinding {
  readonly kind: 'local-array';
  readonly name: string;
  readonly offset: number; // baseOffset: [FP - baseOffset]
  readonly arraySize: number;
}

type LocalBinding = LocalScalarBinding | LocalArrayBinding;

type VarBinding = GlobalBinding | ParamBinding | LocalBinding;

interface FnSignature {
  readonly decl: FnDeclNode;
  readonly params: readonly { readonly name: string; readonly byRef: boolean }[];
}

const MAX_LOCAL_SLOTS_PER_FN = 256;
const MAX_GLOBAL_WORDS = MEM_MAP.DATA_END - MEM_MAP.DATA_START + 1; // 1024

class CodeGenerator {
  private readonly diagnostics: CompilerDiagnostic[] = [];
  private readonly asmLines: string[] = [];
  private readonly rawSourceMap: SourceMapEntry[] = [];
  private readonly globalsMap = new Map<string, GlobalBinding>();
  private readonly globalsList: GlobalSymbolMeta[] = [];
  private readonly fnSignatures = new Map<string, FnSignature>();
  private readonly fnLayouts: Record<string, FunctionFrameLayout> = {};
  private readonly localSlotByNodeId = new Map<string, LocalBinding>();

  private nextGlobalAddr: number = MEM_MAP.DATA_START;
  private labelCounter = 0;
  private currentFnRetLabel = '';
  private scopeStack: Map<string, VarBinding>[] = [];

  private error(message: string, span?: Span): void {
    const prefix = span ? `第 ${span.line} 行第 ${span.col} 列：` : '';
    this.diagnostics.push({
      stage: 'semantic',
      message: `${prefix}${message}`,
      span,
    });
  }

  private emit(line: string): number {
    this.asmLines.push(line);
    return this.asmLines.length;
  }

  private freshLabel(prefix: string): string {
    const id = this.labelCounter++;
    return `__mc_${prefix}_${id}`;
  }

  private withSourceMap(node: AstNode, fn: () => void): void {
    const startLine = this.asmLines.length + 1;
    fn();
    const endLine = this.asmLines.length;
    if (endLine >= startLine) {
      this.rawSourceMap.push({
        astNodeId: node.nodeId,
        sourceSpan: node.span,
        asmStartLine: startLine,
        asmEndLine: endLine,
        addrStart: -1,
        addrEnd: -1,
      });
    }
  }

  private pushScope(): void {
    this.scopeStack.push(new Map());
  }

  private popScope(): void {
    this.scopeStack.pop();
  }

  private defineInCurrentScope(binding: VarBinding, span: Span): void {
    const top = this.scopeStack[this.scopeStack.length - 1];
    if (top.has(binding.name)) {
      this.error(`标识符 "${binding.name}" 在当前作用域重复定义`, span);
      return;
    }
    top.set(binding.name, binding);
  }

  private lookupVar(name: string): VarBinding | null {
    for (let i = this.scopeStack.length - 1; i >= 0; i -= 1) {
      const found = this.scopeStack[i].get(name);
      if (found) return found;
    }
    return this.globalsMap.get(name) ?? null;
  }

  generate(program: ProgramNode): CodegenResult {
    // Pass 1: Collect globals & function signatures
    const globalDecls: GlobalVarDeclNode[] = [];
    const fnDecls: FnDeclNode[] = [];

    for (const decl of program.declarations) {
      if (decl.kind === 'GlobalVarDecl') {
        globalDecls.push(decl);
        this.registerGlobal(decl);
      } else {
        fnDecls.push(decl);
        this.registerFunction(decl);
      }
    }

    // Verify main() entry point exists and has 0 parameters
    const mainSig = this.fnSignatures.get('main');
    if (!mainSig) {
      this.error('程序缺少入口函数 "int main()"', program.span);
    } else if (mainSig.params.length !== 0) {
      this.error(`入口函数 main() 不应声明形参（当前声明了 ${mainSig.params.length} 个）`, mainSig.decl.nameSpan);
    }

    // Pass 2: Pre-allocate local stack slots per function
    for (const fn of fnDecls) {
      this.analyzeFunctionLocals(fn);
    }

    if (this.diagnostics.length > 0) {
      return this.buildFailure();
    }

    // Pass 3: Emit CS-RISC-16 Assembly
    this.emit('; === Mini-C -> CS-RISC-16 编译产物（严格遵循 Section 7 栈帧 ABI） ===');
    this.emit('.text 0x000');
    this.emit('__mc_entry:');

    // Global initializers at 0x000 before CALL main
    this.scopeStack = [];
    for (const g of globalDecls) {
      if (g.init !== null) {
        const binding = this.globalsMap.get(g.name)!;
        this.withSourceMap(g, () => {
          this.emit(`  ; 初始化全局变量 ${g.name} @ ${formatHex12(binding.addr)}`);
          this.emitExpr(g.init!);
          this.emit(`  ST R0, [${formatHex12(binding.addr)}]`);
        });
      }
    }

    this.emit('  CALL main');
    this.emit('  HLT');

    // Emit each function definition
    for (const fn of fnDecls) {
      this.emit('');
      this.emitFunction(fn);
    }

    // Emit .data section for global variables / arrays starting at 0x600
    if (this.globalsList.length > 0) {
      this.emit('');
      this.emit('; === 静态全局变量数据区 (.data 0x600) ===');
      this.emit(`.data ${formatHex12(MEM_MAP.DATA_START)}`);
      for (const g of this.globalsList) {
        const decl = globalDecls.find((d) => d.name === g.name);
        const startLine = this.asmLines.length + 1;
        this.emit(`; global ${g.name}${g.isArray ? `[${g.size}]` : ''} @ ${formatHex12(g.addr)}`);
        // Emit .word 0 in chunks of 8
        let remaining = g.size;
        while (remaining > 0) {
          const chunk = Math.min(remaining, 8);
          this.emit(`  .word ${Array(chunk).fill('0').join(', ')}`);
          remaining -= chunk;
        }
        const endLine = this.asmLines.length;
        if (decl && decl.init === null) {
          this.rawSourceMap.push({
            astNodeId: decl.nodeId,
            sourceSpan: decl.span,
            asmStartLine: startLine,
            asmEndLine: endLine,
            addrStart: -1,
            addrEnd: -1,
          });
        }
      }
    }

    if (this.diagnostics.length > 0) {
      return this.buildFailure();
    }

    // Record program-level source map spanning the whole assembly
    if (this.asmLines.length > 0) {
      this.rawSourceMap.push({
        astNodeId: program.nodeId,
        sourceSpan: program.span,
        asmStartLine: 1,
        asmEndLine: this.asmLines.length,
        addrStart: -1,
        addrEnd: -1,
      });
    }

    return {
      ok: true,
      assembly: this.asmLines.join('\n'),
      sourceMap: this.rawSourceMap,
      diagnostics: [],
      globals: this.globalsList,
      functions: this.fnLayouts,
    };
  }

  private buildFailure(): CodegenResult {
    return {
      ok: false,
      assembly: '',
      sourceMap: [],
      diagnostics: this.diagnostics,
      globals: this.globalsList,
      functions: this.fnLayouts,
    };
  }

  private registerGlobal(decl: GlobalVarDeclNode): void {
    if (this.globalsMap.has(decl.name) || this.fnSignatures.has(decl.name)) {
      this.error(`全局标识符 "${decl.name}" 重复定义`, decl.nameSpan);
      return;
    }

    if (decl.arraySize !== null) {
      if (decl.arraySize <= 0) {
        this.error(`全局数组 "${decl.name}" 的长度必须为正整数`, decl.span);
        return;
      }
      const endAddr = this.nextGlobalAddr + decl.arraySize - 1;
      if (endAddr > MEM_MAP.DATA_END) {
        this.error(
          `全局变量区溢出：数组 "${decl.name}[${decl.arraySize}]" 超出数据段上限 (0x600..0x9FF，共 ${MAX_GLOBAL_WORDS} 字)`,
          decl.span
        );
        return;
      }
      const addr = this.nextGlobalAddr;
      this.nextGlobalAddr += decl.arraySize;
      this.globalsMap.set(decl.name, {
        kind: 'global-array',
        name: decl.name,
        addr,
        arraySize: decl.arraySize,
      });
      this.globalsList.push({
        name: decl.name,
        addr,
        isArray: true,
        size: decl.arraySize,
      });
    } else {
      if (this.nextGlobalAddr > MEM_MAP.DATA_END) {
        this.error('全局变量区溢出（超出 0x600..0x9FF 范围）', decl.span);
        return;
      }
      const addr = this.nextGlobalAddr;
      this.nextGlobalAddr += 1;
      this.globalsMap.set(decl.name, {
        kind: 'global-scalar',
        name: decl.name,
        addr,
      });
      this.globalsList.push({
        name: decl.name,
        addr,
        isArray: false,
        size: 1,
      });
    }
  }

  private registerFunction(fn: FnDeclNode): void {
    if (parseRegister(fn.name) !== null) {
      this.error(`函数名 "${fn.name}" 不能与 CS-RISC-16 硬件寄存器同名`, fn.nameSpan);
      return;
    }
    if (fn.name.startsWith('__mc_')) {
      this.error(`函数名 "${fn.name}" 不能以编译器保留前缀 "__mc_" 开头`, fn.nameSpan);
      return;
    }
    if (this.fnSignatures.has(fn.name) || this.globalsMap.has(fn.name)) {
      this.error(`函数名 "${fn.name}" 重复定义或与全局变量冲突`, fn.nameSpan);
      return;
    }

    const seenParams = new Set<string>();
    const params: { readonly name: string; readonly byRef: boolean }[] = [];
    for (const p of fn.params) {
      if (seenParams.has(p.name)) {
        this.error(`函数 "${fn.name}" 的形参名 "${p.name}" 重复定义`, p.nameSpan);
        continue;
      }
      seenParams.add(p.name);
      params.push({ name: p.name, byRef: p.byRef });
    }

    this.fnSignatures.set(fn.name, { decl: fn, params });
  }

  private analyzeFunctionLocals(fn: FnDeclNode): void {
    let usedSlots = 0;
    const localMetas: FrameSlotMeta[] = [];

    const visitStmt = (stmt: StmtNode): void => {
      switch (stmt.kind) {
        case 'BlockStmt':
          for (const child of stmt.statements) {
            visitStmt(child);
          }
          break;
        case 'VarDeclStmt': {
          if (stmt.arraySize !== null) {
            if (stmt.arraySize <= 0) {
              this.error(`局部数组 "${stmt.name}" 的长度必须为正整数`, stmt.span);
              return;
            }
            if (usedSlots + stmt.arraySize > MAX_LOCAL_SLOTS_PER_FN) {
              this.error(
                `函数 "${fn.name}" 栈帧局部槽位超出上限 (${MAX_LOCAL_SLOTS_PER_FN} 字)`,
                stmt.span
              );
              return;
            }
            usedSlots += stmt.arraySize;
            const baseOffset = usedSlots;
            this.localSlotByNodeId.set(stmt.nodeId, {
              kind: 'local-array',
              name: stmt.name,
              offset: baseOffset,
              arraySize: stmt.arraySize,
            });
            localMetas.push({
              name: stmt.name,
              offsetFromFp: -baseOffset,
              kind: 'local-array',
              arraySize: stmt.arraySize,
            });
          } else {
            if (usedSlots + 1 > MAX_LOCAL_SLOTS_PER_FN) {
              this.error(
                `函数 "${fn.name}" 栈帧局部槽位超出上限 (${MAX_LOCAL_SLOTS_PER_FN} 字)`,
                stmt.span
              );
              return;
            }
            usedSlots += 1;
            const off = usedSlots;
            this.localSlotByNodeId.set(stmt.nodeId, {
              kind: 'local-scalar',
              name: stmt.name,
              offset: off,
            });
            localMetas.push({
              name: stmt.name,
              offsetFromFp: -off,
              kind: 'local',
            });
          }
          break;
        }
        case 'IfStmt':
          visitStmt(stmt.thenBranch);
          if (stmt.elseBranch) visitStmt(stmt.elseBranch);
          break;
        case 'WhileStmt':
          visitStmt(stmt.body);
          break;
        case 'ReturnStmt':
        case 'ExprStmt':
        case 'EmptyStmt':
          break;
      }
    };

    visitStmt(fn.body);

    const paramMetas: FrameSlotMeta[] = fn.params.map((p: ParamNode, idx: number) => ({
      name: p.name,
      offsetFromFp: 2 + idx,
      kind: p.byRef ? 'ref-param' : 'param',
    }));

    this.fnLayouts[fn.name] = {
      name: fn.name,
      params: paramMetas,
      locals: localMetas,
      localSlotCount: usedSlots,
    };
  }

  private emitFunction(fn: FnDeclNode): void {
    const layout = this.fnLayouts[fn.name];
    const retLabel = `__mc_ret_${fn.name}`;
    this.currentFnRetLabel = retLabel;
    this.scopeStack = [];
    this.pushScope();

    // Register parameters into function-level scope: [FP + 2 + idx]
    fn.params.forEach((param, idx) => {
      this.defineInCurrentScope(
        {
          kind: param.byRef ? 'param-ref' : 'param-val',
          name: param.name,
          offsetFromFp: 2 + idx,
        },
        param.nameSpan
      );
    });

    this.withSourceMap(fn, () => {
      const paramSig = fn.params
        .map((p, idx) => `${p.byRef ? 'ref ' : ''}int ${p.name}@[FP+${2 + idx}]`)
        .join(', ');
      const headerLine = this.emit(`; --- fn ${fn.name}(${paramSig}) ---`);
      this.emit(`${fn.name}:`);
      const prologueLine = this.emit('  PUSH FP');
      this.emit('  MOV FP, SP');
      for (const param of fn.params) {
        this.rawSourceMap.push({
          astNodeId: param.nodeId,
          sourceSpan: param.span,
          asmStartLine: headerLine,
          asmEndLine: prologueLine,
          addrStart: -1,
          addrEnd: -1,
        });
      }
      if (layout.localSlotCount > 0) {
        this.emit(`  MOVI R1, ${layout.localSlotCount}`);
        this.emit(`  SUB SP, SP, R1 ; 分配 ${layout.localSlotCount} 个局部变量槽`);
      }

      this.emitBlockBody(fn.body, false);

      this.emit('  MOVI R0, 0 ; 默认返回值 0');
      this.emit(`${retLabel}:`);
      this.emit('  MOV SP, FP');
      this.emit('  POP FP');
      this.emit('  RET');
    });

    this.popScope();
  }

  private emitBlockBody(block: BlockStmtNode, createNewScope: boolean): void {
    if (createNewScope) {
      this.pushScope();
    }
    this.withSourceMap(block, () => {
      for (const stmt of block.statements) {
        this.emitStmt(stmt);
      }
    });
    if (createNewScope) {
      this.popScope();
    }
  }

  private emitStmt(stmt: StmtNode): void {
    switch (stmt.kind) {
      case 'BlockStmt':
        this.emitBlockBody(stmt, true);
        break;
      case 'EmptyStmt':
        break;
      case 'VarDeclStmt':
        this.emitLocalVarDecl(stmt);
        break;
      case 'IfStmt':
        this.emitIfStmt(stmt);
        break;
      case 'WhileStmt':
        this.emitWhileStmt(stmt);
        break;
      case 'ReturnStmt':
        this.withSourceMap(stmt, () => {
          this.emit(`  ; return (L${stmt.span.line})`);
          if (stmt.value) {
            this.emitExpr(stmt.value);
          } else {
            this.emit('  MOVI R0, 0');
          }
          this.emit(`  JMP ${this.currentFnRetLabel}`);
        });
        break;
      case 'ExprStmt':
        this.withSourceMap(stmt, () => {
          this.emitExpr(stmt.expr);
        });
        break;
    }
  }

  private emitLocalVarDecl(stmt: VarDeclStmtNode): void {
    const slot = this.localSlotByNodeId.get(stmt.nodeId);
    if (!slot) return;

    this.defineInCurrentScope(slot, stmt.nameSpan);

    this.withSourceMap(stmt, () => {
      if (slot.kind === 'local-array') {
        this.emit(
          `  ; local array ${stmt.name}[${slot.arraySize}] @ [FP - ${slot.offset} .. FP - ${slot.offset - slot.arraySize + 1}]`
        );
        return;
      }

      if (stmt.init) {
        this.emit(`  ; int ${stmt.name} = ... @ [FP - ${slot.offset}]`);
        this.emitExpr(stmt.init);
        this.emit(`  STR R0, [FP - ${slot.offset}]`);
      } else {
        this.emit(`  ; int ${stmt.name} = 0 @ [FP - ${slot.offset}]`);
        this.emit('  MOVI R0, 0');
        this.emit(`  STR R0, [FP - ${slot.offset}]`);
      }
    });
  }

  private emitIfStmt(stmt: IfStmtNode): void {
    this.withSourceMap(stmt, () => {
      this.emit(`  ; if (L${stmt.span.line})`);
      this.emitExpr(stmt.condition);
      this.emit('  MOVI R1, 0');
      this.emit('  CMP R0, R1');

      if (stmt.elseBranch) {
        const elseLabel = this.freshLabel('else');
        const endLabel = this.freshLabel('endif');
        this.emit(`  JZ ${elseLabel}`);
        this.pushScope();
        this.emitStmt(stmt.thenBranch);
        this.popScope();
        this.emit(`  JMP ${endLabel}`);
        this.emit(`${elseLabel}:`);
        this.pushScope();
        this.emitStmt(stmt.elseBranch);
        this.popScope();
        this.emit(`${endLabel}:`);
      } else {
        const endLabel = this.freshLabel('endif');
        this.emit(`  JZ ${endLabel}`);
        this.pushScope();
        this.emitStmt(stmt.thenBranch);
        this.popScope();
        this.emit(`${endLabel}:`);
      }
    });
  }

  private emitWhileStmt(stmt: WhileStmtNode): void {
    this.withSourceMap(stmt, () => {
      const startLabel = this.freshLabel('while_start');
      const endLabel = this.freshLabel('while_end');
      this.emit(`  ; while (L${stmt.span.line})`);
      this.emit(`${startLabel}:`);
      this.emitExpr(stmt.condition);
      this.emit('  MOVI R1, 0');
      this.emit('  CMP R0, R1');
      this.emit(`  JZ ${endLabel}`);
      this.pushScope();
      this.emitStmt(stmt.body);
      this.popScope();
      this.emit(`  JMP ${startLabel}`);
      this.emit(`${endLabel}:`);
    });
  }

  private emitExpr(expr: ExprNode): void {
    switch (expr.kind) {
      case 'IntLiteral':
        this.withSourceMap(expr, () => {
          this.emit(`  MOVI R0, ${expr.value}`);
        });
        break;
      case 'IdentExpr':
        this.emitIdentLoad(expr);
        break;
      case 'IndexExpr':
        this.emitIndexLoad(expr);
        break;
      case 'UnaryExpr':
        this.emitUnaryExpr(expr);
        break;
      case 'BinaryExpr':
        this.emitBinaryExpr(expr);
        break;
      case 'AssignExpr':
        this.emitAssignExpr(expr);
        break;
      case 'CallExpr':
        this.emitCallExpr(expr);
        break;
    }
  }

  private emitIdentLoad(expr: IdentExprNode): void {
    const binding = this.lookupVar(expr.name);
    if (!binding) {
      this.error(`未声明的变量 "${expr.name}"`, expr.span);
      return;
    }
    if (binding.kind === 'global-array' || binding.kind === 'local-array') {
      this.error(`数组 "${expr.name}" 不能直接作为标量值使用，请添加下标 ${expr.name}[i]`, expr.span);
      return;
    }

    this.withSourceMap(expr, () => {
      if (binding.kind === 'global-scalar') {
        this.emit(`  LD R0, [${formatHex12(binding.addr)}] ; read global ${binding.name}`);
      } else if (binding.kind === 'local-scalar') {
        this.emit(`  LDR R0, [FP - ${binding.offset}] ; read local ${binding.name}`);
      } else if (binding.kind === 'param-val') {
        this.emit(`  LDR R0, [FP + ${binding.offsetFromFp}] ; read param ${binding.name}`);
      } else if (binding.kind === 'param-ref') {
        // param-ref: load pointer from [FP + 2 + idx], then dereference [R1 + 0]
        this.emit(`  LDR R1, [FP + ${binding.offsetFromFp}] ; ref addr of ${binding.name}`);
        this.emit(`  LDR R0, [R1 + 0] ; deref ${binding.name}`);
      }
    });
  }

  /**
   * Emits code that leaves the 12-bit memory address of arr[index] in R0.
   */
  private emitIndexAddress(expr: IndexExprNode): void {
    const binding = this.lookupVar(expr.arrayName);
    if (!binding) {
      this.error(`未声明的数组 "${expr.arrayName}"`, expr.arraySpan);
      return;
    }
    if (binding.kind !== 'global-array' && binding.kind !== 'local-array') {
      this.error(`变量 "${expr.arrayName}" 不是数组，无法执行下标访问`, expr.arraySpan);
      return;
    }

    this.emitExpr(expr.index);
    if (binding.kind === 'global-array') {
      this.emit(`  MOVI R1, ${formatHex12(binding.addr)} ; &${binding.name}[0]`);
      this.emit(`  ADD R0, R1, R0 ; &${binding.name}[i]`);
    } else {
      this.emit(`  MOVI R1, ${binding.offset} ; local array ${binding.name} baseOffset`);
      this.emit('  SUB R1, FP, R1 ; FP - baseOffset');
      this.emit(`  ADD R0, R1, R0 ; &${binding.name}[i]`);
    }
  }

  private emitIndexLoad(expr: IndexExprNode): void {
    this.withSourceMap(expr, () => {
      this.emitIndexAddress(expr);
      this.emit('  MOV R1, R0');
      this.emit(`  LDR R0, [R1 + 0] ; read ${expr.arrayName}[i]`);
    });
  }

  /**
   * Emits code that leaves the 12-bit memory address of an lvalue (&var or &arr[i]) in R0.
   */
  private emitAddressOf(operand: ExprNode): void {
    if (operand.kind === 'IdentExpr') {
      const binding = this.lookupVar(operand.name);
      if (!binding) {
        this.error(`未声明的变量 "${operand.name}"`, operand.span);
        return;
      }
      if (binding.kind === 'global-array' || binding.kind === 'local-array') {
        this.error(`不能直接对数组名 "${operand.name}" 取地址，请使用 &${operand.name}[i]`, operand.span);
        return;
      }
      if (binding.kind === 'global-scalar') {
        this.emit(`  MOVI R0, ${formatHex12(binding.addr)} ; &${binding.name}`);
      } else if (binding.kind === 'local-scalar') {
        this.emit(`  MOVI R1, ${binding.offset}`);
        this.emit(`  SUB R0, FP, R1 ; &${binding.name}`);
      } else if (binding.kind === 'param-val') {
        this.emit(`  MOVI R1, ${binding.offsetFromFp}`);
        this.emit(`  ADD R0, FP, R1 ; &${binding.name}`);
      } else {
        // Forwarding a ref int parameter passes through the address stored in [FP + 2 + idx]
        this.emit(`  LDR R0, [FP + ${binding.offsetFromFp}] ; forward ref &${binding.name}`);
      }
      return;
    }

    if (operand.kind === 'IndexExpr') {
      this.emitIndexAddress(operand);
      return;
    }

    this.error('取地址运算符 "&" 只能用于变量或数组元素', operand.span);
  }

  private emitUnaryExpr(expr: UnaryExprNode): void {
    this.withSourceMap(expr, () => {
      if (expr.op === '-') {
        this.emitExpr(expr.operand);
        this.emit('  MOVI R1, 0');
        this.emit('  SUB R0, R1, R0 ; unary -');
        return;
      }
      if (expr.op === '!') {
        const trueLabel = this.freshLabel('not_true');
        const endLabel = this.freshLabel('not_end');
        this.emitExpr(expr.operand);
        this.emit('  MOVI R1, 0');
        this.emit('  CMP R0, R1');
        this.emit(`  JZ ${trueLabel}`);
        this.emit('  MOVI R0, 0');
        this.emit(`  JMP ${endLabel}`);
        this.emit(`${trueLabel}:`);
        this.emit('  MOVI R0, 1');
        this.emit(`${endLabel}:`);
        return;
      }
      // Unary '&'
      this.emitAddressOf(expr.operand);
    });
  }

  private emitBinaryExpr(expr: BinaryExprNode): void {
    this.withSourceMap(expr, () => {
      // Short-circuit &&
      if (expr.op === '&&') {
        const falseLabel = this.freshLabel('and_false');
        const endLabel = this.freshLabel('and_end');
        this.emitExpr(expr.left);
        this.emit('  MOVI R1, 0');
        this.emit('  CMP R0, R1');
        this.emit(`  JZ ${falseLabel} ; short-circuit &&`);
        this.emitExpr(expr.right);
        this.emit('  MOVI R1, 0');
        this.emit('  CMP R0, R1');
        this.emit(`  JZ ${falseLabel}`);
        this.emit('  MOVI R0, 1');
        this.emit(`  JMP ${endLabel}`);
        this.emit(`${falseLabel}:`);
        this.emit('  MOVI R0, 0');
        this.emit(`${endLabel}:`);
        return;
      }

      // Short-circuit ||
      if (expr.op === '||') {
        const trueLabel = this.freshLabel('or_true');
        const endLabel = this.freshLabel('or_end');
        this.emitExpr(expr.left);
        this.emit('  MOVI R1, 0');
        this.emit('  CMP R0, R1');
        this.emit(`  JNZ ${trueLabel} ; short-circuit ||`);
        this.emitExpr(expr.right);
        this.emit('  MOVI R1, 0');
        this.emit('  CMP R0, R1');
        this.emit(`  JNZ ${trueLabel}`);
        this.emit('  MOVI R0, 0');
        this.emit(`  JMP ${endLabel}`);
        this.emit(`${trueLabel}:`);
        this.emit('  MOVI R0, 1');
        this.emit(`${endLabel}:`);
        return;
      }

      // Eager binary operators: evaluate left -> PUSH -> evaluate right -> R2, POP -> R1
      this.emitExpr(expr.left);
      this.emit('  PUSH R0');
      this.emitExpr(expr.right);
      this.emit('  MOV R2, R0');
      this.emit('  POP R1');

      switch (expr.op) {
        case '+':
          this.emit('  ADD R0, R1, R2');
          return;
        case '-':
          this.emit('  SUB R0, R1, R2');
          return;
        case '*':
          this.emit('  MUL R0, R1, R2');
          return;
        case '/':
          this.emit('  DIV R0, R1, R2');
          return;
        case '%':
          this.emit('  DIV R3, R1, R2 ; a % b = a - (a / b) * b');
          this.emit('  MUL R3, R3, R2');
          this.emit('  SUB R0, R1, R3');
          return;
        case '==':
        case '!=':
        case '<':
        case '<=':
        case '>':
        case '>=': {
          const trueLabel = this.freshLabel('cmp_true');
          const endLabel = this.freshLabel('cmp_end');
          if (expr.op === '==') {
            this.emit('  CMP R1, R2');
            this.emit(`  JZ ${trueLabel}`);
          } else if (expr.op === '!=') {
            this.emit('  CMP R1, R2');
            this.emit(`  JNZ ${trueLabel}`);
          } else if (expr.op === '<') {
            this.emit('  CMP R1, R2');
            this.emit(`  JL ${trueLabel}`);
          } else if (expr.op === '>=') {
            this.emit('  CMP R1, R2');
            this.emit(`  JGE ${trueLabel}`);
          } else if (expr.op === '>') {
            // a > b <=> b < a
            this.emit('  CMP R2, R1');
            this.emit(`  JL ${trueLabel}`);
          } else {
            // a <= b <=> b >= a
            this.emit('  CMP R2, R1');
            this.emit(`  JGE ${trueLabel}`);
          }
          this.emit('  MOVI R0, 0');
          this.emit(`  JMP ${endLabel}`);
          this.emit(`${trueLabel}:`);
          this.emit('  MOVI R0, 1');
          this.emit(`${endLabel}:`);
          return;
        }
      }
    });
  }

  private emitAssignExpr(expr: AssignExprNode): void {
    this.withSourceMap(expr, () => {
      if (expr.target.kind === 'IdentExpr') {
        const target = expr.target;
        const binding = this.lookupVar(target.name);
        if (!binding) {
          this.error(`未声明的赋值目标变量 "${target.name}"`, target.span);
          return;
        }
        if (binding.kind === 'global-array' || binding.kind === 'local-array') {
          this.error(`不能直接对数组 "${target.name}" 整体赋值，请使用 ${target.name}[i] = ...`, target.span);
          return;
        }

        this.emitExpr(expr.value);
        this.withSourceMap(target, () => {
          if (binding.kind === 'global-scalar') {
            this.emit(`  ST R0, [${formatHex12(binding.addr)}] ; write global ${binding.name}`);
          } else if (binding.kind === 'local-scalar') {
            this.emit(`  STR R0, [FP - ${binding.offset}] ; write local ${binding.name}`);
          } else if (binding.kind === 'param-val') {
            this.emit(`  STR R0, [FP + ${binding.offsetFromFp}] ; write param ${binding.name}`);
          } else if (binding.kind === 'param-ref') {
            this.emit(`  LDR R1, [FP + ${binding.offsetFromFp}] ; ref addr of ${binding.name}`);
            this.emit(`  STR R0, [R1 + 0] ; write *${binding.name}`);
          }
        });
        return;
      }

      // Target is IndexExpr: arr[i] = rhs
      const target = expr.target;
      this.withSourceMap(target, () => {
        this.emitIndexAddress(target);
      });
      this.emit('  PUSH R0 ; save &arr[i]');
      this.emitExpr(expr.value);
      this.emit('  POP R1 ; restore &arr[i]');
      this.emit(`  STR R0, [R1 + 0] ; write ${target.arrayName}[i]`);
    });
  }

  private emitCallExpr(expr: CallExprNode): void {
    this.withSourceMap(expr, () => {
      if (expr.isBuiltin) {
        this.emitBuiltinCall(expr);
        return;
      }

      const sig = this.fnSignatures.get(expr.callee);
      if (!sig) {
        this.error(`未定义的函数 "${expr.callee}"`, expr.calleeSpan);
        return;
      }
      if (expr.args.length !== sig.params.length) {
        this.error(
          `函数 "${expr.callee}" 需要 ${sig.params.length} 个实参，实际传入 ${expr.args.length} 个`,
          expr.span
        );
        return;
      }

      // Validate value vs reference parameter matching before emitting
      for (let i = 0; i < expr.args.length; i += 1) {
        const param = sig.params[i];
        const arg = expr.args[i];
        const isAddrOf = arg.kind === 'UnaryExpr' && arg.op === '&';
        if (param.byRef && !isAddrOf) {
          this.error(
            `调用 ${expr.callee} 第 ${i + 1} 个实参对应引用形参 "ref int ${param.name}"，必须使用 &变量 或 &数组[下标] 传入地址`,
            arg.span
          );
        } else if (!param.byRef && isAddrOf) {
          this.error(
            `调用 ${expr.callee} 第 ${i + 1} 个实参对应按值形参 "int ${param.name}"，不应使用 "&" 取地址；如需引用传递请将形参声明为 ref int`,
            arg.span
          );
        }
      }

      if (this.diagnostics.length > 0) return;

      // Section 7 ABI: caller pushes arguments right-to-left, CALL fn, then caller cleans SP
      for (let i = expr.args.length - 1; i >= 0; i -= 1) {
        this.emitExpr(expr.args[i]);
        this.emit(`  PUSH R0 ; arg${i} (${sig.params[i].byRef ? 'ref ' : ''}${sig.params[i].name})`);
      }
      this.emit(`  CALL ${expr.callee}`);
      if (expr.args.length > 0) {
        this.emit(`  MOVI R1, ${expr.args.length}`);
        this.emit('  ADD SP, SP, R1 ; caller cleanup');
      }
    });
  }

  private emitBuiltinCall(expr: CallExprNode): void {
    const name = expr.callee;
    if (name === 'in') {
      if (expr.args.length !== 0) {
        this.error(`内置函数 in() 不接受参数，实际传入 ${expr.args.length} 个`, expr.span);
        return;
      }
      this.emit(`  LD R0, [${formatHex12(MEM_MAP.MMIO_IN)}] ; in()`);
      return;
    }

    if (name === 'out') {
      if (expr.args.length !== 1) {
        this.error(`内置函数 out(e) 需要 1 个参数，实际传入 ${expr.args.length} 个`, expr.span);
        return;
      }
      this.emitExpr(expr.args[0]);
      this.emit('  OUT R0 ; out(e) -> MMIO 0xE00');
      return;
    }

    if (name === 'outc') {
      if (expr.args.length !== 1) {
        this.error(`内置函数 outc(e) 需要 1 个参数，实际传入 ${expr.args.length} 个`, expr.span);
        return;
      }
      this.emitExpr(expr.args[0]);
      this.emit(`  ST R0, [${formatHex12(MEM_MAP.MMIO_OUT_CHAR)}] ; outc(e) -> MMIO 0xE01`);
      return;
    }

    if (name === 'pixel') {
      if (expr.args.length !== 3) {
        this.error(`内置函数 pixel(x, y, c) 需要 3 个参数，实际传入 ${expr.args.length} 个`, expr.span);
        return;
      }
      // Evaluate x, y, c left-to-right, then write (c & 15) to 0xF00 + (y & 15) * 16 + (x & 15)
      this.emitExpr(expr.args[0]);
      this.emit('  PUSH R0 ; pixel x');
      this.emitExpr(expr.args[1]);
      this.emit('  PUSH R0 ; pixel y');
      this.emitExpr(expr.args[2]);
      this.emit('  MOVI R3, 15');
      this.emit('  AND R0, R0, R3 ; c & 15');
      this.emit('  POP R2 ; y');
      this.emit('  AND R2, R2, R3 ; y & 15');
      this.emit('  SHL R2, R2, 4 ; (y & 15) * 16');
      this.emit('  POP R1 ; x');
      this.emit('  AND R1, R1, R3 ; x & 15');
      this.emit('  ADD R1, R1, R2 ; (y & 15)*16 + (x & 15)');
      this.emit(`  MOVI R2, ${formatHex12(MEM_MAP.FB_START)}`);
      this.emit('  ADD R1, R1, R2 ; 0xF00 + offset');
      this.emit('  STR R0, [R1 + 0] ; pixel(x, y, c)');
      return;
    }

    this.error(`未知内置函数 "${name}"`, expr.calleeSpan);
  }
}

export function generateRiscAssembly(program: ProgramNode): CodegenResult {
  const gen = new CodeGenerator();
  return gen.generate(program);
}
