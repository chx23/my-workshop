/** Stands in for `n8ao` inside @react-three/postprocessing, whose own component is not used here (see vite.config.ts). */
export class N8AOPostPass {
  constructor() {
    throw new Error('Use Occlusion.tsx: it loads the real contact shading pass.');
  }
}
