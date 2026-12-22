import type { ChapterRelic } from '../../../../platform/contracts.ts';
import { BOS_ID, EOS_ID, MINI_GPT_VOCAB, PAD_ID } from '../../engine/miniTransformer.ts';
import { promptIds, type N08LevelState } from '../../levels/N08.runtime.ts';

const MARKS = new Set([BOS_ID, EOS_ID, PAD_ID]);

/** The sentence as the player left it: the words given, then the words the machine went on with. */
export function sentenceRelic(acts: readonly unknown[]): ChapterRelic | null {
  const s = acts[3] as N08LevelState | undefined;
  if (!s) return null;
  const given = promptIds(s).length;
  const say = (ids: readonly number[]) => ids.filter((id) => !MARKS.has(id)).map((id) => MINI_GPT_VOCAB[id]);
  const start = say(s.generatedIds.slice(0, given));
  const added = say(s.generatedIds.slice(given));
  if (!added.length) return null;
  return { kind: 'sentence', data: { words: [...start, ...added], added: added.length }, caption: `“${start.join(' ')}”，机器接上“${added.join(' ')}”` };
}
