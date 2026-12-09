import { describe, expect, it } from 'vitest';
import authReducer, { clearAuth, setSession } from './authSlice';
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
});
