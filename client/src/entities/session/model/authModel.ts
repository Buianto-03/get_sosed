import { z } from 'zod';

export const userPorfileSchema = z.object({
  about: z.string().nullable(),
  city: z.string().nullable().optional(),
  intent: z.string().nullable().optional(),
  habits: z.array(z.string()).optional(),
  age: z.number().nullable(),
  gender: z.string().nullable(),
  photo: z.string().nullable(),
  phoneNumber: z.string().nullable(),
});

export const userPhotoSchema = z.object({
  id: z.number(),
  photo: z.string(),
  userId: z.number(),
});

export enum UserRole {
  Admin = 'Admin',
  User = 'User',
}

export const userSchema = z.object({
  name: z.string(),
  email: z.string(),
  id: z.number(),
  roleId: z.number(),
  role: z.nativeEnum(UserRole),
  emailVerifiedAt: z.string().nullable(),
  UserProfile: userPorfileSchema.nullable().optional(),
  UserPhotos: userPhotoSchema.array().optional(),
});

export type BackendUserT = z.infer<typeof userSchema>;

export interface LoginForm {
  email: string;
  password: string;
}

export enum UserStatus {
  Pending = 'pending',
  Guest = 'guest',
  Logged = 'logged',
}

export type UserT =
  | { status: UserStatus.Pending }
  | { status: UserStatus.Guest }
  | ({ status: UserStatus.Logged } & BackendUserT);

export const authSchema = z.object({
  user: userSchema,
  accessToken: z.string(),
});

export type AuthSchemaT = z.infer<typeof authSchema>;

export interface AuthState {
  accessToken: string;
  user: UserT;
  // True when the startup refresh stayed rate limited after one retry.
  rateLimited?: boolean;
}

// Router state value that tells sign-in to show the password-changed notice.
export const PASSWORD_RESET_NOTICE = 'password-reset';

export enum ResendStatus {
  Idle = 'idle',
  Pending = 'pending',
  Sent = 'sent',
  RateLimited = 'rate-limited',
  AlreadyVerified = 'already-verified',
  Error = 'error',
}

export const resendMessages: Record<ResendStatus, string> = {
  [ResendStatus.Idle]: '',
  [ResendStatus.Pending]: 'Отправляем письмо…',
  [ResendStatus.Sent]: 'Письмо отправлено. Проверьте почту, включая папку «Спам».',
  [ResendStatus.RateLimited]: 'Слишком часто. Подождите немного и повторите.',
  [ResendStatus.AlreadyVerified]: 'Email уже подтверждён.',
  [ResendStatus.Error]: 'Не удалось отправить письмо. Повторите попытку позже.',
};

export interface ResetPasswordPayload {
  token: string;
  password: string;
}

export interface AuthErrorInfo {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
}

export const signUpSchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  gender: z.string().optional(),
});

export type SignUpSchemaT = z.infer<typeof signUpSchema>;

export const STARTUP_RETRY_CAP_MS = 30_000;
export const STARTUP_RETRY_DEFAULT_MS = 1_000;
export const REFRESH_RATE_LIMITED = 'TOO_MANY_REQUESTS';
