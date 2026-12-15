/** Things only the speaker can fill in. Empty strings are simply not shown on the cover. */
export const SPEAKER = {
  name: '陈弘轩',
  studentId: import.meta.env.MODE === 'public-talk' ? '' : '2023010017',
  date: '2026 年 12 月',
  course: '《计算机科学基础》课程项目汇报',
  site: 'chx-workshop.wenai.tech',
};

/** The game build served next to the talk (same origin, so the talk can drive it). */
export function gameUrl(): string {
  const q = new URLSearchParams(location.search).get('quality') ?? 'high';
  return `/game/index.html?quality=${encodeURIComponent(q)}#/`;
}
