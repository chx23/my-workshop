/**
 * The records every act of the first chapter handles: eight students of class 2026421, in the
 * order their cards came in. The last two digits of a student number are the key that A03 sorts
 * by (its course example 38 12 55 7 …), and all eight numbers also stand in the 30,000-card hall
 * of A02. Names and marks are made up.
 */
export interface Student {
  /** Last two digits of the student number. */
  readonly key: number;
  readonly name: string;
  readonly mark: number;
}

export const CLASS_PREFIX = 2026421;
export const STUDENTS: readonly Student[] = [
  { key: 38, name: '许知', mark: 86 },
  { key: 12, name: '陈默', mark: 91 },
  { key: 55, name: '高宁', mark: 78 },
  { key: 7, name: '苏禾', mark: 95 },
  { key: 40, name: '何川', mark: 83 },
  { key: 21, name: '林晚', mark: 88 },
  { key: 66, name: '方舟', mark: 74 },
  { key: 30, name: '周也', mark: 90 },
];

export const studentOf = (key: number): Student => STUDENTS.find((s) => s.key === key)!;

const FAMILY = '沈陆顾温叶韩白秦宋谢姚夏';
const GIVEN = '一安宁舟远清禾川朗月晴帆柏桐岚';
/** A made-up name for the card at `index` in the hall; the same card always carries the same name. */
export const hallName = (index: number): string => FAMILY[(index * 7) % FAMILY.length] + GIVEN[(index * 11) % GIVEN.length];
