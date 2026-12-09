import type { SignOptions } from 'jsonwebtoken';

const jwtConfig: Record<'access' | 'refresh', SignOptions> = {
  access: {
    expiresIn: '15m',
  },
  refresh: {
    expiresIn: '30d',
  },
};

export = jwtConfig;
