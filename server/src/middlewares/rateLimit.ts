import type { Request, Response } from 'express';
import { rateLimit, ipKeyGenerator, type Options } from 'express-rate-limit';
import type { AuthLocals } from '../types/auth';

const minute = 60 * 1000;
const hour = 60 * minute;

function sendTooManyRequests(req: Request, res: Response) {
  res.status(429).json({
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests, please try again later',
  });
}

function ipKey(req: Request) {
  return ipKeyGenerator(req.ip ?? '');
}

// In-memory stores: limits are per process (see the MVP contract).
function createLimiter(
  windowMs: number,
  limit: number,
  options: Partial<Options> = {},
) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: ipKey,
    handler: sendTooManyRequests,
    ...options,
  });
}

function forgotEmailKey(req: Request) {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function authenticatedUserKey(req: Request, res: Response) {
  return String((res.locals as Partial<AuthLocals>).user?.id ?? '');
}

function createRateLimiters() {
  return {
    login: createLimiter(15 * minute, 10),
    signup: createLimiter(hour, 5),
    refresh: createLimiter(15 * minute, 60),
    verifyEmail: createLimiter(hour, 20),
    resetPassword: createLimiter(hour, 20),
    forgotPasswordByIp: createLimiter(hour, 5),
    forgotPasswordByEmail: createLimiter(hour, 3, {
      keyGenerator: forgotEmailKey,
      skip: (req) => forgotEmailKey(req) === '',
    }),
    // Resend runs after verifyAccessToken, so the user ID is verified.
    resendVerificationPerMinute: createLimiter(minute, 1, {
      keyGenerator: authenticatedUserKey,
    }),
    resendVerificationPerHour: createLimiter(hour, 5, {
      keyGenerator: authenticatedUserKey,
    }),
    // Password change and account deletion check the current password; limit
    // guessing with a stolen access token. Runs after verifyAccessToken.
    accountSettings: createLimiter(15 * minute, 5, {
      keyGenerator: authenticatedUserKey,
    }),
  };
}

// Every call creates new in-memory stores: the container calls it once.
export = createRateLimiters;
