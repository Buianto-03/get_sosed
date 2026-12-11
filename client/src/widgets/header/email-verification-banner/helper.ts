// Remembers that the last session had an unconfirmed email, so the banner can be
// shown while the session is restored instead of pushing the page down later.
const UNVERIFIED_HINT_KEY = 'getsosed:email-unverified';

export function readUnverifiedHint(): boolean {
  try {
    return window.localStorage.getItem(UNVERIFIED_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeUnverifiedHint(unverified: boolean): void {
  try {
    if (unverified) {
      window.localStorage.setItem(UNVERIFIED_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(UNVERIFIED_HINT_KEY);
    }
  } catch {
    // Storage may be unavailable (private mode); the banner then appears after restore.
  }
}
