const reloadFlagKey = 'chunk-reload-attempted';

// A new automatic reload is allowed only after this long since the previous one,
// so a long-lived tab survives several deploys while a missing chunk cannot loop.
export const CHUNK_RELOAD_COOLDOWN_MS = 5 * 60 * 1000;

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

/** Reloads at most once per cooldown for chunk errors; returns true when a reload was triggered. */
export const reloadOnceForChunkError = (error: unknown): boolean => {
  if (!isChunkLoadError(error)) {
    return false;
  }
  try {
    const now = Date.now();
    const lastAttempt = Number(window.sessionStorage.getItem(reloadFlagKey));
    if (
      Number.isFinite(lastAttempt) &&
      lastAttempt > 0 &&
      now - lastAttempt < CHUNK_RELOAD_COOLDOWN_MS
    ) {
      return false;
    }
    window.sessionStorage.setItem(reloadFlagKey, String(now));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
};
