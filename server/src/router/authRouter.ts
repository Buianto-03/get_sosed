import express = require('express');
import handleUpload = require('../middlewares/handleUpload');
import verifyAccessToken = require('../middlewares/verifyAccessToken');
import rateLimiters = require('../middlewares/rateLimit');
import authController = require('../controllers/authController');

const authRouter = express.Router();

authRouter.post('/login', rateLimiters.login, authController.login);
authRouter.post(
  '/signup',
  rateLimiters.signup,
  handleUpload('file'),
  authController.signup,
);
authRouter.get('/logout', authController.logout);
authRouter.post(
  '/email/verify',
  rateLimiters.verifyEmail,
  authController.verifyEmail,
);
authRouter.post(
  '/email/resend',
  verifyAccessToken,
  rateLimiters.resendVerificationPerMinute,
  rateLimiters.resendVerificationPerHour,
  authController.resendVerification,
);
authRouter.post(
  '/password/forgot',
  rateLimiters.forgotPasswordByIp,
  rateLimiters.forgotPasswordByEmail,
  authController.forgotPassword,
);
authRouter.post(
  '/password/reset',
  rateLimiters.resetPassword,
  authController.resetPassword,
);

export = authRouter;
