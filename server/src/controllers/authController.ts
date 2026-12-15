import type { Request, Response } from 'express';
import type { AuthResponse } from '../types/auth';
import errorDetails = require('../utils/errorDetails');

import signupServiceInstance = require('../service/signupService');
import loginServiceInstance = require('../service/loginService');
import emailAuthServiceInstance = require('../service/emailAuthService');
import sessionServiceInstance = require('../service/sessionService');
import cookiesConfig = require('../configs/cookiesConfig');

class AuthController {
  constructor(
    private readonly signupService: typeof signupServiceInstance,
    private readonly loginService: typeof loginServiceInstance,
    private readonly emailAuthService: typeof emailAuthServiceInstance,
    private readonly sessionService: typeof sessionServiceInstance,
  ) {}

  sendError(
    res: Response,
    error: unknown,
    expected: Array<[number, string]>,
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

  login = async (req: Request, res: Response) => {
    try {
      const login = await this.loginService.login(req.body);
      const { accessToken, refreshToken, user } =
        await this.sessionService.startSession(
          login.user,
          login.tokenVersion,
        );
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    } catch (error) {
      const details = errorDetails(error);
      const isExpectedError =
        details.status === 401 && details.code === 'INVALID_CREDENTIALS';
      if (!isExpectedError) {
        console.error('Cannot log in user:', error);
      }
      res.status(isExpectedError ? 401 : 500).json({
        code: isExpectedError ? 'INVALID_CREDENTIALS' : 'LOGIN_FAILED',
        message: isExpectedError
          ? 'Invalid email or password'
          : 'Cannot log in user',
      });
    }
  };

  logout = (req: Request, res: Response) => {
    try {
      res.clearCookie('refreshToken').sendStatus(200);
    } catch (error) {
      console.error('Cannot log out user:', error);
      res
        .status(500)
        .json({ code: 'LOGOUT_FAILED', message: 'Cannot log out user' });
    }
  };

  signup = async (req: Request, res: Response) => {
    try {
      const { accessToken, refreshToken, user } =
        await this.sessionService.startSession(
          await this.signupService.signup(req.body, req.file),
        );
      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    } catch (error) {
      const details = errorDetails(error);
      const isExpectedError =
        (details.status === 400 &&
          ['CONSENT_REQUIRED', 'INVALID_SIGNUP_DATA', 'INVALID_PHOTO'].includes(
            details.code ?? '',
          )) ||
        (details.status === 409 && details.code === 'EMAIL_ALREADY_EXISTS');
      const status =
        isExpectedError ||
        (details.status !== undefined &&
          details.status >= 500 &&
          details.status < 600)
          ? (details.status ?? 500)
          : 500;
      if (!isExpectedError) {
        console.error('Cannot sign up user:', error);
      }
      res.status(status).json({
        code: isExpectedError ? details.code : 'SIGNUP_FAILED',
        message: isExpectedError ? details.message : 'Cannot sign up user',
      });
    }
  };

  verifyEmail = async (req: Request, res: Response) => {
    try {
      const result = await this.emailAuthService.verifyEmail(req.body?.token);
      res.status(200).json(result);
    } catch (error) {
      this.sendError(res, error, [[400, 'INVALID_TOKEN']], {
        code: 'EMAIL_VERIFICATION_FAILED',
        message: 'Cannot verify email',
        log: 'Cannot verify email:',
      });
    }
  };

  resendVerification = async (req: Request, res: AuthResponse) => {
    try {
      const result = await this.emailAuthService.resendVerification(
        res.locals.user.id,
      );
      res.status(202).json(result);
    } catch (error) {
      this.sendError(
        res,
        error,
        [
          [409, 'EMAIL_ALREADY_VERIFIED'],
          [404, 'USER_NOT_FOUND'],
        ],
        {
          code: 'VERIFICATION_RESEND_FAILED',
          message: 'Cannot send verification email',
          log: 'Cannot resend verification email:',
        },
      );
    }
  };

  forgotPassword = async (req: Request, res: Response) => {
    try {
      const result = await this.emailAuthService.forgotPassword(
        req.body?.email,
      );
      res.status(202).json(result);
    } catch (error) {
      this.sendError(res, error, [], {
        code: 'PASSWORD_RESET_REQUEST_FAILED',
        message: 'Cannot request password reset',
        log: 'Cannot request password reset:',
      });
    }
  };

  resetPassword = async (req: Request, res: Response) => {
    try {
      await this.emailAuthService.resetPassword(
        req.body?.token,
        req.body?.password,
      );
      res.sendStatus(204);
    } catch (error) {
      this.sendError(
        res,
        error,
        [
          [400, 'INVALID_TOKEN'],
          [400, 'INVALID_PASSWORD'],
        ],
        {
          code: 'PASSWORD_RESET_FAILED',
          message: 'Cannot reset password',
          log: 'Cannot reset password:',
        },
      );
    }
  };
}

export = new AuthController(
  signupServiceInstance,
  loginServiceInstance,
  emailAuthServiceInstance,
  sessionServiceInstance,
);
