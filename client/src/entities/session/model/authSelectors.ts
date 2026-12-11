import { UserRole, UserStatus, type AuthState, type UserT } from './authModel';

interface AuthRoot {
  auth: AuthState;
}

export const selectAuthUser = (state: AuthRoot): UserT => state.auth.user;
export const selectUserStatus = (state: AuthRoot): UserStatus => state.auth.user.status;
export const selectUserId = (state: AuthRoot): number | null => {
  const user = selectAuthUser(state);
  return user.status === UserStatus.Logged ? user.id : null;
};
export const selectIsLoggedIn = (state: AuthRoot): boolean =>
  selectAuthUser(state).status === UserStatus.Logged;

export const selectSessionRateLimited = (state: AuthRoot): boolean =>
  state.auth.rateLimited === true && selectAuthUser(state).status !== UserStatus.Logged;

export const selectIsEmailVerified = (state: AuthRoot): boolean => {
  const user = selectAuthUser(state);
  return user.status === UserStatus.Logged && user.emailVerifiedAt !== null;
};

export const selectNeedsEmailVerification = (state: AuthRoot): boolean => {
  const user = selectAuthUser(state);
  return user.status === UserStatus.Logged && user.emailVerifiedAt === null;
};

export const selectIsAdmin = (state: AuthRoot): boolean => {
  const user = selectAuthUser(state);
  return user.status === UserStatus.Logged && user.role === UserRole.Admin;
};
