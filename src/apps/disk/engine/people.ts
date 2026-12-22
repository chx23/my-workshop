/** The class: one record each, 128 bytes, so a sector of 512 bytes holds four. */
export interface Person {
  readonly id: number;
  readonly name: string;
  readonly credits: number;
}
export const PER_BLOCK = 4;

const FAMILY = '林陈周吴郑王冯沈韩杨朱秦许何吕张孔曹严华金魏陶姜谢邹苏潘范彭';
const GIVEN = ['知远', '若溪', '一鸣', '思齐', '书瑶', '子墨', '安然', '景行', '语桐', '亦凡', '清越', '明哲', '乐之', '星河', '以宁', '怀瑾', '望舒', '云起', '听雨', '嘉树'];

/**
 * Student numbers go up in fives; the numbers between are kept for people who join later. Of the
 * 160 numbers 24 are no longer in use. Those multiples of five are what a bad hash trips over.
 */
export const FIRST_ID = 1000;
export const ID_STEP = 5;
const NUMBERS = 160, GONE = 24;

export const PEOPLE: readonly Person[] = Array.from({ length: NUMBERS }, (_, i) => i)
  .filter((i) => (i * 37 + 11) % NUMBERS >= GONE)
  .map((i, k) => ({ id: FIRST_ID + i * ID_STEP, name: FAMILY[(k * 7) % FAMILY.length] + GIVEN[(k * 3 + Math.floor(k / FAMILY.length)) % GIVEN.length], credits: 40 + ((k * 13) % 41) }));

export const personOf = (id: number): Person | null => PEOPLE.find((p) => p.id === id) ?? null;
export const between = (lo: number, hi: number): readonly Person[] => PEOPLE.filter((p) => p.id >= lo && p.id <= hi);
