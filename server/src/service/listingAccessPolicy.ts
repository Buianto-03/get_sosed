import type { Transaction } from 'sequelize';

import AppError = require('../utils/appError');
import RoleService = require('./roleService');
import OwnUserService = require('./ownUserService');

const forbidden = () => new AppError(403, 'FORBIDDEN', 'Access denied');

interface OwnedListing {
  userId: number | null;
}

// Who may change a listing. The admin role and the email state are queried
// only when the decision depends on them.
class ListingAccessPolicy {
  constructor(
    private readonly roleService: RoleService,
    private readonly ownUserService: Pick<OwnUserService, 'isEmailVerified'>,
  ) {}

  assertOwner(listing: OwnedListing, actorId: number) {
    if (listing.userId !== actorId) {
      throw forbidden();
    }
  }

  async assertOwnerOrAdmin(
    listing: OwnedListing,
    actorId: number,
    transaction: Transaction,
  ) {
    if (
      listing.userId !== actorId &&
      !(await this.roleService.isAdmin(actorId, transaction))
    ) {
      throw forbidden();
    }
  }

  // An owner needs a verified email to activate; an admin does not.
  async assertCanSetStatus(
    listing: OwnedListing,
    actorId: number,
    nextStatus: 'active' | 'archived',
    transaction: Transaction,
  ) {
    await this.assertOwnerOrAdmin(listing, actorId, transaction);
    if (
      listing.userId === actorId &&
      nextStatus === 'active' &&
      !(await this.ownUserService.isEmailVerified(actorId))
    ) {
      throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Email is not verified');
    }
  }
}

export = ListingAccessPolicy;
