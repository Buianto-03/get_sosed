import type { Response } from 'express';
import type { JwtPayload } from 'jsonwebtoken';

export interface AuthUser {
  id: number;
  name?: string | null;
}

// Access and refresh tokens share this payload. `ver` mirrors
// `Users.tokenVersion` at issue time; refresh and WebSocket upgrades compare
// it with the database so a password change or reset revokes old sessions.
export interface AuthPayload extends JwtPayload {
  user: AuthUser;
  ver: number;
}

export interface AuthLocals {
  user: AuthUser;
  // Set by verifyRefreshToken; null for legacy tokens issued without `ver`.
  tokenVersion?: number | null;
}

export type AuthResponse = Response<unknown, AuthLocals>;

// Signs an access/refresh token pair; created by utils/generateTokens.ts.
export type GenerateTokens = ReturnType<
  typeof import('../utils/generateTokens')
>;
