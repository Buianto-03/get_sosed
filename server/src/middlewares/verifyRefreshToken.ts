import type { NextFunction, Request } from 'express';
import type { AuthResponse } from '../types/auth';
import jwt = require('jsonwebtoken');
import getTokenUser = require('../utils/getTokenUser');

// Verifies the refresh cookie signature only. The refresh handler compares
// the session version with the database (sessionService).
function createVerifyRefreshToken(refreshTokenSecret: string) {
  return function verifyRefreshToken(
    req: Request,
    res: AuthResponse,
    next: NextFunction,
  ) {
    try {
      const { refreshToken } = req.cookies as Record<string, string>;
      const payload = jwt.verify(refreshToken, refreshTokenSecret);

      res.locals.user = getTokenUser(payload);
      res.locals.tokenVersion = getTokenUser.getTokenVersion(payload);

      next();
    } catch {
      console.log('Invalid refresh token');
      res.clearCookie('refreshToken').status(401).end();
    }
  };
}

export = createVerifyRefreshToken;
