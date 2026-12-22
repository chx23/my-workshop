import type { ComponentType } from 'react';
import { ArmExhibit } from './Arm.tsx';
import { BootExhibit } from './Boot.tsx';
import { DiskExhibit } from './Disk.tsx';
import { LockExhibit } from './Lock.tsx';
import { SoundExhibit } from './Sound.tsx';
import { TreeExhibit } from './Tree.tsx';
import { VideoExhibit } from './Video.tsx';
import type { ExhibitProps } from './wake.ts';

/** One working model per application. Only lazily loaded pages may import this. */
export const MODELS: Readonly<Record<string, ComponentType<ExhibitProps>>> = {
  sound: SoundExhibit, video: VideoExhibit, boot: BootExhibit, disk: DiskExhibit, arm: ArmExhibit, tree: TreeExhibit, lock: LockExhibit,
};
