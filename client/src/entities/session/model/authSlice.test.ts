import { describe, expect, it } from 'vitest';
import authReducer, { clearAuth, setSession, updateUser } from './authSlice';
import { REFRESH_RATE_LIMITED, UserRole, UserStatus, type AuthState } from './authModel';
import { checkAuthThunk, refreshSessionThunk } from './authThunk';

describe('authSlice', () => {
  it('accepts login and clears the user on logout', () => {
    const user = { id: 1, name: 'Test', email: 'test@example.com', roleId: 1, role: UserRole.User, emailVerifiedAt: '2026-01-01T00:00:00.000Z' };
    const logged = authReducer(undefined, setSession({ accessToken: 'token', user }));
    expect(logged.user.status).toBe(UserStatus.Logged);
    expect(logged.accessToken).toBe('token');

    const guest = authReducer(logged, clearAuth());
    expect(guest.user.status).toBe(UserStatus.Guest);
    expect(guest.accessToken).toBe('');
  });

  it('keeps the stored user object when a refresh returns the same data', () => {
    const user = {
      id: 1,
      name: 'Test',
      email: 'test@example.com',
      roleId: 1,
      role: UserRole.User,
      emailVerifiedAt: null,
      UserProfile: {
        about: null,
        habits: ['Не курю'],
        age: null,
        gender: null,
        photo: '/a.jpg',
        phoneNumber: null,
      },
    };
    const logged = authReducer(undefined, setSession({ accessToken: 'token', user }));
    const refreshed = authReducer(
      logged,
      setSession({ accessToken: 'next', user: structuredClone(user) }),
    );
    expect(refreshed.accessToken).toBe('next');
    expect(refreshed.user).toBe(logged.user);
    expect(authReducer(refreshed, updateUser(structuredClone(user))).user).toBe(logged.user);

    const renamed = authReducer(refreshed, updateUser({ ...user, name: 'Renamed' }));
    expect(renamed.user).not.toBe(logged.user);
    expect(renamed.user).toMatchObject({ name: 'Renamed', status: UserStatus.Logged });
    const habits = authReducer(
      renamed,
      updateUser({ ...user, name: 'Renamed', UserProfile: { ...user.UserProfile, habits: [] } }),
    );
    expect(habits.user).not.toBe(renamed.user);
  });

  describe('rateLimited', () => {
    const user = { id: 1, name: 'T', email: 't@example.com', roleId: 1, role: UserRole.User, emailVerifiedAt: null };
    const session = { accessToken: 'token', user };
    const limited: AuthState = {
      accessToken: '',
      user: { status: UserStatus.Guest },
      rateLimited: true,
    };

    it('is set when the startup refresh stays rate limited', () => {
      const state = authReducer(
        undefined,
        checkAuthThunk.rejected(null, 'id', undefined, REFRESH_RATE_LIMITED),
      );
      expect(state.rateLimited).toBe(true);
    });

    it('is cleared by setSession', () => {
      expect(authReducer(limited, setSession(session)).rateLimited).toBe(false);
    });

    it('is cleared by clearAuth', () => {
      expect(authReducer(limited, clearAuth()).rateLimited).toBe(false);
    });

    it('is cleared by checkAuthThunk.fulfilled', () => {
      const state = authReducer(limited, checkAuthThunk.fulfilled(session, 'id', undefined));
      expect(state.rateLimited).toBe(false);
    });

    it('is cleared by refreshSessionThunk.fulfilled', () => {
      const state = authReducer(limited, refreshSessionThunk.fulfilled(session, 'id', undefined));
      expect(state.rateLimited).toBe(false);
    });
  });
});
