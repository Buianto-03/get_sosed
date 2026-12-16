// A session opened with `tokenVersion` is revoked when the revocation removed
// every session (null) or the session predates the revoked version.
const isRevoked = (
  tokenVersion: number | null,
  revokedVersion: number | null,
) =>
  revokedVersion === null ||
  tokenVersion === null ||
  tokenVersion < revokedVersion;

// Latest revocation per user, remembered briefly so a socket whose upgrade
// check straddled the revocation is still closed in connect(). Only the window
// of an in-flight upgrade matters, so entries expire and the map is bounded.
class RevocationCache {
  private readonly revocations = new Map<
    number,
    { tokenVersion: number | null; at: number }
  >();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs = 60_000,
    private readonly maxEntries = 1_000,
  ) {}

  remember(userId: number, tokenVersion: number | null) {
    const now = this.now();
    const previous = this.revocations.get(userId);
    let latest = tokenVersion;
    if (previous && previous.tokenVersion === null) {
      latest = null;
    } else if (previous && tokenVersion !== null) {
      latest = Math.max(previous.tokenVersion as number, tokenVersion);
    }
    // Re-insert so the Map stays ordered by time of the latest update.
    this.revocations.delete(userId);
    this.revocations.set(userId, { tokenVersion: latest, at: now });
    this.prune(now);
  }

  isRevokedSession(userId: number, tokenVersion: number | null) {
    this.prune(this.now());
    const revocation = this.revocations.get(userId);
    return (
      revocation !== undefined &&
      isRevoked(tokenVersion, revocation.tokenVersion)
    );
  }

  private prune(now: number) {
    for (const [userId, { at }] of this.revocations) {
      if (now - at < this.ttlMs) {
        break;
      }
      this.revocations.delete(userId);
    }
    while (this.revocations.size > this.maxEntries) {
      this.revocations.delete(this.revocations.keys().next().value as number);
    }
  }
}

export = Object.assign(RevocationCache, { isRevoked });
