import { afternoon } from '../archive/light.ts';

/** The closed stacks: everything in this chapter happens over one tray of numbered pigeonholes. */
export const DESK = [0.8, 0.64, 6.7] as const;
export const VAULT_CAMERA = { position: [1.9, 8.2, 17.4], target: [1.9, 0.84, 1.2] } as const;
export const VAULT_CLOSING = { position: [1.2, 5.6, 15.4], target: [1.35, 2.75, -1.6] } as const;
export const VAULT_KEEPSAKES = {
  arrive: { position: [-8.6, 0.5, -3.4], rotation: [0, 0.3, 0], scale: 1.26 },
  leave: { position: [-8.75, 3.42, -3.8], rotation: [0, 0.3, 0], scale: 1.16 },
} as const;
export const VAULT_SET = afternoon('closed-stacks', 0, { tone: '#4f5b4d', look: [0.8, 0.9, -0.2], lamp: [8.6, 4.2, -2.6] });
