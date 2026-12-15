import type { CookieOptions } from 'express';
import tokenTtl = require('./tokenTtl');

const cookiesConfig: CookieOptions = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE !== 'false',
  sameSite: 'lax',
  maxAge: tokenTtl.refreshSeconds * 1000,
};

export = cookiesConfig;
