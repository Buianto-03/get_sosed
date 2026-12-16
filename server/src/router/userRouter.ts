import express = require('express');
import type createVerifyAccessToken = require('../middlewares/verifyAccessToken');
import type createRateLimiters = require('../middlewares/rateLimit');
import UserController = require('../controllers/userController');
import AccountController = require('../controllers/accountController');
import handleUpload = require('../middlewares/handleUpload');

interface UserRouterDeps {
  userController: UserController;
  accountController: AccountController;
  verifyAccessToken: ReturnType<typeof createVerifyAccessToken>;
  rateLimiters: ReturnType<typeof createRateLimiters>;
}

function createUserRouter({
  userController,
  accountController,
  verifyAccessToken,
  rateLimiters,
}: UserRouterDeps) {
  const router = express.Router();
  // `/me/*` must stay ahead of the `/:userId` routes.
  router.patch(
    '/me/password',
    verifyAccessToken,
    rateLimiters.accountSettings,
    accountController.changePassword,
  );
  router.delete(
    '/me',
    verifyAccessToken,
    rateLimiters.accountSettings,
    accountController.deleteAccount,
  );
  router.get('/:userId/summary', verifyAccessToken, userController.getSummary);
  router.get('/:userId', verifyAccessToken, userController.getReceiverUsers);
  router.patch(
    '/:userId',
    verifyAccessToken,
    handleUpload('photo'),
    userController.patchUser,
  );
  return router;
}

export = createUserRouter;
