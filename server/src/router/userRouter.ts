import express = require('express');
import verifyAccessToken = require('../middlewares/verifyAccessToken');
import controller = require('../controllers/userController');
import accountController = require('../controllers/accountController');
import handleUpload = require('../middlewares/handleUpload');
const router = express.Router();
// `/me/*` must stay ahead of the `/:userId` routes.
router.patch('/me/password', verifyAccessToken, accountController.changePassword);
router.delete('/me', verifyAccessToken, accountController.deleteAccount);
router.get('/:userId/summary', verifyAccessToken, controller.getSummary);
router.get('/:userId', verifyAccessToken, controller.getReceiverUsers);
router.patch(
  '/:userId',
  verifyAccessToken,
  handleUpload('photo'),
  controller.patchUser,
);
export = router;
