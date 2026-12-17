import type { AuthResponse } from '../types/auth';
import type { ApiRequest } from '../types/http';
import asyncHandler = require('../utils/asyncHandler');

import AccountService = require('../service/accountService');
import SessionService = require('../service/sessionService');
import cookiesConfig = require('../configs/cookiesConfig');

class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly sessionService: SessionService,
  ) {}

  // The new version revokes every other session; this one continues with a
  // fresh token pair. Open WebSocket sessions (this tab's included) are closed
  // only once the response has gone out: the tab recovers its socket through
  // refresh, which must already carry the new cookie, or it would be revoked
  // and clear that cookie.
  changePassword = asyncHandler(
    async (req: ApiRequest, res: AuthResponse) => {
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
    },
    {
      code: 'PASSWORD_CHANGE_FAILED',
      message: 'Cannot change password',
      log: 'Cannot change password:',
    },
  );

  deleteAccount = asyncHandler(
    async (req: ApiRequest, res: AuthResponse) => {
      await this.accountService.deleteAccount(
        res.locals.user.id,
        req.body?.password,
      );
      res.clearCookie('refreshToken').sendStatus(204);
    },
    {
      code: 'ACCOUNT_DELETE_FAILED',
      message: 'Cannot delete account',
      log: 'Cannot delete account:',
    },
  );
}

export = AccountController;
