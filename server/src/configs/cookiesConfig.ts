import type { CookieOptions } from 'express';

// Keep in sync with the 30d refresh token lifetime in jwtConfig.
const REFRESH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const cookiesConfig: CookieOptions = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE !== 'false',
  sameSite: 'lax',
  maxAge: REFRESH_COOKIE_MAX_AGE_MS,
};

export = cookiesConfig;
