import { configureStore } from '@reduxjs/toolkit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import axiosInstance from '@shared/api/client';
import { UserRole, UserStatus } from './authModel';
import authReducer from './authSlice';
import { selectSessionRateLimited } from './authSelectors';
import { checkAuthThunk } from './authThunk';

const session = {
  accessToken: 'tok',
  user: {
    id: 1,
    name: 'A',
    email: 'a@b.c',
    roleId: 1,
    role: UserRole.User,
    emailVerifiedAt: null,
  },
};
const rateLimited = {
  isAxiosError: true,
  response: { status: 429, data: { code: 'TOO_MANY_REQUESTS' }, headers: { 'retry-after': '0.001' } },
};

function makeStore(): ReturnType<typeof configureStore<{ auth: ReturnType<typeof authReducer> }>> {
  return configureStore({ reducer: { auth: authReducer } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('checkAuthThunk', () => {
  it('stays pending on 429 and logs in when the retry succeeds', async () => {
    const get = vi
      .spyOn(axiosInstance, 'get')
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({ data: session });
    const store = makeStore();
    const request = store.dispatch(checkAuthThunk());
    expect(store.getState().auth.user.status).toBe(UserStatus.Pending);
    await request;
    expect(get).toHaveBeenCalledTimes(2);
    expect(store.getState().auth.user.status).toBe(UserStatus.Logged);
    expect(store.getState().auth.accessToken).toBe('tok');
  });

  it('falls back to guest when the retry fails with a non-429 error', async () => {
    vi.spyOn(axiosInstance, 'get')
      .mockRejectedValueOnce(rateLimited)
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 401, data: {} } });
    const store = makeStore();
    await store.dispatch(checkAuthThunk());
    expect(store.getState().auth.user.status).toBe(UserStatus.Guest);
    expect(selectSessionRateLimited(store.getState())).toBe(false);
  });

  it('becomes guest with a rate-limit notice when still 429 after the retry', async () => {
    const get = vi.spyOn(axiosInstance, 'get').mockRejectedValue(rateLimited);
    const store = makeStore();
    await store.dispatch(checkAuthThunk());
    expect(get).toHaveBeenCalledTimes(2);
    expect(store.getState().auth.user.status).toBe(UserStatus.Guest);
    expect(selectSessionRateLimited(store.getState())).toBe(true);
  });

  it('falls back to guest immediately on a non-429 failure', async () => {
    const get = vi
      .spyOn(axiosInstance, 'get')
      .mockRejectedValue({ isAxiosError: true, response: { status: 401, data: {} } });
    const store = makeStore();
    await store.dispatch(checkAuthThunk());
    expect(get).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.user.status).toBe(UserStatus.Guest);
  });
});
