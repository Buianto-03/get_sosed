import type { Request, Response } from 'express';
import type { AuthResponse } from '../types/auth';
import errorDetails = require('../utils/errorDetails');

import accountServiceInstance = require('../service/accountService');
import sessionServiceInstance = require('../service/sessionService');
import cookiesConfig = require('../configs/cookiesConfig');

type ExpectedErrors = Array<[number, string]>;

class AccountController {
  constructor(
    private readonly accountService: typeof accountServiceInstance,
    private readonly sessionService: typeof sessionServiceInstance,
  ) {}

  sendError(
    res: Response,
    error: unknown,
    expected: ExpectedErrors,
    fallback: { code: string; message: string; log: string },
  ) {
    const details = errorDetails(error);
    const isExpectedError = expected.some(
      ([status, code]) => details.status === status && details.code === code,
    );
    if (isExpectedError) {
      res
        .status(details.status as number)
        .json({ code: details.code, message: details.message });
      return;
    }
    console.error(fallback.log, error);
    res.status(500).json({ code: fallback.code, message: fallback.message });
  }

  // The new version revokes every other session; this one continues with a
  // fresh token pair. Open WebSocket sessions (this tab's included) are closed
  // only once the response has gone out: the tab recovers its socket through
  // refresh, which must already carry the new cookie, or it would be revoked
  // and clear that cookie.
  changePassword = async (req: Request, res: AuthResponse) => {
    try {
      const userId = res.locals.user.id;
      const { user, tokenVersion } = await this.accountService.changePassword(
        userId,
        req.body?.currentPassword,
        req.body?.newPassword,
      );
      const { accessToken, refreshToken } = this.sessionService.createSession(
        user,
        tokenVersion,
      );
      res.once('close', () => {
        this.sessionService.notifySessionsRevoked(userId, tokenVersion);
      });
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    } catch (error) {
      this.sendError(
        res,
        error,
        [
          [400, 'INVALID_PASSWORD'],
          [403, 'WRONG_PASSWORD'],
          [404, 'USER_NOT_FOUND'],
        ],
        {
          code: 'PASSWORD_CHANGE_FAILED',
          message: 'Cannot change password',
          log: 'Cannot change password:',
        },
      );
    }
  };

  deleteAccount = async (req: Request, res: AuthResponse) => {
    try {
      await this.accountService.deleteAccount(
        res.locals.user.id,
        req.body?.password,
      );
      res.clearCookie('refreshToken').sendStatus(204);
    } catch (error) {
      this.sendError(
        res,
        error,
        [
          [403, 'WRONG_PASSWORD'],
          [404, 'USER_NOT_FOUND'],
        ],
        {
          code: 'ACCOUNT_DELETE_FAILED',
          message: 'Cannot delete account',
          log: 'Cannot delete account:',
        },
      );
    }
  };
}

export = new AccountController(accountServiceInstance, sessionServiceInstance);
