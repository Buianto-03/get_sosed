import type { AuthPayload } from '../types/auth';
import jwt = require('jsonwebtoken');
import jwtConfig = require('../configs/jwtConfig');

interface TokenSecrets {
  accessTokenSecret: string;
  refreshTokenSecret: string;
}

function createTokenGenerator(secrets: TokenSecrets) {
  return (payload: AuthPayload) => ({
    accessToken: jwt.sign(payload, secrets.accessTokenSecret, jwtConfig.access),
    refreshToken: jwt.sign(
      payload,
      secrets.refreshTokenSecret,
      jwtConfig.refresh,
    ),
  });
}

export = createTokenGenerator;
