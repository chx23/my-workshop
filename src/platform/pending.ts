/** Pages save shortly after a change settles. Whoever needs the save complete, such as an export, asks here first. */
const savers = new Set<() => void>();

export function onSaveNow(save: () => void): () => void {
  savers.add(save);
  return () => void savers.delete(save);
}

export const saveNow = (): void => savers.forEach((save) => save());
