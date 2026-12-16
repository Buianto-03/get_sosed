// Typed runtime configuration built once from the environment by
// `configs/env.ts` (`loadConfig`) and passed to the composition root.
export interface AppConfig {
  accessTokenSecret: string;
  refreshTokenSecret: string;
  // Trimmed PUBLIC_URL; undefined when it is not set or blank.
  publicUrl: string | undefined;
  // TRUST_PROXY_HOPS as an integer; 0 when it is absent or not an integer.
  trustProxyHops: number;
  isProduction: boolean;
  port: string | number;
}
