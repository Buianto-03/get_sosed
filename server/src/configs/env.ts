import type { AppConfig } from '../types/config';

const TOKEN_SECRETS = ['ACCESS_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET'];

// config/database.js reads the *_PROD variables when NODE_ENV=production.
const PRODUCTION_REQUIRED = [
  ...TOKEN_SECRETS,
  'DB_USER_PROD',
  'DB_PASS_PROD',
  'DB_NAME_PROD',
  'DB_HOST_PROD',
  'PUBLIC_URL',
  'SMTP_HOST',
  'SMTP_FROM',
];

const getMissingEnv = (env: NodeJS.ProcessEnv = process.env) => {
  const required =
    env.NODE_ENV === 'production' ? PRODUCTION_REQUIRED : TOKEN_SECRETS;
  return required.filter((name) => !env[name]?.trim());
};

const assertEnv = (env: NodeJS.ProcessEnv = process.env) => {
  const missing = getMissingEnv(env);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }
};

// Reads the environment once; call after `assertEnv` so the secrets exist.
const loadConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => {
  const trustProxyHops = Number(env.TRUST_PROXY_HOPS ?? 0);
  return {
    accessTokenSecret: env.ACCESS_TOKEN_SECRET as string,
    refreshTokenSecret: env.REFRESH_TOKEN_SECRET as string,
    publicUrl: env.PUBLIC_URL?.trim() || undefined,
    trustProxyHops: Number.isInteger(trustProxyHops) ? trustProxyHops : 0,
    isProduction: env.NODE_ENV === 'production',
    port: env.PORT || 3000,
  };
};

export = { getMissingEnv, assertEnv, loadConfig };
