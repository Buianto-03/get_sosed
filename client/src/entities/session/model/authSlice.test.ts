import { describe, expect, it } from 'vitest';
import authReducer, { clearAuth, setSession, updateUser } from './authSlice';
import { UserRole, UserStatus } from './authModel';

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
});
