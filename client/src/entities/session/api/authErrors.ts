import { isAxiosError } from 'axios';
import type { AuthErrorInfo } from '../model/authModel';

export function getAuthErrorInfo(error: unknown): AuthErrorInfo {
  if (!isAxiosError<{ code?: unknown }>(error) || !error.response) {
    return {};
  }
  const { status, data, headers } = error.response;
  const code = typeof data?.code === 'string' ? data.code : undefined;
  const retryAfter = Number((headers as Record<string, unknown> | undefined)?.['retry-after']);
  return {
    status,
    code,
    retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  };
}

export function isTooManyRequests(info: AuthErrorInfo): boolean {
  return info.status === 429 || info.code === 'TOO_MANY_REQUESTS';
}
