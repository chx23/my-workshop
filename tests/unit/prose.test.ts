import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_CODE, splitProse } from '../../src/platform/ui/prose.ts';

const code = (text: string) => splitProse(text).filter((s) => s.code).map((s) => s.text);

describe('task prose inline code', () => {
  it('marks expressions and memory operands as code', () => {
    expect(code('改写第二个表达式，让程序依次输出 a + b * c 和 (a + b) * c - a % 3。')).toEqual(['a + b * c', '(a + b) * c - a % 3']);
    expect(code('在 square 里从 [FP + 2] 读出参数，把 x × x 放进 R0')).toEqual(['[FP + 2]']);
    expect(code('输出 a² + b² + c²，停机时栈要回到原位')).toEqual(['a² + b² + c²']);
    // the typographic minus belongs to the expression, it does not cut it in two
    expect(code('搭一个 4 位减法器：Diff = A − B，同时给出进位')).toEqual(['Diff = A − B']);
  });

  it('leaves plain words, numbers, lists and hyphenated names alone', () => {
    expect(code('只用八个开关，依次拼出 6、19、85、200 这四个数')).toEqual([]);
    expect(code('点「编译」，在三维舞台上看 r2 这一行长成的语法树')).toEqual([]);
    expect(code('SP 减 2，再看 0x0F')).toEqual([]);
    expect(code('UTF-8 编码、Top-K 采样、Mini-C 源码、准确率 94.7%、-32768')).toEqual([]);
  });

  it('never styles a fragment cut off by Chinese text as code', () => {
    expect(code('倒序时比较次数是 1 + 2 + … + 7 = 28。')).toEqual([]);
    expect(code('再把 b = 余数，直到为 0')).toEqual([]);
    expect(code('先完成 R04)再来')).toEqual([]);
  });

  it('splits a long instruction list into short pieces that can wrap between them', () => {
    const hint =
      '把 TODO 和 JMP sum_done 换成：MOVI R4, 0 / CMP R2, R4 / JZ sum_done / LDR R5, [R1 + 0] / ADD R0, R0, R5 / ADD R1, R1, R3 / SUB R2, R2, R3 / JMP sum_loop。';
    expect(code(hint)).toEqual(['LDR R5, [R1 + 0]']);
    expect(code('补全 while (j >= 0 && arr[j] > key) { arr[j + 1] = arr[j]; j = j - 1; }')).toEqual(['j = j - 1']);
  });

  it('keeps the text content identical', () => {
    for (const t of ['让程序输出 a + b * c，然后 (a + b) * c。', 'CALL / RET / PUSH / POP, 看栈', '', '纯中文。', 'x; y / z']) {
      expect(splitProse(t).map((s) => s.text).join('')).toBe(t);
    }
  });

  it('holds on every real lesson string: content preserved, no code run wider than the panel', () => {
    const files: string[] = [];
    const walk = (d: string) =>
      readdirSync(d).forEach((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith('.level.tsx') && files.push(join(d, n))));
    walk('src/worlds');
    const strings = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/'([^'\n]*[一-鿿][^'\n]*)'/g)].map((m) => m[1]));
    expect(strings.length).toBeGreaterThan(300);
    for (const s of strings) {
      const segs = splitProse(s);
      expect(segs.map((x) => x.text).join('')).toBe(s);
      for (const c of segs.filter((x) => x.code)) {
        expect(c.text.length, c.text).toBeLessThanOrEqual(MAX_CODE);
        expect(c.text, s).toMatch(/^[A-Za-z0-9_([{]/);
        expect(c.text, s).toMatch(/[A-Za-z0-9_)\]}²³]$/);
      }
    }
  });
});
