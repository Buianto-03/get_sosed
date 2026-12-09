import { describe, expect, it } from 'vitest';
import { UserRole, UserStatus, type AuthState } from './authModel';
import {
  selectIsAdmin,
  selectIsEmailVerified,
  selectNeedsEmailVerification,
} from './authSelectors';

const base = { id: 1, name: 'A', email: 'a@b.c', roleId: 1 };
const state = (user: AuthState['user']): { auth: AuthState } => ({
  auth: { accessToken: '', user },
});

describe('session selectors', () => {
  it('derives verification and admin flags from the own user', () => {
    const unverified = state({
      status: UserStatus.Logged,
      ...base,
      role: UserRole.User,
      emailVerifiedAt: null,
    });
    expect(selectIsEmailVerified(unverified.auth && unverified)).toBe(false);
    expect(selectNeedsEmailVerification(unverified)).toBe(true);
    expect(selectIsAdmin(unverified)).toBe(false);

    const admin = state({
      status: UserStatus.Logged,
      ...base,
      role: UserRole.Admin,
      emailVerifiedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(selectIsEmailVerified(admin)).toBe(true);
    expect(selectNeedsEmailVerification(admin)).toBe(false);
    expect(selectIsAdmin(admin)).toBe(true);
  });

  it('is false for guests', () => {
    const guest = state({ status: UserStatus.Guest });
    expect(selectIsEmailVerified(guest)).toBe(false);
    expect(selectNeedsEmailVerification(guest)).toBe(false);
    expect(selectIsAdmin(guest)).toBe(false);
  });
});
