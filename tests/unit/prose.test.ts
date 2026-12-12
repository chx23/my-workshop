import { describe, expect, it } from 'vitest';
import { splitProse } from '../../src/platform/ui/prose.ts';

const code = (text: string) => splitProse(text).filter((s) => s.code).map((s) => s.text);

describe('task prose inline code', () => {
  it('marks expressions and memory operands as code', () => {
    expect(code('改写第二个表达式，让程序依次输出 a + b * c 和 (a + b) * c - a % 3。')).toEqual(['a + b * c', '(a + b) * c - a % 3']);
    expect(code('在 square 里从 [FP + 2] 读出参数，把 x × x 放进 R0')).toEqual(['[FP + 2]']);
    expect(code('输出 a² + b² + c²，停机时栈要回到原位')).toEqual(['a² + b² + c²']);
  });

  it('leaves plain words, numbers and lists alone', () => {
    expect(code('只用八个开关，依次拼出 6、19、85、200 这四个数')).toEqual([]);
    expect(code('点「编译」，在三维舞台上看 r2 这一行长成的语法树')).toEqual([]);
    expect(code('SP 减 2，再看 0x0F')).toEqual([]);
  });

  it('does not take a lone bracket as code', () => {
    expect(code('先完成 R04)再来')).toEqual([]);
  });

  it('keeps the text content identical', () => {
    for (const t of ['让程序输出 a + b * c，然后 (a + b) * c。', 'CALL / RET / PUSH / POP, 看栈', '', '纯中文。']) {
      expect(splitProse(t).map((s) => s.text).join('')).toBe(t);
    }
  });
});
