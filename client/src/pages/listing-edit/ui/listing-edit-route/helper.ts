import type { Listing } from '@entities/listing/model';
import type { ExistingListingPhoto, ListingDraft } from '@features/listing-create/model';

export enum EditableListingStatus {
  Loading = 'loading',
  Ready = 'ready',
  NotFound = 'not-found',
  Error = 'error',
}

export function parseListingId(value: string | undefined): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

const text = (value: string | null | undefined): string => value ?? '';
const number = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export function toListingDraft(listing: Listing): ListingDraft {
  const { location } = listing;
  return {
    title: text(listing.title),
    city: text(location?.city),
    district: text(location?.district),
    address: text(location?.address),
    metro: text(location?.metro),
    area: number(listing.square),
    rooms: number(listing.rooms),
    floor: number(listing.floor),
    price: number(listing.price),
    description: text(listing.body),
    tagIds: listing.tags?.map((tag) => tag.id) ?? [],
  };
}

export function toExistingPhotos(listing: Listing): ExistingListingPhoto[] {
  return (listing.photos ?? []).flatMap(({ id, photo }) => (photo ? [{ id, src: photo }] : []));
}

// Keeps the stored coordinates when geocoding fails and the address did not change.
export function resolveCoordinates(
  listing: Listing,
  draft: ListingDraft,
  geocoded: string | undefined,
): string | undefined {
  if (geocoded) {
    return geocoded;
  }
  const { location } = listing;
  const sameAddress =
    text(location?.city).trim() === draft.city.trim() &&
    text(location?.address).trim() === draft.address.trim();
  return sameAddress ? location?.coordinates ?? undefined : undefined;
}
