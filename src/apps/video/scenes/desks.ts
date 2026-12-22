import type { Clip } from '../engine/clip.ts';
import { stepOf } from '../engine/codec.ts';
import type { Picture } from '../engine/movie.ts';
import { fillPictures, fillSheet, type Sheet } from './sheet.ts';

/** What was stored for each picture, made visible: grey is "no difference", lighter is more, darker is less. */
export function fillStored(sheet: Sheet, clip: Clip) {
  const step = stepOf(clip.slack);
  fillSheet(sheet, clip.frames.length, (i, p) => Math.max(0, Math.min(255, 128 + clip.frames[i].levels[p] * step)));
}
export function fillDesk(pictures: Sheet, stored: Sheet, clip: Clip, shown: readonly Picture[]) {
  fillPictures(pictures, shown);
  fillStored(stored, clip);
}
