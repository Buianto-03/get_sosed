import express = require('express');
import verifyAccessToken = require('../middlewares/verifyAccessToken');
import listingController = require('../controllers/listingController');
const listingRouter = express.Router();
import handleUpload = require('../middlewares/handleUpload');
import requireVerifiedEmail = require('../middlewares/requireVerifiedEmail');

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

export = listingRouter;
