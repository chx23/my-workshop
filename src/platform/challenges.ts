import { CATALOG, LESSON_BY_ID } from './catalog.ts';
import { isLessonUnlocked, type LessonMeta, type UnifiedWorkspace, type CompletionRecord } from './contracts.ts';

export interface ChallengeMeta extends LessonMeta {
  readonly stepIds: readonly string[];
}
const pairs = [
  ['L01', 'L02', '从与非门到异或'],
  ['O03', 'O04', '让 CPU 排好队'],
  ['I01', 'I02', '让搜索少走弯路'],
];
export const challenges: ChallengeMeta[] = CATALOG.flatMap((item) => {
  if (pairs.some(([, end]) => end === item.id)) return [];
  const pair = pairs.find(([first]) => first === item.id);
  return [{ ...item, title: pair?.[2] ?? item.title, stepIds: pair ? [item.id, pair[1]] : [item.id] }];
});
export const challengeByStep: Record<string, ChallengeMeta> = Object.fromEntries(
  challenges.flatMap((item) => item.stepIds.map((id) => [id, item]))
);
type Records = UnifiedWorkspace['completions'];
export function personal(record: Records, item: ChallengeMeta) {
  return item.stepIds.every((id) => record[id]?.origin === 'user');
}
export function challengeProgress(ws: UnifiedWorkspace, world?: string) {
  const items = challenges.filter((c) => c.kind === 'lesson' && (!world || c.world === world));
  const completed = items.filter((c) => personal(ws.completions, c)).length;
  return { total: items.length, completed, percent: Math.round((100 * completed) / items.length) };
}

// Keep the original step records intact for prerequisite checks. Only the
// map's node states are aggregated. A partial pair is still actionable.
export function nodeRecords(ws: UnifiedWorkspace) {
  const result: Record<string, CompletionRecord> = { ...ws.completions };
  for (const [a, b] of pairs) {
    const r = ws.completions;
    if (!r[a] || !r[b]) delete result[a];
    else result[a] = r[a].origin === 'user' ? r[b] : r[a];
  }
  return result;
}
export function continueAt(item: ChallengeMeta, ws: UnifiedWorkspace) {
  const available = item.stepIds.filter((id) => isLessonUnlocked(LESSON_BY_ID[id], ws.completions, ws.unlockMode));
  return available.find((id) => !ws.completions[id]) ?? available.find((id) => ws.completions[id].origin !== 'user') ?? available[0] ?? item.id;
}
