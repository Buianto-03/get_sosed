import { ListingMutationErrorCode } from '@entities/listing/model';
import { ListingManager } from '../../listing-manager';

export enum ListingManageAction {
  Archive = 'archive',
  Restore = 'restore',
  Delete = 'delete',
}

export interface AvailableListingActions {
  edit: boolean;
  archive: boolean;
  restore: boolean;
  remove: boolean;
}

// Owner: edit, archive/restore and delete. Admin (not owner): archive an active listing and delete.
export function getAvailableActions(
  manager: ListingManager,
  archived: boolean,
): AvailableListingActions {
  const owner = manager === ListingManager.Owner;
  return {
    edit: owner,
    archive: !archived,
    restore: owner && archived,
    remove: true,
  };
}

export function toMutationErrorCode(failure: unknown): ListingMutationErrorCode {
  const known = Object.values(ListingMutationErrorCode).find((code) => code === failure);
  return known ?? ListingMutationErrorCode.Unknown;
}
