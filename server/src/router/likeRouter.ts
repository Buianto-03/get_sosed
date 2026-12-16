import { Router } from 'express';
import type createVerifyAccessToken = require('../middlewares/verifyAccessToken');
import LikeController = require('../controllers/likeController');

interface LikeRouterDeps {
  likeController: LikeController;
  verifyAccessToken: ReturnType<typeof createVerifyAccessToken>;
}

function createLikeRouter({
  likeController,
  verifyAccessToken,
}: LikeRouterDeps) {
  const router = Router();

  router
    .route('/:listingId')
    .get(likeController.getLikes)
    .post(verifyAccessToken, likeController.setLike)
    .delete(verifyAccessToken, likeController.deleteLike);

  return router;
}

export = createLikeRouter;
