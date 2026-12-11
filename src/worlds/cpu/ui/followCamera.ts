import { create } from 'zustand';

/**
 * The datapath "follow the packet" camera preference. The run panel owns the switch (a real,
 * keyboard-reachable control); the 3D datapath reads it and glides the camera after each step.
 */
interface FollowCameraState {
  readonly on: boolean;
  setOn(on: boolean): void;
}

export const useFollowCamera = create<FollowCameraState>((set) => ({
  on: true,
  setOn: (on) => set({ on }),
}));
