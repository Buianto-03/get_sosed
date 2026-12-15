import { emailNotVerifiedMessages } from '@shared/config/messages';
import { ListingMutationErrorCode, ListingStatus, type Listing } from './listingModel';

export const ARCHIVED_LISTING_LABEL = 'Снято с публикации';

export function isListingArchived(listing: Pick<Listing, 'status'>): boolean {
  return listing.status === ListingStatus.Archived;
}

const mutationErrorMessages: Record<ListingMutationErrorCode, string> = {
  [ListingMutationErrorCode.EmailNotVerified]: emailNotVerifiedMessages.publish,
  [ListingMutationErrorCode.Forbidden]: 'Недостаточно прав для этого действия.',
  [ListingMutationErrorCode.NotFound]: 'Объявление не найдено: возможно, его уже удалили.',
  [ListingMutationErrorCode.InvalidData]: 'Проверьте данные объявления и попробуйте ещё раз.',
  [ListingMutationErrorCode.TooManyRequests]: 'Слишком много запросов. Попробуйте чуть позже.',
  [ListingMutationErrorCode.Unknown]: 'Не удалось выполнить действие. Попробуйте ещё раз.',
};

export function getListingMutationErrorMessage(code: string | undefined): string {
  const known = Object.values(ListingMutationErrorCode).find((value) => value === code);
  return mutationErrorMessages[known ?? ListingMutationErrorCode.Unknown];
}
