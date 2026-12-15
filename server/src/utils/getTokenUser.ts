import type { AuthUser } from '../types/auth';

function isAuthUser(user: unknown): user is AuthUser {
  return (
    typeof user === 'object' &&
    user !== null &&
    !Array.isArray(user) &&
    'id' in user &&
    typeof user.id === 'number' &&
    Number.isSafeInteger(user.id) &&
    user.id > 0 &&
    (!('name' in user) || user.name === null || typeof user.name === 'string')
  );
}

function getTokenUser(payload: unknown): AuthUser {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('user' in payload) ||
    !isAuthUser(payload.user)
  ) {
    throw new Error('Invalid token user');
  }
  return payload.user;
}

// Returns the session version of a verified payload, or null when the token
// predates session versions or carries an invalid value.
function getTokenVersion(payload: unknown): number | null {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('ver' in payload) ||
    typeof payload.ver !== 'number' ||
    !Number.isSafeInteger(payload.ver) ||
    payload.ver < 0
  ) {
    return null;
  }
  return payload.ver;
}

export = Object.assign(getTokenUser, { getTokenVersion });
