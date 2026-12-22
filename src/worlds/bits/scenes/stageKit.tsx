import { stageBridge } from '../../../platform/three/stageBridge.ts';

export function motionReduced(): boolean {
  return stageBridge.motionReduced();
}
