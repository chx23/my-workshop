import { ADDRESS_CHOICES, buildDisk, CORRECT_BOOT, DISK_SECTORS, regionOf, runBoot, SECTOR_WORDS, type BootRun, type Sector } from '../../../worlds/os/engine/boot.ts';

/** What the player moved by hand: `count` blocks from `first` on, put down from `to` on. */
export interface Haul {
  readonly first: number;
  readonly count: number;
  readonly to: number;
}
export const PLACES_TO_PUT: readonly number[] = ADDRESS_CHOICES;
export const RIGHT: Haul = { first: CORRECT_BOOT.startSector, count: CORRECT_BOOT.sectorCount, to: CORRECT_BOOT.loadAddr };
export const SECTORS: readonly Sector[] = buildDisk();
export { DISK_SECTORS, SECTOR_WORDS };
export type { BootRun };

export const isRom = (address: number) => regionOf(address) === 'rom';
export const mostFrom = (first: number) => DISK_SECTORS - first;
/** The processor starts where the blocks were put: the course does not separate the two. */
export const start = (h: Haul): BootRun => runBoot({ startSector: h.first, sectorCount: h.count, loadAddr: h.to, entry: h.to });
export const hex = (n: number, digits = 3) => `0x${n.toString(16).toUpperCase().padStart(digits, '0')}`;

/** Why the machine is dead, in the words of what the player did. Null when it lives. */
export function whatWentWrong(h: Haul, run: BootRun): string | null {
  if (run.ok) return null;
  if (run.stage === 'copy') return '停在搬运这一步：只读存储器写不进去。';
  const last = h.first + h.count - 1, end = RIGHT.first + RIGHT.count - 1;
  if (h.first > RIGHT.first || h.first < RIGHT.first) {
    const what = SECTORS[h.first];
    return `停在内核这一步：放在最前面的是「${what.label}」，${what.kind === 'file' ? '不是程序' : '不是内核的开头'}。`;
  }
  if (h.to !== RIGHT.to) return `停在内核这一步：内核里写死了 ${hex(RIGHT.to)} 的地址，放在 ${hex(h.to)}，一跳就跳进了空内存。`;
  if (last < end) return `停在内核这一步：少搬了 ${end - last} 块，跑着跑着就进了空内存。`;
  return `停在内核这一步：${run.message}。`;
}
