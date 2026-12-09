import axios, { CanceledError } from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { API_URL } from '../config/env';
import { isRequestCanceled, waitForRefresh } from './cancellation';

type RetriedRequest = InternalAxiosRequestConfig & { sent?: boolean };
interface AuthBridge {
  getAccessToken: () => string;
  refreshAccessToken: () => Promise<string>;
  onUnauthorized: () => void;
}

export const MAX_REFRESH_RETRY_MS = 30_000;

// Thrown by the refresh request on 429: the session stays, the request is not a logout.
export class RefreshRateLimitedError extends Error {
  constructor(public readonly retryAfterMs: number) {
    super('Refresh rate limited');
    this.name = 'RefreshRateLimitedError';
  }
}

let authBridge: AuthBridge | undefined;
let refreshPromise: Promise<string> | undefined;

async function refreshWithRateLimitRetry(bridge: AuthBridge): Promise<string> {
  try {
    return await bridge.refreshAccessToken();
  } catch (error) {
    if (!(error instanceof RefreshRateLimitedError)) {
      throw error;
    }
    const delay = Math.min(Math.max(error.retryAfterMs, 0), MAX_REFRESH_RETRY_MS);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, delay);
    });
    return bridge.refreshAccessToken();
  }
}

export function configureApiAuth(bridge: AuthBridge): void {
  authBridge = bridge;
}

const axiosInstance = axios.create({ baseURL: API_URL });

axiosInstance.interceptors.request.use((config) => {
  const accessToken = authBridge?.getAccessToken();
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const previousRequest = error.config as RetriedRequest | undefined;
    if (isRequestCanceled(error) || previousRequest?.signal?.aborted) {
      return Promise.reject(new CanceledError('Request canceled'));
    }
    const responseCode = (error.response?.data as { code?: unknown } | undefined)?.code;
    // Refresh only on the token 403, which carries no application error code.
    if (
      error.response?.status !== 403 ||
      responseCode !== undefined ||
      !previousRequest ||
      previousRequest.sent ||
      !authBridge
    ) {
      return Promise.reject(error);
    }

    previousRequest.sent = true;
    let accessToken: string;
    try {
      const bridge = authBridge;
      refreshPromise ??= refreshWithRateLimitRetry(bridge)
        .catch((refreshError: unknown) => {
          if (!(refreshError instanceof RefreshRateLimitedError)) {
            bridge.onUnauthorized();
          }
          throw refreshError;
        })
        .finally(() => {
          refreshPromise = undefined;
        });
      accessToken = await waitForRefresh(refreshPromise, previousRequest.signal);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
    if (previousRequest.signal?.aborted) {
      return Promise.reject(new CanceledError('Request canceled'));
    }
    previousRequest.headers.Authorization = `Bearer ${accessToken}`;
    return axiosInstance(previousRequest);
  },
);

export default axiosInstance;
