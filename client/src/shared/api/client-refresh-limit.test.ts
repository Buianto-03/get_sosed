import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import axiosInstance, { configureApiAuth, RefreshRateLimitedError } from './client';

function forbidden(config: InternalAxiosRequestConfig, data: unknown): never {
  throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, undefined, {
    data,
    status: 403,
    statusText: 'Forbidden',
    headers: {},
    config,
  });
}

function resetAuth(): void {
  configureApiAuth({
    getAccessToken: () => '',
    refreshAccessToken: async () => '',
    onUnauthorized: () => undefined,
  });
}

describe('refresh rate limiting and coded 403', () => {
  it('does not refresh on a 403 with an application code', async () => {
    const originalAdapter = axiosInstance.defaults.adapter;
    const refresh = vi.fn(async () => 'fresh');
    const unauthorized = vi.fn();
    configureApiAuth({
      getAccessToken: () => 'token',
      refreshAccessToken: refresh,
      onUnauthorized: unauthorized,
    });
    axiosInstance.defaults.adapter = async (config) =>
      forbidden(config, { code: 'EMAIL_NOT_VERIFIED' });
    try {
      await expect(axiosInstance.post('/listings', {})).rejects.toMatchObject({
        response: { status: 403, data: { code: 'EMAIL_NOT_VERIFIED' } },
      });
      expect(refresh).not.toHaveBeenCalled();
      expect(unauthorized).not.toHaveBeenCalled();
    } finally {
      axiosInstance.defaults.adapter = originalAdapter;
      resetAuth();
    }
  });

  it('keeps the session and retries once after a refresh 429', async () => {
    const originalAdapter = axiosInstance.defaults.adapter;
    const refresh = vi
      .fn<[], Promise<string>>()
      .mockRejectedValueOnce(new RefreshRateLimitedError(1))
      .mockResolvedValueOnce('fresh');
    const unauthorized = vi.fn();
    configureApiAuth({
      getAccessToken: () => 'expired',
      refreshAccessToken: refresh,
      onUnauthorized: unauthorized,
    });
    axiosInstance.defaults.adapter = async (config) => {
      if (config.headers.Authorization !== 'Bearer fresh') {
        return forbidden(config, {});
      }
      return { data: 'ok', status: 200, statusText: 'OK', headers: {}, config };
    };
    try {
      expect((await axiosInstance.get<string>('/protected')).data).toBe('ok');
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(unauthorized).not.toHaveBeenCalled();
    } finally {
      axiosInstance.defaults.adapter = originalAdapter;
      resetAuth();
    }
  });

  it('surfaces an error without logging out when refresh stays rate limited', async () => {
    const originalAdapter = axiosInstance.defaults.adapter;
    const refresh = vi.fn(async (): Promise<string> => {
      throw new RefreshRateLimitedError(1);
    });
    const unauthorized = vi.fn();
    configureApiAuth({
      getAccessToken: () => 'expired',
      refreshAccessToken: refresh,
      onUnauthorized: unauthorized,
    });
    axiosInstance.defaults.adapter = async (config) => forbidden(config, {});
    try {
      await expect(axiosInstance.get('/protected')).rejects.toBeInstanceOf(
        RefreshRateLimitedError,
      );
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(unauthorized).not.toHaveBeenCalled();
    } finally {
      axiosInstance.defaults.adapter = originalAdapter;
      resetAuth();
    }
  });
});
