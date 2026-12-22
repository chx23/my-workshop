import { useEffect, useMemo } from 'react';

interface Part {
  dispose(): void;
}

/**
 * Shapes and textures made by hand for one place: built once, given back when the place is left.
 * A geometry passed as a prop is not freed by the renderer, so whoever builds one must free it.
 */
export function useParts<T extends Part | Readonly<Record<string, Part>>>(make: () => T): T {
  const parts = useMemo(make, []);
  useEffect(
    () => () => {
      if (typeof parts.dispose === 'function') (parts as Part).dispose();
      else for (const part of Object.values(parts)) part.dispose();
    },
    [parts]
  );
  return parts;
}
