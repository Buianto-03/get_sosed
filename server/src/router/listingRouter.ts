import express = require('express');
import type createVerifyAccessToken = require('../middlewares/verifyAccessToken');
import type createRequireVerifiedEmail = require('../middlewares/requireVerifiedEmail');
import ListingController = require('../controllers/listingController');
import handleUpload = require('../middlewares/handleUpload');

interface ListingRouterDeps {
  listingController: ListingController;
  verifyAccessToken: ReturnType<typeof createVerifyAccessToken>;
  requireVerifiedEmail: ReturnType<typeof createRequireVerifiedEmail>;
}

function createListingRouter({
  listingController,
  verifyAccessToken,
  requireVerifiedEmail,
}: ListingRouterDeps) {
  const listingRouter = express.Router();

  listingRouter
    .route('/')
    .post(
      verifyAccessToken,
      requireVerifiedEmail,
      handleUpload('files', true),
      listingController.createListing,
    );

  listingRouter
    .route('/filters/page')
    .post(listingController.getFilteredListingsPage);
  listingRouter.get('/fresh', listingController.getFreshListings);

  listingRouter
    .route('/liked')
    .get(verifyAccessToken, listingController.likedListingsHandler);

  listingRouter.route('/top').get(listingController.getTopListingsByLikes);

  listingRouter.route('/tags').get(listingController.getTagsBySearch);
  listingRouter.get('/mine', verifyAccessToken, listingController.getMine);
  listingRouter
    .route('/:listingId')
    .get(listingController.getListingById)
    .patch(
      verifyAccessToken,
      requireVerifiedEmail,
      handleUpload('files', true),
      listingController.updateListing,
    )
    .delete(verifyAccessToken, listingController.deleteListing);
  listingRouter.patch(
    '/:listingId/status',
    verifyAccessToken,
    listingController.updateListingStatus,
  );

  return listingRouter;
}

export = createListingRouter;
