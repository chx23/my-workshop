/** Which line of a program stands at which address. One instruction is one word. */
export interface Line {
  readonly address: number;
  readonly text: string;
  /** Label in front of the line, where a jump lands. */
  readonly mark: string | null;
}
export function listing(source: string): readonly Line[] {
  const out: Line[] = [];
  let address = 0, mark: string | null = null;
  for (const raw of source.split('\n')) {
    const text = raw.trim();
    if (!text) continue;
    if (text.startsWith('.org')) address = Number(text.slice(5));
    else if (text.endsWith(':')) mark = text.slice(0, -1);
    else {
      out.push({ address: address++, text, mark });
      mark = null;
    }
  }
  return out;
}
export const lineAt = (source: string, address: number) => listing(source).find((l) => l.address === address) ?? null;
