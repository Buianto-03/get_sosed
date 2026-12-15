import type { SignOptions } from 'jsonwebtoken';
import tokenTtl = require('./tokenTtl');

const jwtConfig: Record<'access' | 'refresh', SignOptions> = {
  access: {
    expiresIn: tokenTtl.accessSeconds,
  },
  refresh: {
    expiresIn: tokenTtl.refreshSeconds,
  },
};

export = jwtConfig;
