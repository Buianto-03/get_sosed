const reloadFlagKey = 'chunk-reload-attempted';

const chunkErrorPatterns = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /ChunkLoadError/i,
];

const matchesChunkError = (text: string): boolean =>
  chunkErrorPatterns.some((pattern) => pattern.test(text));

export const isChunkLoadError = (error: unknown): boolean => {
  if (typeof error === 'string') {
    return matchesChunkError(error);
  }
  if (!error || typeof error !== 'object') {
    return false;
  }
  const { name, message } = error as { name?: unknown; message?: unknown };
  const nameText = typeof name === 'string' ? name : '';
  const messageText = typeof message === 'string' ? message : '';
  return matchesChunkError(`${nameText} ${messageText}`);
};

/** Reloads at most once per session for chunk errors; returns true when a reload was triggered. */
export const reloadOnceForChunkError = (error: unknown): boolean => {
  if (!isChunkLoadError(error)) {
    return false;
  }
  try {
    if (window.sessionStorage.getItem(reloadFlagKey)) {
      return false;
    }
    window.sessionStorage.setItem(reloadFlagKey, '1');
  } catch {
    return false;
  }
  window.location.reload();
  return true;
};
