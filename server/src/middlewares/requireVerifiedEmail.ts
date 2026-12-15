import type { NextFunction, Request } from 'express';
import type { AuthResponse } from '../types/auth';
import ownUserServiceInstance = require('../service/ownUserService');

// Must run after verifyAccessToken. Reads the current state from the database
// so a freshly verified user does not need a new access token.
function createRequireVerifiedEmail(
  ownUserService: Pick<typeof ownUserServiceInstance, 'isEmailVerified'>,
) {
  return async (req: Request, res: AuthResponse, next: NextFunction) => {
    try {
      if (!(await ownUserService.isEmailVerified(res.locals.user.id))) {
        res.status(403).json({
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Email is not verified',
        });
        return;
      }
    } catch (error) {
      console.error('Cannot check email verification:', error);
      res.status(500).json({
        code: 'EMAIL_VERIFICATION_CHECK_FAILED',
        message: 'Cannot check email verification',
      });
      return;
    }
    next();
  };
}

const requireVerifiedEmail = Object.assign(
  createRequireVerifiedEmail(ownUserServiceInstance),
  { createRequireVerifiedEmail },
);

export = requireVerifiedEmail;
