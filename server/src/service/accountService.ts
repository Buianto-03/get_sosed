import type { Transaction } from 'sequelize';
import { Op } from 'sequelize';

import db = require('../../db/models');
import AppError = require('../utils/appError');
import OwnUserService = require('./ownUserService');
import PasswordService = require('./passwordService');
import SessionService = require('./sessionService');
import PhotoStorage = require('./photoStorage');
import FileChangeSet = require('./fileChangeSet');

const wrongPassword = () =>
  new AppError(403, 'WRONG_PASSWORD', 'Wrong password');
const userNotFound = () =>
  new AppError(404, 'USER_NOT_FOUND', 'User not found');

// Account settings that require the current password: password change and
// account deletion.
class AccountService {
  constructor(
    private readonly sequelize: typeof db.sequelize,
    private readonly user: typeof db.User,
    private readonly userProfile: typeof db.UserProfile,
    private readonly userPhoto: typeof db.UserPhoto,
    private readonly listing: typeof db.Listing,
    private readonly listingPhoto: typeof db.ListingPhoto,
    private readonly listingTags: typeof db.ListingTags,
    private readonly location: typeof db.Location,
    private readonly like: typeof db.Like,
    private readonly chat: typeof db.Chat,
    private readonly emailToken: typeof db.EmailToken,
    private readonly ownUserService: OwnUserService,
    private readonly passwordService: PasswordService,
    private readonly sessionService: Pick<
      SessionService,
      'notifySessionsRevoked'
    >,
    private readonly photoStorage: PhotoStorage,
  ) {}

  // Locks the user row so concurrent password changes, deletion and listing
  // creation (FK check) wait for this transaction.
  async getVerifiedUser(
    userId: number,
    password: unknown,
    transaction: Transaction,
  ) {
    const found = await this.user.findByPk(userId, {
      attributes: ['id', 'hashpass'],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!found) {
      throw userNotFound();
    }
    if (!(await this.passwordService.verifyPassword(password, found.hashpass))) {
      throw wrongPassword();
    }
    return found;
  }

  async changePassword(
    userId: number,
    currentPassword: unknown,
    newPassword: unknown,
  ) {
    if (!this.passwordService.isValidPassword(newPassword)) {
      throw new AppError(
        400,
        'INVALID_PASSWORD',
        this.passwordService.invalidPasswordMessage(newPassword),
      );
    }
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw wrongPassword();
    }
    const hashpass = await this.passwordService.hashPassword(newPassword);
    return this.sequelize.transaction(async (transaction) => {
      await this.getVerifiedUser(userId, currentPassword, transaction);
      // The controller ends open WebSocket sessions after the response with
      // the new cookie is sent (see AccountController.changePassword).
      const tokenVersion = await this.passwordService.updatePassword(
        userId,
        hashpass,
        transaction,
        { notifyAfterCommit: false },
      );
      const user = await this.ownUserService.findOwnUser(userId, transaction);
      if (tokenVersion === null || !user) {
        throw userNotFound();
      }
      return { user, tokenVersion };
    });
  }

  async deleteUserRows(
    userId: number,
    listingIds: number[],
    transaction: Transaction,
  ) {
    const byListing = { where: { listingId: listingIds }, transaction };
    const byUser = { where: { userId }, transaction };
    await this.like.destroy({
      where: { [Op.or]: [{ userId }, { listingId: listingIds }] },
      transaction,
    });
    await this.listingTags.destroy(byListing);
    await this.listingPhoto.destroy(byListing);
    await this.location.destroy(byListing);
    await this.listing.destroy(byUser);
    await this.chat.destroy({
      where: { [Op.or]: [{ senderId: userId }, { receiverId: userId }] },
      transaction,
    });
    await this.userPhoto.destroy(byUser);
    await this.userProfile.destroy(byUser);
    await this.emailToken.destroy(byUser);
    await this.user.destroy({ where: { id: userId }, transaction });
  }

  async deleteAccount(userId: number, password: unknown) {
    if (typeof password !== 'string' || !password) {
      throw wrongPassword();
    }
    const listingIds = await this.sequelize.transaction(async (transaction) => {
      await this.getVerifiedUser(userId, password, transaction);
      const listings = await this.listing.findAll({
        where: { userId },
        attributes: ['id'],
        transaction,
      });
      const ids = listings.map((listing) => listing.id);
      await this.deleteUserRows(userId, ids, transaction);
      return ids;
    });
    // Removal failures leave orphaned files but must not fail the committed
    // deletion; they are logged for manual cleanup.
    const files = new FileChangeSet(this.photoStorage, {
      commit: 'Cannot remove account files:',
    });
    files.removeAfterCommit(this.photoStorage.userDirectory(userId), true);
    for (const listingId of listingIds) {
      files.removeAfterCommit(
        this.photoStorage.listingDirectory(listingId),
        true,
      );
    }
    this.sessionService.notifySessionsRevoked(userId, null);
    await files.commit();
  }
}

export = AccountService;
