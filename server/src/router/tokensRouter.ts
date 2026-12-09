import express = require('express');
import type { AuthResponse } from '../types/auth';
import ownUserService = require('../service/ownUserService');
import verifyRefreshToken = require('../middlewares/verifyRefreshToken');
import rateLimiters = require('../middlewares/rateLimit');
import generateTokens = require('../utils/generateTokens');
import cookiesConfig = require('../configs/cookiesConfig');

const tokensRouter = express.Router();

tokensRouter.get(
  '/refresh',
  rateLimiters.refresh,
  verifyRefreshToken,
  async (req, res: AuthResponse) => {
    try {
      const { id } = res.locals.user;
      const user = await ownUserService.findOwnUser(id);
      if (!user) {
        throw new Error('User not found');
      }

      const { accessToken, refreshToken } = generateTokens({ user });

      res
        .cookie('refreshToken', refreshToken, cookiesConfig)
        .json({ accessToken, user });
    } catch (error) {
      console.log(error);
      res.sendStatus(501);
    }
  },
);

export = tokensRouter;
