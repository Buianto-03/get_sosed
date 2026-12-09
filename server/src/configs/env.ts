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

export = { getMissingEnv, assertEnv };
