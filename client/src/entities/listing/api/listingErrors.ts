import { isAxiosError } from 'axios';
import { ListingMutationErrorCode } from '../model/listingModel';

const knownCodes = new Set<string>(Object.values(ListingMutationErrorCode));

export function getListingMutationErrorCode(error: unknown): ListingMutationErrorCode {
  if (!isAxiosError<{ code?: unknown }>(error) || !error.response) {
    return ListingMutationErrorCode.Unknown;
  }
  const { status, data } = error.response;
  if (status === 429) {
    return ListingMutationErrorCode.TooManyRequests;
  }
  const code = typeof data?.code === 'string' ? data.code : undefined;
  if (code && knownCodes.has(code)) {
    return code as ListingMutationErrorCode;
  }
  if (status === 404) {
    return ListingMutationErrorCode.NotFound;
  }
  return ListingMutationErrorCode.Unknown;
}
