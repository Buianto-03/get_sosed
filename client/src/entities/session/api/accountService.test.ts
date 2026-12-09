import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import axiosInstance, { configureApiAuth } from '@shared/api/client';
import accountService from './accountService';
import { AccountErrorKind, classifyAccountError, tooManyRequestsMessage } from './accountError';

const originalAdapter = axiosInstance.defaults.adapter;

function reject(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
  headers = {},
): AxiosError {
  return new AxiosError('Rejected', 'ERR_BAD_REQUEST', config, undefined, {
    data,
    status,
    statusText: 'Rejected',
    headers,
    config,
  });
}

afterEach(() => {
  axiosInstance.defaults.adapter = originalAdapter;
});

describe('accountService', () => {
  it('does not refresh the token on a 403 with an error code', async () => {
    const refresh = vi.fn(async () => 'fresh');
    configureApiAuth({
      getAccessToken: () => 'token',
      refreshAccessToken: refresh,
      onUnauthorized: vi.fn(),
    });
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw reject(config, 403, { code: 'WRONG_PASSWORD' });
    });
    axiosInstance.defaults.adapter = adapter;

    const error = await accountService.deleteAccount('secret').catch((e: unknown) => e);
    expect(classifyAccountError(error).kind).toBe(AccountErrorKind.WrongPassword);
    expect(refresh).not.toHaveBeenCalled();
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(JSON.parse(adapter.mock.calls[0][0].data as string)).toEqual({ password: 'secret' });
  });

  it('refreshes once when the access token itself has expired', async () => {
    const refresh = vi.fn(async () => 'fresh');
    configureApiAuth({
      getAccessToken: () => 'expired',
      refreshAccessToken: refresh,
      onUnauthorized: vi.fn(),
    });
    axiosInstance.defaults.adapter = async (config) => {
      if (config.headers.Authorization !== 'Bearer fresh') {
        throw reject(config, 403, {});
      }
      return { data: {}, status: 204, statusText: 'No Content', headers: {}, config };
    };

    await expect(accountService.deleteAccount('secret')).resolves.toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('parses the session returned by the password change', async () => {
    axiosInstance.defaults.adapter = async (config) => ({
      data: {
        accessToken: 'new',
        user: { id: 1, name: 'A', email: 'a@b.c', roleId: 1, role: 'User', emailVerifiedAt: null },
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
    const session = await accountService.changePassword({
      currentPassword: 'old',
      newPassword: 'newpass123',
    });
    expect(session.accessToken).toBe('new');
  });
});

describe('classifyAccountError', () => {
  it('reads Retry-After from 429 responses', () => {
    const error = reject(
      { headers: {} } as InternalAxiosRequestConfig,
      429,
      {},
      { 'retry-after': '600' },
    );
    expect(classifyAccountError(error)).toEqual({
      kind: AccountErrorKind.TooManyRequests,
      retryAfterSeconds: 600,
    });
    expect(tooManyRequestsMessage(600)).toContain('10 мин');
    expect(classifyAccountError(new Error('x')).kind).toBe(AccountErrorKind.Unknown);
  });
});
