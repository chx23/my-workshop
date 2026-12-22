import { APP_BY_ID, type AppEntry } from './apps.ts';
import { chapterByStep, type ChapterMeta } from './chapters.ts';
import type { Journey } from './journey.ts';
import { lessonRoute, type Route } from './router.ts';

/** Six legs from the first bit to the edge of what can be computed. Each ends in something you can use. */
export interface Leg {
  readonly id: string;
  readonly title: string;
  readonly chapters: readonly string[];
  readonly apps: readonly string[];
  /** The glowing-maze console closes the second leg. */
  readonly console?: boolean;
}

export const LEGS: readonly Leg[] = [
  { id: 'bits', title: '万物成比特', chapters: ['D01', 'D04'], apps: ['sound', 'video'] },
  { id: 'machine', title: '造一台机器', chapters: ['L01', 'L04', 'L06', 'L10', 'V01', 'R01', 'R04', 'R06'], apps: [], console: true },
  { id: 'software', title: '让机器听话', chapters: ['C01', 'C02', 'C04', 'O01', 'O03', 'O05'], apps: ['boot'] },
  { id: 'data', title: '把东西放好找到', chapters: ['A01', 'A04', 'DS01', 'FS01'], apps: ['disk'] },
  { id: 'mind', title: '让机器会看会想', chapters: ['I01', 'N01', 'N05'], apps: ['arm', 'tree'] },
  { id: 'edge', title: '计算的边界', chapters: ['T01', 'T04'], apps: ['lock'] },
];

export const journeyChapters: readonly ChapterMeta[] = LEGS.flatMap((l) => l.chapters.map((id) => chapterByStep[id]));

export interface Stop {
  readonly route: Route;
  readonly label: string;
  /** The question the next stop answers. */
  readonly question?: string;
}

const appStop = (app: AppEntry): Stop => ({ route: { name: 'app', appId: app.id }, label: app.title, question: app.pitch });
const chapterStop = (c: ChapterMeta, at = c.stepIds[0]): Stop => ({ route: lessonRoute(at), label: c.title, question: c.story?.opens });

/** Where the journey goes after a chapter: the next chapter of the leg, then the leg's application, then the next leg. */
export function stopAfter(chapterId: string): Stop | null {
  const li = LEGS.findIndex((l) => l.chapters.includes(chapterId));
  if (li < 0) return null;
  const leg = LEGS[li];
  const next = leg.chapters[leg.chapters.indexOf(chapterId) + 1];
  if (next) return chapterStop(chapterByStep[next]);
  if (leg.apps.length) return appStop(APP_BY_ID[leg.apps[0]]);
  if (leg.console) return { route: { name: 'map', view: 'play/maze' }, label: '发光迷宫游戏机', question: '你造的这些零件，现在一起跑一个游戏。' };
  return nextLeg(li);
}

function nextLeg(li: number): Stop | null {
  const first = LEGS[li + 1]?.chapters[0];
  return first ? chapterStop(chapterByStep[first]) : null;
}

/** Where the journey goes after an application: the other one of its leg if there is one, then the next leg. */
export function stopAfterApp(appId: string): Stop | null {
  const li = LEGS.findIndex((l) => l.apps.includes(appId));
  if (li < 0) return null;
  const { apps } = LEGS[li];
  const next = apps[apps.indexOf(appId) + 1];
  return next ? appStop(APP_BY_ID[next]) : nextLeg(li);
}

/** The keepsake a chapter opens with, and whether the player made it. */
export function chapterBefore(chapterId: string): ChapterMeta | null {
  const i = journeyChapters.findIndex((c) => c.id === chapterId);
  return i > 0 ? journeyChapters[i - 1] : null;
}

/** Applications at the end of the legs these chapters belong to. */
export const appsOf = (chapterIds: readonly string[]): readonly AppEntry[] =>
  LEGS.filter((l) => l.chapters.some((id) => chapterIds.includes(id))).flatMap((l) => l.apps.map((id) => APP_BY_ID[id]));

export const appDone = (journey: Journey, appId: string): boolean => {
  return APP_BY_ID[appId].acts.every((a) => journey.acts[`${appId}:${a}`]?.origin === 'user');
};

export function appProgress(journey: Journey) {
  const ids = Object.keys(APP_BY_ID);
  return { total: ids.length, completed: ids.filter((id) => appDone(journey, id)).length };
}
