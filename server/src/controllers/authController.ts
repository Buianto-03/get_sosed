import type { Response } from 'express';
import type { AuthResponse } from '../types/auth';
import type { ApiRequest } from '../types/http';
import asyncHandler = require('../utils/asyncHandler');

import SignupService = require('../service/signupService');
import LoginService = require('../service/loginService');
import EmailAuthService = require('../service/emailAuthService');
import SessionService = require('../service/sessionService');
import cookiesConfig = require('../configs/cookiesConfig');

class AuthController {
  constructor(
    private readonly signupService: SignupService,
    private readonly loginService: LoginService,
    private readonly emailAuthService: EmailAuthService,
    private readonly sessionService: SessionService,
  ) {}

  // LoginService throws only 401 INVALID_CREDENTIALS as a 4xx error, which the
  // shared handler sends as is.
  login = asyncHandler(
    async (req: ApiRequest, res: Response) => {
      const login = await this.loginService.login(req.body);
      const { accessToken, refreshToken, user } =
        await this.sessionService.startSession(
          login.user,
          login.tokenVersion,
        );
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    },
    {
      code: 'LOGIN_FAILED',
      message: 'Cannot log in user',
      log: 'Cannot log in user:',
    },
  );

  logout = (req: ApiRequest, res: Response) => {
    try {
      res.clearCookie('refreshToken').sendStatus(200);
    } catch (error) {
      console.error('Cannot log out user:', error);
      res
        .status(500)
        .json({ code: 'LOGOUT_FAILED', message: 'Cannot log out user' });
    }
  };

  signup = asyncHandler(
    async (req: ApiRequest, res: Response) => {
      const { accessToken, refreshToken, user } =
        await this.sessionService.startSession(
          await this.signupService.signup(req.body ?? {}, req.file),
        );
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    },
    {
      code: 'SIGNUP_FAILED',
      message: 'Cannot sign up user',
      log: 'Cannot sign up user:',
    },
  );

  verifyEmail = asyncHandler(
    async (req: ApiRequest, res: Response) => {
      const result = await this.emailAuthService.verifyEmail(req.body?.token);
      res.status(200).json(result);
    },
    {
      code: 'EMAIL_VERIFICATION_FAILED',
      message: 'Cannot verify email',
      log: 'Cannot verify email:',
    },
  );

  resendVerification = asyncHandler(
    async (req: ApiRequest, res: AuthResponse) => {
      const result = await this.emailAuthService.resendVerification(
        res.locals.user.id,
      );
      res.status(202).json(result);
    },
    {
      code: 'VERIFICATION_RESEND_FAILED',
      message: 'Cannot send verification email',
      log: 'Cannot resend verification email:',
    },
  );

  forgotPassword = asyncHandler(
    async (req: ApiRequest, res: Response) => {
      const result = await this.emailAuthService.forgotPassword(
        req.body?.email,
      );
      res.status(202).json(result);
    },
    {
      code: 'PASSWORD_RESET_REQUEST_FAILED',
      message: 'Cannot request password reset',
      log: 'Cannot request password reset:',
    },
  );

  resetPassword = asyncHandler(
    async (req: ApiRequest, res: Response) => {
      await this.emailAuthService.resetPassword(
        req.body?.token,
        req.body?.password,
      );
      res.sendStatus(204);
    },
    {
      code: 'PASSWORD_RESET_FAILED',
      message: 'Cannot reset password',
      log: 'Cannot reset password:',
    },
  );
}

export = AuthController;
