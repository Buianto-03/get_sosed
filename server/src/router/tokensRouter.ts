import express = require('express');
import type createVerifyRefreshToken = require('../middlewares/verifyRefreshToken');
import type createRateLimiters = require('../middlewares/rateLimit');
import SessionController = require('../controllers/sessionController');

interface TokensRouterDeps {
  sessionController: SessionController;
  verifyRefreshToken: ReturnType<typeof createVerifyRefreshToken>;
  rateLimiters: ReturnType<typeof createRateLimiters>;
}

function createTokensRouter({
  sessionController,
  verifyRefreshToken,
  rateLimiters,
}: TokensRouterDeps) {
  const tokensRouter = express.Router();

  tokensRouter.get(
    '/refresh',
    rateLimiters.refresh,
    verifyRefreshToken,
    sessionController.refresh,
  );

  return tokensRouter;
}

export = createTokensRouter;
