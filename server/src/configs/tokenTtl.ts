// Single source of truth for session lifetimes. jsonwebtoken reads numeric
// `expiresIn` as seconds; cookies need milliseconds, so convert at use sites.
const tokenTtl = {
  accessSeconds: 15 * 60,
  refreshSeconds: 30 * 24 * 60 * 60,
};

export = tokenTtl;
