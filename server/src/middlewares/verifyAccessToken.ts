import type { NextFunction, Request } from 'express';
import type { AuthResponse } from '../types/auth';
import jwt = require('jsonwebtoken');
import getTokenUser = require('../utils/getTokenUser');

function createVerifyAccessToken(accessTokenSecret: string) {
  return function verifyAccessToken(
    req: Request,
    res: AuthResponse,
    next: NextFunction,
  ) {
    try {
      const accessToken = req.headers.authorization?.split(' ')[1]; // 'Bearer token'
      if (!accessToken) {
        throw new Error('Missing access token');
      }
      const payload = jwt.verify(accessToken, accessTokenSecret);

      res.locals.user = getTokenUser(payload);

      next();
    } catch (error) {
      // The client (client/src/shared/api/client.ts) refreshes the access
      // token only on a 403 without `code`: keep this plain-text response.
      console.log('Invalid access token');
      res.status(403).send('Invalid access token');
    }
  };
}

export = createVerifyAccessToken;
