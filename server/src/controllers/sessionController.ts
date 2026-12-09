import type { Request } from 'express';
import type { AuthResponse } from '../types/auth';
import errorDetails = require('../utils/errorDetails');

import sessionServiceInstance = require('../service/sessionService');
import cookiesConfig = require('../configs/cookiesConfig');

class SessionController {
  constructor(
    private readonly sessionService: typeof sessionServiceInstance,
  ) {}

  // Runs after verifyRefreshToken. A legacy token without `ver`, a version
  // mismatch or a deleted user ends the session: 401 and the cookie is cleared.
  refresh = async (req: Request, res: AuthResponse) => {
    try {
      const { accessToken, refreshToken, user } =
        await this.sessionService.refreshSession(
          res.locals.user.id,
          res.locals.tokenVersion,
        );
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    } catch (error) {
      const details = errorDetails(error);
      if (details.status === 401 && details.code === 'SESSION_REVOKED') {
        res
          .clearCookie('refreshToken')
          .status(401)
          .json({ code: details.code, message: details.message });
        return;
      }
      console.error('Cannot refresh session:', error);
      res.status(500).json({
        code: 'SESSION_REFRESH_FAILED',
        message: 'Cannot refresh session',
      });
    }
  };
}

export = new SessionController(sessionServiceInstance);
