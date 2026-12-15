import { getAuthErrorInfo, isTooManyRequests } from './authErrors';

export enum AccountErrorKind {
  WrongPassword = 'wrong_password',
  InvalidPassword = 'invalid_password',
  TooManyRequests = 'too_many_requests',
  Unknown = 'unknown',
}

export interface AccountError {
  kind: AccountErrorKind;
  retryAfterSeconds?: number;
}

export function classifyAccountError(error: unknown): AccountError {
  const info = getAuthErrorInfo(error);
  if (isTooManyRequests(info)) {
    return { kind: AccountErrorKind.TooManyRequests, retryAfterSeconds: info.retryAfterSeconds };
  }
  if (info.code === 'WRONG_PASSWORD') {
    return { kind: AccountErrorKind.WrongPassword };
  }
  if (info.code === 'INVALID_PASSWORD') {
    return { kind: AccountErrorKind.InvalidPassword };
  }
  return { kind: AccountErrorKind.Unknown };
}

export function tooManyRequestsMessage(retryAfterSeconds?: number): string {
  if (!retryAfterSeconds) {
    return 'Слишком много попыток. Попробуйте позже.';
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Слишком много попыток. Попробуйте снова через ${minutes} мин.`;
}
