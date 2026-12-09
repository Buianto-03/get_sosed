import express = require('express');
import verifyRefreshToken = require('../middlewares/verifyRefreshToken');
import rateLimiters = require('../middlewares/rateLimit');
import sessionController = require('../controllers/sessionController');

const tokensRouter = express.Router();

tokensRouter.get(
  '/refresh',
  rateLimiters.refresh,
  verifyRefreshToken,
  sessionController.refresh,
);

export = tokensRouter;
