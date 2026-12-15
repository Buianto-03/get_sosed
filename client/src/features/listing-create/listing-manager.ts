import type { Listing } from '@entities/listing/model';
import { UserRole, UserStatus, type UserT } from '@entities/session/model/authModel';

// Who may manage a listing: its owner, or an admin for moderation of someone else's listing.
export enum ListingManager {
  Owner = 'owner',
  Admin = 'admin',
}

export function getListingManager(
  user: UserT,
  listing: Pick<Listing, 'userId'>,
): ListingManager | null {
  if (user.status !== UserStatus.Logged) {
    return null;
  }
  if (listing.userId !== null && listing.userId === user.id) {
    return ListingManager.Owner;
  }
  return user.role === UserRole.Admin ? ListingManager.Admin : null;
}
